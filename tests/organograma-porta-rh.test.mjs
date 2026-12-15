import test from 'node:test';
import assert from 'node:assert/strict';
import { atenderOrganograma } from '../supabase/functions/painel-organograma/consulta.mjs';

const agora = () => Math.floor(Date.now() / 1000);
const direcao = () => ({ sub: 'direcao-teste', master: true, exp: agora() + 600 });
const quadro = {
  areas: ['Área de teste'],
  pessoas: [{ id: 'ficha-teste', nome: 'Pessoa de teste', fotoDataUrl: null }],
  data: '01/01/2000 às 09h00',
};

async function consultar({
  sessao = direcao(),
  revogada = false,
  metodo = 'POST',
  corpo = JSON.stringify({ action: 'consultar' }),
  falha = false,
} = {}) {
  const req = new Request('https://teste.invalid/painel-organograma', {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: metodo === 'POST' ? corpo : undefined,
  });
  const chamadas = [];
  const resposta = await atenderOrganograma(req, {
    async autenticar(pedido) {
      chamadas.push('autenticar');
      assert.equal(pedido, req);
      return sessao;
    },
    async revogado(identidade) {
      chamadas.push('revogado');
      assert.deepEqual(identidade, sessao);
      return revogada;
    },
    async carregar() {
      chamadas.push('carregar');
      if (falha) throw new Error('detalhe reservado da consulta');
      return quadro;
    },
  });
  assert.ok(resposta instanceof Response);
  if (metodo !== 'OPTIONS') assert.match(resposta.headers.get('cache-control') || '', /\bno-store\b/i);
  return { resposta, chamadas };
}

test('consulta do organograma só carrega o RH depois de confirmar a sessão da Direção e a revogação', async () => {
  const { resposta, chamadas } = await consultar();
  assert.equal(resposta.status, 200);
  assert.deepEqual(chamadas, ['autenticar', 'revogado', 'carregar']);
  const { areas, pessoas, data } = await resposta.json();
  assert.deepEqual({ areas, pessoas, data }, quadro);
});

for (const [caso, opcoes, status] of [
  ['sem sessão', { sessao: null }, 401],
  ['sessão revogada', { revogada: true }, 401],
  ['sessão vencida', { sessao: { ...direcao(), exp: agora() - 60 } }, 401],
  ['sem validade', { sessao: { ...direcao(), exp: undefined } }, 401],
  ['sem usuário', { sessao: { ...direcao(), sub: '  ' } }, 401],
  ['permissão geral sem Direção', { sessao: { ...direcao(), master: false, perms: ['*'] } }, 403],
  ['perfil em texto', { sessao: { ...direcao(), master: 'true' } }, 403],
  ['ação de escrita', { corpo: JSON.stringify({ action: 'salvar' }) }, 400],
  ['ação ausente', { corpo: '{}' }, 400],
  ['JSON inválido', { corpo: '{' }, 400],
  ['método GET', { metodo: 'GET' }, 405],
]) {
  test('organograma recusa ' + caso + ' sem consultar as fichas', async () => {
    const { resposta, chamadas } = await consultar(opcoes);
    assert.equal(resposta.status, status);
    assert.ok(!chamadas.includes('carregar'));
    assert.doesNotMatch(await resposta.text(), /ficha-teste|Pessoa de teste/);
  });
}

test('OPTIONS do organograma não exige credenciais nem carrega o RH', async () => {
  const { resposta, chamadas } = await consultar({ metodo: 'OPTIONS', sessao: null });
  assert.ok([200, 204].includes(resposta.status));
  assert.deepEqual(chamadas, []);
});

test('falha de leitura do RH não devolve um quadro vazio nem detalhes internos', async () => {
  const { resposta, chamadas } = await consultar({ falha: true });
  assert.equal(resposta.status, 503);
  assert.deepEqual(chamadas, ['autenticar', 'revogado', 'carregar']);
  assert.doesNotMatch(await resposta.text(), /detalhe reservado da consulta|ficha-teste|Pessoa de teste/);
});
