import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarMapa,
  cartao,
  dimensoes,
  enquadrar,
  malha,
  mover,
  realocar,
  reconciliar,
} from '../src/components/organograma/mapa.mjs';
import { estrutura, validar } from '../src/components/organograma/estrutura.mjs';

const em = '2026-03-20T13:14:15.000Z';
const setor = (e, id) => e.setores.find((s) => s.id === id);
const pessoa = (e, id) => e.pessoas.find((p) => p.id === id);
const equipe = (e, setorId) => e.pessoas.filter((p) => p.ativo && p.setorId === setorId).map((p) => p.id);

function exemplo() {
  const e = estrutura({
    comercial: [
      ['a', 'Pessoa Alfa', 'Comercial', true],
      ['b', 'Pessoa Beta', 'Comercial'],
    ],
    arte: [
      ['c', 'Pessoa Gama', 'Criação', true],
      ['d', 'Pessoa Delta', 'Criação'],
    ],
  });
  Object.assign(pessoa(e, 'a'), { rhId: 'rh-1', vinculo: 'erp-1', skills: ['Diagramação'] });
  e.cobertura = [
    { titularId: 'a', substitutoId: 'b' },
    { titularId: 'c', substitutoId: 'a' },
    { titularId: 'd', substitutoId: 'c' },
  ];
  return validar(e);
}

function conferirPlano(mapa, quantidade) {
  const pts = Object.values(mapa);
  assert.equal(pts.length, quantidade);
  const { width, height } = dimensoes(mapa);
  for (const [i, p] of pts.entries()) {
    assert.ok(
      [p.x, p.y].every((n) => Number.isInteger(n) && n >= 0 && n <= 10000),
      'Posição fora dos limites'
    );
    assert.ok(p.x + cartao.w + cartao.pad <= width && p.y + cartao.h + cartao.pad <= height);
    for (let j = 0; j < i; j++) {
      const q = pts[j];
      assert.ok(
        Math.abs(p.x - q.x) >= cartao.w + 6 || Math.abs(p.y - q.y) >= cartao.h + 6,
        'Cartões ' + i + ' e ' + j + ' se sobrepõem'
      );
    }
  }
}

test('Arrastar encaixa na grade de oito, respeita os limites e preserva o desenho anterior', () => {
  const mapa = { a: { x: 24, y: 24 }, b: { x: 800, y: 24 } };
  assert.deepEqual([-20, 3, 4, 14, 10009].map(enquadrar), [0, 0, 8, 16, 10000]);
  const novo = mover(mapa, 'a', 35, 37);
  assert.deepEqual(novo.a, { x: 32, y: 40 });
  assert.deepEqual(novo.b, mapa.b);
  assert.deepEqual(mapa.a, { x: 24, y: 24 });
  assert.deepEqual(mover(mapa, 'a', -40, 10500).a, { x: 0, y: 10000 });
  for (const [id, x, y] of [
    ['a', 25, 26],
    ['a', NaN, 80],
    ['a', 100, Infinity],
    ['ausente', 0, 0],
  ]) {
    assert.equal(mover(mapa, id, x, y), mapa);
  }
});

test('Colisão lateral bloqueia a soltura, o centro troca lugares e entre dois vence o mais próximo', () => {
  const mapa = { a: { x: 0, y: 0 }, b: { x: 512, y: 0 }, c: { x: 776, y: 0 } };
  assert.equal(mover(mapa, 'a', 328, 0), mapa);
  assert.equal(mover(mapa, 'a', 512, 128), mapa);
  assert.deepEqual(mover(mapa, 'a', 512, 0), { a: mapa.b, b: mapa.a, c: mapa.c });
  assert.deepEqual(mover(mapa, 'a', 656, 0), { a: mapa.c, b: mapa.b, c: mapa.a });
  const livre = mover(mapa, 'a', 264, 0);
  assert.equal(livre.a.x, 264);
  conferirPlano(livre, 3);
});

test('Tela considera os extremos independentes e mantém a margem dos cartões', () => {
  const mapa = { a: { x: 10000, y: 0 }, b: { x: 0, y: 4000 } };
  assert.deepEqual(dimensoes(mapa), {
    width: 10000 + cartao.w + cartao.pad,
    height: 4000 + cartao.h + cartao.pad,
  });
  const vazia = dimensoes({});
  assert.ok(Number.isFinite(vazia.width) && Number.isFinite(vazia.height));
});

