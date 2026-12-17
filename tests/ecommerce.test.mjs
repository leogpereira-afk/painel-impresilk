import test from 'node:test';
import assert from 'node:assert/strict';
import { atender } from '../supabase/independentes/painel-ecommerce/acesso.mjs';

const direcao = {sub:'teste', exp:Date.now()/1000+60, master:true};
const consulta = (item, pessoa=direcao, revogado=false, options={}) => {
  const req = new Request('https://teste.invalid/?item='+encodeURIComponent(item), {method:'POST', ...options});
  const assinaturas = [];
  return atender(req, {
    autenticar:async()=>pessoa, revogado:async()=>revogado,
    assinar:async(nome,ttl)=>{assinaturas.push([nome,ttl]);return 'teste';}
  }).then(res=>({res,assinaturas}));
};
test('E-commerce só assina arquivos para a Direção com sessão válida e conferida', async()=>{
  for(const [p,r,status] of [[null,false,401],[{...direcao,sub:''},false,401],[{...direcao,exp:1},false,401],
    [{...direcao,exp:null},false,401],[{...direcao,master:false,perms:['*']},false,403],
    [{...direcao,master:'true'},false,403],[{...direcao,trocarSenha:true},false,403],
    [direcao,true,401],[direcao,null,503]]){
    const {res,assinaturas} = await consulta('app',p,r);
    assert.equal(res.status,status); assert.equal(assinaturas.length,0);
  }
});
test('E-commerce só permite os três arquivos da versão e a verificação de sessão',async()=>{
  for (const [item,file] of [['app','Impresilk-Ecommerce.html'],['caderno','Caderno-dos-pilotos.pdf'],['pacote','Impresilk-Ecommerce-v2.zip']]){
    const {res,assinaturas} = await consulta(item);
    assert.equal(res.status,200);assert.match(res.headers.get('Cache-Control'),/no-store/);
    const body=await res.json();assert.equal(body.nome,file);
    assert.deepEqual(assinaturas,[[body.versao+'/'+file,60]]);
  }
  for (const [item,options,status] of [['sessao',{},200],['../outro',{},400],['constructor',{},400],
    ['app',{method:'PUT'},405],['app',{headers:{Origin:'https://teste.invalid'}},403],['app',{method:'OPTIONS'},204]]){
    const {res,assinaturas}=await consulta(item,direcao,false,options);
    assert.equal(res.status,status);assert.equal(assinaturas.length,0);
  }
});
