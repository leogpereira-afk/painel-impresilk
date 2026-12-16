import test from 'node:test';
import assert from 'node:assert/strict';
import { conciliarCobranca } from './dinheiroParado.js';
import { filtrarCobranca } from './cobrancaSilk.js';

const hoje = '2026-12-16';
const instante = '2026-12-16T18:00:00Z';
const corte = '2025-01-01';
const cliente = { cliente: 'Empresa de exemplo', cnpj: '11111111000100' };
const ordem = (numero = '101', campos = {}) => ({
  id: 'ordem-' + numero, numero, ...cliente, clienteId: 'A', vendedor: 'Ana',
  data: '2026-11-15', dataAprovacao: '2026-11-18', valor: 1000, tipo: 'Normal',
  valorBruto: 1250, desconto: 250, valorConfirmado: true, sinalPago: 0, ...campos,
});
const titulo = (id = 'T1', campos = {}) => ({
  id, ...cliente, os: '101', valor: 230, valorTitulo: 300, pago: 70,
  nf: '55', vencimento: '2026-12-15', emissao: '2026-11-30', situacao: 'aberto', ...campos,
});
const evidencia = (numero = '101', campos = {}) => ({
  numero, statusOS: 'Entregue', statusFinanceiro: 'Não faturada',
  entregueEm: '2026-12-06', conferidaEm: instante, ...campos,
});
const parcela = t => ({
  id: t.id, os: t.os, valor: t.valor, vencimento: t.vencimento, pago: t.pago,
  compartilhado: false, incerto: false,
});

function fontes({ ordens = [ordem()], recebiveis = [], resposta = {}, cobranca = {}, ...outras } = {}) {
  return {
    ordens, recebiveis, corte, hoje, atualizadoEm: instante, ordensEm: instante,
    resposta: {
      consultadas: ordens.map(o => o.numero), abertos: recebiveis.map(parcela), pagosPorOS: {},
      temPagos: true, desdeDados: corte, permutaDaOS: {},
      atualizadoEm: instante, pagosEm: instante, ordensEm: instante,
      cobranca: {
        entregasPorId: Object.fromEntries(ordens.map(o => [o.id, evidencia(o.numero)])),
        completaEm: instante, atualizadaEm: instante,
        recuperacoes: [], recuperacoesDesde: corte, recuperacoesAte: hoje,
        recuperacoesEm: instante, recuperacoesParciais: false, ...cobranca,
      },
      ...resposta,
    },
    ...outras,
  };
}
const calcular = opcoes => conciliarCobranca(fontes(opcoes));
const metadado = campos => ({ entregasPorId: { 'ordem-101': evidencia('101', campos) } });
const reais = (itens, campo) => itens.reduce((s, t) => s + Math.round(t[campo] * 100), 0) / 100;

test('cada real fica em uma única parcela da venda, mesmo com entrada, vencido e a vencer', () => {
  const opcoes = fontes({
    ordens: [ordem('101', { sinalPago: 200 })],
    recebiveis: [titulo(), titulo('T2', { valorTitulo: 100, valor: 100, pago: 0, vencimento: hoje })],
    resposta: { pagosPorOS: { 101: [130, 0, 0] } },
    cobranca: metadado({ statusFinanceiro: 'Pagamento sinal' }),
    overrides: { T1: { cobrado: true, cobradoEm: '2026-12-15', motivoId: 'acordo' } },
    config: { motivosAtraso: [{ id: 'acordo', nome: 'Acordo' }] },
  });
  const original = structuredClone(opcoes);
  const r = conciliarCobranca(opcoes);
  assert.deepEqual(opcoes, original);
  assert.equal(r.vm.titulos, r.titulos);
  assert.equal(r.titulos.length, 1);
  const [t] = r.titulos;
  assert.deepEqual([t.valor, t.pago, t.valorTitulo, t.dias], [230, 70, 300, 1]);
  assert.deepEqual([t.cobrado, t.cobradoHa, t.motivoNome, t.vendedores], [true, 1, 'Acordo', ['Ana']]);
  assert.equal(r.vm.aVencer.lista[0].jaDeve, true);
  const [f] = r.faturar;
  assert.equal(f.clienteChave, t.clienteChave);
  assert.deepEqual([f.valor, f.sinalPago, f.recebido, f.aberto, f.faturado, f.saldo, f.dias],
    [1000, 200, 200, 330, 530, 470, 10]);
  assert.equal(r.vm.kpis.totalAtrasado + f.saldo, 700);
  assert.equal(r.revisao.length, 0);
  assert.equal(r.cobertura.faturamento, true);
  assert.equal(r.cobertura.parcial, false);
});

