import test from 'node:test';
import assert from 'node:assert/strict';
import { impactoDocumentosLicitacoes } from '../src/lib/impacto-documentos-licitacoes.mjs';

const hoje = '2026-10-12';
const ficha = { titularId: 'empresa', nome: 'Certidão de teste', emissao: '2026-10-01', validade: '2026-11-30', estado: 'ativo' };
const documento = {
  ...ficha, tipo: 'documento', titularTipo: 'empresa', usoLicitacoes: true, id: 'doc', categoria: 'CND',
  versoes: [{ id: 'anterior', anexos: [{ id: 'a' }] }, { id: 'atual', arquivo: { nome: 'nova.pdf' } }],
};
const ref = { categoria: 'CND', descricao: 'Item 2.1', documentoId: 'doc', versaoId: 'anterior', snapshot: ficha };
const kit = { id: 'kit', licitacaoId: 'l', titularId: 'empresa', requisitos: [ref] };
const lic = { id: 'l', status: 'participar', nome: 'Edital X', validade: '2026-10-20' };
const avaliar = (requisitos = [ref], opcoes = {}) => impactoDocumentosLicitacoes({
  licitacoes: [lic], kits: [{ ...kit, requisitos }], documentos: [documento], hoje, ...opcoes,
});
const vence = validade => ({ ...ref, snapshot: { ...ficha, validade } });

test('carregamento incompleto não vira indicação de ausência de pendências', () => {
  for (const opcoes of [{ kits: null }, { documentos: null }, { licitacoes: null }, { hoje: '2026-02-31' }]) {
    assert.equal(avaliar([], opcoes).disponivel, false);
  }
  assert.equal(avaliar([], { kits: [] }).disponivel, true);
});

test('só conta as seleções em aberto e sinaliza editais sem requisitos ativos', () => {
  const licitacoes = ['participar', 'enviada', 'avaliar', 'ganha', 'perdida', 'fora'].map(status => ({ ...lic, id: status, status }));
  const kits = licitacoes.map(l => ({ ...kit, licitacaoId: l.id, requisitos: l.status === 'enviada' ? [] : [ref], estado: l.status === 'participar' ? 'lixeira' : 'ativo' }));
  const resultado = avaliar([], { licitacoes, kits });
  assert.equal(resultado.total, 2);
  assert.equal(resultado.comKit, 0);
  assert.deepEqual(resultado.semKit.map(l => l.id), ['participar', 'enviada']);
  assert.deepEqual(resultado.afetadas, []);
});

test('considera interesse pela origem exata, sem inferir do nome ou duplicar o acompanhamento', () => {
  const origemPesquisa = { relatorioId: 'rel', itemId: 'x', orgao: 'Órgão', processo: '011', item: '12' };
  const gruposInteresse = [{ itens: [
    { chave: 'a', relatorioId: 'rel', item: { id: 'x' } },
    { chave: 'b', item: { orgao: ' ÓRGÃO ', processo: '011', item: '12' } },
    { chave: 'c', item: { orgao: 'Órgão', processo: '011', item: '13', produto: lic.nome } },
  ] }];
  const licitacoes = [{ ...lic, status: 'avaliar', origemPesquisa }];
  const resultado = avaliar([vence('2026-10-11')], { licitacoes, gruposInteresse });
  assert.equal(resultado.total, 1);
  assert.equal(resultado.afetadas[0].id, lic.id);
  assert.deepEqual(resultado.semAcompanhamento.map(i => i.id), ['c']);
});

test('requisito sem vínculo não acusa documento de categoria igual e dispensa justificada é respeitada', () => {
  const ausente = { categoria: 'CND', descricao: 'Item 2.1' };
  const resultado = avaliar([ausente, { ...ausente, dispensado: true, justificativa: 'Item não ofertado' }, { ...ausente, dispensado: true }]);
  assert.equal(resultado.comKit, 1);
  assert.deepEqual(resultado.afetadas[0].motivos.map(m => m.motivo), ['Documento não vinculado', 'Justificar dispensa']);
  assert.equal(resultado.porDocumento.size, 0);
});

test('não divulga o nome ou o ID de documento restrito, pessoal ou de outro titular', () => {
  for (const [requisito, documentos] of [
    [{ ...ref, restrito: true }, [documento]], [ref, []], [ref, [{ ...documento, titularTipo: 'pessoa' }]],
    [ref, [{ ...documento, titularId: 'outra' }]], [{ ...ref, snapshot: { ...ficha, titularId: 'outra' } }, [documento]],
  ]) {
    const resultado = avaliar([requisito], { documentos });
    const [motivo] = resultado.afetadas[0].motivos;
    assert.deepEqual([motivo.documentoId, motivo.versaoId, motivo.nome], ['', '', 'CND']);
    assert.equal(resultado.porDocumento.size, 0);
  }
});

