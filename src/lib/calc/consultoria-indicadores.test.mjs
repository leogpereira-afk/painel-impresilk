import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { indicadoresConsultoria, classificar, formatarHoras, avaliacoesComparaveis } from './consultoria-indicadores.js';
import { projetarConvidado, projetarInterno } from '../../../supabase/functions/_shared/processos.mjs';
import { PESOS_PADRAO, CRITERIOS_SERVICO, aplicarDesenvolvimento } from '../../../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { prazoUtil, horasUteis, diaBrasilia } from '../../../supabase/functions/_shared/consultoria-tempo.mjs';

const consulta = new Date('2026-12-16T12:00:00Z');
const permissao = { gerir: true, avaliar: true, responder: true, meuRhId: 'a' };
const equipe = [
  { rhId: 'a', nome: 'Exemplo', cargo: 'Cargo A', gestor: 'Gestão A', fotoDataUrl: 'imagem-ficticia' },
  { rhId: 'b', nome: 'Exemplo', cargo: 'Cargo B' },
  { rhId: 'c', nome: 'Terceiro exemplo' },
];
const ficha = (desenvolvimento, outros = {}) => ({
  tipo: 'consultoria', id: 'demonstracao', envolvidos: equipe, permissoesDesenvolvimento: permissao,
  situacao: 'execucao', etapas: [], registros: [], desenvolvimento, ...outros,
});
const medir = (dados, outros) => indicadoresConsultoria(ficha(dados, outros), consulta);
const todas = (valor, chaves = PESOS_PADRAO) => Object.fromEntries(Object.keys(chaves).map(k => [k, valor]));
function avaliar(rhId, data, valor, pesos = PESOS_PADRAO) {
  return {
    rhId, data, em: data + 'T15:00:00Z', pesos, evidencia: 'Registro do exercício',
    notas: typeof valor === 'number' ? todas(valor) : valor,
  };
}
const ferramenta = (id, mais) => ({
  id, rhId: 'a', titulo: 'Exercício ' + id, disponivelEm: '2026-12-11T19:00:00Z',
  prazo: 2, prazoRetorno: 1, unidade: 'horas', pausas: [], historico: [], ...mais,
});

test('ficha antiga e sem avaliações mantém ausências, fotos e zero de contagens', () => {
  const { pessoas, resumo, mensal, servico, retorno } = medir();
  assert.equal(pessoas.length, 3);
  assert.equal(pessoas[0].fotoDataUrl, 'imagem-ficticia');
  assert.equal(pessoas[0].gestor, 'Gestão A');
  assert.equal(pessoas[0].cobertura, 0);
  assert.equal(pessoas[0].classificacao, 'Sem avaliação');
  assert.equal(resumo.avaliados, 0);
  for (const k of ['media', 'mediaParcial', 'evolucao', 'comprometimento', 'mediaResposta', 'mediaRetorno', 'qualidade'])
    assert.equal(resumo[k], null, k);
  assert.equal(servico.nota, null);
  assert.equal(retorno.roi, null);
  assert.deepEqual(mensal, []);
});

test('uma nota zero é medida e os limites da classificação são inclusivos', () => {
  const notas = [undefined, null, NaN, -1, 101, 0, 49.9, 50, 70, 80, 90, 100];
  assert.deepEqual(notas.map(classificar), [
    'Sem avaliação', 'Sem avaliação', 'Sem avaliação', 'Sem avaliação', 'Sem avaliação',
    'Necessita de plano de ação', 'Necessita de plano de ação', 'Precisa de acompanhamento',
    'Em desenvolvimento', 'Alto desempenho', 'Excelência', 'Excelência',
  ]);
  const i = medir({ avaliacoes: [avaliar('a', '2026-12-01', 0)] });
  assert.equal(i.resumo.completos, 1);
  assert.equal(i.resumo.media, 0);
  assert.equal(i.pessoas[0].comprometimento, 0);
  assert.equal(i.pessoas[0].evolucao, null);
});

