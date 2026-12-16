import assert from 'node:assert/strict';
import test from 'node:test';
import {leituraComPrazo} from '../src/services/leituraComPrazo.js';
import {fontesComerciais} from '../src/lib/calc/fontesComerciais.js';

test('a leitura expira e sinaliza a fonte mesmo se ela ignorar o cancelamento', async () => {
  let sinal, chamadas = 0;
  await assert.rejects(leituraComPrazo(s => {
    chamadas++; sinal = s;
    return new Promise(() => {});
  }, {ms: 10}), {name: 'TimeoutError'});
  assert.equal(sinal.aborted, true);
  assert.equal(chamadas, 1);
});
test('trocar de tela interrompe a leitura, mesmo antes de iniciar', async () => {
  const ctl = new AbortController();
  let chamadas = 0;
  const iniciar = () => leituraComPrazo(() => {
    chamadas++;
    return new Promise(() => {});
  }, {signal: ctl.signal});
  const p = iniciar();
  ctl.abort();
  await assert.rejects(p, {name: 'AbortError'});
  await assert.rejects(iniciar(), {name: 'AbortError'});
  assert.equal(chamadas, 1);
});
test('o prazo mantém a resposta e o status original dos erros', async () => {
  assert.equal(await leituraComPrazo(() => 42), 42);
  const erro = Object.assign(new Error('Sem acesso'), {status:403});
  await assert.rejects(leituraComPrazo(() => {throw erro;}), e => e === erro);
});

const agora = Date.UTC(2026, 11, 16, 10);
const em = min => ({atualizadoEm: new Date(agora - min * 60000).toISOString()});
test('uma carga recente de pedidos não esconde orçamento antigo e o CRM tem outra frequência', () => {
  const fontes = {ordens: em(1), orcamentos: em(215), crm_clientes: em(4 * 60)};
  const conferir = () => fontesComerciais(fontes, agora).filter(f => f.atrasada).map(f => f.chave);
  assert.deepEqual(conferir(), ['orcamentos']);
  fontes.orcamentos = em(25);
  fontes.crm_clientes = em(26 * 60 + 1);
  assert.deepEqual(conferir(), ['crm_clientes']);
});
test('relógio inválido, data futura e falta de horário não confirmam a atualização', () => {
  for (const orcamentos of [undefined, em(-2), {atualizadoEm: 'ilegível'}]) {
    const itens = fontesComerciais({orcamentos, ordens: em(0)}, agora);
    assert.equal(itens[0].data, null);
    assert.equal(itens[1].data, agora);
  }
});
