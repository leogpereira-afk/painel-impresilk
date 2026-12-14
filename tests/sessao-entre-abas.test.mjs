import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const {outputFiles}=await build({
  entryPoints:[fileURLToPath(new URL('../src/lib/sessao.js',import.meta.url))],
  bundle:true,format:'cjs',platform:'neutral',write:false,logLevel:'silent',
  define:{'import.meta.env':'{"MODE":"test"}'},
});
const ana={usuario:'ana-exemplo',token:'teste-ana',vendedorId:'101',permissoes:['orcamentos']};
const bia={usuario:'bia-exemplo',token:'teste-bia',vendedorId:'102',permissoes:['bancos']};

function navegador(){
  const local=new Map(),abas=[],fila=[];
  function aba({cheia=false,fetch}={}){
    const window=new EventTarget();
    function memoria(dados,compartilhada){
      function gravar(key,newValue){
        const oldValue=dados.get(key)??null;
        if(oldValue===newValue)return;
        if(newValue===null)dados.delete(key);
        else dados.set(key,newValue);
        // O navegador só entrega storage às outras abas depois da escrita.
        if(compartilhada)for(const outra of abas){
          if(outra.window===window)continue;
          fila.push(()=>outra.window.dispatchEvent(Object.assign(new Event('storage'),
            {storageArea:outra.localStorage,key,oldValue,newValue})));
        }
      }
      return {
        getItem:k=>dados.get(k)??null,
        removeItem:k=>gravar(k,null),
        setItem(k,v){if(compartilhada&&cheia)throw Error('Cota da aba');gravar(k,String(v));},
      };
    }
    const localStorage=memoria(local,true);
    const contexto={window,localStorage,sessionStorage:memoria(new Map(),false),module:{exports:{}},fetch};
    vm.runInNewContext(outputFiles[0].text,contexto);
    abas.push(contexto);
    const m=contexto.module.exports,avisos=[];
    const parar=m.aoMudarSessao(()=>avisos.push(m.getSessao()?.usuario??null));
    return {m,avisos,parar,localStorage};
  }
  function entregar(){
    let total=0;
    while(fila.length){
      assert.ok(++total<50,'A renovação do horário de uso não pode disparar um ciclo entre abas');
      fila.shift()();
    }
  }
  return {aba,entregar};
}

test('a troca de perfil e a saída em outra aba invalidam a caixa uma única vez',()=>{
  const {aba,entregar}=navegador();
  const a=aba(),b=aba();
  a.m.entrar(ana);entregar();
  b.m.entrar(bia);entregar();
  assert.deepEqual(a.avisos,[ana.usuario,bia.usuario]);
  assert.deepEqual(b.avisos,[ana.usuario,bia.usuario]);
  assert.equal(a.m.getToken(),bia.token);
  b.m.sair();entregar();
  assert.deepEqual(a.avisos,[ana.usuario,bia.usuario,null]);
  assert.equal(a.m.getToken(),null);
  a.parar();b.m.entrar(ana);entregar();
  assert.equal(a.avisos.length,3);
});

test('atualizar visto não dispara avisos, mas uma mudança de permissões dispara',()=>{
  const {aba,entregar}=navegador(),a=aba(),b=aba();
  a.m.entrar(ana);entregar();
  const k='painel_auth_sessao',perfil=JSON.parse(b.localStorage.getItem(k));
  b.localStorage.setItem(k,JSON.stringify({...perfil,visto:Date.now()-1000}));entregar();
  b.localStorage.setItem('preferencia-de-teste','x');entregar();
  assert.deepEqual(a.avisos,[ana.usuario]);
  b.m.entrar({...ana,permissoes:[]});entregar();
  assert.deepEqual(a.avisos,[ana.usuario,ana.usuario]);
  assert.equal(a.m.podeAbrir('orcamentos'),false);
});

test('a sessão exclusiva da aba não acompanha o acesso compartilhado',()=>{
  const {aba,entregar}=navegador(),a=aba({cheia:true}),b=aba();
  a.m.entrar(ana);entregar();
  b.m.entrar(bia);entregar();
  assert.equal(a.m.getSessao().somenteNestaAba,true);
  assert.equal(a.m.getToken(),ana.token);
  b.m.sair();entregar();
  assert.deepEqual(a.avisos,[ana.usuario]);
  assert.equal(a.m.getSessao().usuario,ana.usuario);
});

test('uma resposta expirada da caixa anterior não encerra a sessão da próxima pessoa',async()=>{
  const {aba,entregar}=navegador();
  let resolver;
  const resposta=new Promise(resolve=>{resolver=resolve;});
  const a=aba({fetch:()=>resposta}),b=aba();
  a.m.entrar(ana);entregar();
  const pedido=a.m.comCracha('/painel-email');
  b.m.entrar(bia);entregar();
  resolver(Response.json({semSessao:true},{status:401}));
  await assert.rejects(pedido,/expirou/);
  entregar();
  assert.equal(a.m.getToken(),bia.token);
  assert.equal(b.m.getToken(),bia.token);
});

test('a expiração do crachá atual ainda encerra o acesso nas duas abas',async()=>{
  const {aba,entregar}=navegador();
  const a=aba({fetch:async()=>Response.json({semSessao:true},{status:401})}),b=aba();
  a.m.entrar(ana);entregar();
  await assert.rejects(a.m.comCracha('/painel-email'),/expirou/);
  entregar();
  assert.equal(a.m.getToken(),null);
  assert.deepEqual(b.avisos,[ana.usuario,null]);
});