test('parcelas de fora do recorte reduzem o saldo sem virar atraso ativo ou nova cobrança', () => {
  const recebiveis = [
    titulo('antiga', { emissao: '2024-11-20', vencimento: '2024-12-31' }),
    titulo('vencida', { valorTitulo: 12.34, pago: 0, valor: 12.34 }),
    titulo('futuro', { valorTitulo: 35.67, pago: 0, valor: 35.67, vencimento: '2027-01-25' }),
  ];
  const r = calcular({ recebiveis, ordens: [ordem('101', { data: '2024-11-01' })], resposta: { desdeDados: '2024-01-01' } });
  assert.equal(r.vm.kpis.totalAtrasado, 12.34);
  assert.equal(r.vm.antigas.valor, 230);
  assert.equal(r.titulos.find(t => t.id === 'antiga').antiga, true);
  assert.equal(r.vm.aVencer.qtd, 0);
  assert.equal(r.faturar[0].saldo, 651.99);
});

test('a classificação fiscal exige situação explícita do Mubi e data válida da entrega', () => {
  for (const campos of [
    { statusOS: 'Concluída' }, { statusOS: 'Em produção' }, { statusOS: 'Ordem de serviço' },
    { statusOS: 'Cancelada' }, { statusFinanceiro: 'Pago' }, { statusFinanceiro: 'Faturada' },
    { statusFinanceiro: 'Pendente' }, { statusFinanceiro: 'Pagamento sinal' }, { statusFinanceiro: '' },
    { entregueEm: '2026-12-17' }, { entregueEm: '2026-11-31' }, { entregueEm: null },
    { entregueEm: '2026-11-01' }, { numero: '111' },
  ]) {
    assert.equal(calcular({ cobranca: metadado(campos) }).faturar.length, 0, JSON.stringify(campos));
  }
  const parcial = metadado({ statusFinanceiro: 'Parcialmente faturada' });
  assert.equal(calcular({ cobranca: parcial }).faturar.length, 0);
  assert.equal(calcular({ cobranca: parcial, recebiveis: [titulo()] }).faturar[0].saldo, 700);
  assert.equal(calcular({ cobranca: metadado({ statusFinanceiro: ' NAO   FATURADA ' }) }).faturar[0].saldo, 1000);
});

test('sinal e pagamentos se sobrepõem; o maior é deduzido uma vez', () => {
  for (const [sinalPago, pago, saldo] of [[300, 0, 700], [300, 300, 700], [300, 501.23, 498.77], [501.23, 300, 498.77]]) {
    const r = calcular({
      ordens: [ordem('101', { sinalPago })],
      cobranca: metadado({ statusFinanceiro: 'Pagamento sinal' }),
      resposta: { pagosPorOS: { 101: [pago, 0, 0] } },
    });
    assert.equal(r.faturar[0].saldo, saldo);
  }
});

test('retrabalho, cortesia, cancelamento, permuta, quitação e divergências não geram valor a faturar', () => {
  for (const campos of [
    { tipo: 'Retrabalho' }, { tipo: 'Cortesia' }, { tipo: '' }, { tipo: 'Amostra' },
    { cancelada: true }, { sinalPago: 1000 }, { sinalPago: null }, { valorConfirmado: false },
    { desconto: 1300 }, { valor: 0 }, { valor: -5 }, { valor: null }, { data: '2024-12-29' },
  ]) {
    assert.equal(calcular({ ordens: [ordem('101', campos)] }).faturar.length, 0, JSON.stringify(campos));
  }
  for (const resposta of [
    { permutaDaOS: { 'ordem-101': 'Parceira' } }, { consultadas: [] }, { temPagos: false },
    { pagosPorOS: { 101: [1000, 0, 0] } }, { pagosPorOS: { 101: [500, 1, 1] } },
    { pagosPorOS: { 101: [1600, 0, 0] } }, { pagosPorOS: { 101: ['inválido', 0, 0] } },
  ]) assert.equal(calcular({ resposta }).faturar.length, 0, JSON.stringify(resposta));
  const risco = calcular({ resposta: { pagosPorOS: { 101: [985, 0, 0] } } });
  assert.equal(risco.faturar.length, 0);
  assert.match(risco.revisao[0].motivo, /diferença|resíduo/i);
});

