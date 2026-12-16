import test from 'node:test';
import assert from 'node:assert/strict';
import { coletorCobranca, publicarCobranca } from '../scripts/lib/cobranca-cache.mjs';
import { normPagar, normRecebivel } from '../scripts/lib/mubi-cache.mjs';

const primeiro = '2026-12-16T12:00:00.000Z';
const segundo = '2026-12-16T14:00:00.000Z';
const desde = '2026-12-09';
const os = (id, campos = {}) => ({
  id: 'os-' + id, sequencial_ordem: String(id), status: 'Entregue',
  status_financeiro: 'Não faturada', data_entregue: '2026-12-10 15:09:00',
  valor_total: 1000, valor_desconto: 5, valor_sinal: 0, ...campos,
});
const titulo = (id, campos = {}) => ({
  id, despesa: 'O.S. 701', valor_titulo: 200, data_vencimento: '2026-12-10',
  data_pagamento: '2026-12-12', valor_pagamento: 200, ...campos,
});
function regular({ anterior = null, em = primeiro, modo = 'completo', ordens = [os(701)],
  atuais = ordens, abertos = [], pagos = [], removidos = [], confirmou = true } = {}) {
  const coleta = coletorCobranca(() => em);
  coleta.ordens(atuais);
  coleta.abertos(abertos);
  coleta.pagos(pagos, desde, removidos);
  return coleta.compor(anterior, { modo, ordens, recebimentos: confirmou });
}
function anual(anterior, a, b, em = segundo) {
  const coleta = coletorCobranca(() => em);
  coleta.realizado(2025, a);
  coleta.realizado(2026, b);
  return coleta.compor(anterior, { modo: 'realizado', anos: [2026, 2025] });
}

test('primeira leitura curta declara apenas a janela lida e mantém o restante sem metadados', () => {
  const r = regular({ modo: 'incremental', ordens: [os(701), os(702)], atuais: [os(702)] });
  assert.equal(r.versao, 1);
  assert.equal(r.completaEm, null);
  assert.equal(r.atualizadaEm, primeiro);
  assert.equal(r.entregasPorId['os-701'], undefined);
  assert.deepEqual(r.entregasPorId['os-702'], {
    numero: '702', entregueEm: '2026-12-10', statusOS: 'Entregue', statusFinanceiro: 'Não faturada', conferidaEm: primeiro,
  });
  assert.equal(r.recuperacoesDesde, desde);
  assert.equal(r.recuperacoesAte, '2026-12-16');
  assert.equal(r.recuperacoesParciais, true);
});

test('a entrega provém da data efetiva, com sequência comercial real e sem payload pessoal', () => {
  const r = regular({ ordens: [
    os(701, { data_entregue: '2026-02-30', data_entrega: '2026-12-01', cliente: 'NOME PRIVADO' }),
    os(702, { sequencial_ordem: null, sequencial_orcamento: '702' }),
    os(703, { data_cancelamento: '2026-12-11', status: 'Entregue' }),
    os(704, { data_entregue: null, data_aprovacao: '2026-12-01', status: 'Em produção' }),
    os(705, { data_entregue: '2026-12-30' }),
    os(706, { valor_total: 'desconhecido' }),
    os(707, { status_financeiro: 'Pagamento sinal', valor_sinal: '12,33' }),
  ] });
  assert.equal(r.entregasPorId['os-701'].entregueEm, null);
  assert.equal(r.entregasPorId['os-702'], undefined);
  assert.notEqual(r.entregasPorId['os-703']?.statusOS, 'Entregue');
  assert.equal(r.entregasPorId['os-704'].entregueEm, null);
  assert.equal(r.entregasPorId['os-705'].entregueEm, null);
  assert.equal(r.entregasPorId['os-706'], undefined);
  assert.equal(r.entregasPorId['os-707'].statusFinanceiro, 'Pagamento sinal');
  assert.ok(!JSON.stringify(r).includes('NOME PRIVADO'));
});

