import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarDesenvolvimento, CRITERIOS, CRITERIOS_SERVICO, PESOS_PADRAO,
} from '../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { podeGerir } from '../supabase/functions/_shared/processos.mjs';
import { ErroReuniao } from '../supabase/functions/_shared/reunioes.mjs';

const gestor = { sub: 'direcao-ficticia', nome: 'Direção de teste', master: true };
const membro = { sub: 'participante', nome: 'Pessoa fictícia', rhId: 'rh-1' };
const consultor = { sub: 'convite:1', nome: 'Consultoria de teste', externo: true, nivel: 'colaborador', consultorId: 'c1' };
const outro = { ...consultor, sub: 'convite:2', nivel: 'administrador', consultorId: 'c2' };
const em = '2026-12-03T12:00:00.000Z';
const hora = n => new Date(Date.parse(em) + n * 3600000).toISOString();
const pesos = { ...PESOS_PADRAO, aplicacao: 12.5, comprometimento: 27.5 };
const avaliacao = { rhId: 'rh-1', etapaId: 'et1', notas: { qualidade: 0 }, evidencia: 'Exercício revisto' };
const ferramenta = {
  rhId: 'rh-1', etapaId: 'et1', titulo: 'Atividade', descricao: 'Responder ao exercício',
  prazo: 1, prazoRetorno: 2, unidade: 'dias', link: 'https://example.invalid/tarefa',
};
const plano = { rhId: 'rh-1', meta: 'Meta de teste', acao: 'Executar', responsavel: 'Mentor', prazo: '2027-01-31', situacao: 'planejado' };
const servico = { consultorId: 'c2', notas: { escopo: 0, resultados: 75.55 }, comentario: 'Escopo a rever' };
const financeiro = { investimento: 2000, beneficio: 5000, evidencia: 'Memória de cálculo de exemplo' };
const pasta = { tipo: 'consultoria', refId: '', url: 'https://drive.google.com/drive/folders/Exemplo_ficticio-1?usp=sharing' };

function base() {
  return {
    tipo: 'consultoria', id: 'consultoria-1', versao: 'v1', situacao: 'execucao', responsavelRhId: 'rh-2',
    envolvidos: [{ rhId: 'rh-1', nome: 'Pessoa' }, { rhId: 'rh-2', nome: 'Pessoa' }],
    consultores: [{ id: 'c1' }, { id: 'c2' }],
    etapas: [{ id: 'et1' }], historico: [{ acao: 'Criou ficha' }],
  };
}

function aplicar(r, operacao, dados, s = gestor, agora = em) {
  return aplicarDesenvolvimento(r, { operacao, dados }, s, agora, podeGerir(r, s));
}

function falha(fn, status = 422) {
  assert.throws(fn, e => e instanceof ErroReuniao && e.status === status);
}

const liberar = (r = base(), compartilhados = ['rh-1'], novosPesos = PESOS_PADRAO) =>
  aplicar(r, 'configurar', { compartilhados, pesos: novosPesos });
const abrir = (r = base()) => aplicar(r, 'ferramenta', ferramenta);
const alvo = r => ({ ferramentaId: r.desenvolvimento.ferramentas[0].id });
const avancar = (r, op, dados = {}, s = gestor, h = 0) => aplicar(r, op, { ...alvo(r), ...dados }, s, hora(h));
const iniciar = (r = abrir()) => avancar(r, 'iniciar', {}, membro, 1);
const responder = (r = iniciar()) => avancar(r, 'responder', { resposta: 'Minha resposta', evidencia: 'Exemplo' }, membro, 2);
const devolver = (r = responder(), correcao = false, s = gestor) =>
  avancar(r, 'devolver', { devolutiva: 'Revisão do exercício', correcao, nota: 0 }, s, 3);

test('ação da consultoria é isolada por processo, versão e sessão, sem confiar no papel recebido no corpo', () => {
  const r = base();
  const b = { operacao: 'financeiro', dados: financeiro, gerir: true, master: true, podeGerir: true };
  falha(() => aplicarDesenvolvimento(r, b, null, em, true), 403);
  falha(() => aplicarDesenvolvimento(r, b, membro, em), 403);
  falha(() => aplicarDesenvolvimento(r, b, outro, em, true), 403);
  falha(() => aplicarDesenvolvimento(r, { ...b, id: 'outra' }, gestor, em, true), 403);
  falha(() => aplicarDesenvolvimento(r, { ...b, versao: 'antiga' }, gestor, em, true), 409);
  falha(() => aplicar({ ...r, tipo: 'demanda' }, 'financeiro', financeiro), 403);
  falha(() => aplicar({ ...r, situacao: 'cancelada' }, 'avaliacao', avaliacao), 403);
  falha(() => aplicar({ ...r, situacao: 'concluida' }, 'ferramenta', ferramenta));
  falha(() => aplicar(r, 'avaliacao', []));
  falha(() => aplicar(r, 'apagar', {}));
  assert.equal(r.desenvolvimento, undefined);
});