test('permuta com título vencido do ERP fica identificada e bloqueada para cobrança', () => {
  const r = calcular({ recebiveis: [titulo()], resposta: { permutaDaOS: { 'ordem-101': 'Exemplo' } } });
  assert.equal(r.titulos[0].valor, 230);
  assert.match(r.titulos[0].bloqueio, /permuta/i);
  assert.equal(r.faturar.length, 0);
  assert.equal(r.vendas.length, 0);
});

test('o vendedor vem da referência comercial completa e o título compartilhado conta uma vez', () => {
  const ordens = [ordem(), ordem('202', { vendedor: 'Bia' })];
  const t = titulo('dupla', { os: '101-202', pago: 0, valor: 100, valorTitulo: 100 });
  const abertos = ordens.map(o => ({ ...parcela(t), os: o.numero, valor: 50, compartilhado: true }));
  const r = calcular({ ordens, recebiveis: [t], resposta: { abertos } });
  assert.equal(r.vm.kpis.totalAtrasado, 100);
  assert.equal(r.titulos.length, 1);
  assert.deepEqual(r.titulos[0].vendedores, ['Ana', 'Bia']);
  assert.deepEqual(r.titulos[0].numerosOS, ['101', '202']);
  assert.equal(r.faturar.length, 0);
  assert.equal(r.revisao.length, 2);
  for (const os of ['101-303', 'NF 101', 'SEM O.S. 101', 'EMPRÉSTIMO O.S. 101']) {
    const u = calcular({ ordens, recebiveis: [titulo('x', { os })] });
    assert.deepEqual(u.titulos[0].vendedores, []);
  }
});

test('número de O.S. ambíguo e IDs conflitantes têm tratamento independente da ordem de chegada', () => {
  for (const repetida of [ordem('101', { id: 'outra' }), ordem('202', { id: 'ordem-101' })]) {
    const par = [ordem(), repetida];
    for (const ordens of [par, [...par].reverse()]) {
      const r = calcular({ ordens, recebiveis: [titulo()] });
      assert.deepEqual(r.titulos[0].vendedores, []);
      assert.ok(r.titulos[0].bloqueio);
      assert.equal(r.faturar.length, 0);
      assert.equal(r.vendas.length, 0);
      assert.ok(r.cobertura.parcial);
    }
  }
});

test('duplicatas e títulos inválidos não contaminam os KPIs nem reaparecem como saldo a faturar', () => {
  const opcoes = [titulo(), titulo('T1', { valor: 150, valorTitulo: 220 })];
  for (const recebiveis of [
    opcoes, [...opcoes].reverse(), [titulo('T1', { vencimento: '2026-02-29' })],
    [titulo('T1', { valor: null })], [titulo('T1', { valor: -1 })], [titulo('T1', { valor: NaN })],
    [titulo('T1', { valor: 300 })], [titulo('', { valor: 90 })],
  ]) {
    const r = calcular({ recebiveis });
    assert.equal(r.titulos.length, 0);
    assert.equal(r.faturar.length, 0);
    assert.equal(r.cobertura.titulosParciais, true);
    assert.equal(r.cobertura.parcial, true);
  }
  for (const abertos of [[], [parcela(titulo()), parcela(titulo())], [{ ...parcela(titulo()), valor: 100 }]]) {
    const r = calcular({ recebiveis: [titulo()], resposta: { abertos } });
    assert.equal(r.faturar.length, 0);
    assert.ok(r.cobertura.parcial);
    assert.ok(r.titulos[0].bloqueio);
  }
});

test('a chave do cliente distingue homônimos antes do recorte e não pressupõe diário compartilhado', () => {
  const recebiveis = [
    titulo('p1'), titulo('p2', { cnpj: '11.111.111/0001-00', os: '' }),
    titulo('p3', { cnpj: '00000000001', os: '', vencimento: hoje }),
  ];
  const r = calcular({ recebiveis });
  const [a, b] = r.titulos, [c] = r.vm.aVencer.lista;
  assert.equal(a.clienteChave, b.clienteChave);
  assert.notEqual(a.clienteChave, c.clienteChave);
  assert.ok(a.ambiguo && b.ambiguo && c.ambiguo);
  assert.equal(c.jaDeve, false);
  const nomes = calcular({ recebiveis: [titulo(), titulo('p2', { cliente: 'Outra razão social' })] }).titulos;
  assert.equal(nomes[0].clienteChave, nomes[1].clienteChave);
  assert.ok(nomes.every(t => t.ambiguo));
});