test('cobertura ponderada, parcial isolada e pesos do registro, sem zerar dados vazios', () => {
  const pesos = { ...PESOS_PADRAO, qualidade: 60, comprometimento: 0, aplicacao: 0 };
  const i = medir({ pesos, avaliacoes: [
    avaliar('a', '2026-12-01', { ...todas(60), comprometimento: 100 }),
    avaliar('b', '2026-12-01', { comprometimento: 0, aplicacao: null, qualidade: 100 }),
    avaliar('c', '2026-12-01', { qualidade: '20', aplicacao: -1, comprometimento: null }),
  ] });
  assert.deepEqual(i.pessoas.map(p => [p.nota, p.cobertura]), [[68, 100], [50, 40], [null, 0]]);
  assert.equal(i.resumo.avaliados, 2);
  assert.equal(i.resumo.completos, 1);
  assert.equal(i.resumo.media, 68);
  assert.equal(i.resumo.mediaParcial, 50);
  assert.equal(i.resumo.comprometimento, 50);
  assert.equal(i.resumo.comprometimentoAvaliados, 2);
});

test('um peso zero não exige uma resposta e uma resposta de peso zero não vira nota', () => {
  const pesos = { ...todas(0), aplicacao: 100 };
  const i = medir({ avaliacoes: [
    avaliar('a', '2026-12-02', { aplicacao: 85 }, pesos),
    avaliar('b', '2026-12-02', { evolucao: 99 }, pesos),
  ] });
  assert.deepEqual(i.pessoas.map(p => [p.nota, p.cobertura]), [[85, 100], [null, 0], [null, 0]]);
});

test('não simula evolução entre pesos diferentes, avaliações únicas ou parciais', () => {
  const pesos = { ...PESOS_PADRAO, aplicacao: 25, qualidade: 15 };
  const i = medir({ avaliacoes: [
    avaliar('a', '2026-10-01', 20), avaliar('a', '2026-12-16', 90, pesos),
    avaliar('b', '2026-10-01', 40), avaliar('b', '2026-12-10', { qualidade: 90 }),
    avaliar('c', '2026-12-11', 66),
  ] });
  assert.equal(i.resumo.comparaveis, 0);
  assert.equal(i.resumo.evolucao, null);
  assert.deepEqual(i.pessoas.map(p => p.evolucao), [null, null, null]);
  assert.ok(i.alertas.every(a => !['destaque', 'queda'].includes(a.tipo)));
});

test('o gráfico e o delta aplicam os mesmos critérios de comparação a meses e dias', () => {
  const pesos = { ...PESOS_PADRAO, aplicacao: 25, qualidade: 15 };
  const [p] = medir({ avaliacoes: [
    avaliar('a', '2026-08-01', 0), avaliar('a', '2026-09-01', 60),
    avaliar('a', '2026-10-08', 80, pesos), avaliar('a', '2026-11-16', { qualidade: 95 }, pesos),
  ] }).pessoas;
  for (const [a, b, c, d] of [p.mensal, p.avaliacoes]) {
    assert.equal(avaliacoesComparaveis(a, b), true);
    assert.equal(avaliacoesComparaveis(b, c), false);
    assert.equal(avaliacoesComparaveis(c, d), false);
    assert.equal(avaliacoesComparaveis(undefined, a), false);
    assert.equal(avaliacoesComparaveis({ ...a, pesos: null }, b), false);
  }
});

test('datas retroativas, homônimos e lacunas usam o último registro do mês por ID', () => {
  const d = { avaliacoes: [
    avaliar('a', '2026-12-04', 70),
    { ...avaliar('a', '2026-12-04', 5), em: '2026-12-04T14:30:00Z' },
    { ...avaliar('a', '2026-10-15', 40), em: '2026-12-07T13:30:00Z' },
    avaliar('b', '2026-10-01', 60), avaliar('b', '2026-12-01', 50),
    avaliar('c', '2026-12-10', { aplicacao: 90 }),
    avaliar('outra-ficha', '2026-11-10', 90),
  ] };
  const antes = structuredClone(d);
  const i = medir(d);
  assert.deepEqual(d, antes);
  assert.deepEqual(i.mensal.map(x => [x.mes, x.nota, x.completos, x.mediaParcial]), [
    ['2026-10', 50, 2, null], ['2026-12', 60, 2, 90],
  ]);
  assert.deepEqual(i.pessoas.map(p => p.evolucao), [30, -10, null]);
  assert.equal(i.resumo.evolucao, 10);
  assert.equal(i.resumo.comparaveis, 2);
  assert.equal(i.resumo.inicialComparavel, 50);
  assert.equal(i.resumo.atualComparavel, 60);
  assert.equal(i.alertas.find(a => a.tipo === 'queda').rhId, 'b');
  assert.equal(i.alertas.find(a => a.tipo === 'destaque').rhId, 'a');
});

