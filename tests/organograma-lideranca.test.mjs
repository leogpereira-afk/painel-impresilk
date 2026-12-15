import test from 'node:test';
import assert from 'node:assert/strict';
import { estrutura, registrar, validar, combina } from '../src/components/organograma/estrutura.mjs';
import { realocar } from '../src/components/organograma/mapa.mjs';
import { idsLideres, camposLideranca } from '../src/components/organograma/organograma-lideranca.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';
const em = '2026-09-22T16:00:00Z';
const criar = () =>
  estrutura({
    instalacao: [
      ['a', 'Pessoa Alfa', 'Instalação', true],
      ['b', 'Pessoa Beta'],
      ['c', 'Pessoa Gama'],
      ['d', 'Pessoa Delta'],
    ],
    arte: [['e', 'Pessoa Épsilon']],
  });
const setor = (e) => e.setores.find((s) => s.id === 'instalacao');
const alterar = (e, ids) => registrar(e, 'setores', { ...setor(e), ...camposLideranca(ids) }, em);
const equipe = (membros = ['a', 'b']) => ({
  id: '569cd002-0c91-483c-9181-19920c77dabc',
  nome: 'Equipe Norte',
  membros,
});
const alocar = (e, equipes) => registrar(e, 'equipes', { id: 'instalacao', equipes }, em);
const setorLido = (e) =>
  avaliar(e, { fontes: [], metricas: [], historico: [] }, em, []).setores.find((s) => s.id === 'instalacao');
test('O formato legado se mantém, e marcar várias lideranças ou nenhuma não afeta a lotação', () => {
  const e = criar();
  assert.deepEqual(idsLideres(setor(e)), ['a']);
  const duplo = alterar(e, ['b', 'a']);
  assert.deepEqual(idsLideres(setor(duplo)), ['b', 'a']);
  assert.match(duplo.historico[0].acao, /Liderança.*Pessoa Beta.*Pessoa Alfa/);
  assert.equal(setorLido(duplo).efetivo, 4);
  assert.deepEqual(idsLideres(setor(alterar(duplo, []))), []);
  assert.deepEqual(e, criar());
});
test('Impedir liderança repetida, inativa, de outro setor ou sem responsável inicial', () => {
  const e = criar();
  for (const ids of [['a', 'a'], ['a', 'e'], ['inexistente'], ['a', 'b', 'b']])
    assert.throws(() => alterar(e, ids));
  e.pessoas.find((p) => p.id === 'c').ativo = false;
  assert.throws(() => alterar(e, ['b', 'c']));
  setor(e).dono = '';
  setor(e).coLideres = ['a'];
  assert.throws(() => validar(e));
});
test('Mover e desligar líderes preserva os demais e retira quem saiu da equipe interna', () => {
  const e = alocar(alterar(criar(), ['b', 'a', 'c']), [equipe()]);
  const movido = realocar(e, 'b', 'arte', '', em);
  assert.deepEqual(idsLideres(setor(movido)), ['a', 'c']);
  assert.deepEqual(setor(movido).equipes[0].membros, ['a']);
  const desligado = registrar(
    movido,
    'pessoas',
    { ...movido.pessoas.find((p) => p.id === 'c'), ativo: false },
    em
  );
  assert.deepEqual(idsLideres(setor(desligado)), ['a']);
  const final = registrar(
    desligado,
    'pessoas',
    { ...desligado.pessoas.find((p) => p.id === 'a'), ativo: false },
    em
  );
  assert.deepEqual(idsLideres(setor(final)), []);
  assert.deepEqual(setor(final).equipes[0].membros, []);
  assert.deepEqual(setor(e).equipes[0].membros, ['a', 'b']);
});
test('Equipes não criam pessoas nem novas vagas e podem ser localizadas por nome', () => {
  const e = criar();
  setor(e).alvo = 6;
  const novo = alocar(e, [equipe()]);
  const s = setorLido(novo);
  assert.equal(s.efetivo, 4);
  assert.equal(s.faltam, 2);
  assert.equal(s.vagas.length, 0);
  assert.equal(combina(s, 'norte'), true);
  assert.deepEqual(novo.pessoas, e.pessoas);
  assert.throws(() => alocar(e, [equipe(['e'])]));
  assert.throws(() => alocar(e, [equipe(['c', 'c'])]));
  assert.throws(() =>
    alocar(e, [equipe(), { id: crypto.randomUUID(), nome: 'Equipe Sul', membros: ['d', 'a'] }])
  );
  assert.throws(() =>
    alocar(e, [equipe(), { id: crypto.randomUUID(), nome: ' equipe  NORTE ', membros: [] }])
  );
});