test('CNPJ divergente na O.S. não identifica vendedor nem libera mensagem ou faturamento', () => {
  const r = calcular({ recebiveis: [titulo('T1', { cnpj: '11111111000200' })] });
  assert.deepEqual(r.titulos[0].vendedores, []);
  assert.ok(r.titulos[0].bloqueio);
  assert.equal(r.faturar.length, 0);
});

test('reincidência não conta parcelas sem NF de uma única venda nem dívidas antigas', () => {
  const repetiu = recebiveis => calcular({ recebiveis }).vm.kpis.reincidentesQtd;
  assert.equal(repetiu([titulo('a'), titulo('b')]), 0);
  assert.equal(repetiu([titulo('a', { nf: '' }), titulo('b', { nf: '' })]), 0);
  assert.equal(repetiu([titulo('a', { nf: '', os: '' }), titulo('b', { nf: '', os: '' })]), 0);
  assert.equal(repetiu([titulo('a'), titulo('b', { nf: '56', vencimento: '2024-11-11' })]), 0);
  assert.equal(repetiu([titulo('a'), titulo('b', { nf: '56' })]), 2);
});

test('datas civis no Brasil, DSO sem emissão e somas em centavos', () => {
  const recebiveis = [
    titulo('t0', { vencimento: '2026-12-16T01:00:00Z', emissao: '', valor: 0.1, pago: 0, valorTitulo: 0.1 }),
    titulo('t1', { valor: 0.2, pago: 0, valorTitulo: 0.2, emissao: '2026-12-01' }),
    titulo('t2', { vencimento: '2026-12-16T03:00:00Z', emissao: '2026-12-01' }),
  ];
  const r = calcular({ recebiveis });
  assert.equal(r.vm.kpis.totalAtrasado, 0.3);
  assert.equal(r.vm.aVencer.qtd, 1);
  assert.ok(r.titulos.find(t => t.id === 't0').bloqueio);
  assert.equal(r.vm.kpis.dso, 15);
  assert.equal(calcular({ recebiveis: [titulo('a', { emissao: '' })] }).vm.kpis.dso, null);
});

test('as fontes distinguem falta de acesso, posição zerada e subconjunto incompleto', () => {
  const f = fontes({ recebiveis: [titulo()] });
  const restrito = conciliarCobranca({ ...f, ordens: null, resposta: null });
  assert.equal(restrito.titulos[0].valor, 230);
  assert.deepEqual(restrito.titulos[0].vendedores, []);
  for (const campo of ['faturamento', 'recuperacao', 'vendas', 'vendedores'])
    assert.equal(restrito.cobertura[campo], false, campo);
  assert.equal(restrito.cobertura.parcial, true);
  assert.equal(restrito.cobertura.titulosParciais, false);
  const indisponivel = conciliarCobranca({ ...f, recebiveis: null });
  assert.equal(indisponivel.cobertura.titulosParciais, true);
  assert.equal(indisponivel.cobertura.faturamento, false);
  const quitada = calcular({ cobranca: metadado({ statusFinanceiro: 'Pago' }), resposta: { pagosPorOS: { 101: [1000, 0, 0] } } });
  assert.equal(quitada.cobertura.faturamento, true);
  assert.equal(quitada.faturar.length, 0);
  assert.equal(quitada.vendas.length, 1);
});

test('faltam metadados em parte da carga, sem multiplicar milhares de pendências no painel', () => {
  const ordens = Array.from({length: 1000}, (_,i) => ordem(String(i + 101)));
  const r = calcular({ ordens, cobranca: metadado({}) });
  assert.equal(r.cobertura.semMetadados, 999);
  assert.equal(r.cobertura.faturamento, true);
  assert.equal(r.cobertura.parcial, true);
  assert.equal(r.faturar.length, 1);
  assert.equal(r.revisao.length, 0);
  const sem = calcular({ ordens, cobranca: { entregasPorId: null } });
  assert.equal(sem.cobertura.faturamento, false);
  assert.equal(sem.faturar.length, 0);
  assert.equal(sem.revisao.length, 0);
});