test('pesos exigem as sete dimensões, soma exata e autor da sessão. Sem alterações não duplica o histórico', () => {
  const r = base();
  assert.equal(Object.keys(CRITERIOS).length, 7);
  assert.equal(Object.keys(CRITERIOS_SERVICO).length, 10);
  assert.equal(Object.values(PESOS_PADRAO).reduce((s, n) => s + n, 0), 100);
  for (const v of [null, {}, { ...pesos, extra: 0 }, { ...pesos, qualidade: 21 },
    { ...pesos, qualidade: '20' }, { ...pesos, qualidade: -1 }, { ...pesos, qualidade: null }]) {
    falha(() => liberar(r, [], v));
  }
  for (const ids of [['rh-2', 'rh-2'], ['rh-3'], 'rh-2', null]) falha(() => liberar(r, ids));
  const inicial = liberar();
  const novo = liberar(inicial, ['rh-1'], pesos);
  const d = novo.desenvolvimento;
  assert.deepEqual(d.pesos, pesos);
  assert.deepEqual(d.alteracoes.at(-1).antes.pesos, PESOS_PADRAO);
  assert.equal(d.alteracoes.at(-1).autor, gestor.nome);
  assert.equal(d.alteracoes.at(-1).em, em);
  assert.equal(d.aliases[0].id, inicial.desenvolvimento.aliases[0].id);
  assert.equal(liberar(novo, ['rh-1'], pesos), novo);
});

test('portal só avalia por identificador público atual de um envolvido autorizado', () => {
  const r = liberar();
  const alias = r.desenvolvimento.aliases[0].id;
  const dados = { ...avaliacao, rhId: alias, origem: 'gestor', consultorId: 'c2', por: 'outra-pessoa' };
  assert.notEqual(alias, 'rh-1');
  falha(() => aplicar(r, 'avaliacao', avaliacao, consultor), 403);
  falha(() => aplicar(liberar(), 'avaliacao', dados, consultor), 403);
  const avaliado = aplicar(r, 'avaliacao', dados, consultor);
  const a = avaliado.desenvolvimento.avaliacoes[0];
  assert.equal(a.rhId, 'rh-1');
  assert.equal(a.origem, 'consultor');
  assert.equal(a.consultorId, consultor.consultorId);
  assert.equal(a.por, consultor.sub);
  const semAcesso = liberar(avaliado, []);
  assert.deepEqual(semAcesso.desenvolvimento.aliases, []);
  falha(() => aplicar(semAcesso, 'avaliacao', dados, consultor), 403);
  const novaLiberacao = liberar(semAcesso);
  assert.notEqual(novaLiberacao.desenvolvimento.aliases[0].id, alias);
  falha(() => aplicar(novaLiberacao, 'avaliacao', dados, consultor), 403);
  assert.deepEqual(novaLiberacao.desenvolvimento.avaliacoes, [a]);
});

test('perfis externos, participante e terceiros não herdam os controles da gestão', () => {
  const r = liberar();
  const rhId = r.desenvolvimento.aliases[0].id;
  for (const s of [membro, consultor, outro]) {
    for (const [op, dados] of Object.entries({ configurar: { pesos, compartilhados: [] }, pasta, financeiro, servico, pdi: plano })) {
      falha(() => aplicar(r, op, dados, s), 403);
    }
  }
  for (const s of [membro, { ...membro, rhId: 'fora' }, { ...consultor, nivel: 'leitura' },
    { ...consultor, nivel: 'outro' }, { ...consultor, rhId: 'rh-1' }, { ...consultor, consultorId: null },
    { ...consultor, consultorId: 'fora' }, { ...consultor, paiId: 'delegado' }]) {
    falha(() => aplicar(r, 'avaliacao', { ...avaliacao, rhId }, s), 403);
    falha(() => aplicar(r, 'ferramenta', { ...ferramenta, rhId }, s), 403);
  }
});

