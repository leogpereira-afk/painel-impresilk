// Executa a porta real em memória, com sessão, relógios e fontes fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

const pasta = new URL('../supabase/functions/painel-dados/', import.meta.url);
const source = readFileSync(new URL('index.ts', pasta), 'utf8')
  .replace(/^import.*createClient.*\n/m, 'const createClient=globalThis.createClient;\n')
  .replace(/^import.*verificarJwt.*\n/m, 'const {verificarJwt,crachaRevogado}=globalThis;\n');
const codigo = buildSync({ stdin: {contents:source, loader:'ts', resolveDir:fileURLToPath(pasta)},
  bundle:true, write:false, platform:'node', format:'iife' }).outputFiles[0].text;
const hoje = '2026-12-16T10:00:00Z';
const ontem = '2026-12-15T10:00:00Z';
const baixa = {id:'t1', os:'101,102', em:'2026-12-13', vencimento:'2026-12-10', valor:99.95};
const entrega = {numero:'101', entregueEm:'2026-12-05', statusOS:'Entregue', statusFinanceiro:'Não faturada', conferidaEm:ontem};
const dupla = ['contas-atrasadas','permutas'];

function porta() {
  const leituras = [];
  const cache = {
    status: {em:hoje},
    ordens: [{id:'a', numero:'101', valor:100}, {id:'b', numero:'102', valor:300}],
    recebiveis: [{id:'t2', os:'101', valor:70, pago:20, vencimento:'2026-12-17'}],
    recebidos_os: {desde:'2025-01-01', titulos:{t1:{os:'101,102', pago:100},t2:{os:'101', pago:500}}},
    cobranca: {
      versao:1, historicoPrivado:'segredo',
      entregasPorId: {
        a:{...entrega, contato:'segredo'}, b:{...entrega,numero:'999'}, c:{...entrega},
      },
      completaEm:ontem, atualizadaEm:ontem,
      recuperacoes:[{...baixa,detalhe:'segredo'}], recuperacoesDesde:'2026-01-01',
      recuperacoesAte:'2026-12-15', recuperacoesEm:ontem, recuperacoesParciais:false,
    },
  };
  const datas = {recebiveis:ontem, ordens:hoje, recebidos_os:ontem};
  const falhas = new Set();
  let handler, sessao, revogada = false;
  const banco = { from(tabela) {
    let chave;
    return {
      select(){ return this; },
      order(){ return this; },
      eq(_, v){ chave=v; return this; },
      in(){ assert.equal(tabela,'painel_ordens'); return {data:cache.ordens}; },
      range(){ assert.equal(tabela,'painel_registros'); return {data:[]}; },
      maybeSingle(){
        assert.equal(tabela,'painel_cache'); leituras.push(chave);
        if (falhas.has(chave)) throw new Error('simulação de falha');
        return {data:chave in cache ? {valor:cache[chave], atualizado_em:datas[chave]??null} : null};
      },
    };
  }};
  vm.runInNewContext(codigo, {
    createClient:()=>banco, verificarJwt:async()=>sessao, crachaRevogado:async()=>revogada,
    Deno:{env:{get:()=>'teste'}, serve:f=>{handler=f;}}, Request, Response, URL,
  });
  return {cache, datas, leituras, falhas, revogar(){ revogada=true; },
    async chamar(perms=dupla, modulo='vendasEmAberto'){
      sessao = {sub:'perfil-teste',perms};
      const res = await handler(new Request('https://teste.invalid/?modulo='+modulo,{headers:{authorization:'Bearer teste'}}));
      return {status:res.status, body:await res.json(), cache:res.headers.get('cache-control')};
    },
  };
}

