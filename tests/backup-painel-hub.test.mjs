// A função e o formato de produção, com repositório, buckets e banco em memória.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {buildSync} from 'esbuild';
import {createHash} from 'node:crypto';

const dir=new URL('../supabase/functions/painel-backup/',import.meta.url);
const source=readFileSync(new URL('index.ts',dir),'utf8')
  .replace(/import \{ createClient \} from [^;]+;/,'const createClient=()=>globalThis.db;')
  .replace(/import \{ verificarJwt, crachaRevogado \} from [^;]+;/,'const verificarJwt=async()=>({master:true});const crachaRevogado=async()=>false;');
const code=buildSync({stdin:{contents:source,loader:'ts',resolveDir:fileURLToPath(dir)},bundle:true,write:false,format:'iife',platform:'neutral'}).outputFiles[0].text;
const repo='leogpereira-afk/backups-impresilk', pasta='arquivos/painel/';
const soma=b=>createHash('sha256').update(b).digest('hex');
const git=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const json=(status,obj)=>new Response(JSON.stringify(obj),{status});
const env={GITHUB_TOKEN:'teste',GITHUB_REPO:repo,PAINEL_TOKEN:'teste',PAINEL_JWT_SECRET:'teste'};
function ambiente(){
  let handler;
  const arquivos=new Map(),destino=new Map(),meta=new Map();
  const a={arquivos,destino,meta,baixados:[],gravados:[],leituras:[],privado:true,ativos:0,pico:0};
  const db={
    async rpc(nome,{p_patch}={}){
      if(nome==='painel_backup_reservar')return {data:true};
      if(nome==='painel_backup_estado'){
        const atual=meta.get('backup_status');
        meta.set('backup_status',structuredClone({...atual,...p_patch,sistemas:{...atual?.sistemas,...p_patch.sistemas}}));return {};
      }
      if(nome==='painel_mkt_exportar')return {data:{tabelas:[]}};
      if(nome==='painel_restaurar_atomico'){a.restaurou=true;return {data:{verificado:true}};}
      throw Error(nome);
    },
    from(tabela){
      let chave;
      const q={select:()=>q,order:()=>q,range:()=>q,delete:()=>q,
        eq(k,v){if(k==='chave')chave=v;return q;},
        async upsert({chave,valor}){if(a.falhaProgresso)return {error:true};meta.set(chave,structuredClone(valor));return {};},
        async maybeSingle(){return {data:meta.has(chave)?{valor:structuredClone(meta.get(chave))}:null};},
        then(r){r({data:[]});}};
      return q;
    },
    storage:{from(bucket){return {
      async list(prefixo,{offset,limit}){
        a.pico=Math.max(a.pico,++a.ativos);await Promise.resolve();a.ativos--;
        const raiz=bucket+'/'+(prefixo?prefixo+'/':'');
        const lista=new Map();
        for(const [c,b] of arquivos){
          if(!c.startsWith(raiz))continue;
          const [name,...resto]=c.slice(raiz.length).split('/');
          lista.set(name,resto.length?{name,id:null}:{name,id:'id-'+name,metadata:{size:b.length,eTag:soma(b)}});
        }
        return {data:[...lista.values()].slice(offset,offset+limit)};
      },
      async download(c){
        const nome=bucket+'/'+c,bytes=arquivos.get(nome);
        a.baixados.push(nome);
        return bytes?{data:new Blob([bytes],{type:'application/pdf'})}:{error:{statusCode:'404'}};
      },
      async upload(c,b){arquivos.set(bucket+'/'+c,Buffer.from(b));return {};},
    };}},
  };
  const fetch=async(url,{method='GET',body,headers}={})=>{
    const caminho=url.slice(('https://api.github.com/repos/'+repo).length);
    if(!caminho)return json(200,{private:a.privado});
    if(caminho==='/contents/arquivos')return json(200,[{name:'painel',type:'dir',sha:'a'.repeat(40)}]);
    if(caminho==='/git/trees/'+'a'.repeat(40))return json(200,{truncated:a.truncado||false,tree:[...destino]
      .filter(([p])=>p.startsWith(pasta)).map(([p,b])=>({path:p.slice(pasta.length),type:'blob',sha:git(b),size:b.length}))});
    assert.ok(caminho.startsWith('/contents/'));
    const p=caminho.slice('/contents/'.length);
    if(method==='PUT'){
      const bytes=Buffer.from(JSON.parse(body).content,'base64');
      if(a.recusar&&p.startsWith(pasta))return json(403,{});
      destino.set(p,bytes);a.gravados.push(p);
      return json(201,{content:{path:p,sha:git(bytes),size:bytes.length}});
    }
    a.leituras.push(p);
    const b=destino.get(p);
    if(!b)return json(404,{});
    if(headers.Accept.includes('raw'))return new Response(a.corromper?'quebrado':b);
    return json(200,{sha:git(b),size:b.length});
  };
  vm.runInNewContext(code,{db,fetch,Deno:{env:{get:k=>env[k],toObject:()=>env},serve:fn=>handler=fn},
    Request,Response,Blob,TextEncoder,Uint8Array,crypto,atob,btoa,AbortSignal,setTimeout,clearTimeout,console:{error(){}}});
  a.chamar=async(body={action:'auto',sistema:'painel',forcar:true})=>{
    const resposta=await handler(new Request('https://teste.invalid',{method:'POST',headers:{'x-token':'teste',authorization:'Bearer teste'},body:JSON.stringify(body)}));
    const ret=await resposta.json();
    return ret.sistemas?.painel??ret;
  };
  a.copia=()=>{const achou=[...destino].find(([k])=>k.startsWith('painel/'));return achou?JSON.parse(achou[1].toString('utf8')):null;};
  return a;
}