test('carimbos equivalentes com fusos distintos conciliam; fontes diferentes não são misturadas', () => {
  assert.equal(calcular({ atualizadoEm: '2026-12-16T15:00:00-03:00' }).faturar.length, 1);
  assert.equal(calcular({ ordensEm: null }).cobertura.parcial, true);
  assert.equal(calcular().cobertura.divergencia, false);
  for (const chave of ['atualizadoEm', 'ordensEm']) {
    const r = calcular({ [chave]: '2026-12-16T18:00:01Z' });
    assert.equal(r.cobertura.divergencia, true);
    assert.equal(r.faturar.length, 0);
    assert.equal(r.cobertura.faturamento, false);
    assert.ok(r.cobertura.avisos.length);
  }
});

test('vendas da taxa usam aprovação, com quitadas elegíveis e cobertura explícita', () => {
  const ordens = [
    ordem(), ordem('102'), ordem('103', { dataAprovacao: null }),
    ordem('104', { cancelada: true }), ordem('105', { tipo: 'Retrabalho' }),
    ordem('106'), ordem('107', { tipo: 'Cortesia' }),
  ];
  const r = calcular({
    ordens, resposta: { pagosPorOS: { 101: [1000, 0, 0] }, permutaDaOS: { 'ordem-106': 'Exemplo' } },
  });
  assert.deepEqual(r.vendas.map(x => x.numero), ['101', '102']);
  assert.equal(r.vendas[0].dataAprovacao, '2026-11-18');
  assert.equal(r.cobertura.vendasDesde, corte);
  assert.equal(r.cobertura.vendasAte, hoje);
  assert.equal(r.cobertura.vendasParciais, true);
  assert.equal(r.cobertura.vendas, true);
});

const credito = (id, campos) => ({ id, os: '101', em: '2026-12-08', vencimento: '2026-12-01', valor: 25, ...campos });

test('recuperações usam baixas após o vencimento, sem duplicação, promessas ou projeção do sinal', () => {
  const recuperacoes = [
    credito('1'), credito('1'), credito('1', { em: '2026-12-09' }),
    credito('2', { em: '2026-12-01' }), credito('3', { em: '2026-12-17' }),
    credito('4', { os: '999' }), credito('5', { valor: 0 }), credito('6', { os: 'NF 101' }),
    credito('7'), credito('7', { valor: 42 }),
  ];
  const r = calcular({ cobranca: { recuperacoes } });
  assert.equal(reais(r.recuperacoes, 'valor'), 50);
  assert.equal(r.recuperacoes.length, 2);
  assert.equal(r.recuperacoes[0].clienteChave, r.vendas[0].clienteChave);
  assert.equal(r.cobertura.recuperacao, true);
  assert.equal(r.cobertura.recuperacaoParcial, true);
  assert.equal(calcular({ cobranca: { recuperacoes: null } }).cobertura.recuperacao, false);
  assert.equal(calcular({ cobranca: { recuperacoes: [] } }).cobertura.recuperacao, true);
  assert.equal(calcular({ cobranca: { recuperacoesParciais: true } }).cobertura.recuperacaoParcial, true);
});

test('recuperação de um título misto exige identificar o mesmo cliente em todas as O.S.', () => {
  const recuperacoes = [credito('1', { os: '101,202' })];
  const ambos = calcular({ ordens: [ordem(), ordem('202', { vendedor: 'Bia' })], cobranca: { recuperacoes } });
  assert.deepEqual(ambos.recuperacoes[0].vendedores, ['Ana', 'Bia']);
  assert.equal(ambos.recuperacoes[0].valor, 25);
  const mistura = calcular({ ordens: [ordem(), ordem('202', { cnpj: '11111111000200' })], cobranca: { recuperacoes } });
  assert.equal(mistura.recuperacoes.length, 0);
  assert.equal(mistura.cobertura.recuperacaoParcial, true);
});


test('O.S. quitada em conflito com título aberto não libera cobrança nem novo saldo', () => {
  const r = calcular({ recebiveis: [titulo()], cobranca: metadado({ statusFinanceiro: 'Pago' }) });
  assert.equal(r.titulos.length, 1);
  assert.match(r.titulos[0].bloqueio, /pag[oa]|quita/i);
  assert.equal(r.faturar.length, 0);
});