test('cobrança exige as duas permissões antes de ler o cache, inclusive na chamada direta', async()=>{
  const t=porta();
  for (const perms of [[],['contas-atrasadas'],['produtos'],['permutas'],['campanhas']]) {
    assert.equal((await t.chamar(perms)).status,403);
  }
  assert.deepEqual(t.leituras,[]);
  for (const [permissao,rota] of [['contas-atrasadas','contas-atrasadas'],['produtos','produtos']]) {
    const r=await t.chamar([permissao],rota);
    assert.equal(r.status,200);
    assert.ok(!('cobranca' in r.body)); assert.ok(!JSON.stringify(r.body).includes('statusFinanceiro'));
  }
  assert.ok(!t.leituras.includes('cobranca'));
  t.revogar();
  assert.equal((await t.chamar(['*'])).status,401);
  assert.ok(!t.leituras.includes('cobranca'));
});

test('cobra somente o pacote mínimo, mantendo rateio, estorno e datas por fonte', async()=>{
  for (const perms of [dupla,['contas-atrasadas','produtos'],['contas-atrasadas','campanhas'],['*']]) {
    const t=porta();
    const {body,status,cache}=await t.chamar(perms);
    assert.equal(status,200); assert.match(cache,/no-store/);
    assert.equal(t.leituras.filter(x=>x==='cobranca').length,1);
    assert.equal(JSON.stringify(body).includes('segredo'),false);
    assert.deepEqual(body.pagosPorOS,{'101':[25,1,0],'102':[75,1,0]});
    assert.equal(body.abertos.length,1);
    assert.equal(body.ordensEm,hoje); assert.equal(body.atualizadoEm,ontem);
    assert.deepEqual(body.cobranca,{
      entregasPorId:{a:entrega}, completaEm:ontem, atualizadaEm:ontem,
      recuperacoes:[baixa], recuperacoesDesde:'2026-01-01', recuperacoesAte:'2026-12-15',
      recuperacoesEm:ontem, recuperacoesParciais:false,
    });
  }
});

test('falha isolada, chave ausente ou versão incompatível preserva resposta antiga sem afirmar zero',async()=>{
  const t=porta();
  t.falhas.add('cobranca');
  for (const tipo of ['falha','incompativel','ausente']) {
    if(tipo==='incompativel'){ t.falhas.clear(); t.cache.cobranca.versao=2; }
    if(tipo==='ausente')delete t.cache.cobranca;
    const {body,status}=await t.chamar();
    assert.equal(status,200); assert.equal(body.cobranca,null);
    assert.equal(body.pagosPorOS['101'][0],25);
  }
});

test('datas inválidas, valores ambíguos e duplicidade não inflam a recuperação', async()=>{
  const t=porta();
  t.cache.cobranca.recuperacoes.push(
    {...baixa}, {...baixa,id:'pago-no-prazo',em:baixa.vencimento},
    {...baixa,id:'invalida',em:'2026-02-30'}, {...baixa,id:'outra',valor:null},
    {...baixa,id:'fora',em:'2026-12-16'}, {...baixa,id:'os',os:'101,telefone'},
  );
  const {body}=await t.chamar();
  assert.equal(body.cobranca.recuperacoesParciais,true);
  assert.deepEqual(body.cobranca.recuperacoes,[baixa]);
  t.cache.cobranca.recuperacoes = [{...baixa,valor:0}];
  assert.equal((await t.chamar()).body.cobranca.recuperacoes,null);
  t.cache.cobranca.recuperacoes = [];
  assert.deepEqual((await t.chamar()).body.cobranca.recuperacoes,[]);
});

test('carimbo desconhecido não herda o horário de outra fonte e mapas inválidos não viram saldo zero',async()=>{
  const t=porta();
  t.datas.recebiveis=null;
  assert.equal((await t.chamar(dupla,'contas-atrasadas')).body.atualizadoEm,null);
  t.cache.recebidos_os.titulos=[];
  assert.ok((await t.chamar()).status>=500);
  t.cache.recebiveis={};
  assert.equal((await t.chamar(dupla,'contas-atrasadas')).status,503);
  t.cache.ordens={};
  assert.equal((await t.chamar(dupla,'produtos')).status,503);
});