test('prazos úteis atravessam fins de semana, preservam frações e vencem exatamente no fechamento', () => {
  const sexta = '2026-12-11T16:00:00-03:00';
  assert.equal(prazoUtil(sexta, 1, 'horas'), '2026-12-11T20:00:00.000Z');
  assert.equal(prazoUtil(sexta, 1.5, 'horas'), '2026-12-14T12:30:00.000Z');
  assert.equal(prazoUtil(sexta, 1, 'dias'), '2026-12-14T19:00:00.000Z');
  assert.equal(prazoUtil('2026-12-12T10:00:00Z', 1, 'dias'), '2026-12-14T20:00:00.000Z');
  assert.equal(prazoUtil('2026-12-14T19:59:59.999Z', 0.01, 'horas'), '2026-12-15T12:00:35.999Z');
  assert.equal(horasUteis('2026-12-11T20:00:00Z', '2026-12-14T12:00:00Z'), 0);
  assert.equal(horasUteis(sexta, '2026-12-14T12:30:00Z'), 1.5);
  assert.deepEqual([null, -1, 0, 0.001, 0.25, 1, 1.5, 12.999].map(formatarHoras),
    ['—', '—', '0h', '<1 min', '15 min', '1h', '1h30', '13h']);
});

test('pausas inclusivas sobrepostas descontam o intervalo uma vez, ignorando dias não úteis', () => {
  const pausas = [
    { inicio: '2026-12-15', fim: '2026-12-17' },
    { inicio: '2026-12-12', fim: '2026-12-15' },
    { inicio: '2026-12-23', fim: '2026-12-23' },
  ];
  const base = '2026-12-11T19:00:00Z';
  const fim = '2026-12-18T13:00:00.000Z';
  assert.equal(prazoUtil(base, 2, 'horas', pausas), fim);
  assert.equal(horasUteis(base, fim, pausas), 2);
  assert.equal(horasUteis('2026-12-14T13:00:00Z', fim, pausas), 1);
  assert.equal(prazoUtil('2026-12-14T13:00:00Z', 1, 'horas', pausas), fim);
  assert.equal(prazoUtil(base, 1, 'horas', pausas), '2026-12-11T20:00:00.000Z');
});

test('vencimentos e tempos são independentes do fuso do dispositivo', () => {
  const caminho = new URL('../../../supabase/functions/_shared/consultoria-tempo.mjs', import.meta.url).href;
  const extrair = TZ => execFileSync(process.execPath, ['--input-type=module', '-e',
    'import { prazoUtil, diaBrasilia } from ' + JSON.stringify(caminho) + ';' +
    'console.log(diaBrasilia("2026-12-17T02:59:59Z"), prazoUtil("2026-12-11T19:00:00Z", 2, "horas"))',
  ], { env: { ...process.env, TZ }, encoding: 'utf8' }).trim();
  assert.equal(extrair('Asia/Tokyo'), '2026-12-16 2026-12-14T13:00:00.000Z');
  assert.equal(extrair('America/Los_Angeles'), extrair('UTC'));
  assert.equal(diaBrasilia('2026-12-17T03:00:00Z'), '2026-12-17');
});

test('datas inválidas, horas ambíguas ou intervalos invertidos não são medições de zero horas', () => {
  const fim = '2026-12-10T13:00:00Z';
  for (const inicio of [undefined, null, '', '2026-02-30T15:00:00Z', '2026-11-02T15:00', '2026-13-01T18:00:00Z']) {
    assert.equal(prazoUtil(inicio, 1, 'horas'), null);
    assert.equal(horasUteis(inicio, fim), null);
  }
  assert.equal(horasUteis('2026-12-10T13:00:00.001Z', fim), null);
  assert.equal(prazoUtil(fim, -1, 'horas'), null);
  assert.equal(prazoUtil(fim, 1, 'semanas'), null);
});