test('referências comerciais vencidas não incluem título cancelado ou já pago', () => {
  const r = calcular({ recebiveis: [
    titulo('a'), titulo('b', { situacao: 'Pago' }), titulo('c', { situacao: 'Cancelado' }),
  ] });
  assert.equal(r.vm.kpis.totalAtrasado, 230);
  assert.equal(r.faturar.length, 0);
  assert.ok(r.cobertura.titulosParciais);
  assert.ok(r.titulos[0].bloqueio);
});

test('uma O.S. numerada pode comprovar o cliente do título sem preencher documento ausente', () => {
  const ordens = [ordem('101', { cnpj: '' })];
  const r = calcular({ ordens, recebiveis: [titulo()] });
  assert.equal(r.vendas[0].clienteChave, r.titulos[0].clienteChave);
  assert.equal(r.faturar[0].clienteChave, r.titulos[0].clienteChave);
  assert.equal(r.faturar[0].cnpj, '');
  assert.equal(ordens[0].cnpj, '');
});

test('não afirmar faturamento vazio quando nenhuma identificação de entrega é válida', () => {
  for (const cobranca of [
    { entregasPorId: {} }, metadado({ statusOS: '' }), metadado({ numero: '100' }),
    metadado({ statusFinanceiro: '', entregueEm: '' }),
  ]) {
    const r = calcular({ cobranca });
    assert.equal(r.cobertura.faturamento, false);
    assert.equal(r.cobertura.parcial, true);
    assert.equal(r.revisao.length, 0);
  }
});

test('sem acesso às fontes atuais, a resposta de outra leitura não produz recuperações nem metas', () => {
  const dados = fontes({ cobranca: { recuperacoes: [credito('1')] } });
  const r = conciliarCobranca({ ...dados, recebiveis: null, ordens: null });
  assert.deepEqual([r.faturar, r.recuperacoes, r.vendas, r.titulos, r.revisao], [[], [], [], [], []]);
  assert.equal(r.cobertura.titulos, false);
  assert.equal(r.cobertura.vendas, false);
  assert.equal(r.cobertura.recuperacao, false);
});

test('baixa parcial no título aberto não é estorno e não pode exceder o pago registrado', () => {
  const recebiveis = [titulo('1', { vencimento: '2026-12-01' })];
  for (const [valor, esperado] of [[70, 70], [71, 0]]) {
    const recuperacoes = [credito('1', { valor })];
    const r = calcular({ recebiveis, cobranca: { recuperacoes } });
    assert.equal(reais(r.recuperacoes, 'valor'), esperado);
    assert.equal(r.cobertura.recuperacaoParcial, !esperado);
  }
});

test('crédito confirmado de O.S. comercial sem vendedor permanece sem atribuição', () => {
  const ordens = [ordem('101', { vendedor: '' })];
  const r = calcular({ ordens, cobranca: { recuperacoes: [credito('1')] } });
  assert.deepEqual(r.recuperacoes[0].vendedores, []);
  assert.equal(r.recuperacoes[0].valor, 25);
  assert.equal(r.recuperacoes[0].vendedor, '');
});

test('sem acesso ao mapa financeiro, sinais ou etiquetas nunca substituem comprovação de títulos', () => {
  for (const resposta of [
    { consultadas: '101' }, { abertos: [null] }, { pagosPorOS: null }, { permutaDaOS: null },
    { abertos: null }, { temPagos: false }, { desdeDados: '' },
  ]) {
    const r = calcular({ resposta });
    assert.equal(r.cobertura.faturamento, false);
    assert.deepEqual(r.faturar, []);
  }
});

test('a leitura de uma entrega antecede o carimbo do lote, e a carga completa antiga aparece no aviso', () => {
  const antes = '2026-12-16T17:58:00Z';
  const recente = calcular({ cobranca: {
    ...metadado({ conferidaEm: antes }), atualizadaEm: antes, completaEm: antes,
  } });
  assert.equal(recente.faturar.length, 1);
  assert.equal(recente.cobertura.parcial, false);
  const antiga = calcular({ cobranca: { completaEm: '2026-12-13T09:00:00Z' } });
  assert.equal(antiga.cobertura.parcial, true);
  assert.match(antiga.cobertura.avisos.join(' '), /carga completa/i);
  const futuro = calcular({ cobranca: metadado({ conferidaEm: '2026-12-17T12:00:00Z' }) });
  assert.equal(futuro.faturar.length, 0);
});

