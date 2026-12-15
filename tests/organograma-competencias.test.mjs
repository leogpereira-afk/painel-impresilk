import test from 'node:test';
import assert from 'node:assert/strict';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { alterarCompetencia, matrizDoSetor } from '../src/components/organograma/competencias.mjs';

const em = '2026-04-14T13:30:00Z';
const iniciar = () =>
  estrutura({
    arte: [
      ['a', 'Pessoa Alfa', 'Criação', true],
      ['b', 'Pessoa Beta', 'Criação'],
    ],
    laser: [['c', 'Pessoa Gama']],
  });
const operar = (e, dados = {}) =>
  alterarCompetencia(
    e,
    {
      setorId: 'arte',
      nome: 'Revisão',
      incluir: true,
      ...dados,
    },
    em
  );
const setor = (e) => e.setores.find((s) => s.id === 'arte');
const matriz = (e) => matrizDoSetor({ ...setor(e), equipe: e.pessoas });

test('Adicionar um requisito registra a lacuna sem atribuir habilidade à equipe', () => {
  const antes = iniciar();
  const e = operar(antes);
  assert.deepEqual(setor(e).skills, ['Revisão']);
  assert.deepEqual(antes, iniciar());
  assert.deepEqual(e.pessoas, antes.pessoas);
  assert.equal(matriz(e).lacunas.length, 1);
  assert.equal(e.historico[0].em, em);
  assert.match(e.historico[0].acao, /Requisito incluído.*Revisão.*Arte/);
});

test('Confirmação e retirada preservam ficha, cobertura, responsável e trilha', () => {
  const e = operar(iniciar());
  const p = e.pessoas.find((p) => p.id === 'a');
  p.rhId = 'ficha-a';
  e.cobertura = [{ titularId: 'a', substitutoId: 'b' }];
  const novo = operar(e, { pessoaId: 'a', nome: 'revisao', foto: 'privada', metricas: ['restritas'] });
  assert.doesNotMatch(JSON.stringify(novo), /privada|restritas/);
  assert.equal(matriz(novo).lacunas.length, 0);
  assert.deepEqual(
    novo.pessoas.find((v) => v.id === 'a'),
    { ...p, skills: ['Revisão'] }
  );
  assert.match(novo.historico[0].acao, /confirmada.*Pessoa Alfa.*Revisão.*Arte/);
  const final = operar(novo, { pessoaId: 'a', incluir: false });
  assert.deepEqual(final.pessoas, e.pessoas);
  assert.deepEqual(final.cobertura, e.cobertura);
  assert.equal(setor(final).dono, 'a');
  assert.equal(final.historico.length, 3);
  assert.match(final.historico[0].acao, /retirada.*Pessoa Alfa.*Revisão/);
  assert.equal(matriz(final).lacunas.length, 1);
});

test('Pessoas ausentes mantêm o registro sem contar na cobertura, e desligadas ficam de fora', () => {
  const e = operar(iniciar());
  const a = e.pessoas.find((p) => p.id === 'a');
  a.skills = ['revisao', 'Cor'];
  a.ausente = true;
  e.pessoas.find((p) => p.id === 'b').ativo = false;
  e.pessoas.find((p) => p.id === 'c').skills = ['Revisão'];
  const m = matriz(e);
  assert.equal(m.equipe.length, 1);
  assert.equal(m.lacunas[0].presentes, 0);
  assert.equal(m.lacunas[0].ausentes, 1);
  assert.deepEqual(m.extras, ['Cor']);
  assert.throws(() => operar(e, { pessoaId: 'b' }));
  assert.throws(() => operar(e, { pessoaId: 'c' }));
  a.ausente = false;
  assert.equal(matriz(e).lacunas.length, 0);
});

test('Excluir exigência do setor preserva o cadastro individual e bloqueia confirmação antiga', () => {
  const e = operar(operar(iniciar()), { pessoaId: 'a' });
  const novo = operar(e, { incluir: false });
  assert.deepEqual(setor(novo).skills, []);
  assert.deepEqual(matriz(novo).extras, ['Revisão']);
  assert.deepEqual(novo.pessoas, e.pessoas);
  assert.throws(() => operar(novo, { pessoaId: 'b' }), /não consta/);
});

test('Recusa registros duplicados, vazios, fora do limite ou desatualizados', () => {
  const e = operar(iniciar());
  for (const nome of [' revisao ', '', 'a'.repeat(101), 'Uma, Outra', 'A;B', 'a\nb']) {
    assert.throws(() => operar(e, { nome }));
  }
  assert.throws(() => operar(e, { pessoaId: 'b', incluir: false }));
  assert.throws(() => operar(e, { setorId: 'inexistente' }));
  assert.throws(() => operar(e, { pessoaId: '' }));
  setor(e).skills = Array.from({ length: 100 }, (_, i) => String(i));
  assert.throws(() => operar(e), /Limite/);
});

test('Sugestões não geram registros e a comparação exige duas fichas preenchidas', async () => {
  const { sugestoesDoSetor, emComum } = await import('../src/components/organograma/competencias.mjs');
  const e = iniciar();
  assert.ok(e.setores.every((s) => sugestoesDoSetor(s).length >= 3));
  assert.deepEqual(e, iniciar());
  assert.deepEqual(sugestoesDoSetor({ id: 'outro', skills: [] }), []);
  assert.equal(sugestoesDoSetor(setor(e), ['vetorizacao']).includes('Vetorização'), false);
  assert.equal(emComum(e.pessoas[0], e.pessoas[1]), '');
  assert.match(emComum({ skills: ['Medidas', 'Revisão'] }, { skills: ['revisao'] }), /^1 de 2/);
});

test('Simular uma ausência mostra só a perda incremental, incluindo postos de outras equipes, sem gravar', async () => {
  const { simularAusencia } = await import('../src/components/organograma/competencias.mjs');
  const { avaliar } = await import('../src/components/organograma/organograma-motor.mjs');
  const e = operar(operar(iniciar()), { pessoaId: 'a' });
  setor(e).skills.push('Nunca cadastrada');
  e.pessoas.find((p) => p.id === 'b').ausente = true;
  e.cobertura = [
    { titularId: 'a', substitutoId: 'b' },
    { titularId: 'c', substitutoId: 'a' },
  ];
  const { setores } = avaliar(e, { fontes: [], metricas: [], historico: [] }, em, []);
  const inicial = structuredClone(setores);
  const r = simularAusencia(setores, 'a');
  assert.deepEqual(r.perdidas, ['Revisão']);
  assert.equal(r.dependentes[0].nome, 'Pessoa Gama');
  assert.equal(r.substitutos.length, 0);
  assert.equal(r.presentes.length, 0);
  assert.equal(simularAusencia(setores, 'b'), null);
  assert.deepEqual(inicial, setores);
});