test('a versão congelada no kit pode estar vencida mesmo após renovar o acervo', () => {
  const antiga = vence('2026-10-11');
  const resultado = avaliar([antiga, { ...antiga, descricao: 'Item 3.2' }]);
  assert.equal(resultado.afetadas[0].motivos.length, 2);
  assert.deepEqual(resultado.porDocumento.get(documento.id), [{
    id: lic.id, nome: lic.nome, data: lic.validade, motivo: 'Documento vencido', kitId: kit.id, versaoId: 'anterior',
  }]);
  assert.equal(avaliar([ref], { documentos: [{ ...documento, validade: '2026-10-02' }] }).afetadas.length, 0);
});

test('confere se a versão cobre o dia do edital, inclusive no limite de validade', () => {
  for (const data of [hoje, '2026-10-19']) {
    assert.equal(avaliar([vence(data)]).afetadas[0].motivos[0].motivo, 'Vence antes da data do edital');
  }
  const semVencimento = { ...ref, snapshot: { ...ficha, semVencimento: true, validade: '' } };
  assert.deepEqual(avaliar([vence(lic.validade), vence('2026-10-21'), semVencimento]).afetadas, []);
  for (const l of [{ ...lic, origemPesquisa: { pendente: true } }, { ...lic, validade: '', acompanhamento: { prazoAcao: lic.validade } }]) {
    assert.deepEqual(avaliar([vence(hoje)], { licitacoes: [l] }).afetadas, []);
  }
});

test('detecta versão sem anexo escolhido, ausência de snapshot e pendências informadas na consulta', () => {
  const resultado = avaliar([
    { ...ref, arquivoId: 'inexistente' }, { ...ref, snapshot: null },
    { ...ref, pendencias: ['Pendência do órgão'] }, { ...ref, snapshot: { ...ficha, estado: 'renovacao' } },
  ]);
  assert.deepEqual(resultado.afetadas[0].motivos.map(m => m.motivo), [
    'Anexo da versão selecionada indisponível', 'Conferir versão do kit', 'Pendência do órgão', 'Em renovação',
  ]);
  assert.deepEqual(avaliar([{ ...ref, versaoId: 'criada-no-kit', pendencias: [] }]).afetadas, []);
});

test('reavalia as datas da versão sem recarregar o kit na virada do dia', () => {
  const item = { ...vence('2026-10-20'), pendencias: ['Emissão em data futura'] };
  assert.deepEqual(avaliar([item]).afetadas, []);
  const resultado = avaliar([item], { hoje: '2026-10-21' });
  assert.equal(resultado.porDocumento.get(documento.id)[0].motivo, 'Documento vencido');
});

test('vários kits do mesmo edital contam uma vez e mantêm os vínculos de cada empresa', () => {
  const outra = { ...documento, id: 'doc2', titularId: 'outra' };
  const antigo = vence('2026-10-11');
  const segundo = { ...antigo, documentoId: outra.id, snapshot: { ...antigo.snapshot, titularId: outra.titularId } };
  const kits = [
    { ...kit, requisitos: [antigo] },
    { ...kit, id: 'k2', titularId: outra.titularId, requisitos: [segundo] },
  ];
  const resultado = avaliar([], { kits, documentos: [documento, outra] });
  assert.equal(resultado.comKit, 1);
  assert.equal(resultado.afetadas.length, 1);
  assert.equal(resultado.porDocumento.get(documento.id)[0].kitId, kit.id);
  assert.equal(resultado.porDocumento.get(outra.id)[0].kitId, 'k2');
});

test('integra os retornos dos handlers de prévia sem exigir rede ou alterar o acervo', async t => {
  const anterior = globalThis.location;
  t.after(() => { if (anterior === undefined) delete globalThis.location; else globalThis.location = anterior; });
  globalThis.location = { search: '?cenario=licitacoes-workspace' };
  const { listarLicitacoesDemo } = await import('../src/review/licitacoes-agenda.mjs');
  const { respostaKitsLicitacoes } = await import('../src/review/licitacoes-kits.mjs');
  const { respostaDocumentos } = await import('../src/review/documentos.mjs');
  const sessao = { master: true }, licitacoes = listarLicitacoesDemo(sessao);
  const { itens: kits } = await (await respostaKitsLicitacoes({ action: 'listarKitsLicitacoes' }, sessao, [], licitacoes)).json();
  const { itens: documentos } = await (await respostaDocumentos({ action: 'listarDocumentos' }, sessao, [])).json();
  const antes = structuredClone({ licitacoes, kits, documentos });
  const resultado = impactoDocumentosLicitacoes({ licitacoes, kits, documentos, hoje });
  const edital = resultado.afetadas.find(l => l.id === 'demo-trabalho-1');
  assert.ok(edital.motivos.some(m => m.nome === 'Atestado de capacidade técnica' && m.motivo === 'Documento não vinculado' && !m.documentoId));
  assert.ok(resultado.semKit.some(l => l.id === 'demo-trabalho-4'));
  assert.deepEqual({ licitacoes, kits, documentos }, antes);
});
