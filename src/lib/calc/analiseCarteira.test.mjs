import assert from 'node:assert/strict';
import test from 'node:test';
import { analisarCarteira } from './analiseCarteira.js';

const hoje = '2026-12-16';
const cobertura = {
  faturamento: true, vendedores: true, vendas: true, recuperacao: true,
  vendasDesde: '2025-01-01', vendasAte: hoje, recuperacoesDesde: '2025-01-01', recuperacoesAte: hoje,
};
const grupo = { vendedores: ['A'], clienteChave: 'c1', cliente: 'Exemplo' };
const t = { ...grupo, id: 1, os: '471', vencimento: '2026-12-01', valor: 20.1, pago: 10, dias: 15, semChamado: true, diarioDisponivel: true };
const venda = { ...grupo, id: 5, numero: '471', dataAprovacao: '2026-02-01', valor: 100.5 };
const entrega = { ...grupo, id: 2, numero: '921', entregueEm: '2026-11-18', valor: 1000, saldo: 35.02 };
const credito = { ...grupo, id: 1, em: '2026-12-03', vencimento: '2026-12-01', valor: 1.45 };
function analisar(dados = {}, periodo = 'mes', ate = hoje) {
  const visao = { titulos: [], faturar: [], vendas: [], recuperacoes: [], filtros: {}, corte: '2025-01-01', ...dados, cobertura: { ...cobertura, ...dados.cobertura } };
  return analisarCarteira({ visao, hoje: ate, periodo });
}

test('doze meses contínuos, saldo líquido do título e só o que ainda falta faturar', () => {
  const { mensal, comparacao } = analisar({
    titulos: [t, { ...t, id: 2, valor: 0.2 }], faturar: [entrega],
  });
  assert.equal(mensal.length, 12);
  assert.equal(mensal[0].mes, '2026-01');
  assert.equal(mensal[10].mes, '2026-11');
  assert.equal(mensal[10].faturar, 35.02);
  assert.equal(mensal.at(-1).vencido, 20.3);
  assert.equal(mensal.at(-1).titulos, 2);
  assert.equal(mensal.at(-1).recuperado, 0);
  assert.equal(comparacao.atual.vencido, 20.3);
  assert.equal(comparacao.anterior.de, '2026-11-01');
  assert.equal(comparacao.anterior.ate, '2026-11-16');
  assert.equal(comparacao.anterior.faturar, 0);
});

test('semestre e ano até datas equivalentes, inclusive virada de ano e mês bissexto', () => {
  const comparar = (p, d) => {
    const { atual, anterior } = analisar({}, p, d).comparacao;
    return [atual.de, atual.ate, anterior.de, anterior.ate];
  };
  assert.deepEqual(comparar('semestre', hoje), ['2026-07-01', hoje, '2026-01-01', '2026-06-16']);
  assert.deepEqual(comparar('ano', hoje), ['2026-01-01', hoje, '2025-01-01', '2025-12-16']);
  assert.deepEqual(comparar('mes', '2024-03-30'), ['2024-03-01', '2024-03-30', '2024-02-01', '2024-02-29']);
  assert.deepEqual(comparar('mes', '2024-02-29'), ['2024-02-01', '2024-02-29', '2024-01-01', '2024-01-31']);
  assert.deepEqual(comparar('mes', '2026-01-01'), ['2026-01-01', '2026-01-01', '2025-12-01', '2025-12-01']);
});

test('só créditos comprovados, posteriores ao vencimento, sem supor quitação pelo recebimento parcial', () => {
  const { porVendedor: [v], mensal } = analisar({
    titulos: [t],
    recuperacoes: [
      credito, { ...credito, em: '2026-12-05', valor: 0.05 },
      ...['2026-12-01', '2026-11-29', '2026-11-31', '2026-12-17', ''].map(em => ({ ...credito, em })),
      { ...credito, valor: -10 }, { ...credito, valor: null },
    ],
  });
  assert.equal(v.vencido, t.valor);
  assert.equal(v.recuperado, 1.5);
  assert.equal(v.tempoResolucao, 3);
  assert.equal(v.titulosRecuperados, 1);
  assert.equal(mensal.at(-1).recebimentos, 2);
  assert.equal(mensal.at(-1).tempoResolucao, 3);
});

test('vínculo compartilhado é um grupo próprio e contatos são contados por cliente', () => {
  const { porVendedor } = analisar({
    titulos: [t, { ...t, id: 4, vencimento: '2026-12-11', dias: 5 }, { ...t, id: 2, vendedores: ['B', 'A'], valor: 12.5 }, { ...t, id: 3, vendedores: [], valor: 5 }],
    faturar: [entrega],
  });
  assert.deepEqual(porVendedor.map(v => v.chave), ['A', '__compartilhado__', '__sem__']);
  assert.deepEqual(porVendedor.map(v => v.vencido), [40.2, 12.5, 5]);
  assert.equal(porVendedor[0].mediaDias, 10);
  assert.equal(porVendedor[0].clientes, 1);
  assert.equal(porVendedor[0].semContato, 1);
  assert.equal(porVendedor[1].taxa, null);
});

