import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const sql=readFileSync(new URL('../supabase/migrations/20261215162347_painel_armazenamento.sql',import.meta.url),'utf8');
const sistemas=['painel','pcp','rh','dre','brief','compras','pops','vof'];
test('consulta agregada, sem conteúdo privado, com série diária opcional e protegida',async t=>{
  const db=await PGlite.create();
  t.after(()=>db.close());
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema storage; create table storage.buckets(id text primary key); create table storage.objects(id bigint generated always as identity, bucket_id text, name text, metadata jsonb, archived_at timestamptz, is_delete_marker boolean); create table public.painel_meta(chave text,valor jsonb);");
  await db.exec(sistemas.map(s=>"create table public."+(s==='rh'?'':s+'_')+"registros(atualizado_em timestamptz);").join('\n'));
  await db.exec(String.raw`insert into storage.buckets values('pcp-arquivos'),('brief-arquivos'),('pops-escola-letras'),('pasta-pessoal'),('arquivos'),('virada-evidencias');
    insert into storage.objects(bucket_id,name,metadata,archived_at,is_delete_marker) values
    ('pcp-arquivos','nome-privado','{"size":20,"mimetype":"image/jpeg"}',null,false),
    ('pcp-arquivos','nome-privado','{"size":30}',now(),false),
    ('pcp-arquivos','nome-privado','{"size":30}',null,true),
    ('pasta-pessoal','reserva','{"size":5}',null,null),
    ('pops-escola-letras','video','{"size":50,"mimetype":"video/mp4"}',null,null),
    ('arquivos','ficha','{"size":"11","mimetype":"application/pdf"}',null,null),
    ('virada-evidencias','foto','{"size":3}',null,null);
    insert into painel_meta values ('backup_status','{"sistemas":{"pcp":{"ok":true,"em":"2026-12-01T11:15:00Z","erro":"conteudo-sigiloso","arquivos":1},"externo":{"ok":true}}}');
    insert into public.pcp_registros values (now());
    grant usage on schema storage to service_role;
    grant select on all tables in schema storage, public to service_role;`);
  await db.exec(sql);
  await db.exec(sql);
  const ler=async (salvar=false)=>(await db.query('select public.painel_armazenamento_ler($1) as d',[salvar])).rows[0].d;
  for(const papel of ['anon','authenticated']){
    await db.exec('set role '+papel);
    await assert.rejects(ler(),/permission denied/);
    await assert.rejects(db.query('select * from painel_armazenamento_dias'),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  const d=await ler();
  assert.ok(d.bancoBytes>0);
  assert.equal(d.arquivosBytes,89);
  assert.equal(d.historico.length,0);
  assert.equal(d.objetos.reduce((n,a)=>n+a.versoes,0),1);
  assert.equal(d.objetos.reduce((n,a)=>n+a.excluidos,0),1);
  assert.equal(d.objetos.reduce((n,a)=>n+a.quantidade,0),5);
  assert.equal(d.objetos.find(x=>x.sistema==='pcp'&&x.tipo==='imagem').bytes,20);
  assert.equal(d.objetos.find(x=>x.sistema==='pops').maior,50);
  assert.equal(d.objetos.find(x=>x.sistema==='brief').quantidade,0);
  assert.equal(d.objetos.find(x=>x.tipo==='pdf').sistema,'rh');
  assert.equal(d.objetos.find(x=>x.sistema==='outros').pasta,null);
  assert.doesNotMatch(JSON.stringify(d),/pasta-pessoal|nome-privado|conteudo-sigiloso|externo|reserva/);
  assert.equal(d.backups.pcp.ok,true);
  assert.equal(d.alteracoes.painel,null);assert.ok(d.alteracoes.pcp);
  assert.equal(Object.keys(d.alteracoes).length,8);
  const um=await ler(true),dois=await ler(true);
  assert.equal(um.registrou,true);assert.equal(dois.registrou,false);
  assert.equal(dois.historico.length,1);
  assert.equal(dois.historico[0].por_sistema.pcp,20);
  await db.exec("reset role;insert into storage.objects(bucket_id,name,metadata) values('pcp-arquivos','sem medida','{}');");
  const parcial=await ler();
  assert.equal(parcial.arquivosBytes,null);
  assert.equal(parcial.objetos.reduce((n,x)=>n+x.sem_medida,0),1);
  assert.equal(parcial.historico[0].arquivos_bytes,89);
});
