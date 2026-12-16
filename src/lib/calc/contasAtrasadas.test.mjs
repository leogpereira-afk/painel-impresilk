/* Os casos que fazem a cobrança mentir. É a tela em que se liga para cliente
 * citando número: o pior erro possível é cobrar R$ 28 mil de quem deve 7.
 *   node --test src/lib/calc/contasAtrasadas.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { atrasouDeNovo, calcContasAtrasadas } from "./contasAtrasadas.js";

/* O calc usa o relógio de verdade, então as datas dos casos são RELATIVAS a
   hoje -- teste com data fixa passaria hoje e apodreceria em silêncio. */
const iso = (d) => d.toISOString().slice(0, 10);
const diasAtras = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };

const CONFIG = {
  motivosAtraso: [
    { id: "esqueceu", nome: "Esqueceu", grupo: "cliente" },
    { id: "nota-errada", nome: "Nota errada", grupo: "interna" },
  ],
  gruposCausa: [
    { id: "cliente", nome: "Do cliente" },
    { id: "interna", nome: "Nossa" },
  ],
  parametros: { dataCorteAtrasados: "2024-01-01", diasEscala: 10, dsoMeta: 45, dsoAlerta: 60 },
};

const titulo = (id, extra = {}) => ({
  id, cliente: "CLIENTE A", cnpj: "11222333000144", nf: `nf-${id}`, os: "",
  valor: 100, vencimento: diasAtras(10), emissao: diasAtras(40), ...extra,
});

test("pagamento parcial: o total cobra o RESTA, e a conta viaja para a tela", () => {
  /* O caso real que custou R$ 46 mil cobrados a mais: valor já vem abatido
     pela carga, e valorTitulo/pago vão juntos para a tela MOSTRAR a conta. */
  const vm = calcContasAtrasadas(
    [titulo(1, { valor: 7000, valorTitulo: 28000, pago: 21000 })], {}, CONFIG);
  assert.equal(vm.kpis.totalAtrasado, 7000, "cobra o resta, nunca o cheio");
  assert.equal(vm.titulos[0].valorTitulo, 28000);
  assert.equal(vm.titulos[0].pago, 21000);
});

test("título antigo (antes do corte) sai dos totais mas não some da verdade", () => {
  const vm = calcContasAtrasadas([
    titulo(1, { valor: 500 }),
    titulo(2, { valor: 9000, vencimento: "2022-05-10" }),   // calote de 2022
  ], {}, CONFIG);
  assert.equal(vm.kpis.totalAtrasado, 500, "o calote não infla o número do dia");
  assert.equal(vm.qtdAtivos, 1);
  assert.equal(vm.antigas.qtd, 1, "mas a tela sabe que ele existe");
  assert.equal(vm.antigas.valor, 9000);
  assert.equal(vm.titulos.length, 2, "e ele continua acessível quando o gestor pedir");
});

test("três parcelas vencidas da MESMA NF valem uma — reincidente é quem atrasa de novo, não quem parcelou", () => {
  const vm = calcContasAtrasadas([
    titulo(1, { nf: "NF-77" }), titulo(2, { nf: "NF-77" }), titulo(3, { nf: "NF-77" }),
  ], {}, CONFIG);
  assert.equal(vm.kpis.reincidentesQtd, 0, "uma NF parcelada não é reincidência");
  const vm2 = calcContasAtrasadas([
    titulo(1, { nf: "NF-77" }), titulo(2, { nf: "NF-88" }),
  ], {}, CONFIG);
  assert.equal(vm2.kpis.reincidentesQtd, 2, "duas NFs distintas vencidas, aí sim");
});

test("o calote antigo não conta para a reincidência de hoje", () => {
  const vm = calcContasAtrasadas([
    titulo(1, { nf: "NF-1" }),
    titulo(2, { nf: "NF-2", vencimento: "2022-03-01" }),   // fora do corte
  ], {}, CONFIG);
  assert.equal(vm.titulos.find((t) => t.id === 1).reincidente, false,
    "um atraso vivo + um calote cortado não fazem um cliente crônico");
});

test("a vencer em 7 dias entra, com o cruzamento 'já deve' que vira ligação preventiva", () => {
  const vm = calcContasAtrasadas([
    titulo(1),                                              // vencido (10 dias)
    titulo(2, { vencimento: diasAtras(-3), valor: 800 }),   // vence em 3 dias
    titulo(3, { cliente: "OUTRO", cnpj: "99888777000155", vencimento: diasAtras(-2), valor: 50 }),
  ], {}, CONFIG);
  assert.equal(vm.aVencer.qtd, 2);
  assert.equal(vm.aVencer.deQuemJaDeve, 1, "o CLIENTE A já tem vencido — é a ligação que evita o atraso");
  assert.equal(vm.aVencer.valorDeQuemJaDeve, 800);
});

test("motivo marcado vira grupo, e origem interna aparece separada", () => {
  const vm = calcContasAtrasadas(
    [titulo(1), titulo(2, { nf: "NF-2" })],
    { 1: { motivoId: "nota-errada" } },
    CONFIG);
  const t = vm.titulos.find((x) => x.id === 1);
  assert.equal(t.grupo, "interna");
  assert.equal(t.grupoNome, "Nossa");
  const interna = vm.porOrigem.find((o) => o.grupo === "interna");
  assert.equal(interna.valor, 100, "o valor da falha nossa aparece com nome");
});

