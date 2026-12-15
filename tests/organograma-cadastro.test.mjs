import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arquivoPrivado, lerArquivo } from '../src/components/organograma/arquivo.mjs';
import { estrutura } from '../src/components/organograma/estrutura.mjs';
import { sugerida, origem } from '../src/components/organograma/cadastro.mjs';

function modelo() {
  const estado = estrutura({
    diretoria: [['a', 'Pessoa A', 'Diretor', true]],
    comercial: [
      ['b', 'Pessoa B', 'Consultor'],
      ['c', 'Pessoa C', 'Consultor'],
    ],
  });
  const pessoas = estado.pessoas.map((p, uid) => {
    p.rhId = p.id;
    p.setorBase = p.setorId;
    p.origemRH = uid ? 'Cargo' : 'Setor';
    return {
      id: p.id,
      nome: p.nome,
      cargo: p.cargo,
      area: 'Área',
      uid,
      gestor: uid === 0 ? null : 0,
      contato: 'extra',
    };
  });
  return { estado, cadastro: { areas: ['Área', 'Vazia'], pessoas, data: 'data de referência', extra: true } };
}
test('arquivo com RH preserva referência, mantém a ordem das chefias e exclui dados alheios à tela', () => {
  const m = modelo();
  m.estado.pessoas.reverse();
  m.estado.pessoas[0].cargo = 'Nova função';
  const c = lerArquivo(arquivoPrivado(m)).cadastro;
  assert.equal(c.pessoas[2].cargo, 'Consultor');
  assert.equal(c.pessoas[2].gestor, 0);
  assert.equal(c.pessoas[0].nome, 'Pessoa A');
  assert.equal(c.extra, undefined);
  assert.equal(c.pessoas[2].contato, undefined);
  assert.deepEqual(c.areas, ['Área', 'Vazia']);
  assert.deepEqual(arquivoPrivado(lerArquivo(arquivoPrivado(m))), arquivoPrivado(m));
});
test('retirar uma pessoa do arquivo não transfere sua equipe para o índice vizinho', () => {
  const m = modelo();
  m.estado.pessoas[0].ativo = false;
  m.estado.setores[0].dono = '';
  const c = arquivoPrivado(m).cadastro;
  assert.equal(c.pessoas.length, 2);
  assert.equal(c.pessoas[0].nome, 'Pessoa B');
  assert.deepEqual(
    c.pessoas.map((p) => p.gestor),
    [null, null]
  );
  assert.deepEqual(
    c.pessoas.map((p) => p.uid),
    [0, 1]
  );
});
test('arquivo antigo abre sem inventar RH, cadastro inválido é recusado', () => {
  assert.equal(lerArquivo(estrutura()).cadastro, undefined);
  for (const mudanca of [
    { gestor: 0 },
    { gestor: 8 },
    { uid: 2 },
    { id: 'b' },
    { area: 'Desconhecida' },
    { nome: {} },
  ]) {
    const m = modelo();
    Object.assign(m.cadastro.pessoas[0], mudanca);
    assert.throws(() => arquivoPrivado(m), /gestores/);
  }
});
test('sugestão por cargo se distingue de setor cadastrado e realocação local', () => {
  const [a, b] = modelo().estado.pessoas;
  assert.equal(sugerida(a), false);
  assert.equal(sugerida(b), true);
  assert.equal(origem(b), 'Proposta por cargo');
  b.setorId = 'arte';
  assert.equal(sugerida(b), false);
  assert.equal(origem(b), 'Edição local');
});
