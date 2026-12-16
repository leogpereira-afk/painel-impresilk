import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import vm from 'node:vm';

// Componentes e transportes reais, armazenamento, chamadas, relógio e hooks simulados.
const stubs = {
  react:'export const {createContext,useContext,useState,useMemo,useCallback,useEffect,useRef}=globalThis.hooks;',
  'react/jsx-runtime':'export const jsx=(_,p)=>p.value;',
  'react-router-dom':'export const useLocation=()=>({pathname:"/comercial/contas-atrasadas"});',
  'sessao.js':'export const {comCracha,getToken,getSessao,aoMudarSessao}=globalThis.auth; export const mensagemDoStatus=n=>String(n);',
  'api.js':'export const API="https://teste.invalid";',
  'useMarcacoesPorRota.js':'export const useMarcacoesPorRota=()=>({geracao:{current:0}});',
  'marcacoes.js':'export const salvarConfig=()=>{}, carregarConfig=async()=>({}), mesclarOverrideRecebivel=()=>{}, mesclarOverrideOrcamento=()=>{}, mesclarOverridesOrcamento=()=>{};',
};
const base=fileURLToPath(new URL('../src/',import.meta.url));
async function compilar(entrada) {
  const b=await build({stdin:{contents:entrada,resolveDir:base}, bundle:true, format:'iife', globalName:'app',
    platform:'node',write:false,jsx:'automatic', define:{'import.meta.env.MODE':'"test"'}, logLevel:'silent',
    plugins:[{name:'isolado', setup(b) {
      b.onResolve({filter:/.*/},a=>{
        const path=stubs[a.path]?a.path:a.path.split('/').at(-1);
        if(stubs[path])return {path,namespace:'stub'};
      });
      b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:stubs[a.path]}));
    }}]});
  return b.outputFiles[0].text;
}

const [store,hook,diario]=await Promise.all([
  compilar('export {AppProvider} from "./config/store.jsx";'),
  compilar('export {useFontesCobranca} from "./hooks/useFontesCobranca.js";'),
  compilar('export {useDiario} from "./hooks/useCarteiraComercial.js";'),
]);
const data='2026-10-02T10:00:00Z';
const os='2026-10-02T11:00:00Z';
const retrato={abertos:[],pagosPorOS:{'1':[50,0,0]},consultadas:['1'],permutaDaOS:{},temPagos:true,ordensEm:os,atualizadoEm:data};
const rodada=()=>new Promise(resolve=>setImmediate(resolve));
const devolver=(corpo,status=200)=>new Response(JSON.stringify(corpo),{status});
const esperar=()=>{let resolver;const promessa=new Promise(r=>{resolver=r;});return {promessa,resolver};};

