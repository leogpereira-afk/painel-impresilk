import test from 'node:test';
import assert from 'node:assert/strict';
import { JORNADA_LIDERANCAS, etapasSugeridas, adicionarJornada, moverEtapa } from '../src/lib/calc/consultoria-jornada.js';

const ficha = {
  responsavelRhId: 'resp-1',
  envolvidos: [{ rhId: 'resp-1' }],
  etapas: [{ id: 'anterior', titulo: '  DIAGNOSTICO ', nota: 'Preservar', arquivoIds: ['conteudo-1'] }],
};

test('jornada de lideranças usa só a seleção, sem repetir títulos ou inventar datas', () => {
  assert.equal(JORNADA_LIDERANCAS.length, 10);
  assert.equal(etapasSugeridas(ficha.etapas).length, 9);
  let id = 0;
  const proposta = adicionarJornada(ficha, ['Encerramento', 'não previsto', 'Avaliação individual', 'Diagnóstico'], () => 'n-' + ++id);
  assert.deepEqual(proposta.etapas.map(e => e.titulo), ['  DIAGNOSTICO ', 'Avaliação individual', 'Encerramento']);
  assert.equal(proposta.etapas[0], ficha.etapas[0]);
  assert.equal(ficha.etapas.length, 1);
  assert.equal(id, 2);
  for (const e of proposta.etapas.slice(1)) {
    assert.equal(e.situacao, 'pendente');
    assert.equal(e.responsavelRhId, ficha.responsavelRhId);
    assert.deepEqual([e.inicioPrevisto, e.inicioReal, e.fimReal, e.prazo], ['', '', '', '']);
    assert.equal(e.progresso, 0);
  }
  assert.equal(adicionarJornada(proposta,['Encerramento']),proposta);
});

test('jornada respeita o limite e exige responsável válido', () => {
  const nomes = JORNADA_LIDERANCAS.map(([titulo]) => titulo);
  assert.throws(() => adicionarJornada({...ficha,responsavelRhId:'outra'}, nomes), /responsável/);
  const cheia = { ...ficha, etapas: Array.from({length:91}, (_,i) => ({titulo:'Reunião '+i})) };
  assert.throws(() => adicionarJornada(cheia, nomes), /100 etapas/);
  assert.equal(adicionarJornada(cheia, nomes.slice(0,9)).etapas.length, 100);
});

test('mover preserva as dependências por ID e os anexos em ambas as direções', () => {
  const etapas = [...ficha.etapas, {id:'proxima',titulo:'Aplicação',dependeDe:['anterior']}];
  const inversa = moverEtapa(etapas,'proxima',-1);
  assert.equal(inversa[0], etapas[1]);
  assert.equal(inversa[1], etapas[0]);
  assert.deepEqual(inversa[0].dependeDe, ['anterior']);
  assert.deepEqual(inversa[1].arquivoIds, ['conteudo-1']);
  assert.deepEqual(moverEtapa(inversa, 'anterior', -1), etapas);
  assert.equal(moverEtapa(etapas, 'anterior', -1), etapas);
  assert.equal(moverEtapa(etapas, 'proxima', 1), etapas);
  assert.equal(moverEtapa(etapas, 'ausente', 1), etapas);
});
