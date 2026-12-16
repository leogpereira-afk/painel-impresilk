import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { PESOS_PADRAO, aplicarDesenvolvimento } from '../supabase/functions/_shared/consultoria-desenvolvimento.mjs';

// A porta real executa em memória. O banco substituto registra colunas, filtros,
// versões e escritas. Nenhuma consulta de rede ou credencial real é necessária.
const require = createRequire(import.meta.url);
const { buildSync } = createRequire(require.resolve('vite'))('esbuild');
const pasta = new URL('../supabase/functions/painel-processos/', import.meta.url);
const fonte = readFileSync(new URL('index.ts', pasta), 'utf8')
  .replace(/^import.*createClient.*$/m, 'const {createClient}=globalThis;')
  .replace(/^import.*verificarJwt.*$/m, 'const {verificarJwt,crachaRevogado}=globalThis;');
const codigo = buildSync({
  stdin: { contents: fonte, loader: 'ts', resolveDir: fileURLToPath(pasta) },
  bundle: true, write: false, format: 'iife', platform: 'node',
}).outputFiles[0].text;

const foto = 'data:image/png;base64,iVBORw0KGgo=';
const notas = { qualidade: 94 };
const avaliacao = { notas, evidencia: 'Exercício concluído', feedback: 'Retorno individual' };
const instrumento = {
  titulo: 'Atividade', descricao: 'Instruções', prazo: 1, unidade: 'dias',
  prazoRetorno: 2, link: 'https://exemplo.invalid/tarefa',
};
function ambiente() {
  const envolvidos = [{ rhId: 'rh-a', nome: 'Pessoa A' }, { rhId: 'rh-b', nome: 'Pessoa B', cargo: 'Legado' }];
  const cadastros = [
    { id: 'rh-a', nome: 'Pessoa A', fotoDataUrl: 'data:image/svg+xml;base64,AAAA' },
    { id: 'rh-b', nome: 'Pessoa B', gestorId: 'rh-c', cargoId: 'cargo', areaId: 'area', fotoDataUrl: foto },
    { id: 'rh-c', nome: 'Gestor do setor', fotoDataUrl: 'data:image/png;base64,YmJi' },
  ].map(p => ({ ...p, colecao: 'colaboradores', apagado: false }));
  const dados = {
    registros: [...cadastros,
      { id: 'cargo', nome: 'Cargo novo', colecao: 'cargos', apagado: false },
      { id: 'area', nome: 'Setor novo', colecao: 'areas', apagado: false }],
    acesso_conta: ['a', 'b', 'c'].map(id => ({ id, usuario: id, colaborador_id: 'rh-' + id })),
    acesso_papel: [],
  };
  const consultas = [];
  let registro = {
    id: 'cs', tipo: 'consultoria', titulo: 'Caso fictício', empresa: 'Exemplo', situacao: 'execucao',
    responsavelRhId: 'rh-a', criadoPor: 'a', versao: 'inicial', envolvidos, convites: [],
    consultores: [{ id: 'um', nome: 'Um' }, { id: 'dois', nome: 'Dois' }],
    etapas: [], anexos: [], registros: [], historico: [],
  };
  let handler, conflito = false, falhaRH = false, escritas = 0;
  const sb = {
    from(tabela) {
      const filtros = {};
      let colunas;
      function obter() {
        if (tabela === 'registros') {
          consultas.push({ ...filtros, colunas });
          if (falhaRH) return { error: { message: 'Indisponível' } };
        }
        const linhas = tabela === 'painel_registros'
          ? [{ registro, id: 'cs', colecao: 'processos_empresa' }] : dados[tabela];
        const data = linhas.filter(l => Object.entries(filtros).every(([k, v]) =>
          Array.isArray(v) ? v.includes(l[k]) : v === l[k]));
        return { data: structuredClone(data) };
      }
      return {
        select(v) { colunas = v; return this; },
        eq(k, v) { filtros[k] = v; return this; },
        in(k, v) { filtros[k] = v; return this; },
        order() { return this; },
        range() { return this; },
        async maybeSingle() { return { data: obter().data[0] || null }; },
        then(ok, erro) { return Promise.resolve(obter()).then(ok, erro); },
      };
    },
    async rpc(nome, p) {
      assert.equal(nome, 'painel_registro_gravar');
      assert.equal(p.p_colecao, 'processos_empresa');
      assert.equal(p.p_id, 'cs');
      if (conflito || JSON.stringify(p.p_anterior) !== JSON.stringify(registro)) return { error: { code: '40001' } };
      registro = structuredClone(p.p_registro);
      escritas++;
      return {};
    },
  };
  vm.runInNewContext(codigo, {
    createClient: () => sb,
    verificarJwt: async sub => ({ sub, nome: 'Conta ' + sub, perms: ['demandas'] }),
    crachaRevogado: async () => false,
    Deno: { env: { get: () => 'teste' }, serve: fn => { handler = fn; } },
    Request, Response, TextEncoder, crypto, URL, console,
  });
  const chamar = async (action, corpo = {}, ator = 'a') => {
    const headers = ator.includes('.') ? { 'x-convite': ator } : { authorization: 'Bearer ' + ator };
    const resposta = await handler(new Request('http://localhost', {
      method: 'POST', headers, body: JSON.stringify({ id: 'cs', versao: registro.versao, action, ...corpo }),
    }));
    return { status: resposta.status, ...await resposta.json() };
  };
  const gravar = (operacao, dados, ator = 'a', extra = {}) =>
    chamar('desenvolvimento', { operacao, dados, ...extra }, ator);
  async function convidar(consultorId, nivel = 'colaborador', por = 'a') {
    const convite = await chamar('convidar', { consultorId, nivel, dias: 4 }, por);
    assert.equal(convite.status, 200);
    return convite.convite;
  }
  return {
    chamar, gravar, convidar, consultas, cadastros,
    liberar: (ids = ['rh-b']) => gravar('configurar', { compartilhados: ids, pesos: PESOS_PADRAO }),
    obter: () => structuredClone(registro), escritas: () => escritas,
    conflitar() { conflito = true; }, indisponivel() { falhaRH = true; },
    demanda() { registro.tipo = 'demanda'; },
    ocupar(caracteres) {
      const lote = Array.from({ length: 130 }, (_, i) => ({ id: 'entrada-' + i, texto: '', compartilhado: false }));
      let restante = caracteres - (JSON.stringify(lote).length - 2);
      for (const linha of lote) {
        linha.texto = 'x'.repeat(Math.min(4900, restante));
        restante -= linha.texto.length;
      }
      assert.equal(restante, 0);
      registro.registros = lote;
    },
  };
}