function simular(codigo) {
  const estados=[],efeitos=[],ouvintes=new Set(),intervalos=new Set(),prazos=new Set(),pedidos=[];
  let i=0,token='teste-1',agora=Date.parse(os);
  const funcoes={
    'contas-atrasadas':()=>devolver({itens:[{id:'t',valor:42}],atualizadoEm:data,dsoHist:[{mes:'2026-10'}]}),
    produtos:()=>devolver({itens:[{id:'a',numero:'1',valor:50}],atualizadoEm:os}),
    vendasEmAberto:()=>devolver(retrato),
  };
  const mesmos=(a,b)=>a && b && a.length===b.length && a.every((x,i)=>Object.is(x,b[i]));
  const hooks={
    createContext:()=>({Provider:'contexto'}),useContext:()=>null,
    useRef(inicial){return estados[i++]??={current:inicial};},
    useState(inicial){
      const j=i++;
      if(!(j in estados))estados[j]={valor:typeof inicial==='function'?inicial():inicial};
      return [estados[j].valor,v=>{estados[j].valor=typeof v==='function'?v(estados[j].valor):v;}];
    },
    useMemo(fn,deps){const j=i++;if(!mesmos(estados[j]?.deps,deps))estados[j]={deps,valor:fn()};return estados[j].valor;},
    useCallback:(fn,deps)=>hooks.useMemo(()=>fn,deps),
    useEffect(fn,deps){
      const j=i++;if(mesmos(estados[j]?.deps,deps))return;
      efeitos.push(()=>{estados[j]?.limpar?.();estados[j]={deps,limpar:fn()};});
    },
  };
  const auth={
    getToken:()=>token,getSessao:()=>token?{usuario:token}:null,
    aoMudarSessao:fn=>{ouvintes.add(fn);return()=>ouvintes.delete(fn);},
    comCracha:async(url,opcoes)=>{
      const modulo=new URL(url).searchParams.get('modulo')||JSON.parse(opcoes.body).chave;
      pedidos.push({modulo,token,signal:opcoes?.signal});return funcoes[modulo]();
    },
  };
  const document=new EventTarget(),window=new EventTarget();
  const relogio={
    setInterval:(fn,ms)=>{const t={fn,ms};intervalos.add(t);return t;},clearInterval:t=>intervalos.delete(t),
    setTimeout:(fn,ms)=>{const t={fn,ms};prazos.add(t);return t;},clearTimeout:t=>prazos.delete(t),
  };
  Object.assign(window,relogio); document.hidden=false;
  const ctx={auth,hooks,URL,URLSearchParams,document,window,structuredClone,AbortController,DOMException,...relogio,
    Date:class extends Date {static now(){return agora;}}};
  vm.runInNewContext(codigo,ctx);
  const cargas=[];
  const props={habilitado:true,dados:{ordens:[],recebiveis:[]},ordensEm:os,atualizadoEm:data,carregando:false,
    recarregar:async forcar=>{cargas.push(forcar);}};
  return {pedidos,funcoes,cargas,document,window,intervalos,prazos,
    render(p={}){
      Object.assign(props,p); i=0;
      const r=ctx.app.AppProvider?ctx.app.AppProvider({}):ctx.app.useDiario?ctx.app.useDiario(props.dados):ctx.app.useFontesCobranca(props);
      while(efeitos.length)efeitos.shift()();return r;
    },
    avancar(ms){agora+=ms;},
    trocar(t){token=t;for(const fn of [...ouvintes])fn();},
    fechar(){for(const h of estados)h?.limpar?.();},
  };
}

test('store preserva apenas a fonte que falhou com seu próprio horário e recupera vazio legítimo',async()=>{
  const t=simular(store);t.render();await rodada();
  let r=t.render();assert.equal(r.dados.recebiveis[0].valor,42);
  t.funcoes['contas-atrasadas']=()=>devolver({erro:'consulta parcial'},503);
  t.funcoes.produtos=()=>devolver({itens:[{id:'nova'}],atualizadoEm:null});
  await r.recarregar(true);r=t.render();
  assert.equal(r.dados.recebiveis[0].valor,42);assert.equal(r.dados.ordens[0].id,'nova');
  assert.deepEqual([...r.fontesDesatualizadas],['recebiveis']);assert.deepEqual([...r.fontesQueFalharam],['recebiveis']);
  assert.equal(r.frescorDe('contas-atrasadas'),data);assert.equal(r.frescorDe('produtos'),null);
  t.funcoes['contas-atrasadas']=()=>devolver({itens:[],atualizadoEm:os,dsoHist:[]});
  await r.recarregar(true);r=t.render();
  assert.equal(r.dados.recebiveis.length,0);assert.equal(r.fontesDesatualizadas.length,0);
  assert.equal(r.frescorDe('contas-atrasadas'),os);assert.equal(r.dados.dsoHist.length,0);
  t.fechar();
});

test('store retém a última leitura válida em falha total, limpa a negação e descarta a sessão anterior',async()=>{
  const t=simular(store);t.render();await rodada();
  let r=t.render();
  t.funcoes.produtos=()=>devolver({itens:null,atualizadoEm:data});
  t.funcoes['contas-atrasadas']=()=>{throw Error('offline');};
  await r.recarregar();r=t.render();
  assert.equal(r.erro,null);assert.equal(r.dados.ordens[0].valor,50);
  assert.deepEqual([...r.fontesDesatualizadas].sort(),['ordens','recebiveis']);
  assert.equal(r.frescorDe('produtos'),os);
  t.funcoes.produtos=()=>devolver({erro:'Negado'},403);
  await r.recarregar();r=t.render();
  assert.deepEqual([...r.fontesNegadas],['ordens']);assert.equal(r.dados.ordens.length,0);
  t.funcoes.produtos=()=>{throw Error('offline');};
  await r.recarregar();r=t.render();assert.equal(r.dados.ordens.length,0);
  t.trocar('teste-2');await rodada();r=t.render();
  assert.equal(r.dados,null);assert.ok(r.erro);assert.equal(r.fontesDesatualizadas.length,0);
  t.fechar();
});

