import test from 'node:test';
import assert from 'node:assert/strict';
import { documentoPublico } from '../supabase/functions/_shared/documentos.mjs';
import { documentoDoCadastro } from '../supabase/functions/_shared/licitacoes-cadastros.mjs';
import { respostaCadastrosLicitacoes } from '../src/review/licitacoes-cadastros.mjs';
import { painelDocumentos } from '../src/lib/painel-documentos-licitacoes.mjs';
import { baixarKitGeral as baixarKitConferido } from '../src/lib/kit-download-licitacoes.mjs';
import { crc32 } from '../src/lib/zip.mjs';
import { respostaDocumentos } from '../src/review/documentos.mjs';

const hoje = '2026-12-14';
const vigente = () => true;
const item = (id, campos = {}, statusKit = 'regular') => ({
  id, nome: 'Documento ' + id, statusKit, situacao: { grupo: 'ok' },
  documento: {
    tipo: 'documento', id, titularId: 'empresa', titularTipo: 'empresa', titularNome: 'Empresa fictícia',
    usoLicitacoes: true, temArquivo: true, nome: 'Arquivo ' + id, estado: 'ativo',
    emissao: '2026-11-15', validade: '2027-12-31', ...campos,
  },
});
const pdf = { bytes: new TextEncoder().encode('%PDF-1.4\nexemplo'), mime: 'application/pdf', nome: '../privado.pdf' };
const opcoes = { hoje, vigente, ler: async () => pdf, salvar: () => assert.fail('download inesperado') };
const baixarKitGeral = (itens, opcoes) => baixarKitConferido(itens, {
  consultar: async () => ({ documentos: itens.map(i => i.documento).filter(Boolean) }),
  ...opcoes,
});
const decodificar = bytes => new TextDecoder().decode(bytes);

// Valida as entradas sem gravar anexos em disco.
function abrirZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const arquivos = {};
  let pos = 0;
  while (view.getUint32(pos, true) === 0x04034b50) {
    const fimNome = pos + 30 + view.getUint16(pos + 26, true);
    const nome = decodificar(bytes.subarray(pos + 30, fimNome));
    const fim = fimNome + view.getUint32(pos + 22, true);
    const conteudo = bytes.slice(fimNome, fim);
    assert.equal(crc32(conteudo), view.getUint32(pos + 14, true));
    arquivos[nome] = conteudo;
    pos = fim;
  }
  assert.equal(view.getUint32(pos, true), 0x02014b50);
  assert.equal(view.getUint16(bytes.length - 12, true), Object.keys(arquivos).length);
  return arquivos;
}

test('ZIP inclui somente anexos da última versão, o atual legado, sem prazo e a vencer', async () => {
  const itens = [
    item('fiscal', { versoes: [
      { id: 'anterior', anexos: [{ id: 'desatualizado' }] },
      { id: 'vigente', anexos: [{ id: 'p1' }, { id: 'p2' }, { id: 'p2' }] },
    ] }),
    item('social', { semVencimento: true, validade: '' }, 'semPrazo'),
    { ...item('outra', { validade: hoje }, 'atencao'), situacao: { grupo: 'urgente' } },
    { nome: 'Sem vínculo <script>' },
  ];
  const copias = structuredClone(itens);
  const leituras = [], progresso = [], signal = new AbortController().signal;
  const anexos = [
    pdf, { bytes: Uint8Array.of(137, 80, 78, 71, 13), mime: 'image/png' },
    { bytes: Uint8Array.of(255, 216, 255, 0), mime: 'image/jpeg' },
    { bytes: new TextEncoder().encode('RIFF0000WEBP'), mime: 'image/webp' },
  ];
  let zip;
  const resultado = await baixarKitGeral(itens, {
    hoje, vigente, signal, progresso: mensagem => progresso.push(mensagem),
    ler: async ({ id }, versao, arquivo, op) => {
      assert.equal(op.signal, signal);
      assert.equal(op.podeAbrirArquivo, vigente);
      leituras.push([id, versao, arquivo]);
      return anexos[leituras.length - 1];
    },
    salvar(bytes, mime, nome) {
      assert.equal(mime, 'application/zip');
      assert.equal(nome, 'kit-habilitacao-2026-12-14.zip');
      zip = abrirZip(bytes);
    },
  });
  assert.deepEqual(resultado, { incluidos: 4, pendencias: 1, total: 4 });
  assert.deepEqual(itens, copias);
  assert.equal(progresso.length, 4);
  assert.deepEqual(leituras, [
    ['fiscal', 'vigente', 'p1'], ['fiscal', 'vigente', 'p2'],
    ['social', undefined, undefined], ['outra', undefined, undefined],
  ]);
  assert.deepEqual(Object.keys(zip), ['00-indice.html', '01-Documento fiscal.pdf', '02-Documento fiscal.png', '03-Documento social.jpg', '04-Documento outra.webp']);
  assert.deepEqual(Object.values(zip).slice(1), anexos.map(a => a.bytes));
  const html = decodificar(zip['00-indice.html']);
  assert.match(html, /Sem vínculo &lt;script&gt;/);
  assert.match(html, /Vence hoje/);
  assert.match(html, /15\/11\/2026/);
  assert.match(html, /Sem vencimento declarado/);
  assert.doesNotMatch(html, /privado|desatualizado|<script>/);
});

