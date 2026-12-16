import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepararProcesso, projetarInterno, projetarConvidado, podeLer,
  etapaTemAtividade, planejarEtapa, agendaProcessos, permiteAcaoConsultoria,
} from '../supabase/functions/_shared/processos.mjs';
import { pessoasPublicas } from '../supabase/functions/_shared/consultoria-acesso.mjs';

const gestao = { sub: 'gestao', rhId: 'rh-1' };
const participante = { sub: 'participante', rhId: 'rh-2' };
const diretorio = [
  { id: 'rh-1', nome: 'Pessoa A', area: 'Setor A', cargo: 'Função A' },
  { id: 'rh-2', nome: 'Pessoa B', area: 'Setor B', cargo: 'Função B' },
];
const convite = { id: 'link', nome: 'Consultor exemplo', nivel: 'colaborador', consultorId: 'consultor' };
const publica = '578e8586-f439-45a0-832b-e6416fbc0b11';
const autor = { nome: 'Consultor exemplo', por: 'convite:link', origem: 'consultor', consultorId: 'consultor' };
const avaliar = { ...autor, id: 'registro', rhId: 'rh-2', notas: { prazos: 0 }, pesos: { prazos: 100 },
  feedback: 'Retorno compartilhado', evidencia: 'Evidência', etapaId: 'etapa' };
const ferramenta = {
  ...autor, id: 'instrumento', rhId: 'rh-2', titulo: 'Simulação', etapaId: 'etapa',
  respondidoPor: { por: 'sigiloso' },
  historico: [{ nota: 0, resposta: 'Resposta anterior', pausasAteAqui: 1, devolvidoPor: { por: 'sigiloso' } }],
  pausas: [{ inicio: '2026-01-02', fim: '2026-01-05', motivo: 'sigiloso', autor: 'sigiloso' }],
};
const erro = e => e.status === 422;
function ficha(tipo = 'consultoria') {
  const registro = prepararProcesso({
    id: 'teste', tipo, titulo: 'Estudo', objetivo: 'Exemplo', empresa: 'Fictícia', analise: 'Análise interna',
    situacao: 'execucao', prioridade: 'normal', setor: 'empresa', prazo: '2026-09-30',
    responsavelRhId: 'rh-1', envolvidos: diretorio.map(p => ({ rhId: p.id })),
    etapas: [{ id: 'etapa', titulo: 'Encontro', responsavelRhId: 'rh-1', prazo: '2026-09-20',
      situacao: 'pendente', dependeDe: [] }],
  }, null, gestao, diretorio);
  return {
    ...registro, versao: 'v1', anexos: [{ id: 'arquivo', chave: 'sigiloso', compartilhado: false }],
    consultores: [{ id: 'consultor', nome: 'Consultor exemplo' }, { id: 'outro', nome: 'Outro' }],
  };
}
function completa() {
  const r = ficha();
  const d = {
    aliases: [{ rhId: 'rh-2', id: publica }], compartilhados: ['rh-2'],
    alteracoes: [{ antes: 'sigiloso' }], financeiro: { evidencia: 'sigiloso' },
    servicos: [{ comentario: 'sigiloso' }], pastas: [{ url: 'sigiloso' }],
    avaliacoes: [
      avaliar,
      { ...avaliar, id: 'de-outro', por: 'convite:outra', consultorId: 'outro' },
      { ...avaliar, id: 'gestao', origem: 'gestor', consultorId: null, feedback: 'sigiloso' },
      { ...avaliar, id: 'fora', rhId: 'rh-1', feedback: 'sigiloso' },
    ],
    ferramentas: [ferramenta, { ...ferramenta, id: 'de-outro', consultorId: 'outro', por: 'convite:outra' },
      { ...ferramenta, id: 'fora', rhId: 'rh-1', titulo: 'sigiloso' }],
    pdis: [{ id: 'plano', rhId: 'rh-2', acao: 'Planejar', por: 'sigiloso' },
      { id: 'plano-privado', rhId: 'rh-1', acao: 'sigiloso' }],
  };
  return {
    ...r, desenvolvimento: d, convites: [convite],
    historico: [{ acao: 'Atualizou a consultoria', por: 'sigiloso' }, { acao: 'Criou o processo' }],
    etapas: [{ ...r.etapas[0], participantesRhIds: ['rh-2'], arquivoIds: ['arquivo'],
      avaliacoes: [{ comentario: 'Retorno da etapa', pontuacao: 9, nome: 'Equipe', em: '2026-04-08' }] }],
  };
}
const editar = (r, ajuste = {}) =>
  prepararProcesso({ ...r, versaoAnterior: r.versao, ...ajuste }, r, gestao, diretorio);

