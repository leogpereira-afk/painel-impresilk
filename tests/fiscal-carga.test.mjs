import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executarCargaFiscal, janelaFiscal } from '../scripts/carregar-fiscal.mjs';

const ambiente = {
  MUBI_PUBLIC_KEY: 'chave-ficticia', MUBI_TOKEN: 'mubi-ficticio', PAINEL_TOKEN: 'painel-ficticio',
  MUBI_BASE_URL: 'https://api.mubisys.com/api/',
};
const agora = () => new Date('2027-03-01T02:59:50Z');
const nota = (id, data_emissao = '2027-02-28') => ({ id, data_emissao, emitente: 'exemplo-local' });
const pagina = (data = [nota(1)], total = data.length, current_page = 1) => ({
  data, pagination: { current_page, last_page: Math.max(1, Math.ceil(total / 200)), per_page: 200, total },
});
const ok = (valor = pagina()) => Response.json(valor, { status: 201 });
const erro = (status, headers) => new Response('corpo-privado', { status, headers });
const cheia = Array.from({ length: 200 }, (_, i) => nota(i + 1));
const resumo = { fonte: 'agregada', confirmado: true };

function simular(respostas, extras = {}) {
  const eventos = [], entradas = [], posts = [], gets = [];
  const opcoes = {
    env: ambiente, agora,
    aguardar: async ms => eventos.push(ms),
    agregarFn: args => { entradas.push(args); return resumo; },
    fetchFn: async (url, init) => {
      const solicitacao = { url: new URL(url), ...init };
      eventos.push(init.method);
      if (init.method === 'POST') {
        posts.push(solicitacao);
        return extras.respostaPainel ?? ok({ ok: true });
      }
      gets.push(solicitacao);
      const proxima = respostas.shift();
      if (proxima instanceof Error) throw proxima;
      if (!proxima) throw new Error('Resposta simulada ausente.');
      return proxima;
    },
    ...extras.opcoes,
  };
  return { rodar: () => executarCargaFiscal(opcoes), eventos, entradas, posts, gets };
}

test('Limites do calendário de São Paulo, ano anterior e histórico integral', () => {
  assert.deepEqual(janelaFiscal('recente', agora()), { desde: '2026-12-01', ate: '2027-02-28' });
  assert.deepEqual(janelaFiscal('anual', agora()), { desde: '2026-01-01', ate: '2027-02-28' });
  assert.deepEqual(janelaFiscal('historico', agora()), { desde: '2025-01-01', ate: '2027-02-28' });
  assert.deepEqual(janelaFiscal('recente', new Date('2028-03-01T02:00:00Z')),
    { desde: '2027-12-01', ate: '2028-02-29' });
  assert.throws(() => janelaFiscal('outra', agora()));
});

test('ERP em leitura sequencial e painel recebe somente a agregação da janela solicitada', async () => {
  const servicos = [nota(1, '2026-11-30'), nota(2, '2026-12-01 00:00:00'), nota(3)];
  const sim = simular([ok(pagina(cheia, 201)), ok(pagina([nota(201)], 201, 2)), ok(pagina(servicos))]);
  assert.deepEqual(await sim.rodar(), { ok: true });
  assert.deepEqual(sim.eventos, ['GET', 2100, 'GET', 2100, 'GET', 'POST']);
  for (const [i, pedido] of sim.gets.entries()) {
    const rota = i < 2 ? 'produto' : 'servico';
    assert.equal(pedido.url.origin, 'https://api.mubisys.com');
    assert.equal(pedido.url.pathname, '/api/chave-ficticia/nota-fiscal-' + rota);
    assert.deepEqual(Object.fromEntries(pedido.url.searchParams), {
      status: 'TODOS', filtrodata: 'EMISSAO', datainicial: i < 2 ? '2026-12-01' : '2026-01-01',
      datafinal: '2027-03-01', per_page: '200', page: i === 1 ? '2' : '1',
    });
    assert.equal(pedido.headers['Access-Token'], ambiente.MUBI_TOKEN);
    assert.equal(pedido.headers['x-token'], undefined);
    assert.equal(pedido.redirect, 'error');
  }
  assert.deepEqual(sim.entradas, [{
    desde: '2026-12-01', ate: '2027-02-28', produtos: [...cheia, nota(201)], servicos: servicos.slice(1),
  }]);
  const painel = sim.posts[0];
  assert.equal(painel.url.href, 'https://heveemylixartyijxewh.supabase.co/functions/v1/painel-fiscal');
  assert.equal(painel.redirect, 'error');
  assert.equal(painel.headers['x-token'], ambiente.PAINEL_TOKEN);
  assert.equal(painel.headers['Access-Token'], undefined);
  assert.deepEqual(JSON.parse(painel.body), resumo);
});

test('Ausência de serviços recentes somente após leitura válida da janela maior', async () => {
  const sim = simular([ok(), ok(pagina([nota(1, '2026-01-01')]))]);
  await sim.rodar();
  assert.deepEqual(sim.entradas[0].servicos, []);
  assert.equal(sim.posts.length, 1);
});

test('Agregador do painel descarta detalhes fiscais antes de transmitir os totais', async () => {
  const cabecalho = { ...nota(1), emitente_cnpj: '00000000000000', numero: 'abc1', status: 'APROVADA',
    chave: 'chave-que-nao-pode-sair', destinatario: 'interno', descricao: 'detalhe-interno' };
  const venda = { ...cabecalho, cfop: 5101, tipo: 'Saída', finalidade: 'NF-e normal',
    valor_total: 12.35, itens: [{ cfop: 5101, descricao: 'detalhe-interno' }] };
  const servico = { ...cabecalho, valor_total: 8.04, data_competencia: '2027-02-20' };
  const sim = simular([ok(pagina([venda])), ok(pagina([servico]))], { opcoes: { agregarFn: undefined } });
  await sim.rodar();
  const body = sim.posts[0].body;
  assert.doesNotMatch(body, /interno|chave-que-nao-pode-sair|abc1|exemplo-local|2027-02-20/);
  const carga = JSON.parse(body);
  assert.equal(carga.linhas.length, 1);
  assert.equal(carga.linhas[0].dados.producao, 1235);
  assert.equal(carga.linhas[0].dados.servicos, 804);
});

