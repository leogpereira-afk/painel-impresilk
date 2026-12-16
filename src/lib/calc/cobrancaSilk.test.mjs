import assert from 'node:assert/strict';
import test from 'node:test';
import { PESOS_SILK, filtrarCobranca, validarPesos } from './cobrancaSilk.js';

const hoje = '2026-12-16';
const corte = '2025-01-01';
const pesos = (campos) => ({ tempo: 0, valor: 0, promessa: 0, contato: 0, reincidencia: 0, ...campos });
const dataAtraso = dias => new Date(Date.parse(hoje + 'T12:00:00Z') - dias * 86400000).toISOString().slice(0, 10);
function titulo(id, cliente, valor, dias, vendedores = [], outros = {}) {
  return {
    id, cliente, clienteChave: 'nome:' + cliente, valor, dias, vencimento: dataAtraso(dias),
    emissao: dataAtraso(dias + 10), nf: String(id), os: '10' + id, vendedores,
    vendedor: vendedores.join(', '), ...outros,
  };
}
function os(id, saldo, dias, outros = {}) {
  return {
    id, numero: String(100 + id), cliente: 'Exemplo', clienteChave: 'exemplo', saldo, valor: 900,
    dias, entregueEm: dataAtraso(dias), vendedores: ['Ana'], ...outros,
  };
}
const a = titulo(1, 'Álfa', 40, 30, ['Ana']);
const b = titulo(2, 'Álfa', 60, 5, ['Bia', 'Ana']);
const c = titulo(3, 'Beta', 200, 10);
const diario = {
  ALFA: {
    prioridade: 'baixa',
    chamados: { ligacao: { data: dataAtraso(10), situacao: 'prometeu', promessa: dataAtraso(9) } },
  },
  BETA: { prioridade: 'alta' },
};
const modelo = {
  titulos: [a, b, c],
  faturar: [os(4, 15, 2), os(5, 180, 30)],
  revisao: [os(6, 191, 14)],
  recuperacoes: [{ ...a, em: dataAtraso(3), valor: 20 }],
  vendas: [{ ...a, dataAprovacao: dataAtraso(5), valor: 800 }],
};
const ver = (filtros = {}, opcoes = {}) =>
  filtrarCobranca({ base: modelo, hoje, corte, filtros, cobrancas: diario, ...opcoes });
const ids = lista => lista.map(x => x.id);

test('pesos completos, numéricos e com soma 100, inclusive centésimos', () => {
  assert.deepEqual(PESOS_SILK, pesos({ tempo: 30, valor: 25, promessa: 20, contato: 15, reincidencia: 10 }));
  for (const v of [PESOS_SILK, pesos({ valor: 100 }), pesos({ valor: 66.66, tempo: 33.34 })])
    assert.equal(validarPesos(v), true);
  for (const v of [null, {}, { tempo: 100 }, pesos({ valor: -1, tempo: 101 }), pesos({ valor: 99.99 }),
    pesos({ tempo: NaN }), pesos({ tempo: Infinity }), pesos({ tempo: 0.001, contato: 99.999 })])
    assert.equal(validarPesos(v), false);
});

test('Silk é por cliente. Soma o saldo visível sem subtrair novamente o pagamento', () => {
  const t = { ...a, valorTitulo: 90, pago: 50 };
  const r = ver({}, { base: { titulos: [t, b, c] } });
  const cartao = r.carteira.find(x => x.cliente === a.cliente);
  assert.equal(cartao.valor, 100);
  assert.equal(cartao.maiorAtraso, 30);
  assert.equal(cartao.promessaVencida, true);
  assert.equal(cartao.prioridade, 'baixa');
  assert.equal(cartao.silk.pontos, 68); // 10 + 12,5 + 20 + 15 + 10
  assert.equal(cartao.silk.faixa, 'alta');
  assert.ok(cartao.silk.motivos.length >= 5);
  for (const t of cartao.titulos) {
    assert.equal(t.silk.pontos, cartao.silk.pontos);
    assert.equal(t.semChamado, false);
    assert.equal(t.diarioDisponivel, true);
  }
  assert.deepEqual(ver({ ordem: 'manual' }).carteira.map(x => x.cliente), ['Beta', 'Álfa']);
});

