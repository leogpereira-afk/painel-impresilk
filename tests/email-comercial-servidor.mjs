// Ambiente local isolado. Captura o handler sem abrir porta e recusa qualquer conexão de rede.
import assert from 'node:assert/strict';
const {ImapFlow}=await import('imapflow');
const cliente=new ImapFlow({host:'email-ssl.com.br',port:993,secure:true,logger:false,auth:{user:'exemplo@example.org',pass:'simulacao'}});
assert.equal(typeof cliente.fetchOne,'function');
const {assinarJwt}=await import('../supabase/functions/_shared/cripto.ts');
const key=crypto.randomUUID();
Deno.env.set('PAINEL_JWT_SECRET',key);
Deno.env.set('SUPABASE_URL','https://banco.example.org');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY','simulacao');
const proprio=crypto.randomUUID(),outro=crypto.randomUUID();
let leiturasDiretorio=0;
let revogado=false;
let validacoes=0;
globalThis.fetch=input=>{
 const url=new URL(input?.url||String(input));
 assert.equal(url.host,'banco.example.org');
 if(url.pathname==='/rest/v1/painel_email_caixas_direcao'){
   leiturasDiretorio++;
   assert.equal(url.searchParams.get('diretor'),'eq.teste-direcao');
   assert.equal(url.searchParams.get('vendedor_diretor'),'eq.');
   const itens=[
     {id:outro,leitor_id:proprio,nome:'Vendas',email:'vendas-exemplo@impresilk.com.br'},
     {id:proprio,leitor_id:proprio,nome:'Direção',email:'direcao-exemplo@impresilk.com.br'}
   ];
   if(url.searchParams.has('id')){
     assert.equal(url.searchParams.get('id'),'eq.'+outro);
     return Promise.resolve(Response.json([{...itens[0],credencial_id:crypto.randomUUID()}]));
   }
   return Promise.resolve(Response.json(itens));
 }
 if(url.pathname==='/rest/v1/painel_email_vinculos_ativos'){
   assert.equal(url.searchParams.get('usuario'),'eq.teste-vendas');
   assert.equal(url.searchParams.get('vendedor'),'eq.001');
   return Promise.resolve(Response.json([]));
 }
 assert.equal(url.pathname,'/rest/v1/rpc/acesso_revogado');
 validacoes++;
 return Promise.resolve(Response.json(revogado));
};
let handler;
Deno.serve=f=>{handler=f;};
await import('../supabase/functions/painel-email/index.ts');
const pedir=token=>handler(new Request('https://exemplo.invalid/painel-email',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'listar',pasta:'entrada',pagina:1,usuarioEsperado:'teste-vendas'})}));
const jwt=perms=>assinarJwt({sub:'teste-vendas',vend:'001',perms},key,120);
const valido=await jwt(['orcamentos']);
assert.equal((await pedir('invalido')).status,401);
const semVinculo=await pedir(valido);
assert.equal(semVinculo.status,403);
assert.equal((await semVinculo.json()).codigo,'sem_vinculo');
const semPermissao=await pedir(await jwt(['bancos']));
assert.equal(semPermissao.status,403);
revogado=true;
assert.equal((await pedir(valido)).status,401);
assert.equal(validacoes,3);
const diretor=await assinarJwt({sub:'teste-direcao',vend:'',master:true},key,120);
const pedidoDirecao=(token,dados={action:'caixas'},usuarioEsperado='teste-direcao')=>handler(
 new Request('https://exemplo.invalid/painel-email',{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({usuarioEsperado,...dados})})
);
assert.equal((await pedidoDirecao(diretor)).status,401);
revogado=false;
const acessoAmplo=await jwt(['*']);
assert.deepEqual(await (await pedidoDirecao(acessoAmplo,undefined,'teste-vendas')).json(),{caixas:[]});
assert.equal((await pedidoDirecao(valido,{action:'pastas',caixaId:outro},'teste-vendas')).status,403);
assert.equal((await pedidoDirecao(diretor,{action:'enviar',caixaId:outro})).status,403);
assert.equal(leiturasDiretorio,0);
const lista=await (await pedidoDirecao(diretor)).json();
assert.deepEqual(lista.caixas.map(c=>[c.id,c.propria]),[[proprio,true],[outro,false]]);
const semSenha=await pedidoDirecao(diretor,{action:'pastas',caixaId:outro});
assert.equal((await semSenha.json()).codigo,'ativacao_pendente');
assert.equal(leiturasDiretorio,2);
console.log('OK: sessão assinada, revogação, caixa individual, consulta da direção e recusa das demais, sem rede.');