test('As revisões anual e histórica usam a janela completa nas duas rotas', async () => {
  for (const modo of ['anual', 'historico']) {
    const inicio = modo === 'anual' ? '2026-01-01' : '2025-01-01';
    const sim = simular([ok(), ok(pagina([nota(1, inicio)]))],
      { opcoes: { env: { ...ambiente, FISCAL_JANELA: modo } } });
    await sim.rodar();
    assert.deepEqual(sim.gets.map(g => g.url.searchParams.get('datainicial')), [inicio, inicio]);
    assert.deepEqual(sim.entradas[0].servicos, [nota(1, inicio)]);
  }
});

test('Respeita Retry-After, intervalo mínimo nas repetições e mudança de rota', async () => {
  const data = new Date(agora().getTime() + 11000).toUTCString();
  const sim = simular([
    erro(429, { 'retry-after': '5' }), erro(429, { 'retry-after': '1' }), ok(),
    erro(429, { 'retry-after': data }), erro(429), ok(),
  ]);
  await sim.rodar();
  assert.deepEqual(sim.eventos,
    ['GET', 5000, 'GET', 2100, 'GET', 2100, 'GET', 11000, 'GET', 60000, 'GET', 'POST']);
});

test('Falha em qualquer fonte não escreve nada, inclusive após 404 repetido', async () => {
  for (const falha of [
    () => erro(404), () => erro(503), () => erro(401), () => erro(403),
    () => erro(429, { 'retry-after': '1000' }), () => new Error('url/chave-ficticia'),
    () => new Response('conteúdo-privado'), () => ok(pagina([])), () => ok(pagina([nota(1, null)])),
    () => ok(pagina([nota(1, '2026-02-30')])), () => ok(pagina([nota(1, '2027-03-01')])),
  ]) {
    const sim = simular([ok(), ...Array.from({length: 4}, falha)]);
    await assert.rejects(sim.rodar, { message: 'Carga fiscal interrompida na etapa de leitura do ERP.' });
    assert.equal(sim.entradas.length, 0);
    assert.equal(sim.posts.length, 0);
    assert.ok([2, 5].includes(sim.gets.length));
  }
});

test('Detecta páginas ausentes, incompletas, repetidas e inconsistências entre páginas', async () => {
  for (const respostas of [
    [ok({ data: [nota(1)] })], [ok(pagina(cheia.slice(1),201))], [ok(pagina([{}]))],
    [ok(pagina([nota(1), nota('1')]))], [ok(pagina([nota(1)],1,2))],
    [ok(pagina(cheia,201)), ok(pagina([nota(200)],201,2))],
    [ok(pagina(cheia,201)), ok(pagina([nota(201),nota(202)],202,2))],
    [ok(pagina(cheia,201)), ...Array.from({length:4}, () => erro(404))],
  ]) {
    const sim = simular(respostas);
    await assert.rejects(sim.rodar, /leitura do ERP/);
    assert.equal(sim.posts.length, 0);
  }
});

test('Mensagens sanitizadas e ausência de POST em caso de falha na agregação', async () => {
  const sim = simular([ok(), ok()], { opcoes: {
    agregarFn: () => { throw new Error('exemplo-local corpo-privado'); },
  } });
  await assert.rejects(sim.rodar, { message: 'Carga fiscal interrompida na etapa de conferência das fontes.' });
  assert.equal(sim.posts.length, 0);
});

test('Confirmação do painel exige sucesso HTTP e ok verdadeiro, sem repetir o POST', async () => {
  for (const respostaPainel of [erro(503), ok({ ok:false }), ok({ ok:'true' }), new Response('corpo-privado')]) {
    const sim = simular([ok(), ok()], { respostaPainel });
    await assert.rejects(sim.rodar, { message: 'Carga fiscal interrompida na etapa de confirmação pelo painel.' });
    assert.equal(sim.posts.length, 1);
  }
});

test('Configuração inválida interrompe a execução antes de usar credenciais', async () => {
  for (const alteracao of [{ MUBI_TOKEN: '' }, { PAINEL_TOKEN: '' }, { MUBI_PUBLIC_KEY: '' },
    { MUBI_BASE_URL: 'https://example.invalid/api' }, { FISCAL_JANELA: 'errada' }]) {
    const sim = simular([], {opcoes: {env: {...ambiente, ...alteracao}}});
    await assert.rejects(sim.rodar, /configuração/);
    assert.deepEqual(sim.eventos, []);
  }
});

test('Agenda e execução manual compartilham a fila do ERP, restritas à main', () => {
  const workflow = readFileSync(new URL('../.github/workflows/fiscal-mubisys.yml', import.meta.url), 'utf8');
  for (const trecho of ['workflow_dispatch:', '31 4 * * 1-6', '31 4 * * 0', 'group: cache-mubisys',
    'contents: read', 'refs/heads/main', 'queue: max', 'persist-credentials: false', 'node scripts/carregar-fiscal.mjs']) {
    assert.ok(workflow.includes(trecho), trecho);
  }
  for (const nome of Object.keys(ambiente)) assert.ok(workflow.includes('secrets.' + nome));
  assert.doesNotMatch(workflow, /upload-artifact|pull_request|secrets\.SUPABASE|carregar-cache\.mjs/);
});