test('base de aprovação inclui venda quitada e exclui do numerador O.S. aprovada fora do intervalo', () => {
  const { porVendedor: [v] } = analisar({
    titulos: [t, { ...t, id: 3, os: '899', valor: 120 }],
    vendas: [venda, { ...venda, id: 7, numero: '900' }, { ...venda, id: 8, numero: '899', dataAprovacao: '2025-10-10' }],
    filtros: { de: '2026-01-01', ate: hoje },
  });
  assert.equal(v.vencido, 140.1);
  assert.equal(v.vendido, 201);
  assert.equal(v.vencidoVendas, 20.1);
  assert.equal(v.taxa, 10);
  assert.match(v.baseVendas, /01\/01\/2026/);
});

test('fonte parcial, conflito, permuta ausente da base ou filtro incompatível não produzem taxa artificial', () => {
  for (const dados of [
    { cobertura: { vendasParciais: true } }, { cobertura: { vendas: false } },
    { cobertura: { titulosParciais: true } }, { filtros: { min: '1' } }, { filtros: { contato: 'com' } },
    { titulos: [{ ...t, valor: 101 }] }, { titulos: [{ ...t, os: 'aporte ref. OS 471' }] },
    { titulos: [{ ...t, os: '471, 222' }] }, { vendas: [venda, { ...venda, id: 21, valor: 300 }] },
    { vendas: [] }, { vendas: [{ ...venda, vendedores: ['B'] }] },
  ]) {
    const { porVendedor } = analisar({ titulos: [t], vendas: [venda], ...dados });
    assert.equal(porVendedor.find(v => v.chave === 'A').taxa, null, JSON.stringify(dados));
  }
});

test('sem diário, faturamento ou recuperação, a tela não inventa zeros', () => {
  const { porVendedor: [v], comparacao, mensal } = analisar({
    titulos: [{ ...t, diarioDisponivel: false, semChamado: null }],
    cobertura: { faturamento: false, recuperacao: false, vendas: false },
  });
  for (const r of [v, comparacao.atual, mensal.at(-1)]) {
    assert.equal(r.faturar, null);
    assert.equal(r.recuperado, null);
    assert.equal(r.parcial, true);
    assert.equal(r.vencido, 20.1);
  }
  assert.equal(v.semContato, null);
  assert.equal(v.vendido, null);
});

test('recorte anterior ao mês atual, cobertura mensal e comparação respeitam filtros e corte', () => {
  const { mensal, comparacao } = analisar({ filtros: { de: '2026-05-01', ate: '2026-05-31' } });
  assert.equal(mensal[0].mes, '2025-06');
  assert.equal(mensal.at(-1).mes, '2026-05');
  assert.equal(mensal[1].vencido, null);
  assert.equal(comparacao.anterior.vencido, null);
  assert.equal(comparacao.anterior.recuperado, null);
  assert.equal(comparacao.parcial, true);
  const r = analisar({ corte: '2026-06-01', cobertura: { recuperacoesDesde: '2026-07-16', recuperacoesAte: '2026-11-30' } });
  assert.equal(r.mensal[0].vencido, null);
  assert.equal(r.mensal[6].parcial, true);
  assert.equal(r.mensal[7].recuperado, 0);
  assert.equal(r.mensal[11].recuperado, null);
});

test('instante UTC na madrugada pertence ao dia correto em Brasília', () => {
  const { mensal } = analisar({ faturar: [{ ...entrega, entregueEm: '2026-12-01T01:00:00.000Z' }] });
  assert.equal(mensal[10].faturar, entrega.saldo);
  assert.equal(mensal[11].faturar, 0);
});

test('divergência de vendedores, títulos compartilhados e carteira incompleta impedem taxa subestimada', () => {
  for (const dados of [
    { titulos: [{ ...t, vendedores: ['B', 'A'] }] },
    { titulos: [{ ...t, vendedores: ['B'] }] },
    { titulos: [], cobertura: { titulos: false } },
  ]) {
    const { porVendedor } = analisar({ vendas: [venda], ...dados });
    assert.ok(porVendedor.every(v => v.taxa === null));
  }
});

