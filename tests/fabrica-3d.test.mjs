import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {atenderFabrica,titularAtivo} from '../supabase/functions/painel-fabrica-3d/consulta.mjs';
import {abrirPacote,estadoFabrica,chavePermitida,destinoPainel} from '../src/lib/fabrica-3d.mjs';

const origem='https://leogpereira-afk.github.io';
const dados=gzipSync('Conteúdo simulado');
const versao={bytes:dados.length,sha:createHash('sha256').update(dados).digest('hex')};
const titular={sub:'teste',master:true,sis:'painel',exp:Date.now()/1000+300};
function banco(conta={},papel={},revogado=false) {
  return {
    rpc:async()=>({data:revogado}),
    from(nome) {
      return {
        select(){return this;},eq(){return this;},
        async maybeSingle(){return {data:nome==='acesso_conta'
          ?{ativo:true,tipo:'pessoa',trocar_senha:false,id:'1',...conta}
          :{ativo:true,login:'teste',...papel}};},
      };
    },
  };
}
const pode=(s,b=banco())=>titularAtivo(b,s,'teste');
async function pedir(opcoes={},extra={}) {
  return atenderFabrica(new Request('https://exemplo.test/servico',opcoes),{
    versao,autenticar:async()=>titular,autorizado:s=>pode(s),obter:async()=>new Blob([dados]),...extra,
  });
}

test('a entrega privada funciona só para a conta titular regular',async()=>{
  const r=await pedir({headers:{Origin:origem}});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('access-control-allow-origin'),origem);
  assert.match(r.headers.get('cache-control'),/private, no-store/);
  assert.equal(r.headers.get('content-type'),'application/octet-stream');
  assert.equal(await abrirPacote(r,()=>{}),'Conteúdo simulado');
  for(const a of [{master:false,perms:['*']},{sub:'outra'},{trocarSenha:true},{sis:'outro'},{exp:0}]){
    assert.equal(await pode({...titular,...a}),false);
  }
  for(const b of [banco({ativo:false}),banco({trocar_senha:true}),banco({valido_ate:'2000-01-01'}),
    banco({},{ativo:false}),banco({},{login:'outra'}),banco({},{},true),banco({},{},null)]){
    assert.equal(await pode(titular,b),false);
  }
});

test('sem sessão, origem ou autorização válidas não consulta o arquivo',async()=>{
  let acessos=0;
  for(const [entrada,pedido,codigo] of [
    [{},{autenticar:()=>null},401],[{headers:{'x-token':'exemplo'}},{},401],
    [{headers:{Origin:'https://exemplo.test'}},{},403],[{method:'POST'},{},405],
    [{},{autorizado:async()=>false},403],[{},{autorizado:()=>{throw Error();}},503],
    [{method:'OPTIONS',headers:{origin:origem}},{},204],
  ]) {
    const r=await pedir(entrada,{...pedido,obter:()=>{acessos++;}});
    assert.equal(r.status,codigo);
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
  assert.equal(acessos,0);
});

test('descarta o pacote modificado ou com autorização revogada durante a leitura',async()=>{
  let validacoes=0;
  assert.equal((await pedir({},{autorizado:()=>++validacoes===1})).status,403);
  assert.equal(validacoes,2);
  assert.equal((await pedir({},{obter:()=>new Blob([new Uint8Array(dados.length)])})).status,503);
});

test('retorno interno e isolamento das anotações de cada pessoa',()=>{
  assert.equal(destinoPainel('/agenda?a=1#hoje'),'/agenda?a=1#hoje');
  for(const d of [null,'https://exemplo.test','//externo','/\\externo','/fabrica-3d/'])assert.equal(destinoPainel(d),'/');
  assert(!chavePermitida('local','painel_auth_token'));
  const fake=()=>{const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i],setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};};
  const anterior=globalThis.window;
  globalThis.window={sessionStorage:fake(),localStorage:fake()};
  try{
    const a=estadoFabrica('exemplo','entrada1'),b=estadoFabrica('outra','entrada1');
    const modelo='__IMPRESILK_ESTADO_INICIAL__';
    a.gravar({escopo:'local',chave:'impresilk:pcp:conferencia:v1',valor:'</script> $&'});
    a.gravar({escopo:'sessao',chave:'impresilk:cena:v1',valor:'cena'});
    assert(!a.preparar(modelo).includes('</script>'));
    assert.equal(JSON.parse(a.preparar(modelo)).local['impresilk:pcp:conferencia:v1'],'</script> $&');
    assert.deepEqual(JSON.parse(b.preparar(modelo)),{local:{},sessao:{}});
    a.encerrar();
    assert.deepEqual(JSON.parse(a.preparar(modelo)).sessao,{});
  }finally{globalThis.window=anterior;}
});