test('conflito de parcelas e datas inexistentes deixam indisponível somente a parte afetada', async()=>{
  const t=porta();
  t.cache.cobranca.recuperacoes.push({...baixa,valor:11.90});
  let c=(await t.chamar()).body.cobranca;
  assert.equal(c.recuperacoes,null);assert.ok(c.recuperacoesParciais);
  assert.equal(c.entregasPorId.a.numero,'101');
  t.cache.cobranca.recuperacoes=[{...baixa,os:'3001'}]; // O.S. comercial fora do catálogo atual.
  t.cache.cobranca.entregasPorId.a.entregueEm='2026-02-30';
  c=(await t.chamar()).body.cobranca;
  assert.deepEqual(c.recuperacoes,[{...baixa,os:'3001'}]);
  assert.ok(!c.entregasPorId?.a?.entregueEm);
  t.cache.cobranca.recuperacoesEm=null;
  c=(await t.chamar()).body.cobranca;
  assert.equal(c.recuperacoes,null);assert.equal(c.recuperacoesParciais,true);
});

test('pacote produzido pela carga real preserva baixa parcial comprovada sem expor sua origem privada',async()=>{
  const {coletorCobranca}=await import('../scripts/lib/cobranca-cache.mjs');
  const t=porta();
  const carga=coletorCobranca(()=>hoje);
  carga.ordens([{id:'a',sequencial_ordem:'101',data_entregue:'2026-12-02',status:'Entregue',
    status_financeiro:'Pagamento sinal',valor_total:100,contato:'segredo'}]);
  carga.abertos([{id:'t2',despesa:'O.S. 101',data_vencimento:'2026-12-10',
    pagamentos:[{id:'p1',valor:20,data_pagamento:'2026-12-12'}]}]);
  carga.pagos([{id:'t2',despesa:'O.S. 101',data_vencimento:'2026-12-10',
    valor_pagamento:500,data_pagamento:'2026-12-12'}],'2026-12-09');
  t.cache.cobranca=carga.compor(null,{modo:'completo',ordens:t.cache.ordens,recebimentos:true});
  assert.ok(t.cache.cobranca.abertos);
  const {body}=await t.chamar();
  assert.equal(body.cobranca.entregasPorId.a.statusFinanceiro,'Pagamento sinal');
  assert.equal(body.cobranca.entregasPorId.a.entregueEm,'2026-12-02');
  assert.equal(body.cobranca.abertos,undefined);
  assert.equal(body.cobranca.recuperacoesParciais,true);
  assert.deepEqual(body.cobranca.recuperacoes,[{id:'t2',os:'101',vencimento:'2026-12-10',em:'2026-12-12',valor:20}]);
});

test('revisão da origem acompanha a cobrança sem trocar pesos ou alterar o contrato de Campanhas',async()=>{
  const t=porta();
  const campanhas=()=>t.chamar(['campanhas'],'osFinanceiro&numeros=101|102&ids=a|b');
  const antes=await campanhas();
  assert.equal(antes.status,200);
  const original=(await t.chamar()).body;
  t.cache.recebidos_os.titulos.t1.incerto=true;
  t.cache.recebiveis[0].situacao='revisar';
  const {body}=await t.chamar();
  assert.deepEqual(body.pagosPorOS,{'101':[25,1,1],'102':[75,1,1]});
  assert.deepEqual(body.abertos,[{...original.abertos[0],incerto:true}]);
  assert.equal(body.incertos,0,'não houve divisão igual por falta de valor');
  assert.deepEqual(await campanhas(),antes);
  t.cache.recebidos_os.titulos.t1.os='102';
  const avulso=(await t.chamar()).body;
  assert.deepEqual(avulso.pagosPorOS['102'],[100,0,1]);
  assert.equal(avulso.pagosPorOS['101'],undefined,'o estorno prevalece');
});

test('rateio sem pesos conhecidos segue igual e identificado, mesmo com revisão da origem',async()=>{
  const t=porta();
  t.cache.ordens[0].valor=0;
  t.cache.recebidos_os.titulos.t1.incerto=true;
  const {body}=await t.chamar();
  assert.deepEqual(body.pagosPorOS,{'101':[50,1,1],'102':[50,1,1]});
  assert.equal(body.incertos,1);
});