test('Malha preserva a hierarquia inicial, exclui inativos e prioriza cartões já posicionados', () => {
  const e = exemplo();
  setor(e, 'pintura').ativo = false;
  const base = malha(e.setores, true);
  assert.ok(!Object.hasOwn(base, 'pintura'));
  assert.ok(base.diretoria.y < base.comercial.y && base.comercial.y < base.recepcao.y);
  setor(e, 'arte').posicao = { ...base.comercial };
  const personalizado = malha(e.setores);
  assert.deepEqual(personalizado.arte, base.comercial);
  assert.notDeepEqual(personalizado.comercial, base.comercial);
  assert.deepEqual(malha(e.setores, true), base);
  conferirPlano(personalizado, e.setores.length - 1);
});

test('Reconciliar mantém o arrasto, inclui setores novos e descarta os excluídos ou inativos', () => {
  const e = exemplo();
  const rascunho = mover(malha(e.setores), 'arte', 2704, 416);
  const original = structuredClone(rascunho);
  setor(e, 'arte').posicao = { x: 2048, y: 2048 };
  setor(e, 'pintura').ativo = false;
  e.setores = e.setores.filter((s) => s.id !== 'router');
  e.setores.push(
    { ...setor(e, 'laser'), id: 'apoio', nome: 'Apoio' },
    { ...setor(e, 'laser'), id: 'revisao', nome: 'Revisão', posicao: { x: 4096, y: 512 } }
  );
  const atualizado = structuredClone(e);
  const plano = reconciliar(e.setores, rascunho);
  assert.ok(!Object.hasOwn(plano, 'router') && !Object.hasOwn(plano, 'pintura'));
  assert.ok(Object.hasOwn(plano, 'apoio'));
  assert.deepEqual(plano.revisao, { x: 4096, y: 512 });
  for (const s of e.setores.filter((s) => s.ativo && Object.hasOwn(rascunho, s.id))) {
    assert.deepEqual(plano[s.id], rascunho[s.id]);
  }
  conferirPlano(plano, e.setores.filter((s) => s.ativo).length);
  assert.deepEqual(malha(aplicarMapa(e, plano, em).setores), plano);
  assert.deepEqual(rascunho, original);
  assert.deepEqual(e, atualizado);
});

function muitos(emCadeia) {
  return Array.from({ length: 250 }, (_, i) => ({
    id: 's' + i,
    ativo: true,
    pai: i ? 's' + (emCadeia ? i - 1 : 0) : '',
  }));
}

test('Alinhar 250 setores em largura ou profundidade produz um mapa sem colisões', () => {
  for (const emCadeia of [false, true]) {
    const setores = muitos(emCadeia);
    conferirPlano(malha(setores, true), setores.length);
    conferirPlano(malha(setores), setores.length);
  }
});

test('Com o centro ocupado, novos setores ainda cabem no limite de posição da tela', () => {
  const setores = muitos(false);
  // Cada ponto ocupa o intervalo de várias células. Os demais setores
  // precisam de espaço além das cinco colunas iniciais.
  for (let i = 0; i < 75; i++) {
    setores[i].posicao = { x: 152 + 528 * (i % 3), y: 120 + 400 * Math.floor(i / 3) };
  }
  const mapa = malha(setores);
  for (const s of setores.slice(0, 75)) assert.deepEqual(mapa[s.id], s.posicao);
  conferirPlano(mapa, setores.length);
});

test('Salvar e restaurar o mapa registram ações sem alterar a árvore, pessoas ou cobertura', () => {
  const inicial = exemplo();
  const mapa = mover(malha(inicial.setores), 'comercial', 3000, 3000);
  const salvo = aplicarMapa(inicial, mapa, em);
  assert.deepEqual(malha(salvo.setores), mapa);
  assert.deepEqual(salvo.pessoas, inicial.pessoas);
  assert.deepEqual(salvo.cobertura, inicial.cobertura);
  assert.deepEqual(
    salvo.setores.map((s) => s.pai),
    inicial.setores.map((s) => s.pai)
  );
  assert.match(salvo.historico[0].acao, /mapa/i);
  assert.equal(salvo.historico[0].em, em);
  const restaurado = aplicarMapa(salvo, null, '2026-03-20T13:15:00.000Z');
  assert.ok(restaurado.setores.every((s) => !s.posicao));
  assert.deepEqual(malha(restaurado.setores), malha(inicial.setores, true));
  assert.match(restaurado.historico[0].acao, /restaurad/i);
  assert.deepEqual(restaurado.historico[1], salvo.historico[0]);
  assert.deepEqual(inicial, exemplo());
});

