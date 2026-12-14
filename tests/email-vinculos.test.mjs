import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {resolverVinculo} from '../supabase/functions/painel-email/vinculo.mjs';
import {atenderEmail} from '../supabase/functions/painel-email/atendimento.mjs';

const sql=await readFile(new URL('../supabase/migrations/20261214171837_email_vinculos_individuais.sql',import.meta.url),'utf8');
const referencia=await readFile(new URL('../supabase/migrations/20261214175215_email_referencia_credencial.sql',import.meta.url),'utf8');
test('vínculo individual para cada pessoa, independente de permissão comercial',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table acesso_conta(id uuid primary key, colaborador_id text, usuario text, ativo boolean, valido_ate date);
    create table acesso_papel(conta_id uuid, sistema text, login text, ativo boolean, vendedor_id text);
    create table painel_contas(usuario text primary key,vendedor_id text);
    grant select on acesso_papel, acesso_conta, painel_contas to service_role;
    insert into acesso_conta select gen_random_uuid(), 'rh-'||n,n,true,null from unnest(array['ana','bia','cris']) as n;
    insert into acesso_papel select id,'painel',case when usuario='bia' then '' else usuario end,true,case when usuario='cris' then '21' else '' end from acesso_conta;
    insert into painel_contas select usuario,vendedor_id from acesso_conta join acesso_papel on id=conta_id;
  `);
  await db.exec(sql);
  await db.exec(`
    insert into painel_email_vinculos(conta_id,colaborador_id,usuario,vendedor,email,origem)
    select id,colaborador_id,usuario,vendedor_id,usuario||'@impresilk.com.br','cadastro_rh'
    from acesso_conta join acesso_papel on id=conta_id;
  `);
  await db.exec(referencia);
  assert.equal((await db.query('select count(*)::int n from painel_email_vinculos where credencial_id<>id')).rows[0].n,0);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    for(const table of ['painel_email_vinculos','painel_email_vinculos_ativos'])
      await assert.rejects(()=>db.query('select * from '+table),/permission denied/);
    await db.exec('reset role');
  }
  await db.exec('set role service_role');
  await assert.rejects(()=>db.query('update painel_email_vinculos set habilitado=true'),/permission denied/);
  const sb={from(nome){
    assert.equal(nome,'painel_email_vinculos_ativos');
    const where={};
    return {select(){return this;},eq(k,v){where[k]=v;return this;},async maybeSingle(){
      const r=await db.query('select * from painel_email_vinculos_ativos where usuario=$1 and vendedor=$2',[where.usuario,where.vendedor]);
      assert.ok(r.rows.length<=1);return {data:r.rows[0]};
    }};
  }};
  const simulados=new Set();
  const resolver=s=>resolverVinculo(sb,s,k=>{assert.match(k,/^PAINEL_EMAIL_[0-9A-F]{32}$/);simulados.add(k);return 'teste';});
  const exp=Math.round(Date.now()/1000)+600;
  const ana={sub:'ana',vend:'',perms:['bancos'],exp};
  assert.equal((await resolver(ana)).email,'ana@impresilk.com.br');
  assert.equal((await resolver({...ana,sub:'bia'})).email,'bia@impresilk.com.br');
  assert.equal((await resolver({...ana,sub:'cris',vend:'21'})).email,'cris@impresilk.com.br');
  assert.equal(simulados.size,3);
  assert.equal(await resolver({...ana,vend:'21'}),null);
  assert.equal(await resolver({...ana,sub:'cris'}),null);
  const chamar=async(dados,bind=resolver,executar=()=>{throw Error();})=>{
    const request=new Request('https://example.org',{method:'POST',headers:{authorization:'Bearer teste','content-type':'application/json'},
      body:JSON.stringify({usuarioEsperado:'ana',action:'aviso',...dados})});
    const r=await atenderEmail(request,{autenticar:()=>ana,resolver:bind,executar});
    const ret=await r.json();
    assert.ok(!JSON.stringify(ret).includes('@impresilk.com.br'));
    return {http:r.status,ret};
  };
  assert.equal((await chamar({usuarioEsperado:'bia'})).http,403);
  assert.equal((await chamar({pasta:'enviados'})).http,400);
  assert.equal((await chamar({},s=>resolverVinculo(sb,s,()=>undefined))).ret.codigo,'ativacao_pendente');
  assert.equal((await chamar({},()=>null)).ret.codigo,'sem_vinculo');
  const aviso=await chamar({},resolver,conta=>({naoLidas:2,ultimaNaoLida:'1:45',de:conta.email,senha:conta.senha}));
  assert.deepEqual(aviso,{http:200,ret:{naoLidas:2,ultimaNaoLida:'1:45'}});
  await db.exec('reset role');
  // Uma única configuração de provedor pode ser associada explicitamente
  // a duas caixas. Nunca há escolha de remetente, tentativa em série ou troca de perfil.
  await db.exec("update painel_email_vinculos set credencial_id=(select credencial_id from painel_email_vinculos where usuario='ana') where usuario='bia'");
  await db.exec('set role service_role');
  simulados.clear();
  const a=await resolver(ana);
  const b=await resolver({...ana,sub:'bia'});
  assert.equal(simulados.size,1);
  assert.notEqual(a.vinculo,b.vinculo);
  assert.notEqual(a.email,b.email);
  assert.equal(b.email,'bia@impresilk.com.br');
  assert.equal((await chamar({credencial_id:b.vinculo})).http,400);
  assert.equal((await chamar({email:b.email})).http,400);
  const consultas=[];
  assert.deepEqual(await resolverVinculo(sb,ana,k=>{consultas.push(k);}),{pendente:true});
  assert.equal(consultas.length,1);
  assert.equal(consultas[0],[...simulados][0]);
  await db.exec("reset role; update painel_email_vinculos set credencial_id=default where usuario='bia'");
  await resolver({...ana,sub:'bia'});
  assert.equal(simulados.size,2);
  for(const mudanca of [
    "update acesso_conta set colaborador_id='outra'",
    "update acesso_conta set ativo=false",
    "update acesso_conta set valido_ate=current_date-1",
    "update acesso_papel set ativo=false",
    "update acesso_papel set login='outra'",
    "update painel_contas set vendedor_id='21'",
    "update painel_email_vinculos set habilitado=false",
  ]){
    await db.exec('begin;'+mudanca);
    assert.equal(await resolver(ana),null);
    await db.exec('rollback');
  }
});
