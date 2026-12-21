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

function porta({conta='supervisora',vinculo='Ana Exemplo',ativo=true}={}) {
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
      eq(c, v){ if(c!=='id')chave=v; return this; },
      in(){ assert.equal(tabela,'painel_ordens'); return {data:cache.ordens}; },
      range(){ assert.equal(tabela,'painel_registros'); return {data:[]}; },
      maybeSingle(){
        if(tabela==='acesso_conta')return {data:{id:conta,ativo}};
        if(tabela==='painel_contas')return {data:{vendedor_id:vinculo,permissoes:dupla}};
        if(tabela==='painel_registros')return {data:chave==='cobranca_supervisao'?{registro:{contaId:'supervisora'}}:null};
        if(chave==='comercial_catalogo')return {data:{valor:cache.comercial_catalogo??{completo:true,vendedores:[{id:'1',nome:'Ana Exemplo'},{id:'2',nome:'Bia Exemplo'}]}}};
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
    async chamar(perms=dupla, modulo='vendasEmAberto',extra={}){
      sessao = {sub:'perfil-teste',perms,...extra};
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

function agrupadas() {
  const t = porta();
  t.cache.cobranca.atualizadaEm=hoje;
  const numeros = ['51001','51002','51003','51004'];
  t.cache.ordens = numeros.map((numero,i)=>({
    id:'o'+i, numero, tipo:'Normal', data:'2026-11-30', valor:100, sinalPago:0,
    cliente:'Exemplo', valorConfirmado:true, vendedor:'Equipe',
  }));
  t.cache.recebiveis = [];
  t.cache.cobranca.entregasPorId = Object.fromEntries(numeros.map((numero,i)=>['o'+i,{...entrega,numero}]));
  t.cache.recebidos_os.titulos = {
    t1:{os:'Referente às O.S. 51001 51002  51003',pago:222},
    c:{os:'REFERENTE AS OS 51001 51002 51003 COMPLEMENTO',pago:2},
  };
  return t;
}

test('lista separada por espaços exclui todas as O.S. do dinheiro parado sem dar crédito à primeira',async()=>{
  const {conciliarCobranca} = await import('../src/lib/calc/dinheiroParado.js');
  const t=agrupadas();
  const {body,status}=await t.chamar();
  assert.equal(status,200);
  const r=conciliarCobranca({ordens:t.cache.ordens, recebiveis:[], resposta:body,
    hoje:'2026-12-16', atualizadoEm:ontem, ordensEm:hoje});
  assert.deepEqual(r.faturar.map(o=>o.numero),['51004']);
  assert.deepEqual(r.revisao.map(o=>o.numero),['51001','51002','51003']);
  assert.equal(r.faturar[0].saldo,100);
  for(const n of ['51001','51002','51003']) {
    assert.equal(body.pagosPorOS[n][0],0);
    assert.equal(body.pagosPorOS[n][2],1);
  }
  assert.deepEqual(body.cobranca.recuperacoes,[]);
  assert.equal(body.cobranca.recuperacoesParciais,true);
  assert.ok(!JSON.stringify(body).includes('COMPLEMENTO'));
});

test('referências de grupo não apagam recebimento individual nem vinculam O.S. fora da consulta',async()=>{
  const t=agrupadas();
  t.cache.recebidos_os.titulos={
    lote:{os:'REF AS OS 51000 51002 51003 51003',pago:500},
    individual:{os:'OS 51002',pago:25},
  };
  const {body}=await t.chamar();
  assert.deepEqual(Object.keys(body.pagosPorOS).sort(),['51002','51003']);
  assert.equal(body.pagosPorOS['51002'][0],25);
  assert.equal(body.pagosPorOS['51002'][2],1);
  assert.equal(body.pagosPorOS['51003'][0],0);
});

test('estorno mantém o título reaberto, sem reaproveitar o grupo da baixa anterior',async()=>{
  const t=agrupadas();
  delete t.cache.recebidos_os.titulos.c;
  t.cache.recebiveis=[{id:'t1',os:'51003',valor:27,pago:1,vencimento:'2026-12-17'}];
  const {body}=await t.chamar();
  assert.deepEqual(body.pagosPorOS,{});
  assert.equal(body.abertos.length,1);
  assert.equal(body.abertos[0].os,'51003');
  assert.equal(body.abertos[0].valor,27);
});

test('a proteção de grupos não mexe em empréstimo, data, nota, telefone ou rateio por vírgula',async()=>{
  const t=agrupadas();
  t.cache.recebidos_os.titulos={
    e:{os:'Empréstimo ref AS OS 51002 51003',pago:300},
    a:{os:'Aporte OS 51002 51003',pago:200},
    n:{os:'OS 51001 NF 51002 em 12/12/2026',pago:2},
    d:{os:'OS 51001 2026-12-05',pago:3},
    f:{os:'OS 51001 FONE 51002 51003',pago:5},
    p:{os:'OS 51003,51004',pago:240},
  };
  const {body}=await t.chamar();
  assert.deepEqual(body.pagosPorOS,{'51001':[10,0,0],'51003':[120,1,0],'51004':[120,1,0]});
});

test('a regra de revisão não muda a resposta de Campanhas',async()=>{
  const t=agrupadas();
  const {body,status}=await t.chamar(['campanhas'],'osFinanceiro&numeros=51001|51002|51003&ids=o0|o1|o2');
  assert.equal(status,200);
  assert.deepEqual(body.pagos.map(x=>x.os),['51001','51001']);
  assert.equal(body.pagos.reduce((s,p)=>s+p.pago,0),224);
  assert.ok(!('semRateio' in body));
});

test('grupo em aberto bloqueia a sobra em cada O.S. e mantém exatamente um título vencido',async()=>{
  const {conciliarCobranca}=await import('../src/lib/calc/dinheiroParado.js');
  const t=agrupadas();
  t.cache.recebiveis=[{id:'t1',os:'OS 51001 51002 51003',valor:150,pago:5,valorTitulo:155,
    cliente:'Exemplo',emissao:'2026-12-01',vencimento:'2026-12-10'}];
  delete t.cache.recebidos_os.titulos.c;
  const {body}=await t.chamar();
  assert.deepEqual(body.semRateio,['51001','51002','51003']);
  assert.deepEqual(body.abertos,[]);
  const r=conciliarCobranca({ordens:t.cache.ordens, recebiveis:t.cache.recebiveis,resposta:body,
    hoje:'2026-12-16', atualizadoEm:ontem, ordensEm:hoje});
  assert.equal(r.titulos.length,1);
  assert.equal(r.titulos[0].valor,150);
  assert.ok(r.titulos[0].bloqueio);
  assert.deepEqual(r.faturar.map(o=>o.numero),['51004']);
  assert.equal(r.revisao.length,3);
});

test('lista longa em duas baixas vai uma única vez à revisão e preserva os créditos independentes',async()=>{
  const t=agrupadas();
  const grupo=Array.from({length:18},(_,i)=>String(i+51000)).join(' ');
  t.cache.recebidos_os.titulos={t1:{os:'REFERENTE AS OS '+grupo,pago:100},
    c:{os:'REFERENTE AS OS '+grupo+' COMPLEMENTO',pago:60}};
  const outra={...baixa,id:'outra',os:'51004',valor:10};
  t.cache.cobranca.recuperacoes.push(outra);
  const {body}=await t.chamar();
  assert.deepEqual(body.semRateio,['51001','51002','51003','51004']);
  assert.deepEqual(body.cobranca.recuperacoes,[outra]);
  assert.ok(body.cobranca.recuperacoesParciais);
  assert.equal(Object.values(body.pagosPorOS).reduce((sum,r)=>sum+r[0],0),0);
});

test('a identidade no servidor prevalece sobre filtros, nome do perfil, curinga e vendedor antigo do crachá',async()=>{
  const t=porta({conta:'outra'});
  t.cache.ordens[0]={...t.cache.ordens[0],vendedor:'Ana Exemplo',tipo:'Normal'};
  t.cache.ordens[1]={...t.cache.ordens[1],vendedor:'Bia Exemplo',tipo:'Normal',cliente:'SEGREDO'};
  t.cache.recebiveis.push({id:'nao-autorizado',os:'102',valor:88,cliente:'SEGREDO'});
  t.cache.dso_hist=[{nome:'SEGREDO'}];
  t.cache.recebidos_os.titulos={};
  const ler=async modulo=>{
    const {status,body}=await t.chamar(['*'],modulo+'&vendedor=2&geral=true',{nome:'Supervisão',vend:'Bia Exemplo'});
    assert.equal(status,200);assert.doesNotMatch(JSON.stringify(body),/SEGREDO|nao-autorizado|Bia Exemplo/);
    if(!modulo.startsWith('osFinanceiro'))assert.deepEqual(body.escopoCobranca,{tipo:'individual',vendedor:'Ana Exemplo'});
    return body;
  };
  const titulos=await ler('contas-atrasadas');
  assert.deepEqual(titulos.itens.map(t=>t.id),['t2']);assert.deepEqual(titulos.dsoHist,[]);
  assert.deepEqual((await ler('produtos')).itens.map(o=>o.numero),['101']);
  const abertas=await ler('vendasEmAberto');
  assert.deepEqual(abertas.consultadas,['101']);assert.deepEqual(abertas.abertos.map(a=>a.id),['t2']);
  assert.deepEqual((await ler('osFinanceiro&numeros=101|102&ids=a|b')).consultadas,['101']);
  const diretor=await t.chamar(['*'],'contas-atrasadas',{master:true});
  assert.equal(diretor.body.itens.length,2);assert.equal(diretor.body.escopoCobranca.tipo,'geral');
  assert.equal((await porta().chamar()).body.escopoCobranca.tipo,'geral');
});

test('vínculo ausente, ambíguo ou desativado não fornece dados nem mesmo com acesso geral de módulos',async()=>{
  const ambiguo=porta({conta:'outra'});
  ambiguo.cache.comercial_catalogo={completo:true,vendedores:[{id:'1',nome:'Ana Exemplo'},{id:'2',nome:'ANA EXEMPLO'}]};
  for(const t of [ambiguo,porta({conta:'outra',vinculo:''}),porta({ativo:false})]){
    for(const rota of ['contas-atrasadas','produtos','osFinanceiro&numeros=101','vendasEmAberto']){
      const {status,body}=await t.chamar(['*'],rota);
      assert.equal(status,403);assert.deepEqual(Object.keys(body).filter(k=>!['erro','codigo'].includes(k)),[]);
    }
    assert.deepEqual(t.leituras,[]);
  }
});