test('incremental não rejuvenesce O.S. antigas e remove do índice as que saíram da base', () => {
  const anterior = regular({ ordens: [os(701), os(702), os(703)] });
  const atual = regular({ anterior, modo: 'incremental', em: segundo,
    ordens: [os(701), os(702)], atuais: [os(702, { status_financeiro: 'Faturada' })] });
  assert.equal(atual.entregasPorId['os-701'].conferidaEm, primeiro);
  assert.equal(atual.entregasPorId['os-702'].statusFinanceiro, 'Faturada');
  assert.equal(atual.entregasPorId['os-702'].conferidaEm, segundo);
  assert.equal(atual.entregasPorId['os-703'], undefined);
  assert.equal(atual.completaEm, primeiro);
  assert.equal(atual.atualizadaEm, segundo);
  assert.equal(anterior.entregasPorId['os-702'].statusFinanceiro, 'Não faturada');
});

test('parcela após o vencimento conta uma vez por dia de crédito, sem somar o topo', () => {
  const p = titulo('t-1', { despesa: '701-702', pagamentos: [
    { id: 'a', data_pagamento: '2026-12-09', valor: 15 },
    { id: 'b', data_pagamento: '2026-12-10', valor: 25 },
    { id: 'c', data_pagamento: '2026-12-11', valor: '10,01' },
    { id: 'd', data_credito: '2026-12-11', valor: '10,01' },
    { id: 'd', data_credito: '2026-12-11', valor: '10,01' },
    { id: 'e', data_pagamento: '2026-12-12', valor: '20,02' },
  ] });
  const r = regular({ pagos: [p, p] });
  assert.deepEqual(r.recuperacoes, [
    { id: 't-1', os: '701,702', vencimento: '2026-12-10', em: '2026-12-11', valor: 20.02 },
    { id: 't-1', os: '701,702', vencimento: '2026-12-10', em: '2026-12-12', valor: 20.02 },
  ]);
});

test('estorno e parcela em aberto prevalecem sobre a mesma identificação já paga', () => {
  const pago = titulo('t-1');
  const anterior = regular({ pagos: [pago, titulo('t-2')] });
  const parcial = titulo('t-1', { pagamentos: [{ data_pagamento: '2026-12-11', valor: 30 }] });
  const atual = regular({ anterior, em: segundo, abertos: [parcial], pagos: [pago], removidos: ['t-2'] });
  assert.deepEqual(atual.recuperacoes.map(t => t.valor), [30]);
  const estorno = regular({ anterior: atual, em: segundo, abertos: [titulo('t-1', { valor_pagamento: 0 })] });
  assert.deepEqual(estorno.recuperacoes, []);
});

test('data de baixa futura ou inválida, título incerto, estorno e empréstimo ficam fora', () => {
  const r = regular({ pagos: [
    titulo('t1', { despesa: 'Empréstimo O.S. 701' }), titulo('t2', { despesa: 'sem O.S.' }),
    titulo('t3', { data_pagamento: '2026-12-32' }), titulo('t4', { data_pagamento: '2026-12-17' }),
    titulo('t5', { valor_pagamento: -1 }), titulo('t6', { status: 'Cancelado' }),
    titulo('t7', { data_vencimento: null }), titulo('t8', { pagamentos: [{ valor: 11 }] }),
    titulo('t9', { data_estorno: '2026-12-13' }), titulo('a'), titulo('a', { valor_pagamento: 34 }),
    titulo('ok', { data_pagamento: null, data_credito: '2026-12-12' }),
  ] });
  assert.deepEqual(r.recuperacoes.map(t => t.id), ['ok']);
  assert.equal(r.recuperacoesParciais, true);
});

test('realizado reconstitui os dois anos, preserva parciais, não repete a virada nem altera entregas', () => {
  const aberto = titulo('a', { data_vencimento: '2026-03-01', data_pagamento: '2026-03-02', valor_pagamento: 19.99 });
  const c = regular({ abertos: [aberto], pagos: [titulo('t')] });
  const virada = titulo('virada', { data_vencimento: '2025-12-20', pagamentos: [
    { valor: 130, data_pagamento: '2025-12-28' }, { valor: 70, data_pagamento: '2026-01-08' },
  ] });
  const a = anual(c, [virada], [virada, titulo('a'), titulo('t')]);
  assert.deepEqual(a.entregasPorId, c.entregasPorId);
  assert.equal(a.atualizadaEm, primeiro);
  assert.equal(a.recuperacoesDesde, '2025-01-01');
  assert.equal(a.recuperacoesAte, '2026-12-16');
  assert.equal(a.recuperacoesParciais, false);
  assert.deepEqual(a.recuperacoes.map(p => p.valor), [130, 70, 19.99, 200]);
  const proxima = regular({ anterior: a, em: segundo, abertos: [aberto], pagos: [titulo('t')] });
  assert.deepEqual(proxima.recuperacoes, a.recuperacoes);
  assert.equal(proxima.recuperacoesDesde, '2025-01-01');
});