test('índice sem arquivos mostra ausências e alertas sem seguir links ou misturar o histórico', async () => {
  let indice;
  const itens = [
    item('drive', { temArquivo: false, linkOficial: 'https://drive.google.com/file/d/exemplo/view', versoes: [{ id: 'antigo', arquivo: {} }] }),
    item('externo', { temArquivo: false, linkOficial: 'https://drive.google.com.invalid/a' }),
    item('prazo', { validade: '2026-12-13' }), item('incompleto', { emissao: '' }),
    item('inativo', { estado: 'renovacao' }), item('semVersao', { versoes: [{ id: 'semArquivo' }] }),
    { ...item('revisar'), situacao: { grupo: 'conferir' } },
    ...['pendente', 'vencido', 'semArquivo'].map(status => ({ ...item(status, {}, status), situacao: { grupo: 'urgente' } })),
    { nome: 'Não vinculado' },
  ];
  const resultado = await baixarKitGeral(itens, {
    hoje, vigente, ler: () => assert.fail('tentou baixar pendência'),
    salvar(bytes, mime, nome) {
      assert.equal(nome, 'indice-kit-2026-12-14.zip');
      const zip = abrirZip(bytes);
      assert.deepEqual(Object.keys(zip), ['00-indice.html']);
      indice = decodificar(zip['00-indice.html']);
    },
  });
  assert.deepEqual(resultado, { incluidos: 0, pendencias: itens.length, total: itens.length });
  assert.match(indice, /nenhum arquivo incluído/);
  assert.match(indice, /Documento drive — Somente no Drive/);
  assert.match(indice, /Documento externo — Sem arquivo anexado/);
  assert.match(indice, /Vencido há/);
  assert.match(indice, /Emissão não informada/);
  assert.doesNotMatch(indice, /https:|google\.com/);
});

test('exclui conta, credenciais e itens fora do acervo empresarial de licitações', async () => {
  const itens = [
    item('normal', { observacao: 'nota reservada', identificacao: 'identificador sigiloso' }),
    item('dados-bancarios'), item('certificado-digital'), item('ignorar', { arquivoNome: 'privado.pfx' }),
    item('pessoal', { titularTipo: 'pessoa' }), item('historico', { pessoalHistorico: true }),
    item('restrito', { usoLicitacoes: false }), item('seguro', { tipo: 'seguro' }), item('incendio', { categoria: 'AVCB' }),
  ];
  const resultado = await baixarKitGeral(itens, {
    hoje, vigente,
    ler: async ({ id }) => { assert.equal(id, 'normal'); return pdf; },
    salvar: bytes => assert.doesNotMatch(decodificar(bytes), /bancarios|certificado|pfx|pessoal|historico|restrito|seguro|incendio|reservada|sigiloso|privado/),
  });
  assert.deepEqual(resultado, { incluidos: 1, pendencias: 0, total: 1 });
});