test('Posições fora dos limites, frações e valores não numéricos são rejeitados na gravação', () => {
  const e = exemplo();
  const mapa = malha(e.setores);
  for (const n of [-1, 1.2, 10001, Infinity, NaN, '10', undefined]) {
    for (const campo of ['x', 'y']) {
      const invalido = { ...mapa, arte: { ...mapa.arte, [campo]: n } };
      assert.throws(() => aplicarMapa(e, invalido, em), /posição/i);
    }
  }
  assert.deepEqual(e, exemplo());
});

test('Uma ficha RH ativa só pode pertencer a uma pessoa e continua no histórico de desligados', () => {
  const e = exemplo();
  pessoa(e, 'b').rhId = 'rh-1';
  assert.throws(() => validar(e), /ficha do RH/i);
  pessoa(e, 'b').ativo = false;
  e.cobertura = e.cobertura.filter((c) => c.substitutoId !== 'b');
  assert.equal(pessoa(validar(e), 'b').rhId, 'rh-1');
  for (const id of [undefined, '', 'x'.repeat(160), 'rh-123:a.b']) {
    pessoa(e, 'a').rhId = id;
    assert.doesNotThrow(() => validar(e));
  }
});

test('Os identificadores do RH obedecem às mesmas restrições da API', () => {
  for (const id of [
    null,
    1,
    {},
    'in válido',
    'x'.repeat(161),
    'x/y',
    '__proto__',
    'constructor',
    'prototype',
    'toString',
    'hasOwnProperty',
  ]) {
    const e = exemplo();
    pessoa(e, 'a').rhId = id;
    assert.throws(() => validar(e), /ficha do RH/i, String(id));
  }
});

test('Transferência preserva a ficha, limpa vínculo comercial e mantém origem e destino no histórico', () => {
  const e = exemplo();
  const salvo = realocar(e, 'a', 'arte', 'd', em);
  assert.deepEqual(equipe(salvo, 'arte'), ['c', 'a', 'd']);
  assert.deepEqual(equipe(salvo, 'comercial'), ['b']);
  assert.deepEqual(pessoa(salvo, 'a'), { ...pessoa(e, 'a'), setorId: 'arte', vinculo: '', rhId: 'rh-1' });
  assert.equal(setor(salvo, 'comercial').dono, '');
  assert.equal(setor(salvo, 'arte').dono, 'c');
  assert.deepEqual(salvo.cobertura, [{ titularId: 'd', substitutoId: 'c' }]);
  assert.equal(salvo.historico.length, 1);
  assert.equal(salvo.historico[0].em, em);
  assert.match(salvo.historico[0].acao, /Pessoa Alfa.*Comercial para Arte/);
  assert.deepEqual(e, exemplo());
});

test('Reordenar no setor mantém vínculos e coberturas, e não move pessoa ou setor inativo', () => {
  const e = exemplo();
  assert.equal(realocar(e, 'a', 'comercial', 'a', em), e);
  const novo = realocar(e, 'a', 'comercial', '', em);
  assert.deepEqual(equipe(novo, 'comercial'), ['b', 'a']);
  assert.deepEqual(pessoa(novo, 'a'), pessoa(e, 'a'));
  assert.deepEqual(novo.cobertura, e.cobertura);
  assert.equal(setor(novo, 'comercial').dono, 'a');
  assert.match(novo.historico[0].acao, /Ordem.*Pessoa Alfa/);
  setor(e, 'laser').ativo = false;
  pessoa(e, 'd').ativo = false;
  for (const [id, destino] of [
    ['a', 'laser'],
    ['a', 'ausente'],
    ['d', 'arte'],
    ['ausente', 'arte'],
  ]) {
    assert.throws(() => realocar(e, id, destino, '', em), /destino/i);
  }
});