test('ano incompleto e fonte sem consulta não substituem a última cópia', () => {
  const c = regular({ pagos: [titulo('t')] });
  const coleta = coletorCobranca(() => segundo);
  coleta.realizado(2025, [titulo('t')]);
  assert.equal(coleta.compor(c, { modo: 'realizado', anos: [2025, 2026] }), c);
  assert.equal(coleta.compor(c, { modo: 'incremental', ordens: null, recebimentos: false }), c);
  assert.equal(coleta.compor(null, { modo: 'incremental', ordens: null, recebimentos: false }), null);
});

test('carga de O.S. e de recebimentos atualizam de forma independente', () => {
  const c = regular({ pagos: [titulo('t')] });
  const proxima = regular({ anterior: c, em: segundo, confirmou: false, ordens: [os(702)] });
  assert.equal(proxima.atualizadaEm, segundo);
  assert.equal(proxima.recuperacoesEm, primeiro);
  assert.deepEqual(proxima.recuperacoes, c.recuperacoes);
  const parcial = regular({ anterior: proxima, em: segundo, ordens: null, atuais: [], pagos: [titulo('t2')] });
  assert.deepEqual(parcial.entregasPorId, proxima.entregasPorId);
});

test('leitura incompatível ou falha de origem não permite regravar o pacote', async () => {
  const c = coletorCobranca(() => primeiro);
  c.ordens([os(701)]);
  for (const valor of [{ versao: 2 }, { outraChave: 'indefinida' }, null]) {
    const gravadas = [];
    const chamar = async b => {
      if (b.action === 'ler') return { existe: true, valor };
      gravadas.push(b);
    };
    assert.equal(await publicarCobranca(c, chamar, { modo: 'completo', ordens: [os(701)] }), false);
    assert.equal(gravadas.length, 0);
  }
});

test('título com parcelas dos dois anos só aparece na consulta da última baixa e não perde dezembro', () => {
  const c = regular();
  const antigo = titulo('a', { data_vencimento: '2025-05-20', data_pagamento: '2025-05-20' });
  const virada = titulo('v', { data_vencimento: '2025-12-20', pagamentos: [
    { valor: 130, data_pagamento: '2025-12-28' }, { valor: 70, data_pagamento: '2026-01-08' },
  ] });
  const r = anual(c, [antigo], [virada]);
  assert.deepEqual(r.recuperacoes.map(p => p.valor), [130, 70]);
});

test('duas leituras do mesmo título divergem no dia da baixa e exigem revisão', () => {
  const c = regular();
  const v = titulo('v', { data_vencimento: '2025-12-20', data_pagamento: '2025-12-28' });
  const r = anual(c, [v], [{ ...v, valor_pagamento: 10 }]);
  assert.equal(r.recuperacoesParciais, true);
  assert.deepEqual(r.recuperacoes, []);
});

test('classificação de lançamento não comercial prevalece sobre número de O.S.', () => {
  const r = regular({ pagos: [
    titulo('1', { centro_custo: 'Empréstimo de capital' }), titulo('2', { tipo: 'Aporte' }),
    titulo('3', { categoria: 'Transferências internas' }), titulo('4', { tipo: 'Transferência entre contas' }),
    titulo('5', { despesa: '12/11/2026' }), titulo('6', { despesa: '2026-11-12' }),
    titulo('7', { despesa: 'NF 123456 sem O.S.' }), titulo('8', { despesa: 'O.S. 701 nota fiscal 54321' }),
  ] });
  assert.deepEqual(r.recuperacoes.map(p => p.id), ['8']);
});

test('datas de evento respeitam o horário de Brasília, ignoram horários inválidos e não inventam dias', () => {
  const r = regular({ em: '2026-12-17T01:00:00.000Z',
    ordens: [os(701, { data_entregue: '2026-12-16T01:00:00Z' }), os(702, { data_entregue: '2026-12-15 28:75:00' })],
    pagos: [titulo('p', { data_pagamento: '2026-12-16T01:00:00Z' }), titulo('inv', { data_pagamento: '2026-12-15 24:99:00' })],
  });
  assert.equal(r.recuperacoesAte, '2026-12-16');
  assert.equal(r.entregasPorId['os-701'].entregueEm, '2026-12-15');
  assert.equal(r.entregasPorId['os-702'].entregueEm, null);
  assert.deepEqual(r.recuperacoes.map(p => p.em), ['2026-12-15']);
});