test('avaliação registra zero, distingue ausências, congela pesos e fixa o dia em Brasília', () => {
  const r = base();
  const original = structuredClone(r);
  const data = '2026-12-04T02:15:00Z';
  const novo = aplicar(r, 'avaliacao', { ...avaliacao, pesos, autor: 'Forjado', id: 'x', em: '2000', pontos: 100 }, gestor, data);
  const a = novo.desenvolvimento.avaliacoes[0];
  assert.equal(a.data, '2026-12-03');
  assert.equal(a.em, data);
  assert.equal(a.autor, gestor.nome);
  assert.equal(a.origem, 'gestor');
  assert.equal(a.nota, undefined);
  assert.equal(a.pontos, undefined);
  assert.equal(a.notas.qualidade, 0);
  assert.equal(a.notas.aplicacao, null);
  assert.equal(a.fortes, '');
  assert.notEqual(a.id, 'x');
  const reponderado = liberar(novo, [], pesos);
  const atual = aplicar(reponderado, 'avaliacao', { ...avaliacao, notas: { evolucao: 95.55 } });
  assert.deepEqual(atual.desenvolvimento.avaliacoes.map(x => x.pesos), [PESOS_PADRAO, pesos]);
  assert.deepEqual(r, original);
  assert.equal(atual.historico, r.historico);
  assert.equal(atual.versao, r.versao);
});

test('avaliação exige nota e evidência, confere data, critério, participante e etapa', () => {
  for (const v of [{ rhId: 'outro' }, { etapaId: 'outra' }, { evidencia: '  ' }, { evidencia: 'a'.repeat(2001) },
    { data: '2026-02-29' }, { data: '2026-12-04' }, { notas: { qualidade: null } }, { notas: {} },
    { notas: { escopo: 100 } }, { notas: { qualidade: 0, extra: 1 } },
    { notas: JSON.parse('{"qualidade":80,"__proto__":100}') }]) {
    falha(() => aplicar(base(), 'avaliacao', { ...avaliacao, ...v }));
  }
  for (const qualidade of [NaN, -1, 101, 99.999, Infinity, '100', false]) {
    falha(() => aplicar(base(), 'avaliacao', { ...avaliacao, notas: { qualidade } }));
  }
});

test('PDI cria revisões sem perder o original, impõe vínculo e exige evidência na conclusão', () => {
  const r = aplicar(base(), 'pdi', plano);
  const p = r.desenvolvimento.pdis[0];
  assert.equal(p.id, p.pdiId);
  const edicao = { ...plano, pdiId: p.pdiId, situacao: 'concluido', evidencia: 'Entrega realizada' };
  for (const v of [{ rhId: 'rh-2' }, { pdiId: 'outro' }, { evidencia: '' }, { responsavel: '' },
    { meta: '' }, { prazo: '2027-02-31' }, { situacao: 'indefinido' }]) {
    falha(() => aplicar(r, 'pdi', { ...edicao, ...v }));
  }
  const revisao = aplicar(r, 'pdi', edicao);
  const atual = revisao.desenvolvimento.pdis.at(-1);
  assert.equal(atual.pdiId, p.pdiId);
  assert.notEqual(atual.id, p.id);
  assert.equal(atual.situacao, 'concluido');
  assert.equal(revisao.desenvolvimento.pdis[0].situacao, 'planejado');
});

test('qualidade do serviço é distinta das notas individuais e fica no consultor selecionado ou serviço geral', () => {
  const r = aplicar(base(), 'servico', servico);
  const geral = aplicar(r, 'servico', { ...servico, consultorId: '' });
  assert.deepEqual(geral.desenvolvimento.servicos.map(a => a.consultorId), ['c2', '']);
  assert.equal(r.desenvolvimento.servicos[0].notas.escopo, 0);
  assert.equal(r.desenvolvimento.servicos[0].notas.pontualidade, null);
  assert.deepEqual(geral.desenvolvimento.avaliacoes, []);
  for (const v of [{ consultorId: 'outro' }, { comentario: '' }, { notas: {} }, { notas: { participacao: 50 } }]) {
    falha(() => aplicar(r, 'servico', { ...servico, ...v }));
  }
});