test('venda paga elegível não desaparece porque não tem cobrança em aberto', () => {
  const { porVendedor: [v] } = analisar({ vendas: [venda] });
  assert.equal(v.vencido, 0);
  assert.equal(v.vendido, venda.valor);
  assert.equal(v.taxa, 0);
});

test('filtros operacionais não apresentam recuperação ou faturamento artificialmente em zero', () => {
  for (const filtros of [{ contato: 'sem' }, { situacao: 'vencida' }, { prioridade: 'alta' }]) {
    const { mensal, porVendedor: [v] } = analisar({ filtros, titulos: [t] });
    assert.equal(v.recuperado, null);
    assert.equal(v.faturar, null);
    assert.equal(mensal.at(-1).recuperado, null);
    assert.equal(mensal.at(-1).faturar, null);
  }
  const { porVendedor: [v] } = analisar({ filtros: { faixa: 'alta' }, titulos: [t], faturar: [entrega] });
  assert.equal(v.recuperado, null);
  assert.equal(v.faturar, entrega.saldo);
});

test('crédito observado em fonte parcial mantém subtotal e sinaliza meses sem cobertura', () => {
  const { mensal, porVendedor: [v] } = analisar({ recuperacoes: [credito], cobertura: { recuperacaoParcial: true } });
  assert.equal(v.recuperado, 1.45);
  assert.equal(v.parcialRecuperacao, true);
  assert.equal(mensal.at(-1).recuperado, 1.45);
  assert.equal(mensal.at(-2).recuperado, null);
  assert.equal(mensal.at(-1).parcialRecuperacao, true);
});

test('cada título abrange as suas O.S. uma só vez mesmo com vários vínculos válidos', () => {
  const { porVendedor: [v] } = analisar({
    titulos: [{ ...t, os: 'OS 471 + 472', numerosOS: ['471', '472'] }],
    vendas: [venda, { ...venda, id: 2, numero: '472' }],
  });
  assert.equal(v.vencidoVendas, 20.1);
  assert.equal(v.vendido, 201);
  assert.equal(v.taxa, 10);
});

test('dados inválidos não simulam pagamentos, vendas ou redução de saldo', () => {
  const { mensal, porVendedor: [v] } = analisar({
    vendas: [venda], titulos: [t, { ...t, valor: null, id: 2 }, { ...t, id: 3, valor: -100 }],
    faturar: [entrega, { ...entrega, entregueEm: '', saldo: 1000 }],
  });
  assert.equal(v.vencido, 20.1);
  assert.equal(v.faturar, entrega.saldo);
  assert.equal(mensal[11].vencido, 20.1);
  assert.equal(v.taxa, null);
  assert.equal(v.parcial, true);
});

test('só a origem comercial efetivamente disponível permite agrupar vendas e vendedores', () => {
  const r = analisar({ titulos: [t], cobertura: { vendedores: false } });
  assert.equal(r.mensal.at(-1).vencido, t.valor);
  assert.deepEqual(r.porVendedor, []);
  assert.ok(r.avisos.some(a => /vendedor/i.test(a)));
});

test('saldo ainda entra no cartão, mas título divergente e consulta defasada bloqueiam a taxa', () => {
  for (const dados of [{ titulos: [{ ...t, bloqueio: 'Parcelas divergentes' }] }, { desatualizada: true }]) {
    const r = analisar({ titulos: [t], vendas: [venda], ...dados });
    assert.equal(r.porVendedor[0].vencido, 20.1);
    assert.equal(r.porVendedor[0].taxa, null);
  }
});

test('erro do recorte não simula valores nem carteira vazia', () => {
  const { mensal, comparacao, porVendedor, avisos } = analisar({ titulos: [t], erro: 'Período inválido.' });
  assert.deepEqual(mensal, []);
  assert.deepEqual(porVendedor, []);
  assert.equal(comparacao, null);
  assert.ok(avisos.includes('Período inválido.'));
});

test('diário parcial informa a contagem conhecida sem presumir contato dos demais', () => {
  const { porVendedor: [v] } = analisar({
    titulos: [t, { ...t, id: 3, clienteChave: 'c2', semChamado: null, diarioDisponivel: false }],
  });
  assert.equal(v.clientes, 2);
  assert.equal(v.semContato, 1);
  assert.equal(v.semDiario, 1);
});

test('taxa não depende de chave de objeto herdada no nome do vendedor', () => {
  const { porVendedor: [v] } = analisar({ titulos: [{...t, vendedores: ['constructor']}], vendas: [{...venda, vendedores: ['constructor']}] });
  assert.equal(v.nome, 'constructor');
  assert.equal(v.taxa, 20);
});

