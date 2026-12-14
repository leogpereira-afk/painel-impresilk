// PostgreSQL efêmero em memória. Nenhum serviço externo, credencial ou perfil real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {atenderEmail} from '../supabase/functions/painel-email/atendimento.mjs';
import {preferenciasEmail} from '../supabase/functions/painel-email/preferencias.mjs';
import {modelosPadrao} from '../src/lib/calc/organizarEmail.js';

const ana={sub:'ficticia-a',vend:'101'},bia={sub:'ficticia-b',vend:'102'};
const ler={action:'preferencias'};
const salvar=(valor,versao=0)=>({...ler,valor,versao});
const assinatura={
  nome:'Vendedora de teste',cargo:'Comercial',telefone:'(38) 0000-0000',whatsapp:'',email:'ficticia-a@impresilk.com.br',
  site:'https://www.example.org',instagram:'@exemplo',endereco:'',logo:true,nova:true,resposta:true,encaminhar:true,curta:true,
  foto:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBApHU/MsAAAAASUVORK5CYII=',
};
const valor={
  assinatura,modelos:modelosPadrao,automatico:true,
  regras:[{tipo:'email',valor:'ficticio@example.org',destino:'entrada'},
    {tipo:'dominio',valor:'@avisos.example.org',destino:'notificacoes'},
    {tipo:'assunto',valor:'feira',destino:'p-RmVpcmE'}],
  pendentes:['entrada/1:4','p-RmVpcmE/2:7'],mantidas:['entrada/1:4','entrada/1:8'],origens:{'lixeira/1:4':'entrada','spam/1:1':'p-RmVpcmE'},
};

function ambiente(t,vars={}){
  const anterior=globalThis.Deno;
  globalThis.Deno={env:{get:k=>vars[k]}};
  t.after(()=>{if(anterior)globalThis.Deno=anterior;else delete globalThis.Deno;});
}

// O adaptador traduz os filtros recebidos da função. Não acrescenta nenhum filtro de usuário por conta própria.
function cliente(db){
  return {from(tabela){
    assert.equal(tabela,'painel_email_preferencias');
    const filtros=[];
    let acao='consulta',mudanca,retorno;
    return {
      select(colunas){retorno=colunas;return this;},
      insert(dados){acao='inclusao';mudanca=dados;return this;},
      update(dados){acao='alteracao';mudanca=dados;return this;},
      eq(k,v){assert.ok(['usuario','vendedor','versao'].includes(k));filtros.push([k,v]);return this;},
      async maybeSingle(){
        const parametros=[];
        const parametro=v=>'$'+parametros.push(v);
        const onde=()=>filtros.map(([k,v])=>k+'='+parametro(v)).join(' and ')||'true';
        let sql;
        if(acao==='consulta'){
          assert.equal(retorno,'valor,versao');
          sql='select valor,versao from painel_email_preferencias where '+onde();
        }else{
          assert.equal(retorno,'versao');
          const {usuario,vendedor,valor,versao,atualizado_em}=mudanca;
          parametros.push(JSON.stringify(valor),versao,atualizado_em);
          if(acao==='inclusao'){
            parametros.push(usuario,vendedor);
            sql='insert into painel_email_preferencias(valor,versao,atualizado_em,usuario,vendedor) values($1,$2,$3,$4,$5) returning versao';
          }else{
            sql='update painel_email_preferencias set valor=$1,versao=$2,atualizado_em=$3 where '+onde()+' returning versao';
          }
        }
        try{
          const {rows}=await db.query(sql,parametros);
          if(rows.length>1)throw Error('Acesso ambíguo');
          return {data:rows[0]||null,error:null};
        }catch(error){return {error};}
      }
    };
  }};
}