test('benefício inclusive zero requer evidência, enquanto custo e benefício desconhecidos podem ficar sem valor', () => {
  for (const v of [{ investimento: -1 }, { beneficio: 0, evidencia: '' }, { beneficio: 2.222 },
    { investimento: '100' }, { investimento: 1000000000 }, { evidencia: ' ' }]) {
    falha(() => aplicar(base(), 'financeiro', { ...financeiro, ...v }));
  }
  const r = aplicar(base(), 'financeiro', { ...financeiro, roi: 999 });
  assert.equal(r.desenvolvimento.financeiro.roi, undefined);
  assert.equal(aplicar(r, 'financeiro', financeiro), r);
  const novo = aplicar(r, 'financeiro', { investimento: null, beneficio: null, evidencia: '' });
  assert.equal(novo.desenvolvimento.financeiro.beneficio, null);
  assert.equal(novo.desenvolvimento.alteracoes.at(-1).antes.beneficio, 5000);
});

test('pastas exigem Drive HTTPS e vínculo certo. Alterar e remover preserva a referência anterior', () => {
  let r = base();
  for (const [tipo, refId] of [['consultoria',''], ['relatorios',''], ['materiais',''], ['etapa','et1'], ['pessoa','rh-1']]) {
    r = aplicar(r, 'pasta', { ...pasta, tipo, refId });
  }
  assert.equal(r.desenvolvimento.pastas.length, 5);
  assert.equal(aplicar(r, 'pasta', pasta), r);
  for (const url of [null, undefined, ' ', 'http://drive.google.com/drive/folders/abc',
    'https://drive.google.com.example.invalid/drive/folders/abc', 'https://drive.google.com/file/d/abc',
    'https://a@drive.google.com/drive/folders/abc', 'https://drive.google.com/drive/folders/']) {
    falha(() => aplicar(r, 'pasta', { ...pasta, url }));
  }
  for (const v of [{ tipo: 'outro' }, { tipo: 'etapa' }, { tipo: 'pessoa', refId: 'rh-5' }, { refId: 'et1' }]) {
    falha(() => aplicar(r, 'pasta', { ...pasta, ...v }));
  }
  r = aplicar(r, 'pasta', { ...pasta, url: 'https://drive.google.com/drive/u/0/folders/exemplo' });
  assert.equal(r.desenvolvimento.pastas.length, 5);
  assert.equal(r.desenvolvimento.alteracoes.at(-1).antes.url, pasta.url);
  const sem = aplicar(r, 'pasta', { ...pasta, url: '' });
  assert.equal(sem.desenvolvimento.pastas.length, 4);
  assert.equal(sem.desenvolvimento.pastas.some(x => x.tipo === 'consultoria'), false);
});

test('disponibilização usa relógio do servidor e valida instruções, links e prazos de ida e volta', () => {
  const f = aplicar(base(), 'ferramenta', { ...ferramenta, inicioEm: em, disponivelEm: hora(-12), nota: 99 }).desenvolvimento.ferramentas[0];
  assert.equal(f.inicioEm, null);
  assert.equal(f.disponivelEm, em);
  assert.equal(f.nota, null);
  for (const v of [{ titulo: '' }, { descricao: '' }, { rhId: 'rh-3' }, { etapaId: 'et2' },
    { unidade: 'corridos' }, { prazo: '1' }, { prazo: 0 }, { prazo: 366 }, { prazoRetorno: -1 },
    { prazo: 2921, unidade: 'horas' }, { link: 'http://example.invalid' }, { link: 'https://user@example.invalid' }]) {
    falha(() => aplicar(base(), 'ferramenta', { ...ferramenta, ...v }));
  }
});

test('fluxo individual mantém prazos, autoria e ciclo anterior quando há pedido de correção', () => {
  const primeira = responder();
  const corrigir = devolver(primeira, true);
  const f = corrigir.desenvolvimento.ferramentas[0];
  assert.equal(f.disponivelEm, hora(3));
  assert.equal(f.inicioEm, null);
  assert.equal(f.devolutivaEm, null);
  assert.equal(f.resposta, '');
  assert.equal(f.nota, null);
  assert.equal(f.historico.length, 1);
  const h = f.historico[0];
  assert.equal(h.disponivelEm, em);
  assert.equal(h.inicioEm, hora(1));
  assert.equal(h.respostaEm, hora(2));
  assert.equal(h.devolutivaEm, hora(3));
  assert.equal(h.respondidoPor.autor, membro.nome);
  assert.equal(h.devolvidoPor.autor, gestor.nome);
  assert.equal(h.correcao, true);
  assert.equal(h.evidencia, 'Exemplo');
  assert.equal(h.nota, 0);
  assert.equal(h.historico, undefined);
  const reaberta = avancar(corrigir, 'iniciar', {}, membro, 4);
  const revista = avancar(reaberta, 'responder', { resposta: 'Revisada', prazo: 99 }, membro, 5);
  const final = avancar(revista, 'devolver', { devolutiva: 'Aprovada', nota: 99, correcao: false }, gestor, 6);
  assert.equal(final.desenvolvimento.ferramentas[0].prazo, ferramenta.prazo);
  assert.equal(final.desenvolvimento.ferramentas[0].nota, 99);
  assert.equal(final.desenvolvimento.ferramentas[0].historico.length, 1);
  assert.equal(primeira.desenvolvimento.ferramentas[0].devolutivaEm, null);
});

