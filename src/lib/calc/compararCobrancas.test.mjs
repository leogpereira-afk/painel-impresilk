import test from "node:test";
import assert from "node:assert/strict";
import { compararCobrancas } from "./compararCobrancas.js";

function secao(linhas = []) {
  const centavos = linhas.reduce((s, r) => s + r.centavos, 0);
  const grupos = linhas.length ? [{ cliente: "Cliente teste", centavos, linhas }] : [];
  return { grupos, centavos, quantidade: linhas.length };
}

function corte({ vencidos, os, hojeTitulos, proximos, ...campos } = {}) {
  return { hoje: "2026-05-05", vendedor: "", ...campos, vencidos: secao(vencidos),
    os: secao(os), hojeTitulos: secao(hojeTitulos), proximos: secao(proximos) };
}

const t = { id: 42, os: "7", data: "2026-05-04", dias: 1, centavos: 1333 };
const ordem = { numero: 42, data: "2026-05-01", dias: 4, centavos: 1234 };

test("compara as quatro seções em centavos, mesmo quando vazias", () => {
  const dif = compararCobrancas(corte({ vencidos: [t] }), corte({ os: [ordem] }));
  assert.deepEqual(dif.map(x => [x.chave, x.antes, x.depois]), [
    ["vencidos", 1333, 0], ["os", 0, 1234], ["hojeTitulos", 0, 0], ["proximos", 0, 0],
  ]);
  // Mesmo número em tipos distintos não indica migração, nem comprova baixa.
  assert.deepEqual(dif[0].sairam, [{ ...t, outroGrupo: "" }]);
  assert.deepEqual(dif[1].entraram, [{ ...ordem, outroGrupo: "" }]);
});

test("indica origem e destino de títulos que transitaram entre faixas sem alterar os cortes", () => {
  const futuro = { ...t, id: 43, data: "2026-05-05" };
  const a = corte({ hoje: "2026-05-04", hojeTitulos: [t], proximos: [futuro] });
  const b = corte({ vencidos: [{ ...t, id: "42" }], hojeTitulos: [futuro] });
  const copia = structuredClone([a, b]);
  const [v, , h, p] = compararCobrancas(a, b);
  assert.equal(v.entraram[0].outroGrupo, h.nome);
  assert.equal(h.sairam[0].outroGrupo, v.nome);
  assert.equal(h.entraram[0].outroGrupo, p.nome);
  assert.equal(p.sairam[0].outroGrupo, h.nome);
  assert.deepEqual([a, b], copia);
});

test("detecta ajuste de valor e mudança de data sem reagir à ordem de exibição ou à idade", () => {
  const outro = { ...t, id: 43 };
  const a = corte({ vencidos: [t, outro], os: [ordem] });
  const menor = { ...t, centavos: 1332 };
  const novaData = { ...ordem, numero: "42", data: "2026-05-03" };
  const b = corte({ vencidos: [{ ...outro, dias: 2 }, menor], os: [novaData] });
  const [v, o] = compararCobrancas(a, b);
  assert.deepEqual(v.alterados, [{ antes: t, depois: menor }]);
  assert.deepEqual(o.alterados, [{ antes: ordem, depois: novaData }]);
  assert.deepEqual([v.entraram, v.sairam, o.entraram, o.sairam], [[], [], [], []]);
});

test("não compara vendedor ou fonte diferente, nem corte ausente ou parcial", () => {
  const a = corte({ fonte: "comercial", vendedor: "Equipe A" });
  for (const b of [null, { ...a, vendedor: "" }, { ...a, fonte: "outra" },
    { ...a, fonte: undefined }, { ...a, os: null },
    { ...a, proximos: { ...a.proximos, quantidade: 1 } },
    { ...a, vencidos: { ...a.vencidos, centavos: 100 } }]) {
    assert.deepEqual(compararCobrancas(a, b), []);
    assert.deepEqual(compararCobrancas(b, a), []);
  }
  assert.equal(compararCobrancas(a, structuredClone(a)).length, 4);
});

test("recusa valores fracionários em centavos, ID ausente e título duplicado entre seções", () => {
  for (const b of [corte({ os: [{ ...ordem, numero: "" }] }),
    corte({ vencidos: [{ ...t, centavos: 1.45 }] }),
    corte({ vencidos: [t], proximos: [{ ...t, id: "42" }] })]) {
    assert.deepEqual(compararCobrancas(corte(), b), []);
  }
});