test('atualização antiga não retrocede o horário de uma consulta mais recente já salva', () => {
  const c = regular({ em: segundo, pagos: [titulo('a')] });
  const atrasada = regular({ anterior: c, em: primeiro, ordens: [os(702)], pagos: [titulo('b')] });
  assert.deepEqual(atrasada, c);
});

test('carga maior que a capacidade preserva o pacote anterior sem gravação truncada', async () => {
  const c = coletorCobranca(() => primeiro);
  const lote = Array.from({ length: 30000 }, (_, i) => os(i + 10000));
  c.ordens(lote);
  let gravacoes = 0;
  const chamar = async b => {
    if (b.action === 'ler') return { existe: true, valor: regular() };
    gravacoes++;
    return { ok: true };
  };
  assert.equal(await publicarCobranca(c, chamar, { modo: 'completo', ordens: lote }), false);
  assert.equal(gravacoes, 0);
});

test('histórico anterior permanece na virada ao renovar a janela anual', () => {
  const antiga = titulo('a', { data_vencimento: '2025-12-20', pagamentos: [
    { valor: 100, data_pagamento: '2025-12-28' }, { valor: 40, data_pagamento: '2026-01-08' },
  ] });
  const antes = anual(regular(), [antiga], [antiga, titulo('b')]);
  const em = '2027-01-12T12:00:00.000Z';
  const r = regular({ anterior: antes, em, pagos: [], modo: 'incremental' });
  const nova = coletorCobranca(() => em);
  nova.realizado(2026, [antiga, titulo('b')]);
  nova.realizado(2027, [titulo('c', { data_pagamento: '2027-01-10' })]);
  const depois = nova.compor(r, { modo: 'realizado', anos: [2027, 2026] });
  assert.equal(depois.recuperacoesDesde, '2025-01-01');
  assert.deepEqual(depois.recuperacoes.map(p => p.valor), [100, 40, 200, 200]);
});

test('cobertura passa a parcial quando falha a consulta seguinte de pagamentos', () => {
  const antes = anual(regular(), [titulo('a')], [titulo('b')]);
  assert.equal(antes.recuperacoesParciais, false);
  const depois = regular({ anterior: antes, em: segundo, confirmou: false });
  assert.deepEqual(depois.recuperacoes, antes.recuperacoes);
  assert.equal(depois.recuperacoesParciais, true);
  assert.equal(depois.recuperacoesEm, antes.recuperacoesEm);
  assert.equal(anual(depois, [titulo('a')], [titulo('b')]).recuperacoesParciais, false);
});

test('carga ignora retorno de leitura ambíguo sem gravar sobre o desconhecido', async () => {
  const c = coletorCobranca(() => primeiro);
  c.ordens([os(701)]);
  for (const leitura of [{ valor: regular() }, { existe: false, valor: regular() }]) {
    let gravou = false;
    const chamar = async b => {
      if (b.action === 'ler') return leitura;
      gravou = true;
      return { ok: true };
    };
    assert.equal(await publicarCobranca(c, chamar, { modo: 'completo', ordens: [os(701)] }), false);
    assert.equal(gravou, false);
  }
});

test('um indicador explícito de cancelamento ou transferência veta a recuperação', () => {
  const r = regular({ pagos: [
    titulo('a', { cancelado: true }), titulo('b', { pagamentos: [
      { valor: 30, estornada: true, data_pagamento: '2026-12-11' },
      { valor: 20, data_pagamento: '2026-12-12' },
    ] }), titulo('c', { categoria: 'Transferências' }), titulo('d', { forma_pagamento: 'Transferência bancária' }),
  ] });
  assert.deepEqual(r.recuperacoes.map(t => [t.id, t.valor]), [['b', 20], ['d', 200]]);
});

test('uma parcela repetida sem identificação suficiente não vira duas baixas', () => {
  const gera = id => ({ id, valor: 13.4, data_pagamento: '2026-12-14' });
  const casos = [[gera('a'), gera()], [gera(), gera('a')], [gera(), gera()]];
  for (const pagamentos of casos) {
    const r = regular({ pagos: [titulo('a', { pagamentos })] });
    assert.deepEqual(r.recuperacoes, []);
    assert.equal(r.recuperacoesParciais, true);
  }
});