test('tempo útil desde a disponibilização, tempo da devolutiva e atrasos são dimensões distintas', () => {
  const f = [
    ferramenta('a', { inicioEm: '2026-12-14T12:55:00Z', respostaEm: '2026-12-14T13:00:00Z', devolutivaEm: '2026-12-14T13:30:00Z', nota: 0 }),
    ferramenta('b', { respostaEm: '2026-12-14T15:00:00Z' }),
    ferramenta('c'), ferramenta('d', { disponivelEm: '2026-12-16T12:00:00Z' }),
  ];
  const i = medir({ ferramentas: f });
  assert.deepEqual(i.ferramentas.map(x => [x.noPrazo, x.atrasada, x.retornoAtrasado]), [
    [true, false, false], [false, false, true], [null, true, false], [null, false, false],
  ]);
  assert.deepEqual(i.ferramentas.map(x => x.horasResposta), [2, 4, null, null]);
  assert.equal(i.resumo.mediaResposta, 3);
  assert.equal(i.resumo.mediaRetorno, 0.5);
  assert.equal(i.resumo.qualidade, 0);
  assert.equal(i.resumo.qualidadeAvaliadas, 1);
  assert.equal(i.resumo.respondidas, 2);
  assert.equal(i.resumo.pendentes, 2);
  assert.equal(i.pessoas[0].taxaNoPrazo, 50);
  assert.equal(i.resumo.atrasadas, 1);
  assert.equal(i.resumo.retornosAtrasados, 1);
  assert.equal(i.alertas.find(a => a.tipo === 'retorno').ferramentaId, 'b');
  assert.equal(i.alertas.find(a => a.tipo === 'atraso').ferramentaId, 'c');
  const encerrada = medir({ ferramentas: f }, { situacao: 'concluida' });
  assert.equal(i.resumo.encerrado, false);
  assert.equal(encerrada.resumo.encerrado, true);
  assert.deepEqual(encerrada.ferramentas.map(x => x.status), [
    'Concluída', 'Encerrada sem devolutiva', 'Encerrada sem resposta', 'Encerrada sem resposta',
  ]);
  assert.equal(encerrada.resumo.foraPrazo, 1);
  assert.equal(encerrada.resumo.atrasadas, 0);
  assert.deepEqual(encerrada.alertas, []);
});

test('instante exato de vencimento e intervalo fora do expediente não confundem atraso com duração', () => {
  const ferramentas = [ferramenta('a', { prazo: 1 })];
  const prazo = '2026-12-11T20:00:00Z';
  const calcular = (agora, respostaEm) => indicadoresConsultoria(ficha({
    ferramentas: [{ ...ferramentas[0], respostaEm }],
  }), agora).ferramentas[0];
  assert.equal(calcular(prazo).atrasada, false);
  assert.equal(calcular('2026-12-11T20:00:00.001Z').atrasada, true);
  assert.equal(calcular(consulta, prazo).noPrazo, true);
  assert.equal(calcular(consulta, '2026-12-11T20:30:00Z').horasResposta, 1);
  assert.equal(calcular(consulta, '2026-12-11T20:30:00Z').noPrazo, false);
});