test('rateio sem confirmação bloqueia a mensagem sem retirar o título líquido do ERP', () => {
  const ordens = [ordem(), ordem('202', { vendedor: 'Bia' })];
  const t = titulo('misto', { os: '101-202', valor: 100, valorTitulo: 100, pago: 0 });
  const partes = ordens.map(o => ({ ...parcela(t), os: o.numero, valor: 50, compartilhado: true }));
  for (const p of [{ incerto: true }, { valor: 60 }, { vencimento: '2026-10-01' }]) {
    const abertos = [partes[0], { ...partes[1], ...p }];
    const r = calcular({ ordens, recebiveis: [t], resposta: { abertos } });
    assert.equal(r.titulos[0].valor, 100);
    assert.ok(r.titulos[0].bloqueio);
    assert.equal(r.faturar.length, 0);
  }
});

test('fontes vazias incompatíveis com o lote financeiro não confirmam uma posição zerada', () => {
  const r = conciliarCobranca({ ...fontes(), ordens: [] });
  assert.equal(r.cobertura.faturamento, false);
  assert.equal(r.cobertura.vendas, false);
  assert.equal(r.cobertura.parcial, true);
});

test('sem documento comum, nomes divergentes bloqueiam diário e contato sem perder a venda de origem', () => {
  for (const [docOS, docTitulo] of [['', ''], [cliente.cnpj, ''], ['', cliente.cnpj]]) {
    const base = calcular({
      ordens: [ordem('101', { cnpj: docOS })],
      recebiveis: [titulo('T1', { cliente: 'Outro cliente', cnpj: docTitulo })],
    });
    const [t] = base.titulos;
    assert.equal(t.valor, 230);
    assert.deepEqual(t.vendedores, ['Ana']);
    assert.ok(t.ambiguo);
    assert.match(t.bloqueio, /cliente/i);
    assert.notEqual(t.clienteChave, base.vendas[0].clienteChave);
    assert.equal(base.faturar.length, 0);
    assert.equal(base.revisao.length, 1);
    assert.equal(base.cobertura.parcial, true);
    const diario = { chamados: { aviso: { situacao: 'pagou', data: hoje } } };
    const { carteira: [c] } = filtrarCobranca({
      base, hoje, cobrancas: { 'OUTRO CLIENTE': diario, 'EMPRESA DE EXEMPLO': diario }, filtros: { vendedores: ['Ana'] },
    });
    assert.equal(c.chave, null);
    assert.equal(c.chamados.length, 0);
    assert.equal(c.desfecho, null);
    assert.equal(c.diarioDisponivel, false);
    assert.equal(c.silk.liberarMensagem, false);
    assert.equal(c.silk.whatsapp, '');
    assert.equal(c.silk.email, '');
  }
});

test('grafias equivalentes ou o mesmo documento nas duas fontes preservam o vínculo', () => {
  for (const [nome, doc] of [['  EMPRESA dÊ  exemplo  ', ''], ['Outra razão social', '11.111.111/0001-00']]) {
    const base = calcular({ recebiveis: [titulo('T1', { cliente: nome, cnpj: doc })] });
    const [t] = base.titulos;
    assert.equal(t.bloqueio, '');
    assert.equal(t.ambiguo, false);
    assert.deepEqual(t.vendedores, ['Ana']);
    assert.equal(t.clienteChave, base.vendas[0].clienteChave);
    assert.equal(base.faturar[0].saldo, 700);
  }
});

test('a busca por documento acompanha a O.S. nas vendas, baixas, entregas e títulos, sem alterar a origem', () => {
  const ordens = [ordem(), ordem('102', { cnpj: '11111111000200', cliente: 'Outra empresa' })];
  const base = calcular({
    ordens, recebiveis: [titulo('T1', { cnpj: '' })],
    cobranca: { recuperacoes: [credito('1'), credito('2', { os: '102', valor: 70 })] },
  });
  for (const busca of ['11.111.111/0001-00', cliente.cnpj]) {
    const r = filtrarCobranca({ base, hoje, cobrancas: {}, filtros: { busca } });
    assert.deepEqual(r.titulos.map(t => t.id), ['T1']);
    assert.equal(r.titulos[0].cnpj, '');
    assert.deepEqual(r.vendas.map(v => v.numero), ['101']);
    assert.deepEqual(r.faturar.map(f => f.numero), ['101']);
    assert.deepEqual(r.recuperacoes.map(l => l.valor), [25]);
  }
});