test('referência de valor não se move ao filtrar e a faixa acompanha o cartão recalculado', () => {
  const opcoes = { pesos: pesos({ valor: 100 }) };
  const r = ver({ busca: 'alfa' }, opcoes);
  assert.equal(r.carteira[0].silk.pontos, 50);
  assert.equal(r.carteira[0].silk.faixa, 'atencao');
  assert.deepEqual(ids(ver({ busca: 'alfa', faixa: 'atencao', ordem: 'menor' }, opcoes).titulos), [1, 2]);
  assert.equal(ver({ busca: 'alfa', max: '40', faixa: 'atencao' }, opcoes).titulos.length, 0);
  const menor = ver({ busca: 'alfa', max: '40' }, opcoes).carteira[0];
  assert.equal(menor.silk.pontos, 20);
  assert.equal(menor.valor, 40);
  assert.equal(menor.silk.faixa, 'acompanhamento');
  assert.equal(ver({ busca: 'beta' }, opcoes).carteira[0].silk.faixa, 'critico');
});

test('dias e contatos seguem a configuração, sem inventar data na ausência do diário', () => {
  const opcoes = { pesos: pesos({ tempo: 50, contato: 50 }), config: { faixasIdade: [10, 50], parametros: { diasEscala: 20 } } };
  assert.equal(ver({ busca: 'alfa' }, opcoes).carteira[0].silk.pontos, 55);
  const desconhecido = ver({}, { cobrancas: null });
  for (const c of desconhecido.carteira) {
    assert.equal(c.diarioDisponivel, false);
    assert.equal(c.semChamado, null);
    assert.equal(c.promessaVencida, null);
    assert.equal(c.silk.liberarMensagem, false);
  }
  for (const contato of ['com', 'sem'])
    assert.deepEqual(ver({ contato }, { cobrancas: null }).titulos, []);
});

test('parcelas da mesma NF e números ausentes sem outra O.S. não provam reincidência', () => {
  const op = { pesos: pesos({ reincidencia: 100 }) };
  assert.equal(ver({ busca: 'alfa' }, op).carteira[0].silk.pontos, 100);
  for (const nf of [a.nf, '', null]) {
    const r = ver({}, { ...op, base: { titulos: [a, { ...b, nf, os: a.os }] } });
    assert.notEqual(r.carteira[0].silk.pontos, 100);
  }
});

test('seleção de vendedores inclui compartilhados uma vez, com grupo próprio e opção sem vínculo', () => {
  const por = vendedores => ids(ver({ vendedores, ordem: 'menor' }).titulos);
  assert.deepEqual(por(['Ana', 'Bia']), [1, 2]);
  assert.deepEqual(por(['Bia']), [2]);
  assert.deepEqual(por(['__compartilhado__']), [2]);
  assert.deepEqual(por(['__sem__']), [3]);
  assert.deepEqual(por(['ana']), []);
  assert.equal(ver({ vendedores: ['Bia'] }).carteira[0].valor, 60);
});

test('corte histórico só é removido por data explícita. Filtros de dia e valor são inclusivos', () => {
  const op = { base: { titulos: [a, b, c, titulo(8, 'Antiga', 300, 800, [], { antiga: true })] } };
  assert.equal(ver({ busca: 'antiga' }, op).titulos.length, 0);
  assert.deepEqual(ids(ver({ de: dataAtraso(800), ate: dataAtraso(800) }, op).titulos), [8]);
  assert.deepEqual(ids(ver({ min: '60', max: '60', diasMin: '5', diasMax: '5' }, op).titulos), [2]);
  assert.deepEqual(ids(ver({ de: dataAtraso(10), ate: dataAtraso(5), ordem: 'maior' }).titulos), [3, 2]);
  assert.deepEqual(ver({ min: '80', max: '50' }).titulos, []);
});

