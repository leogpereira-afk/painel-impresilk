import test from 'node:test';
import assert from 'node:assert/strict';
import { carregarCarteiraPcp } from '../scripts/lib/carteira-pcp-comercial.mjs';

const inicio = new Date('2026-02-01T02:30:00Z'); // 31/01 em São Paulo
const pagina = (data, atual = 1, ultima = 1, total = data.length) => ({
  data, pagination: { current_page: atual, last_page: ultima, total },
});

function simular(ler, resposta) {
  const consultas = [], pausas = [], envios = [];
  const executar = () => carregarCarteiraPcp({
    token: 'teste', inicio,
    esperar: async ms => pausas.push(ms),
    obter: async (rota, q) => {
      assert.equal(rota, 'ordem-servico');
      consultas.push(q);
      return ler(q);
    },
    enviar: async (url, opcoes) => {
      assert.match(url, /\/painel-cache$/);
      assert.equal(opcoes.headers['x-token'], 'teste');
      assert.equal(opcoes.method, 'POST');
      envios.push(JSON.parse(opcoes.body));
      return Response.json(resposta ?? {ok:true,itens:Object.keys(envios.at(-1).valor.ordens).length});
    },
  });
  return { executar, consultas, pausas, envios };
}

test('a carteira cobre as quatro situações e guarda apenas número e etapa por O.S.', async () => {
  const b = simular(({ status }) => ({
    PRODUCAO: pagina([{ sequencial_ordem: 101, cliente: 'Exemplo', valor: 20 }, { numero: 101 }]),
    PENDENTE: pagina([{ numero: '101' }, { numero: ' 102 ' }]),
    PAUSADO: pagina([{ numeroOS: '103' }]),
    CONCLUIDO: pagina([{ codigo: '104', telefone: 'fictício' }]),
  })[status]);
  await b.executar();
  assert.deepEqual(b.consultas, ['PRODUCAO', 'PENDENTE', 'PAUSADO', 'CONCLUIDO'].map(status => ({
    status, filtrodata: 'CADASTRO', datainicial: '2020-01-01', datafinal: '2026-02-01', per_page: 500, page: 1,
  })));
  assert.deepEqual(b.pausas, [2100,2100,2100]);
  assert.deepEqual(b.envios, [{ chave: 'pcp_comercial_carteira', valor: {
    completa: true, em: inicio.toISOString(), ordens: {101:'PRODUCAO',102:'PENDENTE',103:'PAUSADO',104:'CONCLUIDO'},
  } }]);
});

const cheia = Array.from({length:500}, (_,i) => ({numero: i+1}));
test('lê todas as páginas e aceita situação vazia confirmada pelo cliente do ERP', async () => {
  const b = simular(({ status, page }) => status === 'PRODUCAO'
    ? pagina(page === 1 ? cheia : [{ numero: 501 }], page, 2, 501)
    : { data: [] });
  await b.executar();
  assert.equal(b.consultas.length, 5);
  assert.equal(b.pausas.length, 4);
  assert.equal(b.envios.length, 1);
  assert.equal(Object.keys(b.envios[0].valor.ordens).length, 501);
});

test('preserva a carteira anterior em caso de erro, vazio geral ou resultado parcial', async () => {
  for (const ler of [
    () => ({ data: [] }),
    () => ({}),
    () => pagina([{ numero: 'sem número' }]),
    () => ({data:[{numero:1}]}),
    () => pagina([{ numero: 1 }], 1, 1, 2),
    ({ page }) => page === 1 ? pagina(cheia, 1, 2, 501) : { data: [] },
    ({ page }) => pagina(cheia, page, 2, 1000),
    ({ page }) => pagina(cheia, 1, 2, 1000),
    ({ status }) => { if (status === 'CONCLUIDO') throw Error('Falha'); return pagina([{ numero: 1 }]); },
  ]) {
    const b = simular(ler);
    await assert.rejects(b.executar());
    assert.deepEqual(b.envios, []);
  }
});

test('a gravação só é confirmada com retorno positivo e sem recusa', async () => {
  for (const r of [{ok:false}, {ok:true,itens:2}, {ok:true,itens:1, pulou:'cópia mantida'}, {}]) {
    const b = simular(() => pagina([{numero:101}]), r);
    await assert.rejects(b.executar(), /gravação/i);
    assert.equal(b.envios.length,1);
  }
});
