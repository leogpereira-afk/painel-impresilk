import test from 'node:test';
import assert from 'node:assert/strict';
import { criarLeitorFotosManutencao } from './fotos-manutencao.js';

test('agenda e histórico usam a mesma galeria privada por ID, inclusive com vínculo legado', async () => {
  const chamadas = [];
  const ler = criarLeitorFotosManutencao([{ id: 'a', bemId: 'direto' }, { id: 'b' }, { id: 'c', bemId: 'sem' }], {
    lerBens: async () => { chamadas.push('bens'); return { direto: {}, antigo: { origemAtivoId: 'b' }, sem: {} }; },
    resumoFotos: async () => { chamadas.push('resumo'); return { direto: 2, antigo: 1 }; },
    listarFotos: async (id, escopo) => { chamadas.push([id, escopo]); return [id]; },
  });
  assert.deepEqual(chamadas, []);
  assert.deepEqual(await Promise.all(['a', 'a', 'b', 'c', 'ausente'].map(ler)),
    [['direto'], ['direto'], ['antigo'], [], []]);
  assert.deepEqual(await ler('a'), ['direto']);
  assert.deepEqual(chamadas, ['bens', 'resumo', ['direto', 'inventario'], ['antigo', 'inventario']]);
});

test('nome parecido, vínculo conflitante e bem disputado não revelam imagens', async () => {
  const itens = [{ id: 'a', nome: 'Máquina' }, { id: 'b', bemId: 'b1' },
    { id: 'c', bemId: 'b3' }, { id: 'd', bemId: 'b3' }];
  let chamadas = 0;
  const ler = criarLeitorFotosManutencao(itens, {
    lerBens: async () => ({ 'pat-a': { nomeGenerico: 'Máquina' }, b1: {}, b2: { origemAtivoId: 'b' }, b3: {} }),
    resumoFotos: async () => ({ 'pat-a': 1, b1: 1, b2: 1, b3: 1 }),
    listarFotos: async () => { chamadas++; return []; },
  });
  for (const item of itens) assert.deepEqual(await ler(item.id), []);
  assert.equal(chamadas, 0);
});

test('falha da galeria ou do índice não bloqueia a agenda e admite nova leitura', async () => {
  let tentativas = 0;
  const ler = criarLeitorFotosManutencao([{ id: 'a', bemId: 'b' }], {
    lerBens: async () => ({ b: {} }),
    resumoFotos: async () => { throw Error('resumo indisponível'); },
    listarFotos: async id => {
      if (!tentativas++) throw Error('galeria indisponível');
      return [id];
    },
  });
  assert.deepEqual(await ler('a'), []);
  assert.deepEqual(await ler('a'), ['b']);
});