test('o limite de tempo interrompe cada leitura do store sem zerar a posição anterior',async()=>{
  const t=simular(store);t.render();await rodada();
  t.funcoes.produtos=()=>esperar().promessa;
  const chamada=t.render().recarregar();
  await rodada();
  assert.equal(t.prazos.size,1);
  for(const p of t.prazos)p.fn();
  await chamada;
  const r=t.render();assert.equal(r.dados.ordens[0].valor,50);
  assert.deepEqual([...r.fontesDesatualizadas],['ordens']);
  assert.equal(t.pedidos.at(-1).signal.aborted,true);t.fechar();
});

test('o pacote não inicia antes das bases nem sem permissão, não repete por render e recarrega com a aba ativa', async()=>{
  const t=simular(hook);
  t.render({habilitado:false}); t.render({habilitado:true,carregando:true});
  await rodada();assert.equal(t.pedidos.length,0);
  t.render({carregando:false});await rodada();
  let r=t.render();assert.equal(r.resposta.pagosPorOS['1'][0],50);
  t.render();t.render();await rodada();assert.equal(t.pedidos.length,1);
  assert.equal(t.intervalos.size,1);
  t.document.hidden=true;
  for(const timer of t.intervalos)timer.fn();
  assert.equal(t.cargas.length,0);
  t.document.hidden=false;t.avancar(600000);
  t.document.dispatchEvent(new Event('visibilitychange'));t.window.dispatchEvent(new Event('focus'));
  await rodada();assert.deepEqual(t.cargas,[true]);
  t.avancar(600000);
  for(const timer of t.intervalos)timer.fn();
  await rodada();assert.deepEqual(t.cargas,[true,true]);
  t.fechar();assert.equal(t.intervalos.size,0);
  t.window.dispatchEvent(new Event('focus'));assert.equal(t.cargas.length,2);
});

test('falha transitória conserva o mesmo lote identificado, nunca após 403 ou mudança das bases',async()=>{
  const t=simular(hook);t.render();await rodada();
  t.funcoes.vendasEmAberto=()=>devolver({incompleto:true});
  t.render({dados:{}});await rodada();let r=t.render();
  assert.ok(r.erro);assert.equal(r.desatualizada,true);assert.equal(r.resposta.pagosPorOS['1'][0],50);
  t.render({atualizadoEm:'2026-10-02T15:00:00Z'});await rodada();
  r=t.render();assert.equal(r.resposta,null);assert.ok(r.erro);
  t.funcoes.vendasEmAberto=()=>devolver(retrato);
  t.render({dados:{},atualizadoEm:data});await rodada();assert.ok(t.render().resposta);
  t.funcoes.vendasEmAberto=()=>devolver({erro:'Acesso indisponível'},403);
  t.render({dados:{}});await rodada();r=t.render();
  assert.equal(r.negado,true);assert.equal(r.resposta,null);assert.equal(r.desatualizada,false);
  t.fechar();
});

test('resposta atrasada da sessão anterior jamais reaparece e timeout libera nova tentativa',async()=>{
  const t=simular(hook);
  const antiga=esperar();
  t.funcoes.vendasEmAberto=()=>antiga.promessa;
  t.render();await rodada();t.trocar('teste-2');
  t.funcoes.vendasEmAberto=()=>esperar().promessa;
  t.render({dados:{}});await rodada();
  for(const p of t.prazos)p.fn();
  await rodada();let r=t.render();
  assert.equal(r.resposta,null);assert.match(r.erro,/demorou|tempo/i);
  antiga.resolver(devolver(retrato));await rodada();assert.equal(t.render().resposta,null);
  await r.atualizar();assert.deepEqual(t.cargas,[true]);
  t.funcoes.vendasEmAberto=()=>devolver({...retrato,pagosPorOS:{'1':[17,0,0]}});
  t.render({dados:{}});await rodada();
  r=t.render();assert.equal(r.resposta.pagosPorOS['1'][0],17);assert.equal(r.erro,'');
  t.trocar('teste-3');assert.equal(t.render().resposta,null);
  t.fechar();
});

