import test from 'node:test';
import assert from 'node:assert/strict';
import { relatorioCobrancas } from './relatorioCobrancas.js';

const hoje = '2026-12-30';
const data = atraso => new Date(Date.parse(hoje) - atraso * 86400000).toISOString().slice(0, 10);
const ordem = (numero, extra) => ({ numero: String(numero), id: 'o' + numero, cliente: 'Loja Azul',
  vendedor: 'Bia', empresaNome: 'Oficina', tipo: 'Normal', valor: 100, data: data(17), sinalPago: 0, ...extra });
const titulo = (id, atraso, extra) => ({ id: String(id), cliente: 'Loja Azul', os: '', nf: '', valor: 20.01,
  situacao: 'aberto', vencimento: data(atraso), pago: 0, ...extra });
const base = (ordens, recebiveis, extra) => ({ hoje, ordens, recebiveis,
  resposta: { temPagos: true, desdeDados: '2024-01-01', consultadas: ordens.map(o => o.numero),
    permutaDaOS: {}, pagosPorOS: {}, abertos: recebiveis.filter(t => t.os), ...extra } });
const linhas = secao => secao.grupos.flatMap(g => g.linhas);

test('datas sem corte, inclusive 2021, hoje e dias 1 a 7 do outro ano, com seis faixas contíguas', () => {
  const atrasos = [1, 30, 31, 60, 61, 90, 91, 180, 181, 365, 366, 2000, 0, -1, -7, -8];
  const entrada = base([], atrasos.map((a, i) => titulo(i + 1, a)));
  const r = relatorioCobrancas(entrada);
  assert.deepEqual(r.faixas.map(f => [f.quantidade, f.centavos]), Array(6).fill([2,4002]));
  assert.equal(r.vencidos.centavos, 12 * 2001);
  assert.deepEqual(linhas(r.vencidos).map(l => l.dias), atrasos.slice(0, 12).reverse());
  assert.equal(r.hojeTitulos.quantidade, 1);
  assert.deepEqual(linhas(r.proximos).map(l => l.dias), [-1, -7]);
});

test('só inclui venda normal, com zero recebido, sem permuta, e abate até títulos fora dos próximos sete dias', () => {
  const entrada = base([
    ordem(1), ordem(2, { tipo: 'Retrabalho' }), ordem(3, { cancelada: true }), ordem(4),
    ordem(5, { sinalPago: 20 }), ordem(6, { tipo: 'Amostra' }), ordem(7), ordem(8), ordem(9),
    ordem(10, { data: '2023-04-20' }), ordem(11, { status: 'Cancelado' }), ordem(12, { tipo: '' }),
  ], [titulo(1, -45, { os: '1', valor: 75.22 }), titulo(2, 5, { os: '5', pago: 20, valor: 50 })],
  { permutaDaOS: { o4: 'Troca' }, pagosPorOS: { 7: [100,0,0], 8: [99,0,0], 9: [99.95,0,0] } });
  const r = relatorioCobrancas(entrada);
  assert.deepEqual(linhas(r.os).map(l => [l.numero, l.centavos]), [['1',2478]]);
  assert.equal(r.proximos.quantidade, 0);
  assert.equal(r.vencidos.centavos, 5000);
  assert.deepEqual(r.parciais, { quantidade: 2, centavos: 3100 });
});

test('venda repetida, títulos coletivos e sem vínculo só entram em um recorte cada', () => {
  const ordens = [ordem(1), ordem(2, { vendedor: 'Rui' }), ordem(3), ordem(3, { id: 'o3b', vendedor: 'Rui' }),
    ordem(4, { interna: true }), ordem(5, { vendedor: '' }), ordem(6, { vendedor: ' BIA ', sinalPago: 25 })];
  const ts = [titulo(1, 10, { os: '1-2', valor: 80 }), titulo(2, 10, { os: '20' }),
    titulo(3, -2, { os: '1', valor: 10 }), titulo(4, 0, { os: '2', valor: 20 })];
  const entrada = base(ordens, ts, { abertos: [1,2].map(n => ({ ...ts[0], os: String(n), valor: 40,
    compartilhado: true })).concat(ts.slice(2)) });
  const antes = JSON.stringify(entrada);
  const r = relatorioCobrancas(entrada);
  assert.deepEqual(r.vendedores, ['Bia','Rui','Sem vendedor identificado','Vários vendedores']);
  assert.equal(r.vencidos.quantidade, 2);
  assert.equal(r.vencidos.centavos, 10001);
  assert.deepEqual(r.internas, { quantidade: 1, centavos: 10000 });
  const partes = r.vendedores.map(vendedor => relatorioCobrancas({ ...entrada, vendedor }));
  for (const s of ['os', 'vencidos', 'proximos', 'hojeTitulos', 'internas', 'parciais', 'pagas']) {
    for (const k of ['quantidade','centavos']) assert.equal(partes.reduce((a, p) => a + p[s][k], 0), r[s][k]);
  }
  assert.equal(partes[3].os.centavos, 20000);
  assert.equal(partes[3].vencidos.centavos, 8000);
  assert.equal(partes[2].vencidos.centavos, 2001);
  assert.equal(JSON.stringify(entrada), antes);
});