test('kit confere a lista empresarial mesmo com permissão de pessoais e exclui dados bancários reclassificados', async () => {
  const titulares = new Map([['empresa', { tipo: 'empresa', nome: 'Exemplo' }], ['pessoa', { tipo: 'pessoa' }]]);
  const ativos = new Map([
    ['normal', item('normal').documento],
    ['historico', item('historico', { versoes: [{ id: 'v1', snapshot: { titularId: 'pessoa' }, arquivo: { nome: 'anexo.pdf' } }] }).documento],
    ['banco', item('banco', { kitItemId: 'dados-bancarios' }).documento],
    ['outro', item('outro', { nome: 'Comprovante de conta bancária' }).documento],
  ]);
  const itens = painelDocumentos(Array.from(ativos, ([id, doc]) => documentoPublico(id, doc, titulares)), hoje).filter(i => i.documento);
  assert.equal(itens.length, 4);
  assert.ok(itens.some(i => i.id === 'extra:banco'));
  assert.ok(itens.some(i => i.documento.id === 'historico' && !i.documento.pessoalHistorico));
  const documentos = [...ativos].filter(([id, r]) => documentoDoCadastro(id, r, 'empresa', titulares, ativos, { master: true }))
    .map(([id]) => ({ id, titularId: 'empresa' }));
  assert.deepEqual(documentos.map(d => d.id), ['normal', 'banco', 'outro']);
  const lidos = [];
  await baixarKitConferido(itens, {
    hoje, vigente, consultar: async () => ({ documentos }),
    ler: async ({ id }) => { lidos.push(id); return pdf; },
    salvar: bytes => assert.doesNotMatch(decodificar(bytes), /historico|banco|bancária/),
  });
  assert.deepEqual(lidos, ['normal']);
});

test('sem confirmação empresarial ou com troca de sessão a consulta não libera leituras', async () => {
  const semLeitura = { ...opcoes, ler: () => assert.fail('leitura indevida') };
  for (const resposta of [null, {}, { documentos: [{ id: 'a', titularId: 'outra' }] }]) {
    await assert.rejects(baixarKitConferido([item('a')], { ...semLeitura, consultar: async () => resposta }), /empresariais|Nenhum item/);
  }
  let ativa = true;
  await assert.rejects(baixarKitConferido([item('a')], {
    ...semLeitura, vigente: () => ativa, consultar: async () => { ativa = false; return { documentos: [] }; },
  }), /sessão/);
});

test('recusa mistura de empresas e excesso de arquivos antes da primeira leitura', async () => {
  const semLeitura = { ...opcoes, ler: async () => assert.fail('leitura indevida') };
  await assert.rejects(baixarKitGeral([item('a'), item('b', { titularId: 'outra' })], semLeitura), /única empresa/);
  await assert.rejects(baixarKitGeral(Array.from({ length: 80 }, (_, i) => item('d' + i)), semLeitura), /79 documentos/);
  await assert.rejects(baixarKitGeral([], semLeitura), /Nenhum item/);
});

test('não baixa pacote parcial nem expõe erros do serviço, arquivos inválidos ou formatos restritos', async () => {
  for (const invalido of [
    { ...pdf, mime: 'text/html' }, { ...pdf, nome: 'ignorar.p12' }, { ...pdf, bytes: new Uint8Array() },
    { ...pdf, bytes: new TextEncoder().encode('<html>Entrar</html>') },
    { ...pdf, bytes: new Uint8Array(3 * 1024 * 1024 + 1) },
  ]) {
    const ler = async ({ id }) => id === 'a' ? pdf : invalido;
    await assert.rejects(baixarKitGeral([item('a'), item('b')], { ...opcoes, ler }), /formato/);
  }
  const ler = async () => { throw new Error('mensagem interna sigilosa'); };
  await assert.rejects(baixarKitGeral([item('a')], { ...opcoes, ler }), erro => /acesso/.test(erro.message) && !/sigilosa/.test(erro.message));
});