test('aberto em revisão ou recebimento incerto da origem não se transforma em saldo a faturar', () => {
  for (const anterior of [{ valor: null, pago: null }, { valor: 230, pago: 70 }]) {
    const aberto = titulo('T1', { situacao: 'revisar', ...anterior });
    const r = calcular({
      recebiveis: [aberto],
      resposta: { abertos: [{ ...parcela(aberto), incerto: true }] },
    });
    assert.equal(r.cobertura.titulosParciais, true);
    assert.equal(r.titulos.length, 0);
    assert.equal(r.faturar.length, 0);
    assert.equal(r.revisao.length, 1);
  }
  const p = calcular({ resposta: { pagosPorOS: { 101: [0, 0, 1] } } });
  assert.equal(p.faturar.length, 0);
  assert.equal(p.revisao.length, 1);
  assert.equal(p.cobertura.parcial, true);
});

test('baixa anterior não reaparece se o título atual está em revisão, repetido ou inválido', () => {
  const recebiveis = [
    titulo('T1', { situacao: 'revisar' }),
    titulo('T2'), titulo('T2'),
    titulo('T3', { valor: null }),
  ];
  const recuperacoes = ['T1', 'T2', 'T3', 'confirmado'].map(id => credito(id));
  const r = calcular({ recebiveis, cobranca: { recuperacoes } });
  assert.deepEqual(r.recuperacoes.map(p => p.id), ['confirmado']);
  assert.equal(r.cobertura.recuperacaoParcial, true);
  assert.equal(r.cobertura.titulosParciais, true);
});

test('a conciliação tolera 40 minutos entre leitura das entregas e gravação das O.S., sem comparar a data de cada entrega', () => {
  const limite = calcular({ cobranca: {
    atualizadaEm: '2026-12-16T14:20:00-03:00',
    ...metadado({ conferidaEm: '2026-12-10T17:00:00Z' }),
  } });
  assert.equal(limite.cobertura.divergencia, false);
  assert.equal(limite.faturar.length, 1);
  assert.equal(calcular({ cobranca: { atualizadaEm: null } }).cobertura.parcial, true);
});

test('lote auxiliar defasado bloqueia o consolidado, preserva os títulos e mostra a origem da divergência', async () => {
  const { montarVisao, FILTROS_INICIAIS: filtros } = await import('./resumoCarteira.js');
  for (const atualizadaEm of ['2026-12-16T17:19:59.999Z', '2026-12-15T08:00:00Z']) {
    const base = calcular({ recebiveis:[titulo()], cobranca: { atualizadaEm, completaEm:atualizadaEm } });
    const { cobertura } = base;
    assert.equal(cobertura.divergencia, true);
    assert.equal(cobertura.faturamento, false);
    assert.equal(cobertura.parcial, true);
    assert.match(cobertura.avisos.join(' '), /entregas.*40 minutos/i);
    const filtrado = filtrarCobranca({ base, cobrancas:{}, hoje, corte, filtros, config:{} });
    const { kpis } = montarVisao({ filtrado, cobertura, hoje, corte, atualizadoEm:instante,
      ordensEm:instante, pagosEm:instante, filtros, diario:true, desatualizada:cobertura.divergencia });
    assert.equal(kpis.vencido, 230);
    assert.equal(kpis.faturar, null);
    assert.equal(kpis.dinheiroParado, null);
  }
});

test('créditos antigos deixam a recuperação parcial sem alterar os saldos independentes', () => {
  const limite = calcular({cobranca:{recuperacoesEm:'2026-12-16T14:20:00-03:00'}});
  const anterior = calcular({cobranca:{recuperacoesEm:'2026-12-16T14:19:59-03:00'}});
  assert.equal(limite.cobertura.recuperacaoParcial,false);
  assert.equal(anterior.cobertura.recuperacaoParcial,true);
  assert.equal(anterior.cobertura.divergencia,false);
  assert.equal(anterior.cobertura.entregasEm,instante);
  assert.equal(anterior.cobertura.parcial,false);
  assert.match(anterior.cobertura.avisos.join(' '),/histórico de créditos/);
  assert.deepEqual(anterior.faturar,limite.faturar);
});