test('sem pagamento documentado no realizado não se declara recuperação completa', () => {
  const semBaixa = titulo('a', { pagamentos: [], valor_pagamento: null });
  const anterior = regular({ abertos: [titulo('em-aberto', { pagamentos: [], valor_pagamento: null })] });
  const agora = anual(anterior, [semBaixa], [titulo('b')]);
  assert.equal(agora.recuperacoesParciais, true);
  assert.deepEqual(agora.recuperacoes.map(t => t.id), ['b']);
});

test('não atribui referência zero nem valor monetário como número de serviço', () => {
  const r = regular({ ordens: [os(701, { sequencial_ordem: '0000' })], pagos: [
    titulo('a', { despesa: '0' }), titulo('b', { despesa: '74.50' }),
    titulo('c', { despesa: '701 ou sem O.S.' }), titulo('d', { despesa: '701' }),
  ] });
  assert.equal(r.entregasPorId['os-701'], undefined);
  assert.deepEqual(r.recuperacoes.map(t => t.id), ['d']);
});

const baixa = (id = 'parcela-1', campos = {}) => ({
  id, data_pagamento: '2026-12-12', valor: 30, ...campos,
});

test('saldo em aberto e recuperação usam a mesma baixa de R$ 30 sobre R$ 200,15', () => {
  for (const segunda of [
    baixa(), baixa('parcela-1', { valor: '30,00' }), baixa('outra', { status: 'Cancelada' }),
    baixa('outra', { status: 'ESTORNADO' }), baixa('outra', { data_cancelamento: '2026-12-14' }),
    baixa('outra', { cancelada: true }),
  ]) {
    const t = titulo('a', { valor_titulo: '200,15', pagamentos: [baixa(), segunda] });
    const antes = structuredClone(t);
    const n = normRecebivel(t, 0);
    assert.equal(n.valor, 170.15);
    assert.equal(n.pago, 30);
    assert.equal(n.situacao, 'aberto');
    assert.deepEqual(regular({ abertos: [t] }).recuperacoes.map(r => r.valor), [30]);
    assert.deepEqual(t, antes);
    // O mesmo formato na saída continua sob a regra própria de contas a pagar.
    assert.equal(normPagar(t, 0).valor, 140.15);
  }
});

test('não ressuscita a parcela cancelada pelo campo de topo, nem descarta só pelo texto parcial', () => {
  const t = titulo('a', { valor_pagamento: 30, pagamentos: [baixa('a', { status: 'Cancelada' })] });
  assert.equal(normRecebivel(t, 0).pago, 0);
  assert.equal(normRecebivel(t, 0).valor, 200);
  assert.deepEqual(regular({ abertos: [t] }).recuperacoes, []);
  for (const status of ['Não cancelada', 'Cancelamento solicitado', 'Sem estorno']) {
    const n = normRecebivel({ ...t, pagamentos: [baixa('a', { status })] }, 0);
    assert.equal(n.pago, 30);
  }
});

test('parcelas iguais com IDs diferentes são reais e a carga antiga sem IDs e datas não muda', () => {
  const t = titulo('a', { pagamentos: [baixa('a'), baixa('b')] });
  assert.equal(normRecebivel(t, 0).pago, 60);
  assert.deepEqual(regular({ abertos: [t] }).recuperacoes.map(r => r.valor), [60]);
  const legado = titulo('a', { pagamentos: [{ valor: 30 }, { valor: 30 }] });
  assert.equal(normRecebivel(legado, 0).pago, 60);
  assert.equal(normRecebivel(legado, 0).valor, 140);
});

test('um ID com baixas incompatíveis não autoriza arbitrar um saldo nem um crédito', () => {
  for (const outra of [baixa('a', {valor: 31}), baixa('a', {data_pagamento: '2026-12-13'})]) {
    const t = titulo('a', { pagamentos: [baixa('a'), outra] });
    const n = normRecebivel(t, 0);
    assert.equal(n.situacao, 'revisar');
    assert.equal(n.pago, null);
    assert.equal(n.valor, null);
    const c = regular({ abertos: [t] });
    assert.deepEqual(c.recuperacoes, []);
    assert.equal(c.recuperacoesParciais, true);
  }
});
