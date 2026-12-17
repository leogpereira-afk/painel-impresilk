import test from 'node:test';
import assert from 'node:assert/strict';
import { rotasVinculos } from '../src/components/organograma/rotas-vinculos.mjs';
import {
  proposta,
  iniciarVinculo,
  porArraste,
  motivoEscolha,
} from '../src/components/organograma/proposta-vinculo.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { aplicarVinculo } from '../src/components/organograma/multivinculos.mjs';

const caixa = (id, x, y, w = 128, h = 98) => ({ id, x, y, w, h });
const de = (destinoId, tipo = 'lateral') => ({ origemId: 'instalacao', destinoId, tipo });
const relacoes = [de('comercial'), de('pcp'), de('operacoes', 'funcional'), de('producao', 'principal')];

test('as quatro relações contornam os demais cartões e chegam às bordas após mover e expandir', () => {
  const caixas = [
    caixa('instalacao', 15, 15),
    caixa('comercial', 430, 15),
    caixa('pcp', 430, 154),
    caixa('producao', 15, 295),
    caixa('operacoes', 430, 292),
    caixa('alto', 163, 13, 230, 390),
    caixa('baixo', 15, 145),
  ];
  for (const movido of [
    caixas,
    caixas.map((c) => (c.id === 'instalacao' ? { ...c, x: 25.5, h: 115.25 } : c)),
  ]) {
    const rotas = rotasVinculos(movido, relacoes);
    assert.equal(rotas.length, 4);
    for (const v of rotas) {
      const pontos = v.d
        .substring(1)
        .split(' L')
        .map((p) => p.split(' ').map(Number));
      const naBorda = (id, [x, y]) => {
        const c = movido.find((c) => c.id === id);
        return (
          ((x === c.x || x === c.x + c.w) && y > c.y && y < c.y + c.h) ||
          ((y === c.y || y === c.y + c.h) && x > c.x && x < c.x + c.w)
        );
      };
      assert(naBorda(v.origemId, pontos[0]));
      assert(naBorda(v.destinoId, pontos.at(-1)));
      for (let i = 1; i < pontos.length; i++) {
        const [x, y] = pontos[i],
          [u, w] = pontos[i - 1];
        assert(x === u || y === w);
        assert(
          !movido.some(
            (c) =>
              Math.min(x, u) < c.x + c.w &&
              Math.max(x, u) > c.x &&
              Math.min(y, w) < c.y + c.h &&
              Math.max(y, w) > c.y
          )
        );
      }
    }
  }
});
test('o recorte exclui vínculos sem um dos cartões e nunca cria uma ponta ausente', () => {
  const caixas = [caixa('instalacao', 0, 0), caixa('comercial', 134, 0), caixa('pcp', 275, 0, 0)];
  const rotas = rotasVinculos(caixas, relacoes);
  assert.equal(rotas.length, 1);
  assert.equal(rotas[0].destinoId, 'comercial');
  assert.equal(rotasVinculos([], relacoes).length, 0);
});
test('adicionar e arrastar jamais substituem o superior existente e validam a escolha sem gravar', () => {
  const { setores } = estrutura();
  const origem = setores.find((s) => s.id === 'instalacao');
  const modo = iniciarVinculo(origem);
  assert.equal(modo.relacao, 'funcional');
  assert.equal(motivoEscolha(setores, modo, 'financeiro'), '');
  assert.match(motivoEscolha(setores, modo, 'producao'), /superior/);
  assert.equal(porArraste(setores, 'producao', 'instalacao').relacao, 'lateral');
  assert.equal(origem.pai, 'producao');
  const novo = proposta({ ...modo, descricao: '  Consultoria ' }, 'financeiro');
  assert.deepEqual(novo, { ...de('financeiro', 'funcional'), descricao: 'Consultoria' });
  const alterado = aplicarVinculo(setores, novo);
  const edicao = { ...modo, anterior: novo, descricao: 'Consultoria', pai: 'financeiro' };
  assert.match(motivoEscolha(alterado, edicao), /configurada/);
  assert.equal(motivoEscolha(alterado, { ...edicao, descricao: 'Planejamento' }), '');
  assert.equal(proposta(edicao, ''), null);
  assert.equal(motivoEscolha(alterado, edicao, ''), '');
});