test('troca de sessão durante recarga não publica títulos, histórico ou horário da anterior',async()=>{
  const t=simular(store);
  const anterior=esperar();
  t.funcoes['contas-atrasadas']=()=>anterior.promessa;
  t.render();await rodada();
  t.funcoes['contas-atrasadas']=()=>devolver({itens:[{id:'nova',valor:4}],atualizadoEm:os,dsoHist:[]});
  t.trocar('teste-2');await rodada();
  anterior.resolver(devolver({itens:[{id:'velha'}],atualizadoEm:data,dsoHist:[{mes:'2026-09'}]}));
  await rodada();const r=t.render();
  assert.equal(r.dados.recebiveis[0].id,'nova');
  assert.equal(r.frescorDe('contas-atrasadas'),os);
  assert.equal(r.dados.dsoHist.length,0);t.fechar();
});

test('perdeu permissão ao atualizar e houve falha simultânea, valores restritos saem da tela',async()=>{
  const t=simular(store);t.render();await rodada();
  t.funcoes['contas-atrasadas']=()=>devolver({erro:'Acesso expirado'},401);
  t.funcoes.produtos=()=>{throw Error('offline');};
  await t.render().recarregar();const r=t.render();
  assert.deepEqual([...r.fontesNegadas],['recebiveis']);
  assert.equal(r.frescorDe('contas-atrasadas'),null);
  assert.equal(r.dados.recebiveis.length,0);
  assert.equal(r.dados.dsoHist.length,0);t.fechar();
});

test('releitura automática mantém a ficha montada durante a espera e expõe a negação ao terminar',async()=>{
  const t=simular(store);
  assert.equal(t.render().pronto,false);
  await rodada();
  const inicial=t.render();
  assert.equal(inicial.pronto,true);
  const espera=esperar();
  t.funcoes['contas-atrasadas']=()=>espera.promessa;
  const consulta=inicial.recarregar(true,{automatica:true});
  await rodada();
  const durante=t.render();
  assert.equal(durante.carregando,true);
  assert.equal(durante.pronto,true);
  assert.equal(durante.aguardandoMarcacoes,false);
  assert.equal(durante.dados,inicial.dados);
  espera.resolver(devolver({},403));await consulta;
  const fim=t.render();
  assert.deepEqual([...fim.fontesNegadas],['recebiveis']);
  assert.equal(fim.dados.recebiveis.length,0);assert.equal(fim.frescorDe('contas-atrasadas'),null);
  t.fechar();
});

test('online após falha não espera os 30s de foco, nem duplica em eventos simultâneos',async()=>{
  const t=simular(hook);t.render();await rodada();
  t.window.dispatchEvent(new Event('focus'));await rodada();
  t.funcoes.vendasEmAberto=()=>{throw Error('offline');};
  t.render({dados:{}});await rodada();assert.ok(t.render().desatualizada);
  t.avancar(5000);
  t.window.dispatchEvent(new Event('online'));
  t.document.dispatchEvent(new Event('visibilitychange'));
  t.window.dispatchEvent(new Event('focus'));await rodada();
  t.window.dispatchEvent(new Event('online'));await rodada();
  assert.deepEqual(t.cargas,[true,true]);
  t.funcoes.vendasEmAberto=()=>devolver(retrato);
  t.render({dados:{}});await rodada();
  assert.equal(t.render().desatualizada,false);
  t.fechar();
});

test('reconexão não interrompe a leitura de bases nem conciliação em curso',async()=>{
  const t=simular(hook), pacote=esperar(), reler=esperar();
  t.funcoes.vendasEmAberto=()=>pacote.promessa;
  const recarregar=()=>{t.cargas.push(true);return reler.promessa;};
  t.render({recarregar});await rodada();
  t.window.dispatchEvent(new Event('online'));await rodada();assert.equal(t.cargas.length,0);
  pacote.resolver(devolver(retrato));await rodada();assert.ok(t.render().resposta);
  t.avancar(5000);
  t.window.dispatchEvent(new Event('online'));await rodada();
  t.avancar(32000);
  t.window.dispatchEvent(new Event('online'));await rodada();
  assert.equal(t.cargas.length,1);
  reler.resolver();await rodada();
  t.fechar();
});

test('uma tentativa em curso não remove o aviso de última leitura antes de reconfirmar o pacote',async()=>{
  const t=simular(hook);t.render();await rodada();
  t.funcoes.vendasEmAberto=()=>{throw Error('offline');};
  t.render({dados:{}});await rodada();assert.ok(t.render().desatualizada);
  const espera=esperar();
  t.funcoes.vendasEmAberto=()=>espera.promessa;
  t.render({dados:{}});await rodada();
  const r=t.render();
  assert.ok(r.carregando);assert.ok(r.resposta);assert.ok(r.desatualizada);
  espera.resolver(devolver(retrato));await rodada();
  assert.equal(t.render().desatualizada,false);
  t.fechar();
});