test('filtros próprios da cobrança e da baixa preservam as bases de cada indicador', () => {
  for (const f of [{ situacao: 'vencida' }, { contato: 'com' }, { prioridade: 'baixa' }]) {
    const r = ver(f);
    assert.equal(r.titulos.length, 2);
    assert.equal(r.carteira.length, 1);
    assert.equal(r.faturar.length, 0);
    assert.equal(r.recuperacoes.length, 0);
    assert.equal(r.vendas.length, 1);
  }
  assert.deepEqual(ids(ver({ min: '20', max: '20' }).recuperacoes), [1]);
  assert.equal(ver({ min: '20.01' }).recuperacoes.length, 0);
  assert.equal(ver({ diasMin: '1' }).recuperacoes.length, 0);
  assert.equal(ver({ faixa: 'alta' }).recuperacoes.length, 0);
  assert.equal(ver({ de: dataAtraso(4) }).recuperacoes.length, 1);
  assert.equal(ver({ de: dataAtraso(4) }).vendas.length, 0);
  assert.equal(ver({ min: '999' }).vendas.length, 1);
  assert.deepEqual(ids(ver({ min: '15', max: '15' }).faturar), [4]);
});

test('ordem dos cartões usa o extremo certo de vencimento, títulos têm ordenação própria', () => {
  const r = ver({ ordem: 'novas' });
  assert.deepEqual(ids(r.titulos), [2, 3, 1]);
  assert.deepEqual(ids(r.carteira[0].titulos), [2, 1]);
  assert.equal(r.carteira[0].cliente, 'Álfa');
  assert.deepEqual(ids(ver({ ordem: 'antigas' }).titulos), [1, 3, 2]);
  assert.equal(ver({ ordem: 'antigas' }).carteira[0].cliente, 'Álfa');
  assert.deepEqual(ids(ver({ ordem: 'atraso' }).titulos), [1, 3, 2]);
  assert.deepEqual(ids(ver({ ordem: 'menor' }).titulos), [1, 2, 3]);
  assert.deepEqual(ids(ver({ ordem: 'maior' }).titulos), [3, 2, 1]);
  assert.deepEqual(ids(ver({ ordem: 'manual' }).titulos).slice(0, 1), [3]);
  assert.deepEqual(ids(ver({ ordem: 'cliente' }).titulos).slice(-1), [3]);
});

test('orientações de conferência nunca geram texto para cobrar o cliente', () => {
  const chamados = [
    { situacao: 'pagou' }, { situacao: 'contestou' }, { situacao: 'prometeu', promessa: hoje },
    { situacao: 'prometeu', promessa: '2026-12-26' }, { situacao: 'prometeu' },
    { data: '2026-12-30' }, { data: hoje },
  ];
  for (const ch of chamados) {
    const cobrancas = { ALFA: { chamados: { x: { data: dataAtraso(2), ...ch } } } };
    const { silk } = ver({ busca: 'alfa' }, { cobrancas }).carteira[0];
    assert.equal(silk.liberarMensagem, false);
    assert.ok(silk.acao);
    assert.equal(silk.email + silk.whatsapp, '');
  }
  for (const campo of [{ grupo: 'interna' }, { tag: 'disputa' }, { tag: 'nfNaoEnviada' }, { bloqueio: 'vínculo' }, { ambiguo: true }]) {
    const r = ver({}, { base: { titulos: [a, { ...b, ...campo }] }, cobrancas: {} });
    assert.equal(r.carteira[0].silk.liberarMensagem, false);
    assert.ok(r.titulos.every(t => !t.silk.liberarMensagem));
  }
});