test('lotes retomam em outra chamada, paginam diretórios e só então publicam o manifesto v3 restaurável',async()=>{
  const a=ambiente();
  for(let i=0;i<102;i++)a.arquivos.set('painel-arquivos/pasta'+i+'/foto.pdf',Buffer.from('teste '+i));
  a.arquivos.set('painel-publico/duplicada.pdf',Buffer.from('teste 0'));
  a.arquivos.set('virada-evidencias/outro.pdf',Buffer.from('outra'));
  const origem=new Map(a.arquivos);
  let r=await a.chamar();
  assert.equal(r.ok,false);
  assert.equal(r.emAndamento,true);
  assert.ok(r.partes>0&&r.partes<104);
  assert.equal(a.copia(),null);
  assert.ok(a.pico>1&&a.pico<=8);
  for(let n=0;n<12&&r.emAndamento;n++){
    const partes=r.partes;
    r=await a.chamar({action:'backupAgora',sistema:'painel'});
    assert.ok(r.ok||r.partes>partes);
  }
  assert.ok(r.ok,JSON.stringify(r));
  assert.equal(a.leituras.filter(c=>c.startsWith(pasta)).length,0);
  assert.equal(a.gravados.filter(c=>c.startsWith(pasta)).length,103);
  assert.equal(a.baixados.length,104);
  const bk=a.copia();
  assert.equal(bk.versao,3);
  assert.equal(bk.arquivos.length,104);
  for(const f of bk.arquivos){
    assert.equal('base64' in f,false);
    assert.equal('marca' in f,false);
    assert.equal(f.sha256,soma(origem.get(f.bucket+'/'+f.caminho)));
  }
  assert.equal(JSON.stringify([...a.meta.values()]).includes('base64'),false);
  a.arquivos.clear();
  const volta=await a.chamar({action:'restaurar',backup:bk});
  assert.equal(volta.ok,true);assert.equal(a.restaurou,true);assert.deepEqual(a.arquivos,origem);
});

test('reaproveita arquivos íntegros, recupera cópia ausente e detecta mudança do mesmo tamanho',async()=>{
  const a=ambiente(),p='painel-arquivos/logo.pdf';
  a.arquivos.set(p,Buffer.from('abc'));
  assert.equal((await a.chamar()).ok,true);
  assert.equal((await a.chamar()).ok,true);assert.equal(a.baixados.length,1);
  a.destino.delete(pasta+soma(Buffer.from('abc')));
  assert.equal((await a.chamar()).ok,true);assert.equal(a.baixados.length,2);
  a.arquivos.set(p,Buffer.from('ABC'));
  assert.equal((await a.chamar()).ok,true);
  assert.equal(a.copia().arquivos[0].sha256,soma(Buffer.from('ABC')));
  a.destino.set(pasta+soma(Buffer.from('ABC')),Buffer.from('XYZ'));
  assert.equal((await a.chamar()).ok,false);
});

test('uma cópia parcial, truncada, privada sem confirmação ou danificada nunca é marcada válida',async()=>{
  for(const condicao of ['truncado','falhaProgresso','recusar','corromper','publico']){
    const a=ambiente();
    if(condicao==='publico')a.privado=false;
    else a[condicao]=true;
    a.arquivos.set('painel-arquivos/amostra.pdf',Buffer.from('conteudo'));
    const r=await a.chamar();
    assert.equal(r.ok,false,condicao);
    assert.equal(a.meta.get('backup_status').sistemas.painel.ultimoValido,null);
    if(condicao!=='corromper')assert.equal(a.copia(),null);
    if(condicao==='publico')assert.equal(a.baixados.length,0);
  }
});

test('o segundo anexo fica para a próxima etapa se a soma exceder o orçamento de bytes',async()=>{
  const a=ambiente();
  const b=Buffer.alloc(4*1024*1024+1,1);
  a.arquivos.set('painel-arquivos/documento1.pdf',b);
  a.arquivos.set('painel-arquivos/documento2.pdf',Buffer.alloc(b.length,2));
  a.destino.set(pasta+soma(b),b);
  const r=await a.chamar();
  assert.equal(r.emAndamento,true);
  assert.equal(a.baixados.length,1);
  assert.equal(a.gravados.length,0);
  assert.equal((await a.chamar()).ok,true);
  assert.equal(a.copia().arquivos.length,2);
});

test('uma falha depois da primeira cópia conserva o último êxito e não sobrescreve seu manifesto',async()=>{
  const a=ambiente();
  a.arquivos.set('painel-arquivos/a.pdf',Buffer.from('a'));
  const primeiro=await a.chamar(),original=a.copia();assert.equal(primeiro.ok,true);
  a.recusar=true;
  a.arquivos.set('painel-arquivos/a.pdf',Buffer.from('b'));
  const segundo=await a.chamar();
  assert.equal(segundo.ok,false);
  assert.equal(segundo.ultimoValido,primeiro.em);
  assert.deepEqual(a.copia(),original);
});
