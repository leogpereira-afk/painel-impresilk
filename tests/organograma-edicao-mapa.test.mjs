import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inicioMapa,
  avancarMapa,
  voltarMapa,
  projetarPais,
  pendenciasMapa,
} from '../src/components/organograma/edicao-mapa.mjs';

const setores = [
  { id: 'a', nome: 'A', pai: '' },
  { id: 'b', nome: 'B', pai: 'a' },
  { id: 'c', nome: 'C', pai: 'b' },
];
const base = { a: { x: 10, y: 0 }, b: { x: 0, y: 200 }, c: { x: 250, y: 200 } };
const movido = { ...base, b: base.c, c: base.b };

test('movimentos e ligações são desfeitos na ordem de criação, sem perder a base', () => {
  const p1 = { mapa: movido, pais: {} };
  const p2 = { ...p1, pais: { c: 'a' } };
  const p3 = { ...p2, mapa: base };
  let h = [p1, p2, p3].reduce(avancarMapa, inicioMapa);
  const atual = () => h.passos[h.indice];
  h = voltarMapa(h, -1);
  assert.equal(atual(), p2);
  h = voltarMapa(h, -1);
  assert.equal(atual(), p1);
  h = voltarMapa(h, 1);
  assert.equal(atual(), p2);
  h = avancarMapa(h, { ...p2, pais: { c: '' } });
  assert.equal(voltarMapa(h, 1), h);
  assert.equal(projetarPais(setores, atual().pais)[2].pai, '');
  assert.equal(setores[2].pai, 'b');
  for (let i = 0; i < 4; i++) h = voltarMapa(h, -1);
  assert.equal(atual(), undefined);
  assert.equal(h.indice, -1);
});
test('resumo separa movimentos, restauração automática e vínculos realmente modificados', () => {
  const p = pendenciasMapa(setores, base, movido, { b: 'a', c: '' }, false);
  assert.deepEqual(p.posicoes, ['B', 'C']);
  assert.deepEqual(p.vinculos, [{ nome: 'C', antes: 'B', depois: 'Sem superior' }]);
  assert.equal(p.total, 3);
  assert.equal(pendenciasMapa(setores, base, base, { c: 'b' }, false).total, 0);
  assert.equal(pendenciasMapa([{ ...setores[0], posicao: base.a }], base, base, {}, true).total, 1);
});
test('histórico mantém o limite sem saltar do passo mais antigo de volta ao início', () => {
  let h = inicioMapa;
  for (let i = 0; i < 50; i++) h = avancarMapa(h, { i });
  for (let i = 0; i < 50; i++) h = voltarMapa(h, -1);
  assert.equal(h.passos.length, 40);
  assert.equal(h.passos[h.indice].i, 10);
});
