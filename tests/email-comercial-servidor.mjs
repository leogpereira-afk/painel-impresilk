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
let revogado=false;
let validacoes=0;
globalThis.fetch=input=>{
 const url=new URL(input?.url||String(input));
 assert.equal(url.host,'banco.example.org');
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
console.log('OK: entrada real de teste da função, assinatura local, sessão revogada, permissão e vínculo, sem rede.');