test('rascunhos genéricos não levam contato, documento, comentários nem campos do ERP', () => {
  const base = { titulos: [{ ...a, cnpj: '11111111111111', observacao: 'texto interno' }] };
  const cobrancas = { ALFA: { chamados: { x: { data: dataAtraso(3), situacao: 'semResposta', contato: 'Peter', resumo: 'anotação privada' } } } };
  const { silk } = ver({}, { base, cobrancas }).carteira[0];
  assert.equal(silk.liberarMensagem, true);
  for (const texto of [silk.email, silk.whatsapp]) {
    assert.match(texto, /Impresilk/);
    assert.doesNotMatch(texto, /Peter|texto interno|anotação privada|11111111111111|Álfa/);
  }
});

test('não faturadas têm régua interna, sem herdar promessa, pagamento ou pedido ao cliente', () => {
  const r = ver({}, { pesos: pesos({ tempo: 25, valor: 25, promessa: 50 }) });
  const e = r.faturar.find(x => x.id === 5);
  assert.equal(e.silk.pontos, 67); // 30/90 do tempo e todo o peso do saldo, divididos pelos 50 aplicáveis.
  assert.equal(e.silk.liberarMensagem, false);
  for (const s of [e.silk.email, e.silk.whatsapp]) {
    assert.match(s, /faturamento/i);
    assert.doesNotMatch(s, /cobrar|em atraso|promess|inadimpl/i);
  }
  const { silk } = ver({}, { pesos: pesos({ promessa: 100 }) }).faturar[0];
  assert.equal(silk.pontos, null);
  assert.equal(silk.faixa, 'indisponivel');
});

test('a base permanece intacta, inclusive em recortes aplicados em sequência', () => {
  const original = structuredClone({ modelo, diario });
  for (const ordem of ['silk', 'maior', 'novas', 'manual']) ver({ ordem });
  assert.deepEqual({ modelo, diario }, original);
});

test('um filtro não libera cobrança quando outro título da carteira tem divergência', () => {
  const base = { titulos: [a, { ...b, bloqueio: 'Conferir vínculo' }] };
  const r = ver({ max: '40' }, { base, cobrancas: {} });
  assert.equal(r.carteira[0].valor, 40);
  assert.equal(r.carteira[0].silk.liberarMensagem, false);
});

test('limites exatos das faixas e arredondamento da pontuação final', () => {
  const casos = [[39, 'acompanhamento'], [40, 'atencao'], [60, 'alta'], [80, 'critico'], [120, 'critico']];
  for (const [dias, faixa] of casos) {
    const base = { titulos: [titulo(1, 'Exemplo', 80, dias)] };
    const [c] = ver({}, { base, pesos: pesos({ tempo: 100 }), config: { faixasIdade: [100] } }).carteira;
    assert.equal(c.silk.faixa, faixa);
    assert.equal(c.silk.pontos, Math.min(dias, 100));
  }
});

test('o corte de vencimento e aprovação não apaga uma baixa nem a fila interna', () => {
  const base = {
    titulos: [titulo(30, 'Exemplo', 100, 800)],
    faturar: [os(31, 80, 800)],
    vendas: [{ ...a, dataAprovacao: dataAtraso(800) }],
    recuperacoes: [{ ...b, em: dataAtraso(800) }],
  };
  const r = ver({}, { base });
  assert.deepEqual(r.titulos, []);
  assert.deepEqual(r.vendas, []);
  assert.equal(r.recuperacoes.length, 1);
  assert.equal(r.faturar.length, 1);
  assert.equal(ver({ ate: dataAtraso(800) }, { base }).vendas.length, 1);
});

test('sem NF só pontua repetição com duas referências comerciais seguras e independentes', () => {
  const avaliar = campos => ver({}, {
    base: { titulos: [{ ...a, nf: '', numerosOS: ['101', '102'] }, { ...b, numerosOS: ['103'], ...campos }] },
    pesos: pesos({ reincidencia: 100 }),
  }).carteira[0].silk.pontos;
  assert.equal(avaliar({}), 100);
  assert.equal(avaliar({ bloqueio: 'Vínculo pendente' }), 0);
  assert.equal(avaliar({ numerosOS: ['102', '103'] }), 0);
});

