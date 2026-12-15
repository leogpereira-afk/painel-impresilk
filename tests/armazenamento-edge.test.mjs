import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {buildSync} from 'esbuild';
import {criarConsultaArmazenamento,lerMetricas,referenciaDoPlano} from '../supabase/functions/_shared/armazenamento.mjs';

const dado={
  versao:1,dia:'2026-12-02',coletadoEm:'2026-12-02T13:11:00Z',bancoBytes:1000,arquivosBytes:2100,
  tabelas:[],objetos:[],historico:[],alteracoes:{pcp:'2026-12-01T14:00:00Z',privado:'oculto'},
  backups:{pcp:{ok:false,em:'2026-12-02T02:10:00Z',erro:'detalhe privado'},outro:{ok:true}}
};
const relatorio=[
 'node_filesystem_size_bytes{device="abc",mountpoint="/",fstype="ext4"} 9e9',
 'node_filesystem_size_bytes{mountpoint="/data",fstype="ext4"} 8e9',
 'node_filesystem_avail_bytes{fstype="ext4",mountpoint="/data"} 7.15e9',
 'node_memory_MemTotal_bytes 1000000000',
 'node_memory_MemAvailable_bytes 350000000',
 'privado{nome="nunca expor"} 42'
].join('\n');
const opcoes={url:'https://projetoficticio.supabase.co',segredo:'credencial-ficticia'};
const rpc=(f=()=>dado)=>({rpc:(nome,op)=>({abortSignal:async()=>({data:await f(op,nome)})})});
test('relaciona memória e disco sem incluir raiz, réplicas ou marcações externas',()=>{
 const r=lerMetricas(relatorio);
 assert.deepEqual(r.disco,{capacidade:8e9,livre:7.15e9,usado:850000000});
 assert.equal(r.ram.usado,650000000);
 assert.equal(lerMetricas(relatorio.replace('7.15e9','9e9')).disco,null);
 assert.equal(lerMetricas(relatorio.replace('fstype="ext4",mountpoint','fstype="replica",mountpoint')).disco,null);
 assert.equal(lerMetricas(relatorio+'\nnode_memory_MemTotal_bytes{host="b"} 10\nnode_memory_MemAvailable_bytes{host="b"} 5').ram,null);
});
test('franquia da organização só aparece com medição válida no ciclo certo',()=>{
 const dados={de:'2026-11-29',ate:'2026-12-29',coletadoEm:dado.coletadoEm,franquiaGB:100,mediaGB:0};
 const entrada=JSON.stringify(dados);
 assert.equal(referenciaDoPlano(entrada,dado.dia).mediaGB,0);
 for(const data of ['2026-11-01','2026-12-01','2026-12-29'])assert.equal(referenciaDoPlano(entrada,data),null);
 assert.equal(referenciaDoPlano('{"franquiaGB":0}',dado.dia),null);
});
test('uma medição simultânea, atualização explícita, leitura sem gravação e registro em separado',async()=>{
 const consultar=criarConsultaArmazenamento(),chamadas=[];
 const sb=rpc((op,nome)=>{assert.equal(nome,'painel_armazenamento_ler');chamadas.push(op);return {...dado,registrou:op.p_registrar}});
 const op={...opcoes,sb,solicitar:async(url,o)=>{
   assert.equal(url,opcoes.url+'/customer/v1/privileged/metrics');assert.equal(o.redirect,'error');
   assert.ok(o.headers.Authorization.startsWith('Basic '));return new Response(relatorio);
 }};
 const [a,b]=await Promise.all([consultar(op),consultar(op)]);
 assert.equal(a.tempoMs,b.tempoMs);assert.equal(a.infra.disco.usado,850000000);
 assert.equal((await consultar(op)).cache,true);
 assert.equal((await consultar({...op,atualizar:true})).cache,false);
 assert.equal((await consultar({...op,registrar:true})).registrou,true);
 assert.equal((await consultar(op)).registrou,false);
 assert.deepEqual(chamadas.map(c=>c.p_registrar),[false,false,true]);
 assert.doesNotMatch(JSON.stringify(a),/nunca expor|credencial|oculto|privado|outro/);
});
test('sem métricas mantém os totais e não encaminha a credencial para outro domínio',async()=>{
 for(const url of ['https://fora.invalid','https://exemplo.supabase.co/link',opcoes.url]){
  let usou=0;
  const d=await criarConsultaArmazenamento()({...opcoes,url,sb:rpc(),solicitar:async()=>{usou++;throw Error('indisponível')}});
  assert.equal(usou,Number(url===opcoes.url));assert.equal(d.infra,null);assert.equal(d.bancoBytes,1000);
 }
});
const dir=new URL('../supabase/functions/painel-backup/',import.meta.url);
const fonte=readFileSync(new URL('index.ts',dir),'utf8')
 .replace(/import \{ createClient \} from [^;]+;/,'const createClient=()=>globalThis.db;')
 .replace(/import \{ verificarJwt, crachaRevogado \} from [^;]+;/,'const verificarJwt=async t=>globalThis.perfis[t]||null;const crachaRevogado=async(_db,_sis,s,estrito)=>!estrito||s.revogado;');
const codigo=buildSync({stdin:{contents:fonte,loader:'ts',resolveDir:fileURLToPath(dir)},bundle:true,write:false,format:'iife',platform:'neutral'}).outputFiles[0].text;
test('a função verifica sessão, revogação e Direção inclusive com os totais em memória',async()=>{
 let handler,consultas=0,falha=false;
 const perfis={direcao:{master:true,sub:'a'},equipe:{master:false,perms:['*']},revogado:{master:true,revogado:true}};
 const env={PAINEL_JWT_SECRET:'somente-teste',SUPABASE_URL:'https://local.invalid'};
 const db=rpc(()=>{consultas++;if(falha)throw Error('detalhe privado');return dado});
 vm.runInNewContext(codigo,{db,perfis,fetch:()=>{throw Error('sem rede')},Deno:{env:{get:k=>env[k],toObject:()=>env},serve:f=>handler=f},
   Request,Response,TextEncoder,TextDecoder,Blob,Uint8Array,crypto,atob,btoa,AbortSignal,setTimeout,clearTimeout});
 const chamar=async (token,action='armazenamento',atualizar=false)=>handler(new Request('https://local.invalid',{method:'POST',
   headers:token?{authorization:'Bearer '+token}:{},body:JSON.stringify({action,atualizar,master:true})}));
 assert.equal((await chamar('')).status,401);
 assert.equal((await chamar('equipe')).status,403);
 assert.equal(consultas,0);
 const sim=await chamar('direcao');
 assert.equal(sim.status,200);assert.equal(sim.headers.get('cache-control'),'no-store');
 assert.equal((await sim.json()).medicao.bancoBytes,1000);
 for(const a of ['status','armazenamento','registrarMedicao']){
   assert.equal((await chamar('revogado',a)).status,401);
   assert.equal((await chamar('equipe',a)).status,403);
 }
 assert.equal(consultas,1);
 falha=true;
 const erro=await chamar('direcao','armazenamento',true);
 assert.equal(erro.status,503);assert.doesNotMatch(await erro.text(),/privado/);
});