test('perfis lê apenas as fotos dos envolvidos por ID, não persiste e tolera indisponibilidade do RH', async () => {
  const t = ambiente();
  const convite = await t.convidar('um', 'administrador');
  const antes = t.obter();
  for (const [ator, codigo] of [['b', 403], ['c', 404], [convite, 403]]) {
    const res = await t.chamar('perfisConsultoria', { master: true, rhId: 'rh-a' }, ator);
    assert.equal(res.status, codigo);
  }
  assert.equal(t.consultas.length, 0);
  const res = await t.chamar('perfisConsultoria', { ids: ['rh-c'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.perfis.map(p => p.rhId), ['rh-a', 'rh-b']);
  assert.equal(res.parcial, false);
  assert.equal(res.perfis[0].fotoDataUrl, '');
  assert.deepEqual(res.perfis[1], { rhId: 'rh-b', gestor: 'Gestor do setor', cargo: 'Cargo novo',
    area: 'Setor novo', fotoDataUrl: foto });
  assert.deepEqual(t.consultas.filter(q => q.colunas.includes('fotoDataUrl')).map(q => [...q.id]), [['rh-a', 'rh-b']]);
  assert.ok(t.consultas.every(q => q.apagado === false && !/cpf|salario|telefone|email|\*/i.test(q.colunas)));
  assert.doesNotMatch(JSON.stringify(res.perfis), /rh-c|YmJi/);
  t.cadastros[1].statusId = 'inativo';
  assert.equal((await t.chamar('perfisConsultoria')).perfis[1].fotoDataUrl, '');
  t.indisponivel();
  const falha = await t.chamar('perfisConsultoria');
  assert.equal(falha.status, 200);
  assert.equal(falha.parcial, true);
  assert.deepEqual(falha.perfis[1], { rhId: 'rh-b', fotoDataUrl: '', cargo: 'Legado', area: '', gestor: '' });
  assert.deepEqual(t.obter(), antes);
});

test('toda edição usa a versão do cliente e a comparação atômica do servidor, sem regravar configuração idêntica', async () => {
  const t = ambiente();
  const x = await t.liberar();
  assert.equal(x.status, 200);
  assert.equal(t.escritas(), 1);
  assert.equal((await t.liberar()).item.versao, x.item.versao);
  assert.equal(t.escritas(), 1);
  const antes = t.obter();
  const dados = { investimento: 10, beneficio: 20, evidencia: 'Resultado privado' };
  const antiga = await t.gravar('financeiro', dados, 'a', { versao: 'inicial' });
  assert.equal(antiga.status, 409);
  assert.equal((await t.gravar('financeiro', dados, 'b', { master: true, gerir: true })).status, 403);
  assert.equal((await t.gravar('financeiro', dados, 'c')).status, 404);
  t.conflitar();
  assert.equal((await t.gravar('financeiro', dados)).status, 409);
  assert.deepEqual(t.obter(), antes);
  assert.equal(t.escritas(), 1);
  t.demanda();
  assert.equal((await t.chamar('perfisConsultoria')).status, 403);
  assert.equal((await t.gravar('financeiro', dados)).status, 403);
});

test('consultor trabalha com alias, participante só responde por si e acesso revogado não reaparece com o alias antigo', async () => {
  const t = ambiente();
  const token = await t.convidar('um');
  const outro = await t.convidar('dois');
  await t.liberar();
  const portal = (await t.chamar('obter', {}, token)).item;
  const alias = portal.envolvidos[0].rhId;
  assert.notEqual(alias, 'rh-b');
  for (const rhId of ['rh-b', 'rh-a', 'desconhecido']) {
    assert.equal((await t.gravar('avaliacao', { ...avaliacao, rhId }, token)).status, 403);
  }
  const calc = await t.gravar('avaliacao', { ...avaliacao, rhId: alias, origem: 'gestor' }, token);
  assert.equal(calc.status, 200);
  assert.equal(calc.item.desenvolvimento.avaliacoes[0].rhId, alias);
  const real = t.obter().desenvolvimento.avaliacoes[0];
  assert.equal(real.rhId, 'rh-b');
  assert.equal(real.autor, 'Um');
  assert.equal(real.origem, 'consultor');
  assert.equal(real.consultorId, 'um');
  const criacao = await t.gravar('ferramenta', { ...instrumento, rhId: alias }, token);
  assert.equal(criacao.status, 200);
  const ferramentaId = criacao.item.desenvolvimento.ferramentas[0].id;
  const privada = await t.gravar('ferramenta', { ...instrumento, rhId: 'rh-a' });
  const alheia = privada.item.desenvolvimento.ferramentas.at(-1).id;
  assert.equal((await t.gravar('iniciar', { ferramentaId: alheia, rhId: alias }, 'b')).status, 404);
  assert.equal((await t.gravar('iniciar', { ferramentaId }, token, { gerir: true, rhId: 'rh-b' })).status, 403);
  assert.equal((await t.gravar('iniciar', { ferramentaId }, 'b')).status, 200);
  const resposta = await t.gravar('responder', { ferramentaId, resposta: 'Finalizado' }, 'b');
  assert.equal(resposta.status, 200);
  assert.equal(resposta.item.desenvolvimento.ferramentas.length, 1);
  const retorno = { ferramentaId, nota: 80, devolutiva: 'Ajuste', correcao: true };
  assert.equal((await t.gravar('devolver', retorno, outro)).status, 404);
  assert.equal((await t.gravar('devolver', retorno, 'b')).status, 403);
  const correcao = await t.gravar('devolver', retorno, token);
  assert.equal(correcao.status, 200);
  assert.equal(correcao.item.desenvolvimento.ferramentas[0].historico[0].resposta, 'Finalizado');
  assert.doesNotMatch(JSON.stringify(correcao.item), /rh-|convite:|respondidoPor|consultorId/);
  assert.deepEqual((await t.chamar('obter', {}, outro)).item.desenvolvimento.ferramentas, []);
  assert.equal((await t.liberar([])).status, 200);
  assert.equal((await t.chamar('obter', {}, token)).item.desenvolvimento, undefined);
  assert.equal((await t.gravar('avaliacao', { ...avaliacao, rhId: alias }, token)).status, 403);
  await t.liberar();
  assert.notEqual((await t.chamar('obter', {}, token)).item.envolvidos[0].rhId, alias);
  assert.equal((await t.gravar('avaliacao', { ...avaliacao, rhId: alias }, token)).status, 403);
  assert.equal(t.consultas.length, 0);
});

test('administração externa não pode substituir link direto, herdar autoria ou consultar dossiê via convite delegado', async () => {
  const t = ambiente();
  const direto = await t.convidar('um');
  const admin = await t.convidar('dois', 'administrador');
  const conviteId = t.obter().convites[0].id;
  await t.liberar();
  const rhId = (await t.chamar('obter', {}, direto)).item.envolvidos[0].rhId;
  const cadastro = { consultorId: 'um', nome: 'Outro nome', contato: 'novo@exemplo.invalid' };
  assert.equal((await t.chamar('consultor', cadastro, admin)).status, 200);
  assert.equal(t.obter().convites[0].nome, 'Um');
  for (const action of ['substituirConvite', 'renovarConvite', 'revogar']) {
    assert.equal((await t.chamar(action, { conviteId, dias: 2 }, admin)).status, 403);
  }
  const x = await t.gravar('avaliacao', { ...avaliacao, rhId }, direto);
  assert.equal(x.item.desenvolvimento.avaliacoes[0].autor, 'Um');
  assert.deepEqual((await t.chamar('obter', {}, admin)).item.desenvolvimento.avaliacoes, []);
  const delegado = await t.convidar('um', 'colaborador', admin);
  const antes = t.obter();
  const leitura = (await t.chamar('obter', {}, delegado)).item;
  assert.equal(leitura.desenvolvimento, undefined);
  assert.equal(leitura.envolvidos, undefined);
  assert.equal(leitura.podeContribuir, true);
  const forjado = await t.gravar('avaliacao', { ...avaliacao, rhId }, delegado, { paiId: null, nivel: 'administrador' });
  assert.equal(forjado.status, 403);
  assert.deepEqual(t.obter(), antes);
  const legado = await t.chamar('registro', { texto: 'Acompanhamento' }, delegado);
  assert.equal(legado.status, 200);
  assert.equal(legado.item.desenvolvimento, undefined);
  await t.chamar('revogar', { conviteId });
  assert.equal((await t.chamar('obter', {}, direto)).status, 401);
});

test('listagem, acesso de participante, portal e respostas de edição não carregam dados reservados', async () => {
  const t = ambiente();
  const convite = await t.convidar('um');
  await t.liberar();
  const privado = 'conteudo-reservado';
  for (const [operacao, dados] of [
    ['pasta', { tipo: 'materiais', url: 'https://drive.google.com/drive/folders/' + privado }],
    ['financeiro', { investimento: 0, beneficio: 1, evidencia: privado }],
    ['servico', { comentario: privado, notas }],
    ['avaliacao', { ...avaliacao, rhId: 'rh-b', feedback: privado }],
  ]) assert.equal((await t.gravar(operacao, dados)).status, 200);
  const antes = t.obter();
  const lista = await t.chamar('listar');
  assert.equal(lista.itens[0].desenvolvimento, undefined);
  assert.equal(lista.itens[0].permissoesDesenvolvimento, undefined);
  assert.equal((await t.chamar('obter')).item.desenvolvimento.financeiro.evidencia, privado);
  for (const res of [
    lista, await t.chamar('listar', {}, 'b'), await t.chamar('obter', {}, 'b'),
    await t.chamar('obter', {}, convite), await t.chamar('agenda', { mes: '2026-10' }),
  ]) {
    assert.equal(res.status, 200);
    assert.doesNotMatch(JSON.stringify(res), /conteudo-reservado|fotoDataUrl/);
  }
  assert.deepEqual(t.obter(), antes);
  const edicao = await t.chamar('registro', { texto: 'Anotação' }, 'b');
  assert.equal(edicao.status, 200);
  assert.doesNotMatch(JSON.stringify(edicao), /conteudo-reservado|fotoDataUrl/);
});

test('limite da ficha considera também o carimbo e o histórico, sem gravar parcialmente', async () => {
  const t = ambiente();
  const b = { operacao: 'financeiro', dados: { investimento: 0, beneficio: null, evidencia: '' } };
  const simular = () => aplicarDesenvolvimento(t.obter(), b, { sub: 'a', nome: 'Conta a' }, undefined, true);
  t.ocupar(599990 - JSON.stringify(simular()).length);
  assert.equal(JSON.stringify(simular()).length, 599990);
  const leitura = await t.chamar('obter');
  assert.ok(leitura.item.permissoesDesenvolvimento.usoPercentual > 99);
  const resposta = await t.gravar(b.operacao, b.dados);
  assert.equal(resposta.status, 422);
  assert.equal(t.escritas(), 0);
  assert.equal(t.obter().versao, 'inicial');
  assert.equal(t.obter().desenvolvimento, undefined);
});