test('migração repetível mantém RLS, revoga privilégios padrão e isola dois vendedores por usuário, vínculo e versão',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  ambiente(t);
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;'+
    'alter default privileges in schema public grant all on tables to anon,authenticated,service_role;');
  const sql=await readFile(new URL('../supabase/migrations/20261214163611_email_preferencias_comercial.sql',import.meta.url),'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const rls=await db.query("select relrowsecurity from pg_class where oid='public.painel_email_preferencias'::regclass");
  assert.equal(rls.rows[0].relrowsecurity,true);
  const privilegios=await db.query("select grantee,privilege_type from information_schema.table_privileges "+
    "where table_schema='public' and table_name='painel_email_preferencias' and grantee in ('PUBLIC','anon','authenticated','service_role') order by privilege_type");
  assert.deepEqual(privilegios.rows.map(p=>[p.grantee,p.privilege_type]),['INSERT','SELECT','UPDATE'].map(p=>['service_role',p]));
  await db.exec('set role service_role');
  const sb=cliente(db);
  const pedir=async(s,p=ler)=>{
    const res=await atenderEmail(new Request('https://example.invalid/email',{method:'POST',
      headers:{authorization:'Bearer sessao-de-teste','content-type':'application/json'},
      body:JSON.stringify({usuarioEsperado:s.sub,...p})}),{
      autenticar:()=>({...s,perms:['orcamentos'],exp:Math.floor(Date.now()/1000)+600}),
      configuracao:()=>JSON.stringify([ana,bia].map(c=>({usuario:c.sub,vendedorId:c.vend,email:c.sub+'@impresilk.com.br',senha:'ficticia'}))),
      preferencias:(sessao,pedido)=>preferenciasEmail(sb,sessao,pedido),
    });
    return {status:res.status,dados:await res.json()};
  };
  const vazio={valor:{},versao:0,silk:false};
  assert.deepEqual(await pedir(ana),{status:200,dados:vazio});
  assert.deepEqual((await pedir(ana,salvar(valor))).dados,{versao:1});
  assert.deepEqual((await pedir(bia)).dados,vazio);
  assert.deepEqual((await pedir(bia,salvar({automatico:false}))).dados,{versao:1});
  assert.deepEqual((await pedir(ana,salvar({}))).dados,{conflito:true});
  assert.deepEqual((await pedir(ana)).dados,{valor,versao:1,silk:false});
  assert.equal((await pedir(bia,{...salvar({},1),usuarioEsperado:ana.sub})).status,403);
  assert.equal((await pedir({...bia,vend:ana.vend})).status,403);
  for(const sessao of [{...ana,vend:bia.vend},{...bia,vend:ana.vend}]){
    assert.deepEqual(await preferenciasEmail(sb,sessao,ler),vazio);
    assert.deepEqual(await preferenciasEmail(sb,sessao,salvar({},1)),{conflito:true});
  }
  assert.deepEqual((await pedir(ana,salvar({automatico:true},1))).dados,{versao:2});
  assert.deepEqual((await pedir(ana,salvar({automatico:false},1))).dados,{conflito:true});
  assert.deepEqual((await pedir(ana)).dados,{valor:{automatico:true},versao:2,silk:false});
  assert.deepEqual((await pedir(bia)).dados,{valor:{automatico:false},versao:1,silk:false});
  const falha=(sql,code)=>assert.rejects(db.query(sql),e=>e.code===code);
  await falha("update painel_email_preferencias set valor='[]'",'23514');
  await falha("update painel_email_preferencias set valor=jsonb_build_object('x',repeat('á',250000))",'23514');
  await falha('update painel_email_preferencias set versao=0','23514');
  await falha('delete from painel_email_preferencias','42501');
  for(const papel of ['anon','authenticated']){
    await db.exec('reset role;set role '+papel);
    for(const op of ['select * from painel_email_preferencias','update painel_email_preferencias set versao=2',
      "insert into painel_email_preferencias(usuario,vendedor,valor) values('x','y','{}')",'delete from painel_email_preferencias']){
      await falha(op,'42501');
    }
  }
});

