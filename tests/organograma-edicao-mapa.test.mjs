import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fotoMapa,
  historicoDoMapa,
  restaurarPasso,
  inicioMapa,
  avancarMapa,
  voltarMapa,
  projetarPais,
  pendenciasMapa,
} from '../src/components/organograma/edicao-mapa.mjs';

import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { realocar } from '../src/components/organograma/mapa.mjs';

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

test('desfazer um desenho já salvo preserva a transferência de pessoa e a posição automática de origem', () => {
  const original = estrutura({ comercial: [['p1', 'Exemplo', 'Vendas']] });
  const inicial = historicoDoMapa(inicioMapa, original.setores);
  const alterado = structuredClone(original);
  const folha = alterado.setores.find((s) => s.id === 'recepcao');
  folha.pai = 'arte';
  folha.posicao = { x: 2800, y: 1500 };
  const em = '2099-01-02T00:00:00Z';
  const pilha = avancarMapa(inicial, fotoMapa(alterado.setores));
  const recebido = realocar(alterado, 'p1', 'arte', '', em);
  assert.equal(historicoDoMapa(pilha, recebido.setores), pilha);
  const volta = voltarMapa(pilha, -1);
  const desfeito = restaurarPasso(recebido, volta.passos[volta.indice], -1, em);
  assert.equal(desfeito.pessoas[0].setorId, 'arte');
  assert.deepEqual(fotoMapa(desfeito.setores), fotoMapa(original.setores));
  assert.deepEqual(
    fotoMapa(restaurarPasso(desfeito, pilha.passos[pilha.indice], 1, em).setores),
    fotoMapa(alterado.setores)
  );
});

test('uma ligação alterada em outra aba reinicia o histórico local sem desfazer a edição externa', () => {
  const estado = estrutura();
  const inicial = historicoDoMapa(inicioMapa, estado.setores);
  const setor = estado.setores.find((s) => s.id === 'recepcao');
  setor.pai = 'arte';
  const pilha = avancarMapa(inicial, fotoMapa(estado.setores));
  setor.pai = 'diretoria';
  const atual = historicoDoMapa(pilha, estado.setores);
  assert.equal(atual.passos.length, 1);
  assert.equal(voltarMapa(atual, -1), atual);
  assert.deepEqual(atual.passos[0], fotoMapa(estado.setores));
});