test('um fim de filtro histórico no meio do mês não vira mês em curso', () => {
  const { mensal } = analisar({ filtros: { ate: '2026-06-14' } });
  assert.equal(mensal[11].emAndamento, false);
  assert.equal(mensal[11].ate, '2026-06-14');
  assert.equal(mensal[11].recorteParcial, true);
  assert.equal(analisar().mensal.at(-1).emAndamento, true);
});

test('o subtotal de vendas observado em consulta parcial vem identificado', () => {
  const { porVendedor: [v] } = analisar({ vendas: [venda], cobertura: { vendasParciais: true } });
  assert.equal(v.vendido, 100.5);
  assert.equal(v.parcialVendas, true);
  assert.equal(v.taxa, null);
});

test('carteira sem vencidos e sem histórico disponível não informa contagem de contatos', () => {
  const { porVendedor: [v] } = analisar({ vendas: [venda], diario: false });
  assert.equal(v.clientes, 0);
  assert.equal(v.semContato, null);
});

test('total do vendedor soma só os dois saldos em centavos e fica indisponível quando falta uma fonte', () => {
  const dados = { titulos: [t], faturar: [entrega], recuperacoes: [credito] };
  const { porVendedor: [v] } = analisar(dados);
  assert.equal(v.dinheiroParado, 55.12);
  const semEntrega = analisar({ ...dados, cobertura: { faturamento: false } }).porVendedor[0];
  assert.equal(semEntrega.dinheiroParado, null);
  assert.equal(semEntrega.vencido, 20.1);
});

test('recorte só de cobrança não traz vendedores ou vendas de fora dos títulos selecionados', () => {
  for (const recorte of [
    { exclusivo: true }, { filtros: { marcacao: 'pendentes' } }, { filtros: { marcacao: 'reincidentes' } },
    { filtros: { contato: 'sem' } }, { filtros: { situacao: 'vencida' } }, { filtros: { prioridade: 'alta' } },
  ]) {
    const dados = {
      ...recorte, titulos: [t], faturar: [entrega], recuperacoes: [credito],
      vendas: [venda, { ...venda, id: 84, numero: '999', vendedores: ['Outro'] }],
    };
    const a = analisar(dados);
    assert.equal(a.exclusivo, true);
    assert.deepEqual(a.porVendedor.map(v => v.chave), ['A']);
    const [v] = a.porVendedor;
    assert.equal(v.vencido, t.valor);
    assert.deepEqual(v.linhas.map(l => l.tipo), ['vencido']);
    for (const campo of ['vendido', 'baseVendas', 'vencidoVendas', 'taxa', 'recuperado', 'faturar', 'dinheiroParado']) {
      assert.equal(v[campo], null, campo);
    }
    assert.deepEqual(analisar({ ...dados, titulos: [] }).porVendedor, []);
  }
});

test('meses ocultos pelo início do recorte não se confundem com meses sem movimento', () => {
  const { mensal } = analisar({ filtros: { de: '2026-06-08', ate: '2026-08-12' } });
  const [maio, junho, julho, agosto] = mensal.slice(-4);
  assert.equal(maio.foraDoFiltro, true);
  assert.equal(maio.vencido, null);
  assert.equal(junho.foraDoFiltro, false);
  assert.equal(junho.recorteParcial, true);
  assert.equal(junho.inicioRecorte, '2026-06-08');
  assert.equal(junho.parcial, true);
  assert.equal(julho.recorteParcial, false);
  assert.equal(julho.vencido, 0);
  assert.equal(agosto.foraDoFiltro, false);
  assert.equal(agosto.recorteParcial, true);
  assert.equal(agosto.parcial, true);
});

test('restrição do mês atual no meio do período é distinta de mês em curso', () => {
  const padrao = analisar().mensal.at(-1);
  assert.equal(padrao.emAndamento, true);
  assert.equal(padrao.recorteParcial, false);
  const limitado = analisar({ filtros: { de: '2026-12-04', ate: hoje } }).mensal.at(-1);
  assert.equal(limitado.emAndamento, true);
  assert.equal(limitado.recorteParcial, true);
  assert.equal(limitado.inicioRecorte, '2026-12-04');
});

test('vendas disponíveis não simulam saldo conhecido em fontes parciais sem lançamentos', () => {
  const { mensal, porVendedor: [v], comparacao } = analisar({
    vendas: [venda], cobertura: { parcial: true, titulosParciais: true, recuperacaoParcial: true },
  });
  for (const resumo of [mensal.at(-1), v, comparacao.atual]) {
    for (const campo of ['vencido', 'titulos', 'faturar', 'entregas', 'recuperado', 'recebimentos']) {
      assert.equal(resumo[campo], null, campo);
    }
    assert.equal(resumo.parcial, true);
  }
  assert.equal(v.dinheiroParado, null);
  assert.equal(v.vendido, venda.valor);
});
