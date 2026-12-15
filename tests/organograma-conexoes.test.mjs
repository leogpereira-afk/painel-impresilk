import test from 'node:test';
import assert from 'node:assert/strict';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { cartao, malha, dimensoes } from '../src/components/organograma/mapa.mjs';
import { conexoes } from '../src/components/organograma/conexoes.mjs';

const { w, h } = cartao;
const naBorda = ([x, y], p) =>
  (x === p.x + w / 2 && (y === p.y || y === p.y + h)) || (y === p.y + h / 2 && (x === p.x || x === p.x + w));

function conferir(setores, plano) {
  const d = conexoes(setores, plano);
  const ativos = setores.filter((s) => s.ativo && plano[s.id]);
  const esperados = ativos.filter((s) => ativos.some((a) => a.id === s.pai));
  const caixas = ativos.map((s) => plano[s.id]);
  const { width, height } = dimensoes(plano);
  assert.deepEqual(Object.keys(d).sort(), esperados.map((s) => s.id).sort());
  for (const { id, pai } of esperados) {
    const trajeto = d[id];
    const checar = ([x, y], [u, v] = [x, y]) => {
      assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, trajeto);
      const cruza = caixas.some(
        (p) =>
          Math.max(x, u) > p.x && Math.min(x, u) < p.x + w && Math.max(y, v) > p.y && Math.min(y, v) < p.y + h
      );
      assert.ok(!cruza, 'Colisão em ' + id + ' · ' + trajeto);
    };
    let ponto;
    assert.match(trajeto, /^M[0-9. LQ]+$/);
    for (const op of trajeto.match(/[MLQ][^MLQ]+/g)) {
      const nums = op.slice(1).trim().split(/\s+/).map(Number);
      const fim = nums.slice(-2);
      checar(fim);
      if (op[0] === 'M') {
        assert.ok(!ponto && naBorda(fim, plano[pai]), trajeto);
      } else if (op[0] === 'L') {
        assert.ok(ponto[0] === fim[0] || ponto[1] === fim[1], trajeto);
        checar(ponto, fim);
      } else {
        assert.equal(nums.length, 4);
        // Amostra a curva quadrática, inclusive o meio do canto.
        for (let i = 1; i < 16; i++) {
          const t = i / 16;
          checar(ponto.map((a, j) => a * (1 - t) ** 2 + 2 * t * (1 - t) * nums[j] + t ** 2 * fim[j]));
        }
      }
      ponto = fim;
    }
    assert.ok(naBorda(ponto, plano[id]), trajeto);
  }
  return d;
}

test('mapa padrão preserva os dois chefes e cria barramentos por fileira sem atravessar setores', () => {
  const { setores } = estrutura();
  const plano = malha(setores);
  const copia = structuredClone({ setores, plano });
  const d = conferir(setores, plano);
  assert.equal(Object.keys(d).length, setores.length - 1);
  const xs = (linha) =>
    linha
      .match(/[0-9.]+/g)
      .map(Number)
      .filter((_, i) => i % 2 === 0);
  const maxRecepcao = Math.max(...xs(d.recepcao));
  for (const s of setores.filter((s) => s.pai === 'producao')) {
    assert.ok(Math.min(...xs(d[s.id])) > maxRecepcao);
    const y = plano[s.id].y - (cartao.dy - h) / 2;
    assert.ok(d[s.id].includes('Q' + (plano.producao.x + w / 2) + ' ' + y));
  }
  assert.deepEqual({ setores, plano }, copia);
  assert.deepEqual(conexoes(setores, plano), d);
});

test('mesma linha, chefia invertida, origens na borda e acessos pelo lado correto', () => {
  const plano = {
    centro: { x: 360, y: 280 },
    acima: { x: 360, y: 0 },
    esquerda: { x: 0, y: 280 },
    direita: { x: 624, y: 280 },
    abaixo: { x: 360, y: 480 },
  };
  const setores = Object.keys(plano).map((id) => ({ id, ativo: true, pai: id === 'centro' ? '' : 'centro' }));
  const d = conferir(setores, plano);
  assert.equal(d.acima, 'M480 280 L480 156');
  assert.equal(d.esquerda, 'M360 358 L240 358');
  assert.equal(d.direita, 'M600 358 L624 358');
  assert.equal(d.abaixo, 'M480 436 L480 480');
});

test('desvio entre caixas com folga mínima, inclusive quando os corredores centrais estão ocupados', () => {
  const plano = {};
  const setores = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const id = 's' + i + j;
      plano[id] = { x: j * (w + 6), y: i * (h + 6) };
      setores.push({ id, ativo: true, pai: id === 's22' ? '' : 's22' });
    }
  }
  const d = conferir(setores, plano);
  assert.match(d.s42, /Q/);
  assert.match(d.s20, /Q/);
});

test('arranjos personalizados não alteram a árvore nem ligam inativos ou cartões sem posição', () => {
  const { setores } = estrutura();
  setores[3].ativo = false;
  let seed = 403;
  const pos = () => (seed = (seed * 1664525 + 1013904223) >>> 0) % 1500;
  for (let i = 0; i < 30; i++) {
    const plano = malha(setores.map((s) => ({ ...s, posicao: { x: pos(), y: pos() } })));
    delete plano.laser;
    conferir(setores, plano);
  }
  assert.deepEqual(conexoes([], {}), {});
});

test('malha de 250 setores em largura ou em profundidade mantém cada ligação', () => {
  for (const cadeia of [true, false]) {
    const setores = Array.from({ length: 250 }, (_, i) => ({
      id: 's' + i,
      ativo: true,
      pai: i ? 's' + (cadeia ? i - 1 : 0) : '',
    }));
    const d = conexoes(setores, malha(setores));
    assert.equal(Object.keys(d).length, setores.length - 1);
    assert.ok(Object.values(d).every((linha) => /^M[0-9. LQ]+$/.test(linha)));
  }
});