test("somente O.S. confirmadas atribuem carteira, sem confundir NF ou duplicar saldo compartilhado", () => {
  const ordens = [{ id: "o1", numero: "123", vendedor: "Ana" }, { id: "o2", numero: "456", vendedor: "Bia" }];
  const titulos = ["O.S. 123 NF 456", "Sem OS 456", "NF 456", "123-456", "123-789"]
    .map((os, i) => titulo(i + 1, { os }));
  const vm = calcContasAtrasadas(titulos, {}, CONFIG, [], ordens);
  assert.deepEqual(vm.titulos.map(t => t.vendedores), [["Ana"], [], [], ["Ana", "Bia"], []]);
  assert.equal(vm.kpis.totalAtrasado, 500);
  assert.equal(vm.porVendedor.find(v => v.nome === "Ana").valor, 200);
  assert.equal(vm.porVendedor.find(v => v.nome === "Bia").valor, 100);
});

test("O.S. ambígua não seleciona vendedor pela ordem do cache", () => {
  const ordens = [{ id: "o1", numero: "123", vendedor: "Ana" }, { id: "o2", numero: "123", vendedor: "Bia" }];
  for (const lista of [ordens, [...ordens].reverse()]) {
    const vm = calcContasAtrasadas([titulo(1, { os: "123" })], {}, CONFIG, [], lista);
    assert.deepEqual(vm.titulos[0].vendedores, []);
    assert.equal(vm.kpis.totalAtrasado, 100);
  }
});

test("o recorte a vencer usa a carteira e as marcações existentes sem alterar atrasados", () => {
  const dia = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
  const titulos = [titulo(1, { os: "123", vencimento: dia(2), valor: 60, valorTitulo: 90, pago: 30 }),
    titulo(2, { vencimento: dia(0) }), titulo(3, { vencimento: dia(8) }), titulo(4)];
  const vm = calcContasAtrasadas(titulos, {1: {cobrado:true, cobradoEm:dia(0), motivoId:"esqueceu"}}, CONFIG, [],
    [{ id: "o1", numero: "123", vendedor: "Ana" }]);
  assert.equal(vm.kpis.totalAtrasado, 100);
  assert.equal(vm.aVencer.valor, 160);
  assert.equal(vm.aVencer.qtd, 2);
  assert.deepEqual(vm.aVencer.lista.map(t => t.diasAte), [0, 2]);
  const t = vm.aVencer.lista[1];
  assert.equal(t.cobrado, true);
  assert.equal(t.cobradoHa, 0);
  assert.equal(t.motivoNome, "Esqueceu");
  assert.equal(t.jaDeve, true);
  assert.equal(t.pago, 30);
  assert.equal(t.valor, 60);
  assert.equal(t.vendedor, "Ana");
  assert.equal(vm.aVencer.porVendedor.find(v => v.nome === "Ana").valor, 60);
});

test('o recorte respeita o dia informado e a identidade financeira já resolvida', () => {
  const titulos = [
    titulo('1', { vendedor: '', vendedores: [], clienteChave: 'doc:1', ambiguo: true, bloqueio: 'Revisar vínculo',
      os: '120', vencimento: '2026-12-15', emissao: '', valor: 0.1 }),
    titulo('2', { clienteChave: 'doc:2', vencimento: '2026-12-16', emissao: '2026-12-11', valor: 0.2 }),
  ];
  const vm = calcContasAtrasadas(titulos, {}, CONFIG, [], [{ numero: '120', vendedor: 'Téc. 1' }], '2026-12-16');
  assert.equal(vm.kpis.totalAtrasado, 0.1);
  assert.equal(vm.kpis.dso, 5);
  assert.equal(vm.titulos[0].dias, 1);
  assert.deepEqual(vm.titulos[0].vendedores, []);
  assert.equal(vm.titulos[0].ambiguo, true);
  assert.equal(vm.titulos[0].bloqueio, 'Revisar vínculo');
  assert.equal(vm.aVencer.lista[0].jaDeve, false);
});

test('sem NF, a parcela não é uma nova ocorrência; venda distinta pode ser', () => {
  const porOs = oss => calcContasAtrasadas(oss.map((os,i) =>
    titulo(String(i), { nf: '', os, vencimento: '2026-01-01' })), {}, CONFIG, [], [], '2026-12-16');
  assert.equal(porOs(['101', '101']).kpis.reincidentesQtd, 0);
  assert.equal(porOs(['101-102', '102']).kpis.reincidentesQtd, 0);
  assert.equal(porOs(['', '']).kpis.reincidentesQtd, 0);
  assert.equal(porOs(['101', '102']).kpis.reincidentesQtd, 2);
  assert.equal(porOs(['101', '102']).kpis.totalAtrasado, 200);
});

test('a mesma nota com zeros iniciais e campos sem números não geram reincidência', () => {
  assert.equal(atrasouDeNovo([{ nf: "0098" }, { nf: "98 " }, { nf: "Não consta" }, { nf: "00" }]), false);
  assert.equal(atrasouDeNovo([{ nf: "0098" }, { nf: "99" }]), true);
  assert.equal(atrasouDeNovo([{ os: "12" }, { os: "21", ambiguo: true }]), false);
  assert.equal(atrasouDeNovo([{ os: "12" }, { os: "21", bloqueio: "Conferir" }]), false);
});