test('detalhe da gestão, listagem e agenda têm escopos distintos inclusive em legado', () => {
  const r = completa(), copia = structuredClone(r);
  const item = projetarInterno(r, gestao);
  assert.deepEqual(item.permissoesDesenvolvimento, {
    gerir: true, avaliar: true, responder: true, meuRhId: 'rh-1',
    usoPercentual: Math.round(JSON.stringify(r).length / 600) / 10,
  });
  assert.equal(item.desenvolvimento.avaliacoes.length, 4);
  assert.equal(item.desenvolvimento.financeiro.evidencia, 'sigiloso');
  assert.equal(item.desenvolvimento.aliases, undefined);
  assert.equal(item.desenvolvimento.alteracoes, undefined);
  for (const s of [gestao, participante]) {
    const resumo = projetarInterno(r, s, { listagem: true });
    assert.equal(resumo.desenvolvimento, undefined);
    assert.equal(resumo.permissoesDesenvolvimento, undefined);
    assert.doesNotMatch(JSON.stringify(resumo), /sigiloso|fotoDataUrl/);
  }
  assert.doesNotMatch(JSON.stringify(agendaProcessos([r], '2026-09')), /sigiloso|rh-|Análise interna/);
  assert.deepEqual(projetarInterno(ficha(), gestao).desenvolvimento.avaliacoes, []);
  assert.deepEqual(r, copia);
});

test('participante vê somente o próprio desenvolvimento sem comentários privados da gestão, motivos e outras pessoas', () => {
  const r = projetarInterno(completa(), participante);
  assert.deepEqual(r.permissoesDesenvolvimento, { gerir: false, avaliar: false, responder: true, meuRhId: 'rh-2' });
  const d = r.desenvolvimento;
  assert.deepEqual(d.avaliacoes.map(a => a.id), ['registro', 'de-outro', 'gestao']);
  assert.deepEqual(d.ferramentas.map(f => f.id), ['instrumento', 'de-outro']);
  assert.deepEqual(d.pdis.map(p => p.id), ['plano']);
  assert.equal(d.avaliacoes[2].feedback, undefined);
  assert.equal(d.avaliacoes[0].notas.prazos, 0);
  assert.doesNotMatch(JSON.stringify(d), /sigiloso|rh-1|financeiro|convite:|pastas|servicos|aliases/);
  assert.deepEqual(r.historico, [{ acao: 'Criou o processo' }]);
});

test('portal recebe apenas aliases atuais, instrumentos próprios e resultados explícitos da etapa', () => {
  for (const nivel of ['colaborador', 'administrador']) {
    const item = projetarConvidado(completa(), { ...convite, nivel });
    assert.deepEqual(item.permissoesDesenvolvimento, { gerir: false, avaliar: true, responder: false, meuRhId: '' });
    assert.deepEqual(item.envolvidos, [{ rhId: publica, nome: 'Pessoa B', area: 'Setor B', cargo: 'Função B' }]);
    const d = item.desenvolvimento;
    assert.deepEqual(d.avaliacoes.map(a => a.rhId), [publica]);
    assert.equal(d.avaliacoes[0].feedback, 'Retorno compartilhado');
    assert.deepEqual(d.ferramentas.map(f => f.rhId), [publica]);
    assert.deepEqual(d.ferramentas[0].historico, [{ nota: 0, resposta: 'Resposta anterior', pausasAteAqui: 1 }]);
    assert.deepEqual(d.ferramentas[0].pausas, [{ inicio: '2026-01-02', fim: '2026-01-05' }]);
    assert.equal(item.etapas[0].avaliacoes[0].comentario, 'Retorno da etapa');
    assert.doesNotMatch(JSON.stringify(item), /rh-|sigiloso|de-outro|convite:|Análise interna|participantesRhIds|arquivoIds/);
  }
});

test('leitor, RH, convite genérico ou antigo e consultor ausente continuam apenas no acesso legado', () => {
  for (const c of [
    { ...convite, nivel: 'leitura' }, { ...convite, paiId: 'admin' }, { ...convite, rhId: 'rh-2' }, { ...convite, nivel: undefined },
    { ...convite, criadoPor: 'convite:admin' }, { ...convite, consultorId: null }, { ...convite, consultorId: 'ausente' },
  ]) {
    const portal = projetarConvidado(completa(), c);
    assert.equal(portal.envolvidos, undefined);
    assert.equal(portal.permissoesDesenvolvimento, undefined);
    assert.equal(portal.desenvolvimento, undefined);
    assert.equal(permiteAcaoConsultoria(c, 'perfisConsultoria'), false);
    if (c.consultorId !== 'ausente') assert.equal(permiteAcaoConsultoria(c, 'desenvolvimento'), false);
  }
  assert.equal(projetarConvidado(ficha(), convite).desenvolvimento, undefined);
});

test('aliases ausentes, ambíguos ou que coincidem com fichas reais não autorizam projeção', () => {
  const r = completa(), d = r.desenvolvimento;
  for (const aliases of [[], [...d.aliases, ...d.aliases], [{ rhId: 'rh-2', id: 'rh-1' }]]) {
    assert.equal(pessoasPublicas({ ...r, desenvolvimento: { ...d, aliases } }).size, 0);
  }
  assert.equal(pessoasPublicas({ ...r, envolvidos: [] }).size, 0);
});

