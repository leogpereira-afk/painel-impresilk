import test from 'node:test';
import assert from 'node:assert/strict';
import { revisarEquipes, validarEquipes } from '../src/components/organograma/equipes-setor.mjs';
import { estrutura, registrar } from '../src/components/organograma/estrutura.mjs';

const uuid = (i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const equipe = (i, membros = [], nome = 'Dupla ' + i) => ({ id: uuid(i), nome, membros });
const pessoas = ['a', 'b', 'c', 'd'].map((id) => ({ id, ativo: true, setorId: 'teste' }));
const duplas = () => [equipe(1, ['a', 'b']), equipe(2, ['c', 'd'])];
const agir = (passos, acao) => revisarEquipes(passos, pessoas, acao);

test('o cadastro conserva pessoas e lideranças e desfaz vínculos na transferência ou desativação', () => {
  const em = '2026-12-15T13:00:00.000Z';
  const inicial = estrutura({
    instalacao: pessoas.map(({ id }, i) => [id, 'Pessoa ' + id, 'Campo', i === 0]),
    arte: [['fora', 'Outra pessoa', 'Arte']],
  });
  const setor = (e) => e.setores.find((s) => s.id === 'instalacao');
  const gravar = (equipes) => registrar(inicial, 'equipes', { id: 'instalacao', equipes }, em);
  assert.throws(() => gravar([equipe(1, ['fora'])]), /setor/);
  assert.throws(() => gravar([equipe(1, ['c']), equipe(2, ['c'])]), /uma equipe/);
  const grupos = duplas();
  const salvo = gravar(grupos);
  grupos[0].membros.pop();
  assert.deepEqual(setor(salvo).equipes, duplas());
  assert.equal(setor(inicial).equipes, undefined);
  assert.equal(setor(salvo).dono, 'a');
  assert.deepEqual(salvo.pessoas, inicial.pessoas);
  assert.match(salvo.historico[0].acao, /Dupla 1/);
  const mover = (e, id, dados) =>
    registrar(
      e,
      'pessoas',
      {
        ...e.pessoas.find((p) => p.id === id),
        ...dados,
      },
      em
    );
  const transferido = mover(salvo, 'b', { setorId: 'arte' });
  const atualizado = mover(transferido, 'd', { ativo: false });
  assert.deepEqual(setor(atualizado).equipes, [equipe(1, ['a']), equipe(2, ['c'])]);
  assert.deepEqual(setor(salvo).equipes, duplas());
});

test('compatibilidade com setores sem equipes e até cem grupos vazios', () => {
  assert.deepEqual(validarEquipes(undefined, []), []);
  assert.deepEqual(validarEquipes([], pessoas), []);
  const grupos = Array.from({ length: 100 }, (_, i) => equipe(i));
  assert.deepEqual(validarEquipes(grupos, []), grupos);
  assert.throws(() => validarEquipes([...grupos, equipe(101)], []), /100/);
  assert.throws(() => validarEquipes(null, []));
  assert.throws(() => validarEquipes({ nome: 'teste' }, []));
});

test('identificadores UUID distintos e nomes únicos sem considerar caixa, espaços e acentos', () => {
  const e = equipe(1, [], 'Equipe Ágil');
  assert.equal(validarEquipes([equipe(1, [], 'x'.repeat(80))], pessoas).length, 1);
  const id = 'fabc1219-fabc-4ccc-8000-abcdedefddaa';
  const invalidos = [
    [null],
    [{ ...e, id: 'id' }],
    [e, equipe(1, [], 'Outra')],
    [
      { ...e, id },
      { ...equipe(2), id: id.toUpperCase() },
    ],
    [e, equipe(2, [], '  EQUIPE   aGiL  ')],
    [equipe(1, [], '   ')],
    [equipe(1, [], 'x'.repeat(81))],
    [equipe(1, [], 123)],
    [equipe(1, 'abc')],
    [equipe(1, null)],
  ];
  for (const grupos of invalidos) assert.throws(() => validarEquipes(grupos, pessoas));
});

test('membros devem ser ativos da lotação fornecida, mesmo ausentes, e não podem se repetir', () => {
  const lista = [...pessoas, { id: 'e', ativo: false }, { id: 'f', ativo: true, ausente: true }];
  const validas = [equipe(1, ['a', 'f'])];
  assert.deepEqual(validarEquipes(validas, lista), validas);
  for (const grupos of [
    [equipe(1, ['a', 'a'])],
    [equipe(1, ['a']), equipe(2, ['a'])],
    [equipe(1, ['e'])],
    [equipe(1, ['outro-setor'])],
    [equipe(1, [1])],
  ])
    assert.throws(() => validarEquipes(grupos, lista));
});

test('criar duas duplas e distribuir pessoas preserva todos os estados anteriores', () => {
  const inicio = [[]];
  let pilha = agir(inicio, { tipo: 'criar', id: uuid(1), nome: '  Dupla  1  ' });
  pilha = agir(pilha, { tipo: 'criar', id: uuid(2), nome: 'Dupla 2' });
  for (const [i, p] of pessoas.entries()) {
    pilha = agir(pilha, { tipo: 'atribuir', pessoaId: p.id, destino: uuid(i < 2 ? 1 : 2) });
  }
  assert.deepEqual(pilha.at(-1), duplas());
  assert.deepEqual(inicio, [[]]);
  assert.deepEqual(pilha[2], [equipe(1), equipe(2)]);
  assert.equal(pilha.length, 7);
});

test('realocar, retirar e renomear só modificam o rascunho', () => {
  const inicio = [duplas()];
  assert.equal(agir(inicio, { tipo: 'atribuir', pessoaId: 'a', destino: uuid(1) }), inicio);
  let pilha = agir(inicio, { tipo: 'atribuir', pessoaId: 'a', destino: uuid(2) });
  assert.deepEqual(pilha.at(-1), [equipe(1, ['b']), equipe(2, ['c', 'd', 'a'])]);
  pilha = agir(pilha, { tipo: 'atribuir', pessoaId: 'a', destino: '' });
  pilha = agir(pilha, { tipo: 'renomear', id: uuid(2), nome: 'Centro' });
  assert.deepEqual(pilha.at(-1), [equipe(1, ['b']), equipe(2, ['c', 'd'], 'Centro')]);
  assert.deepEqual(inicio, [duplas()]);
});

test('unir preserva a equipe de destino, remover libera as pessoas e desfazer recupera vínculos', () => {
  let pilha = [duplas()];
  const original = structuredClone(pessoas);
  assert.equal(agir(pilha, { tipo: 'desfazer' }), pilha);
  pilha = agir(pilha, { tipo: 'unir', id: uuid(1), destino: uuid(2) });
  const unida = [equipe(2, ['c', 'd', 'a', 'b'])];
  assert.deepEqual(pilha.at(-1), unida);
  pilha = agir(pilha, { tipo: 'remover', id: uuid(2) });
  assert.deepEqual(pilha.at(-1), []);
  assert.deepEqual(pessoas, original);
  pilha = agir(pilha, { tipo: 'desfazer' });
  assert.deepEqual(pilha.at(-1), unida);
  assert.deepEqual(agir(pilha, { tipo: 'desfazer' }), [duplas()]);
});

test('rejeita operações incompletas, equipes repetidas e destinos inválidos sem alterar o rascunho', () => {
  const inicio = [duplas()];
  for (const acao of [
    { tipo: 'criar', id: uuid(3), nome: 'Dupla 1' },
    { tipo: 'renomear', id: uuid(1), nome: 'Dupla 2' },
    { tipo: 'unir', id: uuid(1), destino: uuid(1) },
    { tipo: 'unir', id: uuid(1), destino: uuid(3) },
    { tipo: 'remover', id: uuid(3) },
    { tipo: 'atribuir', pessoaId: 'outra', destino: '' },
    { tipo: 'atribuir', pessoaId: 'a', destino: uuid(3) },
    { tipo: 'atribuir', pessoaId: 'a' },
    { tipo: 'desconhecida' },
  ])
    assert.throws(() => agir(inicio, acao));
  assert.deepEqual(inicio, [duplas()]);
});
