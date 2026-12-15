import test from 'node:test';
import assert from 'node:assert/strict';
import { estrutura, validar } from '../src/components/organograma/estrutura.mjs';
import { malha, mover } from '../src/components/organograma/mapa.mjs';
import { caminhoSetor, motivoVinculo, salvarMapa } from '../src/components/organograma/vinculos.mjs';

const em = '2026-01-01T12:34:56.000Z';
const setor = (e, id) => e.setores.find((s) => s.id === id);

function exemplo() {
  const e = estrutura({
    comercial: [
      ['p1', 'Pessoa A', 'Gerência', true],
      ['p2', 'Pessoa B', 'Vendas', true],
    ],
  });
  Object.assign(setor(e, 'comercial'), {
    gerentes: ['p1'],
    equipes: [{ id: '12345678-0000-1234-0000-123456789abc', nome: 'Equipe A', membros: ['p2'] }],
  });
  e.pessoas[0].rhId = 'rh-a';
  setor(e, 'laser').ativo = false;
  e.cobertura.push({ titularId: 'p1', substitutoId: 'p2' });
  e.vagas.push({
    id: 'v1',
    setorId: 'comercial',
    quantidade: 1,
    cargo: 'Vendas',
    motivo: 'Expansão',
    urgencia: 'Normal',
    aberta: true,
  });
  e.historico.push({ acao: 'Registro anterior', em });
  return validar(e);
}

test('O caminho inclui a raiz e o cartão selecionado, sem exibir setores inativos ou ausentes', () => {
  const e = exemplo();
  assert.deepEqual(caminhoSetor(e.setores, 'recepcao'), [
    setor(e, 'diretoria'),
    setor(e, 'comercial'),
    setor(e, 'recepcao'),
  ]);
  assert.deepEqual(caminhoSetor(e.setores, 'diretoria'), [setor(e, 'diretoria')]);
  assert.deepEqual(caminhoSetor(e.setores, 'laser'), []);
  assert.deepEqual(caminhoSetor(e.setores, 'inexistente'), []);
});

test('Conectar admite outro ramo, um ancestral e a remoção, com motivos para opções inválidas', () => {
  const { setores } = exemplo();
  assert.equal(motivoVinculo(setores, 'comercial', 'arte'), '');
  assert.equal(motivoVinculo(setores, 'recepcao', 'diretoria'), '');
  assert.equal(motivoVinculo(setores, 'comercial', ''), '');
  assert.match(motivoVinculo(setores, 'comercial', 'comercial'), /si mesmo/);
  assert.match(motivoVinculo(setores, 'comercial', 'diretoria'), /já/);
  assert.match(motivoVinculo(setores, 'diretoria', ''), /topo/);
  assert.match(motivoVinculo(setores, 'diretoria', 'recepcao'), /subordinado/);
  assert.match(motivoVinculo(setores, 'comercial', 'recepcao'), /subordinado/);
  for (const id of ['laser', 'fantasma', null, undefined]) {
    assert.match(motivoVinculo(setores, 'arte', id), /ativo/);
    assert.match(motivoVinculo(setores, id, 'arte'), /ativo/);
  }
});

test('Uma cadeia inválida ou circular nunca entra em repetição ou é oferecida como superior', () => {
  const e = exemplo();
  for (const pai of ['recepcao', 'laser', 'inexistente']) {
    setor(e, 'comercial').pai = pai;
    assert.deepEqual(caminhoSetor(e.setores, 'recepcao'), []);
    assert.ok(motivoVinculo(e.setores, 'arte', 'recepcao'));
  }
});

test('Trocar um superior preserva posições manuais, pessoas, atribuições e toda a equipe subordinada', () => {
  const e = exemplo();
  const plano = mover(malha(e.setores), 'comercial', 2048, 1128);
  const pais = Object.fromEntries(e.setores.map((s) => [s.id, s.pai]));
  pais.comercial = 'arte';
  const novo = salvarMapa(e, plano, pais, em);
  assert.deepEqual(malha(novo.setores), plano);
  assert.deepEqual(
    caminhoSetor(novo.setores, 'recepcao').map((s) => s.id),
    ['diretoria', 'arte', 'comercial', 'recepcao']
  );
  for (const s of e.setores) {
    const esperado = s.ativo ? { ...s, pai: pais[s.id], posicao: plano[s.id] } : s;
    assert.deepEqual(setor(novo, s.id), esperado);
  }
  for (const k of ['pessoas', 'vagas', 'cobertura', 'parametros']) assert.deepEqual(novo[k], e[k]);
  assert.equal(novo.historico[0].em, em);
  assert.match(novo.historico[0].acao, /Comercial.*Diretoria.*Arte/);
  assert.deepEqual(novo.historico.at(-1), e.historico[0]);
  plano.comercial.x = 0;
  assert.equal(setor(novo, 'comercial').posicao.x, 2048);
  assert.deepEqual(e, exemplo());
});

test('O lote é validado pelo resultado final, mesmo quando a primeira troca isolada criaria um ciclo', () => {
  const e = exemplo();
  const plano = malha(e.setores);
  const pais = { comercial: 'recepcao', recepcao: '' };
  const salvo = salvarMapa(e, plano, pais, em);
  assert.equal(setor(salvo, 'comercial').pai, 'recepcao');
  assert.equal(setor(salvo, 'recepcao').pai, '');
  assert.equal(salvo.historico.filter((h) => h.acao.includes('→')).length, 2);
  assert.ok(salvo.historico.some((h) => /Recepção e triagem.*Comercial.*topo/i.test(h.acao)));
  const restaurado = salvarMapa(salvo, null, {}, em);
  assert.ok(restaurado.setores.every((s) => !s.posicao));
  assert.equal(setor(restaurado, 'comercial').pai, 'recepcao');
  assert.equal(setor(restaurado, 'recepcao').pai, '');
  assert.match(restaurado.historico[0].acao, /restauradas/);
});

test('Falha de vínculo ou posição cancela o lote inteiro sem tocar na estrutura de entrada', () => {
  const e = exemplo();
  const plano = malha(e.setores);
  for (const invalido of [
    { comercial: 'comercial' },
    { comercial: 'recepcao' },
    { comercial: 'laser' },
    { comercial: 'inexistente' },
    { laser: 'arte' },
    { ausente: 'arte' },
    { comercial: null },
    { comercial: undefined },
    { comercial: [] },
    { arte: 'pintura', pintura: 'arte' },
  ]) {
    assert.throws(() => salvarMapa(e, plano, { impressao: 'arte', ...invalido }, em));
  }
  assert.throws(() => salvarMapa(e, { ...plano, arte: { x: 1, y: -1 } }, { comercial: 'arte' }, em));
  assert.throws(() => salvarMapa(e, { ...plano, arte: null }, { comercial: 'arte' }, em), /posição/);
  assert.deepEqual(e, exemplo());
});
