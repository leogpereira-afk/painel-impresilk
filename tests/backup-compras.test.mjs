import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { conferirBackupCompras, recuperarPartesCompras } from '../supabase/functions/_shared/backup-compras.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
const repoNome='leogpereira-afk/backups-impresilk', endpoint='https://compras.invalid/nucleo';
const dia=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());
const json=(n,v)=>new Response(JSON.stringify(v),{status:n,headers:{'content-type':'application/json'}});
function ambiente(){
  const metadados=new Map(), objetos=new Map(), repo=new Map(), originais=[Buffer.from('%PDF-1.7\nparte A\n'),Buffer.from('parte B\n%%EOF')];
  originais.forEach((b,i)=>objetos.set('anexo1/p'+i,b));
  const registros=[
    {_col:'_arqmeta',id:'anexo1',nome:'Fictício.pdf',mime:'application/pdf',partes:2,tamanho:originais.reduce((s,b)=>s+b.length,0),pronto:true},
    {_col:'proj',id:'projeto1',arquivoId:'anexo1'},
    {_col:'sc',id:'solicitacao1',numero:4,apagadoEm:'2026-10-01',itens:[]}
  ];
  let restaurou=0, autentica=true;
  const bucket={
    async list(prefixo,{limit,offset}){
      const nomes=new Map();
      for(const [c,bytes] of objetos){
        if(prefixo && !c.startsWith(prefixo+'/'))continue;
        const r=prefixo?c.slice(prefixo.length+1):c, i=r.indexOf('/');
        if(i>=0)nomes.set(r.slice(0,i),{name:r.slice(0,i),id:null});
        else nomes.set(r,{name:r,id:'obj-'+c,updated_at:'2026-10-01',metadata:{size:bytes.length,mimetype:'application/octet-stream',eTag:hash(bytes)}});
      }
      return {data:[...nomes.values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(offset,offset+limit),error:null};
    },
    async download(c){const b=objetos.get(c);return b?{data:new Blob([b]),error:null}:{data:null,error:{statusCode:'404',message:'Object not found'}}},
    async upload(c,b){if(objetos.has(c))return {error:{message:'já existe'}};objetos.set(c,Buffer.from(b));return {error:null}},
  };
  const client={
    async rpc(nome,args){
      if(nome==='painel_backup_reservar')return {data:true,error:null};
      if(nome==='painel_backup_estado'){const atual=metadados.get('backup_status')||{},p=args.p_patch;metadados.set('backup_status',{...atual,...p,sistemas:{...atual.sistemas,...p.sistemas}});return {error:null};}
      if(nome==='compras_restaurar_backup'){restaurou++;assert.equal(args.p_registros.length,3);assert.equal(args.p_sequencias.oc,8);return {data:{restaurados:3,preservados:0},error:null};}
      return {data:null,error:{message:'RPC inesperada '+nome}};
    },
    from(tabela){
      const f={op:'select',chave:''};const q={
        select(){return q},insert(){return q},eq(k,v){if(k==='chave')f.chave=v;return q},maybeSingle(){return q},
        upsert(v){f.op='upsert';f.valor=v;return q},delete(){f.op='delete';return q},
        then(resolve){if(tabela==='compras_seq')return resolve({data:[{colecao:'oc',n:8}],error:null});
          if(tabela!=='painel_meta')return resolve({data:[],error:null});
          if(f.op==='select')return resolve({data:metadados.has(f.chave)?{valor:structuredClone(metadados.get(f.chave))}:null,error:null});
          if(f.op==='upsert'){metadados.set(f.valor.chave,structuredClone(f.valor.valor));return resolve({error:null});}
          return resolve({error:null});}
      };return q;
    },
    storage:{from:n=>{assert.equal(n,'compras-arquivos');return bucket}}
  };
  const fetchFalso=async(url,op={})=>{
    url=String(url);
    if(url===endpoint){
      const acao=JSON.parse(op.body).action;
      if(acao==='list')return json(200,{ok:true,registros,nextAfter:null});
      if(acao==='getCfg')return json(200,{ok:true,cfg:{empresa:{nome:'Fictícia'}}});
      return json(400,{error:'ação'});
    }
    if(url==='https://api.github.com/repos/'+repoNome)return json(200,{private:true});
    const prefixo='https://api.github.com/repos/'+repoNome+'/contents/';
    if(!url.startsWith(prefixo))return json(404,{});
    const caminho=url.slice(prefixo.length), conteudo=repo.get(caminho);
    if((op.method||'GET')==='GET'){
      if(!conteudo)return json(404,{message:'Not Found'});
      if(op.headers?.Accept==='application/vnd.github.raw+json')return new Response(conteudo);
      return json(200,{sha:'sha-'+hash(conteudo)});
    }
    if(op.method==='PUT'){repo.set(caminho,Buffer.from(JSON.parse(op.body).content,'base64'));return json(201,{ok:true});}
    return json(404,{});
  };
  return {metadados,objetos,repo,registros,originais,client,bucket,fetchFalso,get restaurou(){return restaurou;},get autentica(){return autentica;},set autentica(v){autentica=v;}};
}
let codigo;
async function abrir(amb){
  if(!codigo){
    let s=await readFile(new URL('../supabase/functions/painel-backup/index.ts',import.meta.url),'utf8');
    s=s.replace(/import \{ createClient \} from [^;]+;/,'const createClient=()=>globalThis.__compraCliente;')
      .replace(/import \{ verificarJwt, crachaRevogado \} from [^;]+;/,'const verificarJwt=async()=>globalThis.__compraAutorizado?{master:true}:null;const crachaRevogado=async()=>false;');
    s='const console={...globalThis.console,error:()=>{},warn:()=>{}};\n'+s;
    const out=await build({stdin:{contents:s,loader:'ts',resolveDir:fileURLToPath(new URL('../supabase/functions/painel-backup/',import.meta.url))},bundle:true,format:'esm',platform:'neutral',write:false});
    codigo=out.outputFiles[0].text;
  }
  let handler;
  globalThis.__compraCliente=amb.client;
  globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://teste.invalid',SUPABASE_SERVICE_ROLE_KEY:'x',PAINEL_JWT_SECRET:'x',PAINEL_TOKEN:'token',
    GITHUB_TOKEN:'teste',GITHUB_REPO:repoNome,SISTEMAS_BACKUP:JSON.stringify([{key:'compras',nome:'Compras',url:endpoint,token:'x'}])}[k]),toObject:()=>({})},serve:f=>handler=f};
  await import('data:text/javascript;base64,'+Buffer.from(codigo+'\n//'+Math.random()).toString('base64'));
  return async (corpo, autenticado=true)=>{
    const antes=globalThis.fetch;globalThis.fetch=amb.fetchFalso;globalThis.__compraAutorizado=autenticado;
    try{const r=await handler(new Request('https://teste.invalid',{method:'POST',headers:{'x-token':'token',authorization:'Bearer teste','content-type':'application/json'},body:JSON.stringify(corpo)}));return {status:r.status,body:await r.json()};}
    finally{globalThis.fetch=antes;}
  };
}

