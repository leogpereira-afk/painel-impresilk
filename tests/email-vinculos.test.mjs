import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {resolverVinculo,listarCaixas,consultarCaixa} from '../supabase/functions/painel-email/vinculo.mjs';
import {atenderEmail} from '../supabase/functions/painel-email/atendimento.mjs';

const sql=await readFile(new URL('../supabase/migrations/20261214171837_email_vinculos_individuais.sql',import.meta.url),'utf8');
const referencia=await readFile(new URL('../supabase/migrations/20261214175215_email_referencia_credencial.sql',import.meta.url),'utf8');
const direcao=await readFile(new URL('../supabase/migrations/20261214183155_email_consulta_direcao.sql',import.meta.url),'utf8');
async function preparar(t){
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
  await db.exec('alter table acesso_conta add column nome text;update acesso_conta set nome=upper(usuario)');
  await db.exec(direcao);
  return db;
}

test('vínculo individual para cada pessoa, independente de permissão comercial',async t=>{
  const db=await preparar(t);
  assert.equal((await db.query('select count(*)::int n from painel_email_vinculos where credencial_id<>id')).rows[0].n,0);
  for(const role of ['anon','authenticated']){
    await db.exec('set role '+role);
    for(const table of ['painel_email_vinculos','painel_email_vinculos_ativos','painel_email_direcao','painel_email_caixas_direcao','painel_email_consultas'])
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

test('somente o vínculo autorizado com sessão master pode listar e consultar outras caixas',async t=>{
  const db=await preparar(t);
  const sb={from(tabela){
    if(tabela==='painel_email_consultas')return {async insert({leitor_id,caixa_id,acao}){
      await db.query('insert into painel_email_consultas(leitor_id,caixa_id,acao) values ($1,$2,$3)',[leitor_id,caixa_id,acao]);
      return {error:null};
    }};
    assert.equal(tabela,'painel_email_caixas_direcao');
    const filtros={};
    let colunas;
    async function buscar(){
      const campos=Object.keys(filtros);
      const where=campos.map((k,i)=>k+'=$'+(i+1)).join(' and ');
      return (await db.query('select '+colunas+' from painel_email_caixas_direcao where '+where,Object.values(filtros))).rows;
    }
    return {
      select(c){colunas=c;return this;},
      eq(k,v){filtros[k]=v;return this;},
      async maybeSingle(){const rows=await buscar();assert.ok(rows.length<=1);return {data:rows[0]};},
      async then(resolve,reject){try{resolve({data:await buscar()});}catch(e){reject(e);}},
    };
  }};
  const titular={sub:'ana',master:true,vend:'',exp:Math.floor(Date.now()/1000)+90};
  const listar=s=>listarCaixas(sb,s);
  const chamadas=[];
  const usar=async(s,dados)=>{
    const req=new Request('https://example.org',{method:'POST',headers:{authorization:'Bearer teste','content-type':'application/json'},body:JSON.stringify({usuarioEsperado:s.sub,...dados})});
    const res=await atenderEmail(req,{
      autenticar:()=>s,listarCaixas:listar,
      consultarCaixa:(sessao,id,acao)=>consultarCaixa(sb,sessao,id,acao,()=>'ficticio'),
      resolver:()=>{throw Error('nunca retornar à conta própria');},
      preferencias:()=>{throw Error('nunca ler preferências de outra caixa');},
      executar:(c,b)=>{
        chamadas.push({id:c.vinculo,leitura:c.somenteLeitura,acao:b.action});
        return {pastas:[],mensagem:{lida:false},mensagens:[]};
      },
    });
    const resultado=await res.json();
    assert.doesNotMatch(JSON.stringify(resultado),/credencial_id|leitor_id|ficticio|vendedor_diretor/);
    return {status:res.status,resultado};
  };
  assert.deepEqual(await listar(titular),[]);
  await db.exec("insert into painel_email_direcao(vinculo_id) select id from painel_email_vinculos where usuario='ana'");
  await assert.rejects(()=>db.exec("insert into painel_email_direcao(vinculo_id) select id from painel_email_vinculos where usuario='bia'"),/duplicate key/);
  await db.exec('set role service_role');
  await assert.rejects(()=>db.exec("delete from painel_email_direcao"),/permission denied/);
  await assert.rejects(()=>db.exec("select * from painel_email_consultas"),/permission denied/);
  const {resultado:{caixas}}=await usar(titular,{action:'caixas'});
  assert.deepEqual(caixas.map(c=>[c.nome,c.propria]),[['ANA',true],['BIA',false],['CRIS',false]]);
  const caixaId=caixas[1].id;
  const ler={action:'ler',pasta:'entrada',id:'2:8',caixaId};
  for(const s of [
    {...titular,master:false,perms:['*']},{...titular,sub:'bia'},
    {...titular,sub:'cris',vend:'21',master:false},{...titular,vend:'21'},
    {...titular,master:'true'}
  ]){
    assert.deepEqual((await usar(s,{action:'caixas'})).resultado,{caixas:[]});
    assert.equal((await usar(s,ler)).status,403);
  }
  for(const action of ['aviso','caixas','enviar','marcar','mover','criarPasta','rascunho','preferencias','silk','pendencias'])
    assert.equal((await usar(titular,{action,caixaId})).status,403,action);
  for(const id of [null,'','bia','bia@impresilk.com.br',caixas[0].id,'00000000-0000-0000-0000-000000000000'])
    assert.equal((await usar(titular,{...ler,caixaId:id})).status,403);
  assert.equal((await usar(titular,{...ler,usuarioEsperado:'bia'})).status,403);
  assert.equal(chamadas.length,0);
  for(const b of [ler,{action:'pastas'},{action:'buscar',busca:'teste',pagina:1},{action:'listar',pasta:'entrada',pagina:1}]){
    assert.equal((await usar(titular,{...b,caixaId})).status,200);
    assert.deepEqual(chamadas.at(-1),{id:caixaId,leitura:true,acao:b.action});
  }
  await db.exec('reset role');
  const log=await db.query('select leitor_id,caixa_id,acao from painel_email_consultas');
  assert.equal(log.rows.length,4);
  assert.ok(log.rows.every(r=>r.leitor_id===caixas[0].id&&r.caixa_id===caixaId));
  for(const sql of [
    'delete from painel_email_direcao',
    "update acesso_conta set ativo=false where usuario='ana'",
    "update painel_email_vinculos set habilitado=false where usuario='bia'",
    "update acesso_conta set valido_ate=current_date-1 where usuario='bia'",
    "update acesso_conta set colaborador_id='nova' where usuario='bia'",
  ]){
    await db.exec('begin;'+sql+';set local role service_role');
    assert.equal((await usar(titular,ler)).status,403);
    assert.ok(!(await listar(titular)).some(c=>c.id===caixaId));
    await db.exec('rollback');
  }
  assert.equal(chamadas.length,4);
});