test('diário • resposta de gravação em voo nunca restaura acesso revogado, nem após nova leitura',async()=>{
  for(const status of [401,403]){
    const t=simular(diario);
    t.funcoes.cobrancas=()=>devolver({valor:{demo:{cliente:'anterior'}}});
    t.render();await rodada();
    const h=t.render();
    assert.equal(h.diario.demo.cliente,'anterior');
    const primeira=esperar(),segunda=esperar();
    const a=h.gravar(()=>primeira.promessa);
    const b=h.gravar(()=>segunda.promessa);
    t.funcoes.cobrancas=()=>devolver({},status);
    h.ler();await rodada();
    assert.equal(t.render().diario,null);
    primeira.resolver({demo:{cliente:'tardio'}});
    assert.equal(await a,false);
    assert.equal(t.render().diario,null);
    assert.equal(t.render().falhou,true);
    assert.equal(await h.gravar(()=>assert.fail('não pode iniciar outra gravação')),false);
    t.funcoes.cobrancas=()=>devolver({valor:{demo:{cliente:'recuperado'}}});
    t.render().ler();await rodada();
    assert.equal(t.render().diario.demo.cliente,'recuperado');
    segunda.resolver({demo:{cliente:'tardio'}});
    assert.equal(await b,false);
    assert.equal(t.render().diario.demo.cliente,'recuperado');
    assert.equal(t.render().falhou,false);
    assert.equal(await t.render().gravar(async()=>({demo:{cliente:'atual'}})),true);
    assert.equal(t.render().diario.demo.cliente,'atual');
    t.fechar();
  }
});

test('diário • troca de sessão e perda de acesso aos títulos também invalidam gravações',async()=>{
  for(const sair of [t=>t.trocar('teste-2'),t=>t.render({dados:null})]){
    const t=simular(diario);
    t.funcoes.cobrancas=()=>devolver({valor:{demo:{cliente:'anterior'}}});
    t.render();await rodada();
    const espera=esperar();
    const escrita=t.render().gravar(()=>espera.promessa);
    sair(t);
    espera.resolver({demo:{cliente:'tardio'}});
    assert.equal(await escrita,false);
    assert.equal(t.render().diario,null);
    t.fechar();
  }
});

test('diário • uma atualização comum não invalida uma gravação, mas uma negativa bloqueia mesmo após salvar',async()=>{
  const t=simular(diario);
  t.funcoes.cobrancas=()=>devolver({valor:{demo:{cliente:'anterior'}}});
  t.render();await rodada();
  const escrita=esperar(),leitura=esperar();
  const salvando=t.render().gravar(()=>escrita.promessa);
  t.render({dados:{}});await rodada();
  t.funcoes.cobrancas=()=>leitura.promessa;
  t.render().ler();
  escrita.resolver({demo:{cliente:'atual'}});
  assert.equal(await salvando,true);
  assert.equal(t.render().diario.demo.cliente,'atual');
  leitura.resolver(devolver({},403));await rodada();
  assert.equal(t.render().diario,null);
  assert.equal(t.render().falhou,true);
  t.fechar();
});

test('diário • negativa ao salvar também descarta outras operações e leitura em voo',async()=>{
  const t=simular(diario);
  t.funcoes.cobrancas=()=>devolver({valor:{demo:{cliente:'anterior'}}});
  t.render();await rodada();
  const escrita=esperar(),leitura=esperar();
  t.funcoes.cobrancas=()=>leitura.promessa;
  t.render().ler();
  const salvando=t.render().gravar(()=>escrita.promessa);
  const negado=Object.assign(Error('Sem acesso'),{status:403});
  await assert.rejects(t.render().gravar(async()=>{throw negado;}),e=>e===negado);
  leitura.resolver(devolver({valor:{demo:{cliente:'anterior'}}}));await rodada();
  escrita.resolver({demo:{cliente:'tardio'}});
  assert.equal(await salvando,false);
  assert.equal(t.render().diario,null);
  assert.equal(t.render().falhou,true);
  t.fechar();
});