test('rejeita campos desconhecidos, valores inválidos, imagens externas e destinos indevidos antes de acessar o banco',async()=>{
  let consultas=0;
  const pedir=b=>preferenciasEmail({from(){consultas++;throw Error();}},ana,b);
  for(const entrada of [{...ler,usuario:bia.sub},{...ler,vendedor:bia.vend},{...ler,usuarioEsperado:bia.sub},
    {...ler,versao:1},salvar({},-1),salvar({},2147483647),salvar({},0.1)])await assert.rejects(pedir(entrada));
  const invalidos=[
    null,[],{senha:'privado'},{automatico:'sim'},{assinatura:null},{assinatura:{nome:' '}},
    ...[{cargo:{}},{nome:'a'.repeat(151)},{nova:1},{email:'texto\r\nx@example.org'},{email:'remoto@example.org'},
      {foto:'https://example.org/foto'},{foto:'data:image/png;base64,YXJxdWl2bw=='},{site:'javascript:teste()'},
      {site:'https://exemplo@exemplo.org'},{html:'texto'}].map(v=>({assinatura:{...assinatura,...v}})),
    {modelos:{}},{modelos:[{nome:'modelo',texto:'',assunto:'x'}]},
    {modelos:[{nome:'modelo',texto:'abc',assunto:'x\nbcc: y'}]},
    {modelos:Array(50).fill({nome:'modelo',texto:'á'.repeat(5000),assunto:''})},
    {regras:[null]},{regras:[{tipo:'dominio',valor:'example..org',destino:'entrada'}]},
    {regras:[{tipo:'email',valor:'incompleto@',destino:'spam'}]},
    ...['lixeira','rascunhos','enviados','../Entrada','p-'].map(destino=>({regras:[{tipo:'assunto',valor:'exemplo',destino}]})),
    {mantidas:['spam/1:1']},{mantidas:['entrada/0:1']},{mantidas:['entrada/1:1','entrada/1:1']},
    {mantidas:Array.from({length:201},(_,i)=>'entrada/73:'+(i+1))},
    {pendentes:['entrada/1:*']},{pendentes:['entrada/1:1','entrada/1:1']},{pendentes:['entrada/1:1/2:1']},
    {origens:{'lixeira/1:2':'../entrada'}},{origens:{'entrada/1:2':'spam'}},{origens:{'spam/1:2':'spam'}},
    JSON.parse('{"__proto__":{}}'),
  ];
  for(const v of invalidos)await assert.rejects(pedir(salvar(v)));
  assert.equal(consultas,0);
});

test('Silk limita a solicitação ao tipo e texto e usa apenas o destino configurado pela empresa',async t=>{
  const vars={};
  ambiente(t,vars);
  const chamadas=t.mock.method(globalThis,'fetch',(url,op)=>{
    assert.equal(url,vars.SILK_EMAIL_URL);
    assert.equal(op.redirect,'error');
    const corpo=JSON.parse(op.body);
    assert.deepEqual(Object.keys(corpo).sort(),['messages','model']);
    assert.equal(corpo.messages.length,2);
    assert.deepEqual(corpo.messages[1],{role:'user',content:'Texto fictício'});
    return Response.json({choices:[{message:{content:'Sugestão fictícia'}}]});
  });
  const pedir=v=>preferenciasEmail(null,ana,{action:'silk',tipo:'corrigir',texto:'Texto fictício',...v});
  assert.deepEqual(await pedir(),{disponivel:false});
  Object.assign(vars,{SILK_EMAIL_URL:'https://example.invalid/servico',SILK_EMAIL_MODELO:'simulado',SILK_EMAIL_TOKEN:'simulado'});
  for(const b of [{tipo:'constructor'},{tipo:['corrigir']},{texto:'\0'},{texto:'a'.repeat(12001)},
    {usuarioEsperado:bia.sub},{anexos:[]},{endpoint:'https://outro.example.org'}])await assert.rejects(pedir(b));
  assert.equal(chamadas.mock.callCount(),0);
  assert.deepEqual(await pedir(),{sugestao:'Sugestão fictícia'});
  assert.equal(chamadas.mock.callCount(),1);
});