test('o retorno sem resposta mantém a conferência de pagamento, contestação e promessa', () => {
  for (const situacao of ['prometeu', 'pagou', 'contestou']) {
    const cobrancas = { ALFA: { chamados: {
      antes: { data: dataAtraso(5), situacao, promessa: situacao === 'prometeu' ? hoje : '' },
      depois: { data: dataAtraso(2), situacao: 'semResposta' },
    } } };
    const [cartao] = ver({ busca: 'alfa' }, { cobrancas }).carteira;
    assert.equal(cartao.silk.liberarMensagem, false);
    assert.equal(cartao.diasSemContato, 2);
    assert.equal(cartao.ultimo.situacao, 'semResposta');
    assert.equal(cartao.desfecho.situacao, situacao);
  }
});

test('títulos sem cliente identificado não compartilham o diário de um nome genérico', () => {
  const base = { titulos: [{ ...a, cliente: 'Cliente não identificado', clienteChave: 'titulo:1' }] };
  const [c] = ver({}, { base, cobrancas: { 'CLIENTE NAO IDENTIFICADO': { prioridade: 'alta' } } }).carteira;
  assert.equal(c.chaveDiario, null);
  assert.equal(c.prioridade, null);
  assert.equal(c.silk.liberarMensagem, false);
});

test('não liberar rascunho com marcação futura nem pendência interna de outro título', () => {
  const base = { titulos: [{ ...a, cobrado: true, cobradoHa: -1 }] };
  const [c] = ver({}, { base, cobrancas: { ALFA: { chamados: {
    tentativa: { data: dataAtraso(3), situacao: 'semResposta' },
  } } } }).carteira;
  assert.equal(c.silk.liberarMensagem, false);
});

test('os pontos mostrados nas razões somam o total para pesos fracionários nas duas filas', () => {
  const pesos = { tempo: 30.01, valor: 24.99, promessa: 20, contato: 15, reincidencia: 10 };
  const r = ver({}, { pesos });
  for (const x of [...r.faturar, ...r.carteira]) {
    assert.equal(x.silk.motivos.reduce((s, m) => s + parseInt(m, 10), 0), x.silk.pontos);
  }
});

test('a tentativa de hoje em outro título do mesmo cliente continua valendo ao trocar o vendedor', () => {
  const base = { titulos: [{ ...a, cobrado: true, cobradoHa: 0 }, b, c] };
  const [cartao] = ver({ vendedores: ['Bia'] }, { base, cobrancas: {} }).carteira;
  assert.equal(cartao.semChamado, false);
  assert.equal(cartao.diasSemContato, 0);
  assert.equal(cartao.silk.liberarMensagem, false);
  assert.equal(cartao.valor, 60);
  assert.deepEqual(ids(cartao.titulos), [2]);
  assert.deepEqual(ids(ver({ contato: 'sem' }, { base, cobrancas: {} }).titulos), [3]);
  assert.deepEqual(ids(ver({ contato: 'sem', vendedores: ['Bia'] }, { base, cobrancas: {} }).titulos), []);
});

test('a troca de vendedor não mistura marcas entre clientes nem inventa a data da tentativa', () => {
  const base = { titulos: [{ ...a, cobrado: true, cobradoHa: null }, b, c] };
  const [cartao] = ver({ vendedores: ['Bia'] }, { base, cobrancas: {} }).carteira;
  assert.equal(cartao.semChamado, false);
  assert.equal(cartao.diasSemContato, null);
  assert.equal(cartao.silk.pontos, null);
  assert.equal(cartao.silk.liberarMensagem, false);
  assert.equal(ver({ busca: 'beta' }, { base, cobrancas: {} }).carteira[0].semChamado, true);
});