test('ciclo de correção preserva resposta anterior sem duplicar ferramentas no painel', () => {
  const s = { sub: 'gestao-exemplo', nome: 'Gestão de teste' };
  let r = ficha();
  function executar(operacao, dados, hora) {
    r = aplicarDesenvolvimento(r, { operacao, dados }, s, '2026-12-15T' + hora + ':00Z', true);
  }
  executar('ferramenta', { rhId: 'a', prazo: 4, prazoRetorno: 1, unidade: 'horas',
    titulo: 'Prática', descricao: 'Registrar evidência' }, '12:00');
  const ferramentaId = r.desenvolvimento.ferramentas[0].id;
  executar('iniciar', { ferramentaId }, '12:30');
  executar('responder', { ferramentaId, resposta: 'Primeira versão', evidencia: 'Ata' }, '13:00');
  executar('devolver', { ferramentaId, devolutiva: 'Refazer', nota: 30, correcao: true }, '13:30');
  const correcao = indicadoresConsultoria(r, '2026-12-15T14:00:00Z');
  assert.equal(correcao.ferramentas[0].emCorrecao, true);
  assert.equal(correcao.ferramentas[0].historico[0].horasResposta, 1);
  assert.equal(correcao.ferramentas[0].historico[0].horasRetorno, 0.5);
  assert.equal(correcao.resumo.respondidas, 0);
  assert.equal(correcao.resumo.pendentes, 1);
  assert.equal(correcao.resumo.qualidade, null);
  assert.equal(correcao.alertas.find(a => a.tipo === 'correcao').ferramentaId, ferramentaId);
  executar('iniciar', { ferramentaId }, '14:30');
  executar('responder', { ferramentaId, resposta: 'Segunda versão' }, '16:30');
  executar('devolver', { ferramentaId, devolutiva: 'Aceita', nota: 91, correcao: false }, '17:00');
  const resolvida = indicadoresConsultoria(r, consulta);
  assert.equal(resolvida.ferramentas[0].emCorrecao, false);
  assert.equal(resolvida.resumo.respondidas, 1);
  assert.equal(resolvida.resumo.mediaResposta, 3);
  assert.equal(resolvida.resumo.qualidade, 91);
  assert.equal(resolvida.ferramentas[0].historico[0].nota, 30);
});

test('PDI usa última revisão, guarda histórico e sinaliza metas vencidas ou sem acompanhamento', () => {
  const base = { rhId: 'a', meta: 'Prática', prazo: '2026-12-10', situacao: 'andamento' };
  const pdis = [
    { ...base, pdiId: '1', id: '2', em: '2026-12-12T15:00:00Z', situacao: 'concluido' },
    { ...base, pdiId: '1', id: '1', em: '2026-11-16T12:00:00Z' },
    { ...base, pdiId: '3', id: '3', em: '2026-12-01T12:00:00Z' },
    { ...base, pdiId: '4', id: '4', em: '2026-11-16T15:00:00Z', prazo: '2027-01-10' },
  ];
  const avaliacoes = [
    { ...avaliar('a', '2026-11-16', 90), feedback: 'Retomar' },
    { ...avaliar('b', '2026-11-17', 50), feedback: 'Próxima ação' },
  ];
  const i = medir({ pdis, avaliacoes });
  assert.equal(i.pessoas[0].pdis.length, 3);
  assert.equal(i.pessoas[0].pdis[0].situacao, 'concluido');
  assert.deepEqual(i.pessoas[0].pdis[0].revisoes.map(p => p.id), ['1', '2']);
  assert.equal(i.alertas.filter(a => a.tipo === 'meta').length, 2);
  assert.deepEqual(i.alertas.filter(a => a.tipo === 'feedback').map(a => a.rhId), ['a', 'c']);
  assert.equal(i.alertas.find(a => a.tipo === 'competencia').rhId, 'b');
});

test('o painel prioriza prazos vencidos antes de devolutivas no prazo ou sugestões', () => {
  const i = medir({
    ferramentas: [
      ferramenta('no-prazo', { respostaEm: '2026-12-16T11:00:00Z' }),
      ferramenta('sem-resposta'), ferramenta('sem-retorno', { respostaEm: '2026-12-11T19:30:00Z' }),
    ],
    pdis: [{ id: '1', rhId: 'a', meta: 'Prática', prazo: '2026-12-15', situacao: 'planejado' }],
  });
  assert.deepEqual(i.alertas.slice(0, 4).map(a => a.tipo), ['atraso', 'retorno', 'meta', 'pendente']);
});

