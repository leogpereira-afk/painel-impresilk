import test from 'node:test';
import assert from 'node:assert/strict';
import { cartao, dimensoes, malha } from '../src/components/organograma/mapa.mjs';
import { conexoes } from '../src/components/organograma/conexoes.mjs';

const setor = (id, pai = '') => ({ id, pai, ativo: true });
const { pad, dx, dy, w, h } = cartao;

function conferir(setores, fileiras) {
  const plano = malha(setores, true);
  const pts = Object.values(plano);
  assert.equal(pts.length, setores.length);
  assert.ok(dimensoes(plano).width <= 2 * pad + 4 * dx + w);
  assert.equal(dimensoes(plano).height, 2 * pad + (fileiras - 1) * dy + h);
  for (const [i, p] of pts.entries()) {
    assert.ok(p.x % 8 === 0 && p.y % 8 === 0);
    for (const q of pts.slice(0, i)) assert.ok(Math.abs(q.x - p.x) >= dx || Math.abs(q.y - p.y) >= dy);
  }
  const linhas = conexoes(setores, plano);
  for (const s of setores.filter((s) => s.pai)) {
    assert.ok(plano[s.id].y > plano[s.pai].y);
    assert.ok(linhas[s.id]);
  }
  return plano;
}

test('Dezoito cartões mantêm a equipe maior em quatro colunas, ao lado da equipe menor', () => {
  const equipe = Array.from({ length: 12 }, (_, i) => setor('t' + i, 'b'));
  const setores = [
    setor('raiz'),
    setor('a', 'raiz'),
    setor('x', 'raiz'),
    setor('y', 'raiz'),
    setor('b', 'raiz'),
    ...equipe,
    setor('a1', 'a'),
  ];
  const plano = conferir(setores, 5);
  assert.deepEqual(malha(setores), plano);
  for (const s of equipe) assert.ok(plano[s.id].x > Math.max(plano.a.x, plano.a1.x));
  assert.deepEqual(malha([...setores.slice(0, 5), setores.at(-1), ...equipe]), plano);
});

test('O alinhamento respeita a ordem visual dos superiores mesmo com cadastros intercalados', () => {
  const setores = [
    setor('a'),
    setor('b'),
    setor('b1', 'b'),
    setor('a1', 'a'),
    setor('b2', 'b'),
    setor('a2', 'a'),
    setor('b3', 'b'),
    setor('a3', 'a'),
    setor('d', 'b2'),
    setor('c', 'a1'),
  ];
  const plano = conferir(setores, 4);
  assert.ok(Math.max(plano.a1.x, plano.a2.x, plano.a3.x) < Math.min(plano.b1.x, plano.b2.x, plano.b3.x));
  assert.equal(plano.c.x, plano.a1.x);
  assert.equal(plano.d.x, plano.b2.x);
});

test('Quando faltam colunas exclusivas, grupos vizinhos dividem apenas a fronteira sem criar outra fila', () => {
  const setores = [
    setor('a'),
    setor('b'),
    setor('c'),
    setor('c1', 'c'),
    ...Array.from({ length: 4 }, (_, i) => setor('b' + i, 'b')),
    ...Array.from({ length: 4 }, (_, i) => setor('c' + (i + 2), 'c')),
    setor('a1', 'a'),
  ];
  const plano = conferir(setores, 3);
  const xs = (id) => setores.filter((s) => s.pai === id).map((s) => plano[s.id].x);
  assert.ok(Math.max(...xs('a')) <= Math.min(...xs('b')));
  assert.ok(Math.max(...xs('b')) <= Math.min(...xs('c')));
});

test('Somente o alinhamento explícito ignora posições manuais e não modifica o cadastro', () => {
  const setores = [setor('a'), setor('b'), setor('b1', 'b'), setor('a1', 'a')];
  const alinhado = malha(setores, true);
  setores[2].posicao = { x: 2400, y: 136 };
  const antes = structuredClone(setores);
  assert.deepEqual(malha(setores).b1, setores[2].posicao);
  assert.deepEqual(malha(setores, true), alinhado);
  assert.deepEqual(setores, antes);
});

test('Quando sobra um cartão na última fileira ele fica alinhado com o superior', () => {
  const setores = [setor('raiz'), ...Array.from({ length: 6 }, (_, i) => setor('s' + i, 'raiz'))];
  const plano = conferir(setores, 3);
  assert.equal(plano.s5.x, plano.raiz.x);
});
