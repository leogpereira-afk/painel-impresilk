import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const script = new URL('../scripts/carregar-cache.mjs', import.meta.url).href;

// Executa a rotina real inteira, com o relógio fixo, sem credenciais do ambiente.
// Todas as leituras e gravações ficam no processo isolado, em memória.
function carga({ modo = '', anterior = null, falha = '', semCobranca = false, abertos = null, pagos = null, bruto = 200 } = {}) {
  const programa = `
    const Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { super(...(a.length ? a : ['2026-12-16T12:00:00Z'])); }
      static now() { return Date.parse('2026-12-16T12:00:00Z'); }
    };
    const falha = ${JSON.stringify(falha)};
    const cache = ${JSON.stringify(anterior)} || {
      status: { ultimaCompleta: '2026-12-16T06:00:00Z' },
      recebidos_os: { desde: '2025-01-01', titulos: {} },
      orcamentos: [], ordens: [{ id: 'os-antiga', numero: '301', tipo: 'Normal', valor: 100, itens: [] }],
    };
    const postagens = [], acessos = [];
    const ordem = {
      id: 'os-nova', sequencial_ordem: '701', tipo: 'Normal', status: 'Entregue',
      status_financeiro: 'Não faturada', data_entregue: '2026-12-15',
      data_cadastro: '2026-12-12', data_aprovacao: '2026-12-13',
      valor_total: ${JSON.stringify(bruto)}, valor_desconto: 10, valor_sinal: 0, cliente: 'Cliente fictício',
      cliente_id: 'C701', vendedor: 'Vendedor fictício', itens: [],
    };
    const titulo = {
      id: 'titulo-aberto', despesa: '701', valor_titulo: '100', data_vencimento: '2026-12-10',
      pagamentos: [{data_pagamento:'2026-12-11',valor:'31.05'}], origem: 'Cliente fictício',
    };
    globalThis.fetch = async (url, init) => {
      const u = new URL(url);
      if (u.hostname === 'cache.exemplo.invalid') {
        const b = JSON.parse(init.body);
        if (b.chave === 'cobranca' && ${JSON.stringify(semCobranca)}) return new Response('{}', { status: 400 });
        if (b.action === 'ler') return Response.json(b.chave === 'status' ? { status: cache.status } : {
          valor: cache[b.chave] ?? null, existe: Object.hasOwn(cache,b.chave),
        });
        postagens.push(b);
        if (b.action === 'ordens') return Response.json({ gravadas: b.linhas.length });
        if (!b.action) cache[b.chave] = b.valor;
        return Response.json({ ok: true });
      }
      if (u.hostname !== 'mubi.exemplo.invalid' || (init.method && init.method !== 'GET')) throw Error('Consulta bloqueada no teste.');
      const recurso = u.pathname.split('/').at(-1);
      const q = Object.fromEntries(u.searchParams);
      acessos.push([recurso, q.status, q.filtrodata]);
      if (recurso === falha || (falha === 'ano' && recurso === 'contas-receber' && q.datainicial === '2025-01-01')) {
        return new Response('{}', { status: 500 });
      }
      let data = [];
      if (recurso === 'produto') data = [{nome:'Produto de teste', categoria:'Exemplo'}];
      if (recurso === 'orcamento') data = [{id:'orc', data_cadastro:'2026-12-13',status:'ABERTO', valor_total:1}];
      if (recurso === 'ordem-servico' && q.filtrodata !== 'CANCELAMENTO') data = [ordem];
      if (recurso === 'contas-receber' && q.status === 'VENCIDO') data = [titulo];
      if (recurso === 'contas-receber' && q.status === 'PAGO') {
        data = q.datainicial === '2025-01-01'
          ? [{id:'t-2025',despesa:'701',valor_titulo:40,valor_pagamento:40,data_vencimento:'2025-06-01',data_pagamento:'2025-06-02'}]
          : [{...titulo, id:'titulo-pago', pagamentos:[{valor:100,data_pagamento:'2026-12-12'}]}];
      }
      if (recurso === 'contas-receber' && q.status === 'VENCIDO' && ${JSON.stringify(!!abertos)}) {
        data = ${JSON.stringify(abertos || [])}.map(r => ({ ...titulo, ...r }));
      }
      if (recurso === 'contas-receber' && q.status === 'PAGO' && ${JSON.stringify(!!pagos)}) {
        data = ${JSON.stringify(pagos || [])}.map(r => ({ ...titulo, ...r }));
      }
      return Response.json({data, pagination:{current_page:1,last_page:1}});
    };
    if (${JSON.stringify(modo)}) process.argv.push(${JSON.stringify('--' + modo)});
    process.once('beforeExit', () => console.log('FIM=' + JSON.stringify({ cache, postagens, acessos })));
    await import(${JSON.stringify(script)});
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', programa], {
    timeout: 20000, encoding: 'utf8',
    env: {
      TZ: 'UTC', PAINEL_TOKEN: 'teste', PAINEL_CACHE_URL: 'https://cache.exemplo.invalid',
      MUBI_BASE_URL: 'https://mubi.exemplo.invalid/api', MUBI_PUBLIC_KEY: 'teste',
      MUBI_TOKEN: 'teste', MUBI_ESPERA_MS: '1',
    },
  });
  assert.equal(r.status, 0, r.stderr);
  const linha = r.stdout.split('\n').find(l => l.startsWith('FIM='));
  assert.ok(linha, r.stdout);
  return JSON.parse(linha.slice(4));
}

test('diária, incremental e realizado reaproveitam Mubi sem vazar a nova fonte para outros módulos', () => {
  const leve = carga();
  assert.equal(leve.cache.cobranca.completaEm, null);
  assert.equal(leve.cache.cobranca.entregasPorId['os-antiga'], undefined);
  const completa = carga({ modo: 'completo', anterior: leve.cache });
  assert.ok(completa.cache.cobranca.completaEm);
  assert.equal(completa.cache.cobranca.entregasPorId['os-nova'].statusFinanceiro, 'Não faturada');
  assert.equal(completa.cache.recebiveis[0].valor, 68.95);
  assert.equal(completa.cache.ordens[0].valor, 190);
  assert.deepEqual(completa.cache.cobranca.recuperacoes.map(p => p.valor), [31.05, 100]);
  const anual = carga({ modo: 'realizado', anterior: completa.cache });
  assert.equal(anual.cache.cobranca.recuperacoesDesde, '2025-01-01');
  assert.deepEqual(anual.cache.cobranca.recuperacoes.map(p => p.valor), [40, 31.05, 100]);
  assert.equal(anual.cache.fluxo_mensal.anos['2025'].entradas['2025-06'], 40);
  assert.equal(anual.cache.fluxo_mensal.anos['2026'].entradas['2026-12'], 100);
  assert.equal(anual.acessos.length, 4);
  assert.equal(leve.acessos.filter(a => a[0] === 'ordem-servico').length, 3);
  assert.equal(completa.acessos.filter(a => a[0] === 'ordem-servico').length, 2);
  for (const r of [leve, completa, anual]) {
    assert.equal(r.acessos.filter(a => a[0] === 'contas-receber').length, r === anual ? 2 : 3);
    const legado = JSON.stringify(r.postagens.filter(b => b.chave !== 'cobranca'));
    assert.doesNotMatch(legado, /Não faturada|statusFinanceiro|entregasPorId|recuperacoes|pagamentos/);
  }
});

test('falha na chave privada deixa os seis destinos existentes utilizáveis', () => {
  const sem = carga({ semCobranca: true });
  assert.equal(sem.cache.cobranca, undefined);
  assert.equal(sem.cache.recebiveis[0].valor, 68.95);
  assert.equal(sem.cache.recebidos_os.titulos['titulo-pago'].pago, 100);
  assert.equal(sem.cache.ordens.length, 2);
  assert.ok(sem.cache.status.fontesQueFalharam.includes('cobranca'));
});

test('falha anual ou financeira não apaga a última cobertura válida de recebimentos', () => {
  const inicial = carga({ modo: 'completo' }).cache;
  const ano = carga({ modo: 'realizado', falha: 'ano', anterior: inicial });
  assert.deepEqual(ano.cache.cobranca, inicial.cobranca);
  const parcial = carga({ falha: 'contas-receber', anterior: inicial });
  assert.deepEqual(parcial.cache.cobranca.recuperacoes, inicial.cobranca.recuperacoes);
  assert.equal(parcial.cache.cobranca.recuperacoesEm, inicial.cobranca.recuperacoesEm);
});

test('a rota de cache mantém a autorização de serviço e a lista fechada de chaves', async () => {
  const require = createRequire(import.meta.url);
  const { buildSync } = createRequire(require.resolve('vite'))('esbuild');
  const source = readFileSync(new URL('../supabase/functions/painel-cache/index.ts', import.meta.url), 'utf8')
    .replace(/^import.*createClient.*\n/m, 'const createClient = globalThis.createClient;\n');
  const code = buildSync({ stdin: { contents: source, loader: 'ts', resolveDir: fileURLToPath(new URL('../supabase/functions/painel-cache/', import.meta.url)) }, bundle: true, write: false, format: 'iife', platform: 'node' }).outputFiles[0].text;
  let handler, valor = null;
  const sb = { from(tabela) {
    assert.equal(tabela, 'painel_cache');
    return {
      select(coluna) { assert.equal(coluna, 'valor'); return this; },
      eq(coluna, chave) { assert.equal(coluna, 'chave'); assert.equal(chave, 'cobranca'); return this; },
      maybeSingle() { return { data: valor && { valor }, error: null }; },
      upsert(row) { assert.equal(row.chave, 'cobranca'); valor = row.valor; return { error: null }; },
    };
  } };
  vm.runInNewContext(code, {
    Deno: { env: { get: () => 'teste-local' }, serve: fn => handler = fn }, createClient: () => sb, Response,
  });
  const enviar = (dados, token = 'teste-local') => handler(new Request('https://exemplo.invalid', {
    method: 'POST', headers: { 'x-token': token }, body: JSON.stringify(dados),
  }));
  const ler = { action: 'ler', chave: 'cobranca' };
  const escrever = { chave: 'cobranca', valor: { versao: 1 } };
  assert.equal((await enviar(ler, '')).status, 401);
  assert.equal((await enviar(escrever, '')).status, 401);
  assert.equal((await enviar({ ...escrever, chave: 'inexistente' })).status, 400);
  assert.equal((await (await enviar(ler)).json()).existe, false);
  assert.equal((await enviar(escrever)).status, 200);
  assert.deepEqual(await (await enviar(ler)).json(), { ...escrever, existe: true });
});

const movimento = (id, valor, campos = {}) => ({ id, valor, data_pagamento: '2026-12-12', ...campos });
const aberto = { id: 'aberto', valor_titulo: '200,15', pagamentos: [movimento('p', 30)] };
const pago = { id: 'pago', valor_titulo: 30, pagamentos: [movimento('outro', 30)] };

test('a janela regular grava a última baixa válida no mapa e não duplica o saldo aberto', () => {
  const repetida = { ...aberto, pagamentos: [movimento('p', 30), movimento('p', 30)] };
  const cancelada = movimento('c', 10, { data_pagamento: '2026-12-14', status: 'Estornado' });
  const antes = carga({
    abertos: [repetida], pagos: [{ ...pago, pagamentos: [...pago.pagamentos, ...pago.pagamentos, cancelada] }],
  }).cache;
  assert.equal(antes.recebiveis[0].valor, 170.15);
  assert.deepEqual(antes.recebidos_os.titulos.pago, { os: '701', pago: 30, em: '2026-12-12' });
  assert.deepEqual(antes.cobranca.recuperacoes.map(t => t.valor), [30, 30]);
});

test('isolamento de conflito conserva o título anterior com aviso e permite renovar os demais', () => {
  const outro = { ...aberto, id: 'sem-conflito', despesa: '702' };
  const inicial = carga({ abertos: [aberto, outro], pagos: [pago] }).cache;
  const conflito = { ...aberto, pagamentos: [movimento('p', 30), movimento('p', 31)] };
  const novo = { ...outro, pagamentos: [movimento('p', 40)] };
  const r = carga({ abertos: [conflito, novo], pagos: [pago], anterior: inicial }).cache;
  assert.deepEqual(r.recebiveis.map(t => [t.situacao, t.valor]), [['revisar', 170.15], ['aberto', 160.15]]);
  assert.ok(r.status.fontesQueFalharam.includes('receber-baixas-divergentes'));
  assert.equal(r.cobranca.recuperacoesParciais, true);
  assert.deepEqual(r.cobranca.recuperacoes.map(t => t.id), ['pago', 'sem-conflito']);
  const s = carga({ abertos: [aberto, novo], pagos: [pago], anterior: r }).cache;
  assert.equal(s.recebiveis[0].situacao, 'aberto');
  assert.ok(!s.status.fontesQueFalharam.includes('receber-baixas-divergentes'));
});

test('conflito novo sem cópia do mesmo título não grava saldo zero nem transfere saldo alheio', () => {
  const inicial = carga({ abertos: [aberto], pagos: [pago] }).cache;
  const conflito = { ...aberto, origem: 'Outro cliente', pagamentos: [movimento('p', 30), movimento('p', 31)] };
  const r = carga({ abertos: [conflito], pagos: [pago], anterior: inicial });
  assert.ok(!r.postagens.some(b => b.chave === 'recebiveis'));
  assert.deepEqual(r.cache.recebiveis, inicial.recebiveis);
  assert.ok(r.cache.status.fontesQueFalharam.includes('receber-baixas-divergentes'));
  assert.equal(r.cache.cobranca.entregasPorId['os-nova']?.statusFinanceiro || '', '');
});

test('quitado com ID contraditório preserva a baixa anterior e não gera cobrança sobre a O.S.', () => {
  const inicial = carga({ abertos: [aberto], pagos: [pago] }).cache;
  const conflito = { ...pago, pagamentos: [movimento('p', 30), movimento('p', 31)] };
  const sem = { ...pago, id: 'nova-baixa', despesa: '702' };
  const r = carga({ abertos: [aberto], pagos: [conflito, sem], anterior: inicial }).cache;
  assert.equal(r.recebidos_os.titulos.pago.pago, 30);
  assert.equal(r.recebidos_os.titulos.pago.incerto, true);
  assert.equal(r.recebidos_os.titulos['nova-baixa'].pago, 30);
  assert.ok(r.status.fontesQueFalharam.includes('recebidos-baixas-divergentes'));
  assert.equal(r.cobranca.entregasPorId['os-nova']?.statusFinanceiro || '', '');
  assert.equal(r.cobranca.recuperacoesParciais, true);
});

test('duas cópias do título com saldos diferentes não arbitram o valor por ordem de chegada', () => {
  const inicial = carga({ abertos: [aberto], pagos: [pago] }).cache;
  const variante = { ...aberto, pagamentos: [movimento('p', 30), movimento('q', 10)] };
  const mudaPago = { ...pago, pagamentos: [movimento('outro', 25)] };
  for (const inversa of [false, true]) {
    const abertos = inversa ? [aberto, variante] : [variante, aberto];
    const pagos = inversa ? [pago, mudaPago] : [mudaPago, pago];
    const r = carga({ abertos, pagos, anterior: inicial }).cache;
    assert.equal(r.recebiveis.length, 1);
    assert.equal(r.recebiveis[0].valor, 170.15);
    assert.equal(r.recebiveis[0].situacao, 'revisar');
    assert.equal(r.recebidos_os.titulos.pago.pago, 30);
    assert.equal(r.recebidos_os.titulos.pago.incerto, true);
    assert.ok(r.status.fontesQueFalharam.includes('receber-baixas-divergentes'));
    assert.ok(r.status.fontesQueFalharam.includes('recebidos-baixas-divergentes'));
    assert.deepEqual(r.cobranca.recuperacoes, []);
  }
  const igual = carga({ abertos: [aberto, aberto], pagos: [pago, pago], anterior: inicial }).cache;
  assert.equal(igual.recebiveis.length, 1);
  assert.equal(igual.recebiveis[0].situacao, 'aberto');
  assert.equal(igual.recebidos_os.titulos.pago.incerto, undefined);
  assert.equal(igual.cobranca.recuperacoes.length, 2);
});

test('um registro listado como quitado com a única baixa estornada não renova o valor confirmado', () => {
  const inicial = carga({ abertos: [aberto], pagos: [pago] }).cache;
  const estorno = { ...pago, valor_pagamento: 30, pagamentos: [movimento('outro', 30, { estornado: true })] };
  const r = carga({ abertos: [aberto], pagos: [estorno], anterior: inicial }).cache;
  assert.equal(r.recebidos_os.titulos.pago.incerto, true);
  assert.equal(r.recebidos_os.titulos.pago.pago, 30);
  assert.ok(r.status.fontesQueFalharam.includes('recebidos-baixas-divergentes'));
  assert.deepEqual(r.cobranca.recuperacoes.map(t => t.id), ['aberto']);
  assert.equal(r.cobranca.recuperacoesParciais, true);
  assert.equal(r.cobranca.entregasPorId['os-nova']?.statusFinanceiro || '', '');
  const resolvido = carga({ abertos: [aberto], pagos: [pago], anterior: r }).cache;
  assert.equal(resolvido.recebidos_os.titulos.pago.incerto, undefined);
  assert.equal(resolvido.cobranca.entregasPorId['os-nova'].statusFinanceiro, 'Não faturada');
});

test('conflito de saldo na primeira leitura não é tratado como carteira vazia', () => {
  const outro = { ...aberto, pagamentos: [movimento('p', 50)] };
  const r = carga({ abertos: [aberto, outro], pagos: [pago] }).cache;
  assert.equal(r.recebiveis, undefined);
  assert.ok(r.status.fontesQueFalharam.includes('receber-baixas-divergentes'));
  assert.equal(r.cobranca.entregasPorId['os-nova']?.statusFinanceiro || '', '');
});

test('do ERP ao painel, uma baixa repetida ou uma segunda cancelada não derruba o dinheiro parado', async () => {
  const { projetarCobranca } = await import('../supabase/functions/_shared/cobranca-projecao.mjs');
  const { conciliarCobranca } = await import('../src/lib/calc/dinheiroParado.js');
  for (const pagamentos of [
    aberto.pagamentos, [...aberto.pagamentos, ...aberto.pagamentos],
    [...aberto.pagamentos, movimento('q', 30, { status: 'Cancelado' })],
  ]) {
    const { cache } = carga({
      modo: 'completo', bruto: 851.46, pagos: [],
      abertos: [{ ...aberto, pagamentos, data_despesa: '2026-12-01' }],
    });
    const { ordens, recebiveis } = cache;
    const cobranca = projetarCobranca(cache.cobranca, ordens);
    const em = cobranca.atualizadaEm;
    const resposta = {
      cobranca, abertos: recebiveis, temPagos: true, consultadas: ['701'], pagosPorOS: {}, permutaDaOS: {},
      desdeDados: cache.recebidos_os.desde, atualizadoEm: em, ordensEm: em, pagosEm: em,
    };
    const r = conciliarCobranca({
      hoje: '2026-12-16', corte: '2025-01-01', resposta, ordens, recebiveis, atualizadoEm: em, ordensEm: em,
    });
    assert.equal(r.recuperacoes[0].valor, 30);
    assert.equal(r.vm.kpis.totalAtrasado, 170.15);
    assert.equal(r.faturar[0].saldo, 641.31);
    assert.equal(Math.round((r.vm.kpis.totalAtrasado + r.faturar[0].saldo) * 100), 81146);
  }
});

test('duas vias do mesmo título com a mesma soma e última data divergente protegem a data anterior', () => {
  const inicial = carga({ abertos: [aberto], pagos: [pago] }).cache;
  const variante = { ...pago, pagamentos: [movimento('outro', 30, { data_pagamento: '2026-12-13' })] };
  const r = carga({ abertos: [aberto], pagos: [pago, variante], anterior: inicial }).cache;
  assert.equal(r.recebidos_os.titulos.pago.incerto, true);
  assert.equal(r.recebidos_os.titulos.pago.em, '2026-12-12');
  assert.equal(r.cobranca.recuperacoesParciais, true);
});
