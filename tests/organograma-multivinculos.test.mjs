import test from 'node:test';
import assert from 'node:assert/strict';
import { estrutura, registrar } from '../src/components/organograma/estrutura.mjs';
import { motivoVinculo, salvarMapa } from '../src/components/organograma/vinculos.mjs';
import { avaliar } from '../src/components/organograma/organograma-motor.mjs';
import { fotoMapa, restaurarPasso, inicioMapa, historicoDoMapa } from '../src/components/organograma/edicao-mapa.mjs';
import {
  aplicarVinculo, listarVinculos, motivoMultivinculo, salvarVinculo,
} from '../src/components/organograma/multivinculos.mjs';

const em = '2026-12-16T12:00:00Z';
const setor = (e, id) => e.setores.find((s) => s.id === id);
const principal = { origemId: 'instalacao', destinoId: 'producao', tipo: 'principal' };
const funcional = { origemId: 'instalacao', destinoId: 'financeiro', tipo: 'funcional' };
const parceria = { origemId: 'instalacao', destinoId: 'comercial', tipo: 'lateral' };
const apoio = { ...parceria, destinoId: 'impressao' };
const saidas = (e) => listarVinculos(e.setores).filter((v) => v.origemId === 'instalacao');
const setores = (e) => avaliar(e, { fontes: [], metricas: [], historico: [] }, em).setores;

function exemplo() {
  const e = estrutura({ instalacao: [['p', 'Pessoa fictícia', 'Cargo de teste', true]] });
  setor(e, 'instalacao').posicao = { x: 580, y: 420 };
  e.vagas.push({
    id: 'v', setorId: 'instalacao', quantidade: 1, cargo: 'Apoio',
    motivo: 'Expansão', urgencia: 'Normal', aberta: true,
  });
  return e;
}

test('quatro relações em um cartão preservam posições, chefia, equipe, quadro e vagas', () => {
  const e = exemplo();
  const novo = [funcional, parceria, apoio].reduce((a, v) => salvarVinculo(a, v, null, em), e);
  assert.deepEqual(saidas(novo), [principal, funcional, parceria, apoio]);
  assert.deepEqual(e, exemplo());
  assert.deepEqual(novo.pessoas, e.pessoas);
  assert.deepEqual(novo.vagas, e.vagas);
  const totais = (estado) => setores(estado).map(({ id, efetivo, alvo, vagas }) => ({ id, efetivo, alvo, vagas }));
  assert.deepEqual(totais(novo), totais(e));
  assert.deepEqual(setor(novo, 'instalacao').posicao, setor(e, 'instalacao').posicao);
  const recorte = setores(novo).filter((s) => ['instalacao', 'financeiro', 'comercial'].includes(s.id));
  assert.deepEqual(listarVinculos(recorte), [funcional, parceria]);
  const editado = salvarVinculo(novo, { ...apoio, descricao: '  Conferência  ' }, apoio, em);
  assert.deepEqual(saidas(editado), [principal, funcional, parceria, { ...apoio, descricao: 'Conferência' }]);
  assert.match(editado.historico[0].acao, /alterada.*Instalação.*Impressão/);
  const semParceria = salvarVinculo(editado, null, parceria, em);
  assert.deepEqual(saidas(semParceria), saidas(editado).filter((v) => v.destinoId !== 'comercial'));
  assert.deepEqual(saidas(restaurarPasso(semParceria, fotoMapa(editado.setores), -1, em)), saidas(editado));
});

test('prévia exige troca explícita de superior e impede duplicidade ou destino inválido', () => {
  const original = exemplo();
  const { setores } = salvarVinculo(original, parceria, null, em);
  const novoPai = { ...principal, destinoId: 'arte' };
  assert.match(motivoMultivinculo(setores, novoPai), /principal/);
  assert.equal(motivoMultivinculo(setores, novoPai, principal), '');
  assert.deepEqual(saidas({ setores: aplicarVinculo(setores, novoPai, principal) }), [novoPai, parceria]);
  assert.match(motivoMultivinculo(setores, { ...parceria, origemId: 'comercial', destinoId: 'instalacao' }), /colaboração/);
  assert.match(motivoMultivinculo(setores, { ...funcional, destinoId: 'instalacao' }), /si mesmo/);
  assert.match(motivoMultivinculo(setores, { ...funcional, destinoId: 'inexistente' }), /ativos/);
  assert.match(motivoMultivinculo(setores, { ...funcional, destinoId: 'producao' }), /superior/);
  assert.throws(() => aplicarVinculo(setores, null, apoio), /mudou/);
  assert.deepEqual(saidas({ setores }), [principal, parceria]);
});

test('mapa, cadastro de setor e editor de vínculos bloqueiam ciclos entre os dois tipos de chefia', () => {
  const v = { ...funcional, origemId: 'arte', destinoId: 'instalacao' };
  const e = salvarVinculo(exemplo(), v, null, em);
  assert.match(motivoVinculo(e.setores, 'producao', 'arte'), /ciclo/);
  assert.throws(() => salvarMapa(e, null, { producao: 'arte' }, em), /ciclo/);
  assert.throws(() => registrar(e, 'setores', { id: 'producao', pai: 'arte' }, em), /ciclo/);
  assert.throws(() => salvarVinculo(e, { ...funcional, destinoId: 'arte' }, null, em), /ciclo/);
  const atualizado = registrar(e, 'setores', { id: 'arte', nome: 'Criação' }, em);
  assert.deepEqual(listarVinculos(atualizado.setores), listarVinculos(e.setores));
});

test('desfazer a primeira ligação deixa lista vazia explícita e refazer restaura somente o desenho', () => {
  const e = exemplo();
  const historico = historicoDoMapa(inicioMapa, e.setores);
  const alterado = salvarVinculo(e, funcional, null, em);
  const novo = historicoDoMapa(historico, alterado.setores);
  assert.notEqual(novo, historico);
  assert.equal(historicoDoMapa(novo, alterado.setores), novo);
  const desfeito = restaurarPasso(alterado, historico.passos[0], -1, em);
  assert.deepEqual(setor(desfeito, 'instalacao').vinculos, []);
  assert.deepEqual(saidas(desfeito), [principal]);
  desfeito.pessoas[0].nome = 'Nome atualizado pelo RH';
  const refeito = restaurarPasso(desfeito, novo.passos[0], 1, em);
  assert.deepEqual(saidas(refeito), [principal, funcional]);
  assert.deepEqual(refeito.pessoas, desfeito.pessoas);
});