test('pausa adicionada no dia da correção preserva o calendário do ciclo anterior', () => {
  const pausa = { inicio: '2026-12-03', fim: '2026-12-03', motivo: 'Impedimento autorizado' };
  const pendente = devolver(responder(), true);
  const atual = avancar(pendente, 'pausa', pausa, gestor, 4).desenvolvimento.ferramentas[0];
  assert.equal(atual.pausas.length, 1);
  assert.equal(atual.historico[0].pausasAteAqui, 0);
  const anterior = devolver(avancar(responder(), 'pausa', pausa, gestor, 2), true);
  assert.equal(anterior.desenvolvimento.ferramentas[0].historico[0].pausasAteAqui, 1);
});

test('impede duplicidade, salto de fase e alteração de uma entrega encerrada', () => {
  falha(() => responder(abrir()));
  falha(() => iniciar(iniciar()));
  falha(() => responder(responder()));
  falha(() => devolver(iniciar()));
  for (const op of ['devolver', 'iniciar', 'responder', 'pausa']) falha(() => avancar(devolver(), op));
  for (const v of [{ nota: 101 }, { nota: null }, { correcao: 'sim' }, { devolutiva: '' }]) {
    falha(() => avancar(responder(), 'devolver', { devolutiva: 'Exemplo', nota: 90, correcao: false, ...v }));
  }
});

test('consultor não responde pelo participante nem devolve ferramenta alheia, mesmo com ID válido', () => {
  const r = liberar();
  const id = r.desenvolvimento.aliases[0].id;
  const inicio = aplicar(r, 'ferramenta', { ...ferramenta, rhId: id }, consultor);
  falha(() => avancar(inicio, 'iniciar', {}, consultor), 403);
  falha(() => avancar(inicio, 'iniciar', {}, { ...membro, rhId: 'rh-3' }), 403);
  const colega = { ...membro, rhId: 'rh-3', sub: 'colega' };
  const equipe = { ...inicio, envolvidos: [...inicio.envolvidos, { rhId: colega.rhId }] };
  falha(() => avancar(equipe, 'iniciar', {}, colega), 404);
  falha(() => avancar(inicio, 'pausa', {}, membro), 403);
  const respondida = responder(iniciar(inicio));
  falha(() => devolver(respondida, false, membro), 403);
  falha(() => devolver(respondida, false, outro), 404);
  falha(() => devolver(liberar(respondida, []), false, consultor), 404);
  const retorno = devolver(respondida, false, consultor);
  assert.equal(retorno.desenvolvimento.ferramentas[0].devolvidoPor.consultorId, 'c1');
  const porGestor = responder(iniciar(abrir(r)));
  falha(() => devolver(porGestor, false, consultor), 404);
});

test('pausas exigem justificativa e intervalos válidos, sem sobreposição inclusive no dia final', () => {
  const r = responder();
  const pausa = { inicio: '2026-12-04', fim: '2026-12-06', motivo: 'Impedimento autorizado' };
  for (const v of [{ inicio: '2026-12-02' }, { inicio: '2026-12-07' }, { fim: '2026-12-32' }, { motivo: '' }]) {
    falha(() => avancar(r, 'pausa', { ...pausa, ...v }));
  }
  const atual = avancar(r, 'pausa', pausa);
  falha(() => avancar(atual, 'pausa', { ...pausa, inicio: '2026-12-06', fim: '2026-12-07' }));
  const proxima = avancar(atual, 'pausa', { ...pausa, inicio: '2026-12-07', fim: '2026-12-08' });
  assert.equal(proxima.desenvolvimento.ferramentas[0].pausas.length, 2);
  assert.equal(proxima.desenvolvimento.ferramentas[0].pausas[0].autor, gestor.nome);
});

test('limite de tamanho não apaga dados da ficha nem gera um histórico parcial', () => {
  const r = { ...base(), historico: [{ texto: 'x'.repeat(599800) }] };
  const original = structuredClone(r);
  falha(() => aplicar(r, 'avaliacao', avaliacao));
  assert.deepEqual(r, original);
});