test('cópia externa inclui dados, lápide, metadados, numeração e partes conferidas',async()=>{
  const a=ambiente(), chamar=await abrir(a), run=()=>chamar({action:'auto',sistema:'compras',forcar:true});
  let r=await run();assert.equal(r.body.sistemas.compras.ok,false);assert.equal(r.body.sistemas.compras.emAndamento,true);assert.equal(r.body.sistemas.compras.arquivos,1);
  assert.equal(a.repo.has('compras/'+dia()+'.json'),false);
  r=await run();assert.equal(r.body.sistemas.compras.ok,true,JSON.stringify(r.body));
  const bk=JSON.parse(a.repo.get('compras/'+dia()+'.json'));
  assert.equal(bk.seq.oc,8);assert.equal(bk.registros.find(x=>x.id==='solicitacao1').apagadoEm,'2026-10-01');
  assert.deepEqual(conferirBackupCompras(bk),{registros:3,anexos:1,partes:2});
  for(const p of bk.arquivos)assert.equal(hash(a.repo.get('arquivos/compras-arquivos/'+p.sha256)),p.sha256);
  assert.equal((await chamar({action:'conferirBackupCompras',dia:dia()},false)).status,401);
  assert.equal((await chamar({action:'conferirBackupCompras',dia:dia()})).body.partes,2);
  a.objetos.clear();
  const volta=await chamar({action:'restaurarBackupCompras',dia:dia()});
  assert.equal(volta.status,200,JSON.stringify(volta.body));assert.equal(volta.body.partesCriadas,2);assert.equal(a.restaurou,1);
  assert.deepEqual(Buffer.concat([a.objetos.get('anexo1/p0'),a.objetos.get('anexo1/p1')]),Buffer.concat(a.originais));
});

test('cópia corrompida impede gravar partes e registros na recuperação',async()=>{
  const a=ambiente(), chamar=await abrir(a);
  await chamar({action:'auto',sistema:'compras',forcar:true});await chamar({action:'auto',sistema:'compras',forcar:true});
  const bk=JSON.parse(a.repo.get('compras/'+dia()+'.json'));
  a.repo.set('arquivos/compras-arquivos/'+bk.arquivos[1].sha256,Buffer.from('alterado'));
  a.objetos.clear();
  const res=await chamar({action:'restaurarBackupCompras',dia:dia()});
  assert.equal(res.status,400);assert.equal(a.objetos.size,0);assert.equal(a.restaurou,0);
});

test('metadado que aponta para parte ausente impede declarar sucesso',()=>{
  const bk={sistema:'compras',formato:'compras-backup-1',registros:[{_col:'_arqmeta',id:'x',pronto:true,partes:2,tamanho:2}],arquivos:[],seq:{},cfg:{}};
  assert.throws(()=>conferirBackupCompras(bk),/Falta uma parte/);
});