test('edição comum preserva desenvolvimento, ignora dossiê injetado e encerra compartilhamento de quem sai', () => {
  const r = completa(), salvo = editar(r, { desenvolvimento: { avaliacoes: [] } });
  assert.deepEqual(salvo.desenvolvimento, r.desenvolvimento);
  const etapa = { ...r.etapas[0], participantesRhIds: [] };
  const sem = editar(r, { envolvidos: [r.envolvidos[0]], etapas: [etapa] });
  const voltou = editar(sem, { envolvidos: r.envolvidos });
  assert.deepEqual(voltou.desenvolvimento.compartilhados, []);
  assert.deepEqual(voltou.desenvolvimento.aliases, []);
  const ajuste = voltou.desenvolvimento.alteracoes.at(-1);
  assert.deepEqual(ajuste.antes.compartilhados, ['rh-2']);
  assert.equal(ajuste.por, gestao.sub);
  assert.equal(voltou.desenvolvimento.alteracoes.length, r.desenvolvimento.alteracoes.length + 1);
  assert.deepEqual(voltou.desenvolvimento.avaliacoes, r.desenvolvimento.avaliacoes);
  assert.equal(projetarConvidado(voltou, convite).envolvidos, undefined);
  assert.equal(editar(ficha(), { desenvolvimento: r.desenvolvimento }).desenvolvimento, undefined);
});

test('etapa aceita somente envolvidos e anexos da ficha sem duplicatas, mantém campos omitidos em clientes anteriores', () => {
  const r = ficha(), etapa = r.etapas[0];
  const vinculos = { participantesRhIds: ['rh-1', 'rh-2'], arquivoIds: ['arquivo'] };
  const novo = editar(r, { etapas: [{ ...etapa, ...vinculos }] });
  const antigo = editar(novo, { etapas: [etapa] });
  const portal = planejarEtapa(antigo, { ...etapa, etapaId: etapa.id, participantesRhIds: [], arquivoIds: [] },
    { externo: true, nivel: 'colaborador' });
  for (const item of [novo, antigo, portal]) {
    for (const [k, v] of Object.entries(vinculos)) assert.deepEqual(item.etapas[0][k], v);
  }
  for (const [k, ids] of Object.entries(vinculos)) {
    for (const invalido of [null, false, 'id', {}, [ids[0], ids[0]], ['desconhecido'], [[]]]) {
      assert.throws(() => editar(r, { etapas: [{ ...etapa, [k]: invalido }] }), erro);
    }
  }
  const demanda = editar(ficha('demanda'), { etapas: [{ ...etapa, ...vinculos }] });
  assert.equal(demanda.etapas[0].participantesRhIds, undefined);
  assert.equal(demanda.etapas[0].arquivoIds, undefined);
  assert.equal(projetarInterno(demanda, gestao).desenvolvimento, undefined);
});

test('vínculos a arquivos, pastas, ferramentas e avaliações protegem etapas pendentes de exclusão', () => {
  const r = ficha();
  assert.equal(etapaTemAtividade(r, r.etapas[0]), false);
  for (const parte of [
    { etapas: [{ ...r.etapas[0], arquivoIds: ['arquivo'] }] },
    { desenvolvimento: { pastas: [{ tipo: 'etapa', refId: 'etapa' }] } },
    { desenvolvimento: { ferramentas: [ferramenta] } },
    { desenvolvimento: { avaliacoes: [avaliar] } },
  ]) {
    const item = { ...r, ...parte };
    assert.equal(etapaTemAtividade(item, item.etapas[0]), true);
    assert.throws(() => editar(item, { etapas: [] }), erro);
  }
});

test('convite de RH não é sessão interna e campos privados não escapam em objetos legados do portal', () => {
  const r = completa(), externo = { externo: true, rhId: 'rh-2', sub: 'convite:link', master: true };
  assert.equal(podeLer(r, externo), false);
  assert.throws(() => projetarInterno(r, externo), e => e.status === 403);
  const privado = { rhId: 'rh-2', fotoDataUrl: 'sigiloso', desenvolvimento: r.desenvolvimento };
  r.consultores[0] = { ...r.consultores[0], ...privado };
  r.anexos = [{ ...r.anexos[0], ...privado, compartilhado: true, nome: 'Exemplo.pdf' }];
  r.registros = [{ ...privado, id: 'acao', compartilhado: true, texto: 'Ação', implantacoes: [
    { ...privado, como: 'No setor' },
  ] }];
  const p = projetarConvidado(r, { ...convite, nivel: 'administrador' });
  assert.equal(p.registros[0].implantacoes[0].como, 'No setor');
  assert.equal(p.anexos[0].nome, 'Exemplo.pdf');
  assert.doesNotMatch(JSON.stringify(p), /rh-|sigiloso|fotoDataUrl/);
});
