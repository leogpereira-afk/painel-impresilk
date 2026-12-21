import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
const require=createRequire(import.meta.url),{buildSync}=createRequire(require.resolve('vite'))('esbuild');
const source=readFileSync(new URL('../supabase/functions/painel-comercial/index.ts',import.meta.url),'utf8').replace(/^import.*createClient.*\n/m,'const createClient=globalThis.createClient;\n').replace(/^import.*verificarJwt.*\n/m,'const {verificarJwt,crachaRevogado}=globalThis;\n');
const code=buildSync({stdin:{contents:source,loader:'ts',resolveDir:fileURLToPath(new URL('../supabase/functions/painel-comercial/',import.meta.url))},bundle:true,write:false,format:'iife',platform:'node'}).outputFiles[0].text;
const hoje=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
function setup(){let handler,session={sub:'a',perms:['orcamentos']},revoked=false,fail=false,writes=0;const queries=[];
 const cache=[{chave:'comercial_catalogo',valor:{completo:true,vendedores:[{id:'1',nome:'Ana Exemplo'},{id:'2',nome:'Bia Exemplo'}],produtos:[{id:'p1',nome:'Lona Exemplo'}]}},{chave:'comercial_carga_status',valor:{janelas:{ordens_aprovacao:[{desde:'2018-01-01',ate:hoje,concluidaEm:hoje}]}}},{chave:'ordens',valor:[]},{chave:'orcamentos',valor:[]},{chave:'recebiveis',valor:[]}];
 const order=(id,vendedor='Ana Exemplo')=>({id,numero:'900'+id,cliente:'Cliente '+id,data:hoje,dataAprovacao:hoje,valor:100,bruto:100,desconto:0,vendedor,itens:[{produto:'Lona Exemplo',valorTotal:100}],comercial:{tipo:'Normal',dataAprovacao:hoje,clienteId:'c'+id,empresaNome:'Impresilk'}});
 const ordens=[order('1'),order('2','Bia Exemplo')],db={painel_cache:cache,painel_registros:[{colecao:'comercial_config',id:'regras',registro:{vinculos:{a:'1',b:'2'}}}],painel_ordens:ordens};
 const sb={from(table){let rows=db[table]||[],columns='';const log={table,filters:[]};queries.push(log);const field=(x,k)=>k==='registro->>vendedorId'?x.registro?.vendedorId:x[k];const q={select(c){columns=c;log.columns=c;return q},eq(k,v){log.filters.push([k,v]);rows=rows.filter(x=>field(x,k)===v);return q},in(k,v){log.filters.push([k,v]);rows=rows.filter(x=>v.includes(field(x,k)));return q},gte(k,v){rows=rows.filter(x=>x[k]>=v);return q},lte(k,v){rows=rows.filter(x=>x[k]<=v);return q},order(){return q},range(a,b){log.range=[a,b];return Promise.resolve(fail?{error:{}}:{data:structuredClone(rows.slice(a,b+1))})},maybeSingle(){return Promise.resolve(fail?{error:{}}:{data:structuredClone(rows[0]||null)})},then(fn){return Promise.resolve(fail?{error:{}}:{data:structuredClone(rows)}).then(fn)}};return q},async rpc(){writes++;return {data:null}}};
 vm.runInNewContext(code,{createClient:()=>sb,verificarJwt:async()=>session,crachaRevogado:async()=>revoked,Deno:{env:{get:()=> 'test'},serve:fn=>handler=fn},Response,Request,crypto,TextEncoder,console});
 return {queries,cache,ordens,order,db,get writes(){return writes},session:s=>session=s,fail:()=>fail=true,revoke:()=>revoked=true,call:async(body={})=>{const res=await handler(new Request('https://example.invalid',{method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},body:JSON.stringify({action:'dashboard',filtro:{modo:'todos'},...body})}));return {httpStatus:res.status,...await res.json()};}};
}
test('dashboard endpoint autentica e restringe catálogo/valores/detalhes sem carregar contexto genérico',async()=>{const t=setup(),r=await t.call();assert.equal(r.httpStatus,200);assert.equal(r.resumo.centavos,10000);assert.equal(r.catalogo.clientes.length,1);assert.equal(JSON.stringify(r).includes('Cliente 2'),false);assert.equal(JSON.stringify(r).includes('Bia Exemplo'),false);assert.equal(t.queries.some(q=>q.table==='painel_cache'&&q.filters.some(([k,v])=>k==='chave'&&v.includes('crm_clientes'))),false);assert.equal(t.queries.some(q=>q.table==='painel_cache'&&q.filters.some(([k,v])=>k==='chave'&&v.includes('recebiveis'))),false);assert.equal(t.writes,0);const d=await t.call({action:'dashboardDetalhe',dimensao:'cliente',id:'c2'});assert.equal(d.vendas.length,0);});
test('modo todos e personalizado acima de 2anos escapam somente cap legado, nunca permissões',async()=>{const t=setup();t.ordens[0].data='2019-01-03';assert.equal((await t.call()).resumo.centavos,10000);assert.equal((await t.call({filtro:{modo:'personalizado',de:'2018-01-01',ate:hoje}})).httpStatus,200);assert.equal((await t.call({filtro:{modo:'todos',vendedor:'2'}})).httpStatus,403);assert.equal((await t.call({filtro:{modo:'todos',campanha:'c'}})).httpStatus,403);});
test('paginação do histórico lê mais de 1000 sem truncar e resposta contém só resumos',async()=>{const t=setup();t.ordens.splice(0,t.ordens.length,...Array.from({length:1023},(_,i)=>t.order(String(i))));const r=await t.call();assert.equal(r.httpStatus,200);assert.equal(r.resumo.pedidos,1023);assert.equal(r.resumo.centavos,10230000);assert.equal(r.base,undefined);assert.equal(r.vendas,undefined);const d=await t.call({action:'dashboardDetalhe',pagina:21,tamanho:50});assert.equal(d.vendas.length,23);assert.equal(d.paginacao.total,1023);assert.equal(d.paginacao.temMais,false);});
test('falha da fonte e sessão inválida nunca se tornam totais zero',async()=>{const t=setup();t.fail();assert.equal((await t.call()).httpStatus,503);const s=setup();s.revoke();assert.equal((await s.call()).httpStatus,401);const denied=setup();denied.session({sub:'x',perms:[]});assert.equal((await denied.call()).httpStatus,403);});
test('permissão financeira é independente da permissão Comercial e projeção não escreve',async()=>{const t=setup();t.session({sub:'gestor',master:true});const r=await t.call();assert.equal(r.httpStatus,200);assert.equal(r.resumo.centavos,20000);assert.equal(r.financeiro.estado,'disponivel');assert.equal(t.queries.some(q=>q.table==='painel_cache'&&q.filters.some(([k,v])=>k==='chave'&&v.includes('recebiveis'))),true);assert.equal(t.writes,0);});
test('detalhe de atraso carrega títulos somente com permissão financeira e conserva carteira',async()=>{
 const t=setup();t.cache.find(c=>c.chave==='recebiveis').valor=[{id:'t1',os:'9001',valor:10,vencimento:'2026-01-01'},{id:'t2',os:'9002',valor:500,vencimento:'2026-01-01'}];
 const proibido=await t.call({action:'dashboardDetalhe',dimensao:'atraso',id:'todos'});assert.equal(proibido.httpStatus,403);assert.equal(t.queries.length,0);
 t.session({sub:'a',perms:['orcamentos','contas-atrasadas']});const d=await t.call({action:'dashboardDetalhe',dimensao:'atraso',id:'todos'});
 assert.equal(d.httpStatus,200);assert.equal(d.tipo,'atrasos');assert.equal(d.resumo.centavos,1000);assert.equal(d.titulos.length,1);assert.equal(d.titulos[0].id,'t1');assert.equal(JSON.stringify(d).includes('Cliente 2'),false);
 assert.equal(t.queries.some(q=>q.table==='painel_cache'&&q.filters.some(([k,v])=>k==='chave'&&v.includes('recebiveis'))),true);assert.equal(t.writes,0);
});
test('rota Dashboard inclui aprovação atual de cadastro antigo e não confunde com cadastro atual',async()=>{
 const t=setup();t.ordens[0].data='2021-01-02';t.ordens[0].comercial.dataAprovacao=hoje;
 t.ordens.push({...t.order('fora'),comercial:{...t.order('fora').comercial,dataAprovacao:'2020-01-01'}});
 const r=await t.call({filtro:{modo:'mes',mes:hoje.slice(0,7)}});
 assert.equal(r.resumo.centavos,10000);assert.equal(r.resumo.pedidos,1);assert.equal(r.resumo.completo,true);assert.equal(t.writes,0);
});

test('acesso total aos módulos não equivale à supervisão de cobrança',async()=>{
 const t=setup();t.session({sub:'gerente',perms:['*']});
 const r=await t.call();
 assert.equal(r.httpStatus,200);
 assert.equal(r.resumo.centavos,20000);
 assert.equal(r.financeiro.estado,'sem_permissao');
 assert.equal(t.queries.some(q=>q.table==='painel_cache'&&q.filters.some(([k,v])=>k==='chave'&&v.includes('recebiveis'))),false);
 assert.equal((await t.call({action:'dashboardDetalhe',dimensao:'atraso',faixa:'1_7'})).httpStatus,403);
});