test('ordenação, empresa, NF, sinal de interna e aviso de excesso mesmo com baixa parcial', () => {
  const ts = [titulo(4, 1, { os: '1', valor: 30, pago: 85, nf: '007' }), titulo(5, 3), titulo(6, 1, { cliente: 'Outra' })];
  const r = relatorioCobrancas(base([ordem(1), ordem(2), ordem(3, { data: data(5) }), ordem(4, { cliente: 'Outra' })],
    ts, { cobranca: { entregasPorId: { o3: { interna: true } } } }));
  assert.deepEqual(linhas(r.os).map(l => l.numero), ['3', '2', '4']);
  assert.deepEqual(linhas(r.vencidos).map(l => l.id), ['5', '4', '6']);
  const linha = linhas(r.vencidos)[1];
  assert.equal(linha.nf, '007');
  assert.equal(linha.empresa, 'Oficina');
  assert.match(linha.alerta, /pagos/);
  assert.equal(r.internas.quantidade, 1);
});

test('rateio não confirmado e divergência de fontes não criam nova cobrança', () => {
  const t = titulo(1, 3, { os: '1-2', valor: 50 });
  const entrada = base([ordem(1), ordem(2), ordem(3), ordem(4)], [t, titulo(2, 4, { os: '3' })],
    { semRateio: ['1','2'], abertos: [], consultadas: ['1','2','3'] });
  const r = relatorioCobrancas(entrada);
  assert.equal(r.vencidos.centavos, 7001);
  assert.equal(r.os.quantidade, 0);
  assert.match(linhas(r.vencidos)[1].alerta, /rateio/);
  assert.ok(r.avisos.length);
  assert.equal(relatorioCobrancas({ ...entrada, resposta: null }).os.quantidade, 0);
});

test('duplicata idêntica entra uma vez e conflito recebe aviso, sem alterar um valor válido', () => {
  const t = titulo(1, 3), outro = titulo(2, 1);
  const r = relatorioCobrancas(base([], [t, { ...t }, outro, { ...outro, valor: 50 }, titulo(3, 2, { situacao: 'Pago' })]));
  assert.equal(r.vencidos.centavos, 2001);
  assert.ok(r.avisos.length);
});

test('um título compartilhado sem parcelas individuais não é atribuído ao primeiro vendedor', () => {
  const entrada = base([ordem(1001), ordem(1002, { vendedor: 'Ana' })],
    [titulo(5, 3, { os: 'OS 1001 1002' })], { semRateio: ['1001','1002'], abertos: [] });
  const r = relatorioCobrancas(entrada);
  assert.equal(r.os.quantidade, 0);
  assert.deepEqual(r.vendedores, ['Sem vendedor identificado']);
  assert.equal(relatorioCobrancas({ ...entrada, vendedor: 'Bia' }).vencidos.quantidade, 0);
});

test('O.S. que consta como paga sai dos não faturados, dos totais e das internas, sem sumir o aviso do título aberto', () => {
  const entrada = base([
    ordem(1), ordem(2), ordem(3, { interna: true }), ordem(4, { vendedor: 'Rui' }), ordem(5),
  ], [titulo(1, 4, { os: '5', valor: 100 })], {
    cobranca: { entregasPorId: {
      o1: { statusFinanceiro: 'Pago' },
      o2: { statusFinanceiro: 'Não faturada' },
      o3: { statusFinanceiro: 'Paga' },
      o4: { statusFinanceiro: 'Pagamento sinal' },
      o5: { statusFinanceiro: 'Pago' },
    } },
  });
  const r = relatorioCobrancas(entrada);
  assert.deepEqual(linhas(r.os).map(l => l.numero).sort(), ['2', '4']);
  assert.equal(r.os.quantidade, 2);
  assert.equal(r.os.centavos, 20000);
  assert.deepEqual(r.pagas, { quantidade: 2, centavos: 20000 });
  assert.equal(r.internas.quantidade, 0);
  assert.ok(linhas(r.os).every(l => !/consta como paga/.test(l.alerta)));
  assert.match(linhas(r.vencidos)[0].alerta, /consta como paga/);
  const rui = relatorioCobrancas({ ...entrada, vendedor: 'Rui' });
  assert.deepEqual(linhas(rui.os).map(l => l.numero), ['4']);
  assert.deepEqual(rui.pagas, { quantidade: 0, centavos: 0 });
  const bia = relatorioCobrancas({ ...entrada, vendedor: 'Bia' });
  assert.deepEqual(linhas(bia.os).map(l => l.numero), ['2']);
  assert.deepEqual(bia.pagas, { quantidade: 2, centavos: 20000 });
});

test('CNPJ divergente ou descrição não comercial nunca escolhe o vendedor pelo nome do cliente', () => {
  const entrada = base([ordem(23, { cnpj: '00000000000001' })],
    [titulo(5, 3, { os: '23', cnpj: '00000000000002' }), titulo(6, 3, { os: 'APORTE OS 23' })],
    { abertos: [{ id: '5', os: '23', valor: 20.01 }] });
  const r = relatorioCobrancas(entrada);
  assert.equal(r.vencidos.quantidade, 2);
  assert.ok(linhas(r.vencidos).every(l => l.vendedor === 'Sem vendedor identificado' && l.alerta));
});