test('sessão vigente obrigatória, inclusive sem anexos e após leitura assíncrona', async () => {
  await assert.rejects(baixarKitGeral([item('a')]), /sessão/);
  await assert.rejects(baixarKitGeral([{ nome: 'Pendente' }], { ...opcoes, vigente: () => false }), /sessão/);
  let ativa = true;
  await assert.rejects(baixarKitGeral([item('a')], {
    ...opcoes, vigente: () => ativa, ler: async () => { ativa = false; return pdf; },
  }), /sessão/);
  const controle = new AbortController();
  await assert.rejects(baixarKitGeral([item('a')], {
    ...opcoes, signal: controle.signal, ler: async () => { controle.abort(); return pdf; },
  }), /sessão/);
});

test('prévia local usa a permissão do download individual em cada leitura', async () => {
  const autorizada = { perms: ['documentos', 'licitacoes'] };
  const lista = await respostaDocumentos({ action: 'listarDocumentos' }, autorizada, []);
  const { itens } = await lista.json();
  const modelos = itens.filter(d => d.usoLicitacoes && d.temArquivo && d.titularTipo === 'empresa');
  const registros = modelos.map(documento => ({ nome: documento.nome, documento }));
  assert.ok(registros.length >= 2);
  const lerComo = sessao => async ({ id }, versaoId, arquivoId) => {
    const resposta = await respostaDocumentos({ action: 'lerVersaoDocumento', id, versaoId, arquivoId }, sessao, []);
    if (!resposta.ok) throw new Error('Acesso negado');
    const { mime, nome, base64 } = await resposta.json();
    return { nome, mime, bytes: Uint8Array.from(atob(base64), c => c.charCodeAt(0)) };
  };
  let zip;
  const resultado = await baixarKitConferido(registros, {
    consultar: async () => (await respostaCadastrosLicitacoes({ action: 'listarCadastrosLicitacoes' }, autorizada)).json(),
    hoje, vigente, ler: lerComo(autorizada), salvar: bytes => { zip = abrirZip(bytes); },
  });
  assert.equal(resultado.incluidos, registros.length);
  assert.equal(Object.keys(zip).length, resultado.incluidos + 1);
  await assert.rejects(baixarKitGeral(registros, {
    ...opcoes, ler: lerComo({ perms: ['licitacoes'] }),
  }), /acesso/);
});

test('limite de 40 MiB interrompe sem salvar arquivos parciais', async () => {
  const bytes = new Uint8Array(3 * 1024 * 1024);
  bytes.set(pdf.bytes);
  await assert.rejects(baixarKitGeral(Array.from({ length: 14 }, (_, i) => item('d' + i)), {
    ...opcoes, ler: async () => ({ ...pdf, bytes }),
  }), /40 MiB/);
});

test('ZIP geral deixa os alertas por serviço fora dos anexos e do índice de pendências', async () => {
  const docs = ['NR-10','NR-11','NR-12','NR-18','NR-20','NR-33','NR-35','PGR'].map((nome, i) =>
    item('ref-' + i, { nome, temArquivo: i !== 0 }).documento);
  const itens = painelDocumentos(docs, hoje).filter(i => i.documento || i.servico);
  let zip;
  const resultado = await baixarKitGeral([...itens, { id:'nr-11', nome:'NR-11' }], {
    ...opcoes, salvar: bytes => { zip = abrirZip(bytes); },
  });
  assert.deepEqual(resultado, { incluidos: 2, pendencias: 0, total: 2 });
  const html = decodificar(zip['00-indice.html']);
  assert.doesNotMatch(html, /NR-(10|11|12|18|20|33)/);
  assert.match(html, /NR-35/);
  assert.match(html, /PGR/);
});