test('avaliação global, consultor, nota da etapa e implantação não contaminam a nota da pessoa', () => {
  const servicos = [
    { consultorId: 'cons', em: '2026-12-12T11:00:00Z', notas: todas(98, CRITERIOS_SERVICO) },
    { consultorId: '', em: '2026-12-10T11:00:00Z', notas: todas(85, CRITERIOS_SERVICO) },
    { consultorId: '', em: '2026-12-09T11:00:00Z', notas: { escopo: 40 } },
  ];
  const i = medir({ servicos }, {
    etapas: [{ id: 'e', titulo: 'Prática', situacao: 'validacao', prazo: '2026-12-01', avaliacoes: [{ pontuacao: 5 }] }],
    registros: [{ tipo: 'acao', implantacao: { situacao: 'implantada' } }, { tipo: 'atualizacao' }],
  });
  assert.equal(i.servico.nota, 85);
  assert.equal(i.servico.porConsultor.cons.nota, 98);
  assert.equal(i.servico.historico[0].cobertura, 10);
  assert.equal(i.etapas.mediaQualidade, 5);
  assert.equal(i.etapas.atrasadas, 0);
  assert.equal(i.etapas.prontas, 1);
  assert.equal(i.etapas.concluidas, 0);
  assert.equal(i.resumo.acoes, 1);
  assert.equal(i.resumo.implantadas, 1);
  assert.equal(i.resumo.media, null);
});

test('retorno sobre o investimento usa benefício demonstrado, com denominador positivo e em centavos', () => {
  const retorno = (investimento, beneficio, evidencia = '') => medir({
    financeiro: { investimento, beneficio, evidencia },
  }).retorno;
  assert.equal(retorno(100, 150).roi, null);
  assert.equal(retorno(100, null, 'Documento').roi, null);
  assert.equal(retorno(0, 0, 'Documento').roi, null);
  assert.equal(retorno(100, 0, 'Documento').roi, -100);
  assert.equal(retorno(100, 135, 'Documento').roi, 35);
  assert.equal(retorno(100, 135, 'Documento').porPessoa, 33.33);
  assert.equal(retorno(0.30, 0.39, 'Documento').roi, 30);
});

test('perfil próprio, convite sem permissão e pessoas fora do recorte não geram notas ou alertas alheios', () => {
  const d = {
    servicos: [{ notas: todas(89, CRITERIOS_SERVICO) }],
    financeiro: { investimento: 500, beneficio: 650, evidencia: 'Evidência interna' },
    avaliacoes: [avaliar('a', '2026-12-01', 40), avaliar('b', '2026-12-02', 80)],
    ferramentas: [ferramenta('somente-a')],
  };
  const proprio = medir(d, { permissoesDesenvolvimento: { responder: true, meuRhId: 'b' } });
  assert.deepEqual(proprio.pessoas.map(p => p.rhId), ['b']);
  assert.equal(proprio.resumo.media, 80);
  assert.equal(proprio.retorno.investimento, null);
  assert.equal(proprio.servico.nota, null);
  assert.deepEqual(proprio.alertas, []);
  assert.deepEqual(proprio.ferramentas, []);
  const leitor = medir(d, { permissoesDesenvolvimento: undefined });
  assert.equal(leitor.resumo.total, 0);
  assert.deepEqual(leitor.ferramentas, []);
  assert.equal(leitor.servico.nota, null);
});

test('peso de um centésimo ausente não se arredonda para cobertura completa', () => {
  const pesos = { ...todas(0), prazos: 99.99, aplicacao: 0.01 };
  const i = medir({ avaliacoes: [
    avaliar('a', '2026-12-01', { prazos: 80 }, pesos),
    avaliar('b', '2026-12-01', { aplicacao: 20 }, pesos),
  ] });
  assert.deepEqual(i.pessoas.map(p => p.cobertura), [99.99, 0.01, 0]);
  assert.equal(i.resumo.parciais, 2);
  assert.equal(i.resumo.media, null);
});

test('devolutivas pendentes dentro e fora do prazo, finalizadas em dia e atrasadas têm contagens independentes', () => {
  const respostaEm = '2026-12-14T13:00:00Z';
  const i = medir({ ferramentas: [
    ferramenta('no-prazo', { respostaEm, devolutivaEm: '2026-12-14T14:00:00Z', nota: 90 }),
    ferramenta('atrasada', { respostaEm, devolutivaEm: '2026-12-14T14:01:00Z', nota: 80 }),
    ferramenta('retorno', { respostaEm }),
    ferramenta('aberta', { respostaEm: '2026-12-16T12:00:00Z' }),
    ferramenta('pendente'),
  ] });
  assert.equal(i.resumo.devolvidas, 2);
  assert.equal(i.resumo.noPrazoRetorno, 1);
  assert.equal(i.resumo.foraPrazoRetorno, 1);
  assert.equal(i.resumo.retornosPendentes, 2);
  assert.equal(i.resumo.retornosAtrasados, 1);
  assert.equal(i.resumo.qualidadeAvaliadas, 2);
  assert.equal(i.alertas.find(a => a.tipo === 'pendente').ferramentaId, 'aberta');
});

