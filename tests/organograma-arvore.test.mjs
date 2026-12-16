import assert from 'node:assert/strict';
import test from 'node:test';
import { ramosSetores, rotasArvore } from '../src/components/organograma/arvore-setores.mjs';

test('separa as raízes e acompanha a mudança de superior sem depender do nome ou da posição', () => {
  const a = { id: 'a' },
    b = { id: 'b' },
    setor = { id: 'setor', pai: 'b' },
    equipe = { id: 'equipe', pai: 'setor' };
  const setores = [equipe, a, setor, b];
  assert.deepEqual(ramosSetores(setores), [[[a]], [[b], [setor], [equipe]]]);
  setor.pai = 'a';
  assert.deepEqual(ramosSetores(setores), [[[a], [setor], [equipe]], [[b]]]);
  assert.deepEqual(rotasArvore([a], 320), []);
});

const setores = [
  { id: 'diretoria' },
  ...['comercial', 'rh', 'arte', 'producao'].map((id) => ({ id, pai: 'diretoria' })),
  { id: 'recepcao', pai: 'comercial' },
  ...Array.from({ length: 11 }, (_, i) => ({ id: 'etapa' + i, pai: 'producao' })),
  { id: 'equipeA', pai: 'etapa0' },
  { id: 'equipeB', pai: 'etapa3' },
];

for (const colunas of [1, 2, 3, 4]) {
  test('liga cada setor ao seu superior sem atravessar cartões em ' + colunas + ' coluna(s)', () => {
    const largura = colunas * 280 + 24;
    const caixas = [];
    let topo = 0;
    for (const nivel of ramosSetores(setores)[0]) {
      const n = Math.min(nivel.length, colunas);
      const w = (largura - 24) / n;
      for (let i = 0; i < nivel.length; i += n) {
        const base = topo + 160 + i * 3;
        nivel.slice(i, i + n).forEach((s, j) => {
          const x = 12 + w * (j + 0.5);
          caixas.push({ ...s, x, topo, base, esquerda: x - w / 2, direita: x + w / 2 });
        });
        topo = base + 38;
      }
    }
    const rotas = rotasArvore(caixas, largura);
    assert.deepEqual(
      rotas.map(({ id }) => id),
      caixas.slice(1).map(({ id }) => id)
    );
    for (const rota of rotas) {
      const filho = caixas.find((c) => c.id === rota.id);
      const pai = caixas.find((c) => c.id === filho.pai);
      assert.equal(rota.pai, pai.id);
      let x = pai.x,
        y = pai.base;
      assert.ok(rota.d.startsWith('M' + x + ' ' + y + ' '));
      for (const [, comando, valor] of rota.d.matchAll(/([HV])([\d.]+)/g)) {
        const x2 = comando === 'H' ? Number(valor) : x;
        const y2 = comando === 'V' ? Number(valor) : y;
        assert.ok(x2 >= 0 && x2 <= largura);
        for (const c of caixas) {
          const cruza =
            Math.max(x, x2) > c.esquerda &&
            Math.min(x, x2) < c.direita &&
            Math.max(y, y2) > c.topo &&
            Math.min(y, y2) < c.base;
          assert.equal(cruza, false, pai.id + ' → ' + filho.id + ' atravessa ' + c.id);
        }
        x = x2;
        y = y2;
      }
      assert.deepEqual([x, y], [filho.x, filho.topo]);
    }
  });
}