test('pausa no dia da correção não reescreve a duração de um ciclo encerrado', () => {
  const pausas = [{ inicio: '2026-12-14', fim: '2026-12-14' }];
  const historico = [{ disponivelEm: '2026-12-11T19:00:00Z', respostaEm: '2026-12-14T13:00:00Z',
    devolutivaEm: '2026-12-14T14:00:00Z', correcao: true, pausasAteAqui: 0 }];
  const i = medir({ ferramentas: [
    ferramenta('ajuste', { historico, pausas, disponivelEm: '2026-12-14T14:00:00Z' }),
  ] });
  const f = i.ferramentas[0];
  assert.equal(f.historico[0].horasResposta, 2);
  assert.equal(f.historico[0].horasRetorno, 1);
  assert.equal(f.prazoEm, '2026-12-15T14:00:00.000Z');
});

test('indicadores do portal herdam só a amostra, as notas e as ferramentas que o servidor liberou', () => {
  const convite = { id: 'convite', nome: 'Consultor de teste', nivel: 'colaborador', consultorId: 'consultor' };
  const origem = { origem: 'consultor', consultorId: 'consultor' };
  const r = ficha({
    compartilhados: ['a'], aliases: [{ rhId: 'a', id: 'alias-a' }],
    avaliacoes: [
      { ...avaliar('a', '2026-12-01', 80), ...origem },
      { ...avaliar('a', '2026-12-03', 50), origem: 'gestor', feedback: 'Comentário privado' },
      { ...avaliar('b', '2026-12-10', 65), ...origem },
      { ...avaliar('a', '2026-12-13', 20), ...origem, consultorId: 'outro' },
    ],
    ferramentas: [
      ferramenta('visivel', { ...origem, pausas: [{ inicio: '2026-12-14', fim: '2026-12-14', motivo: 'Motivo privado' }] }),
      ferramenta('interna', { origem: 'gestor' }),
      ferramenta('terceira', { ...origem, consultorId: 'outro' }),
    ],
    pdis: [{ rhId: 'a', pdiId: 'meu', meta: 'Meta própria' }],
    servicos: [{ notas: todas(85, CRITERIOS_SERVICO) }],
    financeiro: { investimento: 100, beneficio: 200, evidencia: 'Documento privado' },
  }, { anexos: [], consultores: [{ id: 'consultor' }], convites: [convite] });
  const externo = indicadoresConsultoria(projetarConvidado(r, convite), consulta);
  assert.deepEqual(externo.pessoas.map(p => [p.rhId, p.nota]), [['alias-a', 80]]);
  assert.deepEqual(externo.ferramentas.map(f => f.id), ['visivel']);
  assert.equal(externo.ferramentas[0].prazoEm, '2026-12-15T13:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(externo), /privado|Meta própria|fotoDataUrl|Gestão A/);
  assert.equal(externo.servico.nota, null);
  assert.equal(externo.retorno.roi, null);
  assert.equal(externo.mensal[0].nota, 80);
  const interno = indicadoresConsultoria(projetarInterno(r, { rhId: 'a', sub: 'participante' }), consulta);
  assert.deepEqual(interno.pessoas.map(p => [p.rhId, p.nota]), [['a', 20]]);
  assert.equal(interno.pessoas[0].pdis[0].meta, 'Meta própria');
  assert.doesNotMatch(JSON.stringify(interno), /privado|fotoDataUrl/);
  const leitor = indicadoresConsultoria(projetarConvidado(r, { ...convite, nivel: 'leitura' }), consulta);
  assert.equal(leitor.resumo.total, 0);
  assert.equal(leitor.resumo.media, null);
});
