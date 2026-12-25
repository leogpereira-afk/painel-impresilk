import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {buildSync} from 'esbuild';

const raw=readFileSync(new URL('../supabase/functions/painel-cache/index.ts',import.meta.url),'utf8');
const code=buildSync({stdin:{contents:raw.replace(/^import .*createClient.*\n/m,'const createClient=globalThis.createClient;\n'),loader:'ts',resolveDir:fileURLToPath(new URL('../supabase/functions/painel-cache/',import.meta.url))},bundle:true,write:false,format:'iife',platform:'node'}).outputFiles[0].text;
test('só a carga autenticada entrega a carteira à função restrita, sem leitura pelo cache genérico',async()=>{
  const valor={completa:true,em:'2026-01-01T12:00:00Z',ordens:{101:'PENDENTE'}};
  const chave='pcp_comercial_carteira';
  let handler,falha=false,chamadas=0;
  const banco={rpc:async(nome,p)=>{
    assert.equal(nome,'painel_pcp_comercial_sincronizar');
    assert.deepEqual(p.p_carteira,valor);
    chamadas++;
    return falha?{error:{message:'interno'}}:{data:1};
  }};
  vm.runInNewContext(code,{Deno:{env:{get:()=>'teste'},serve:f=>handler=f},createClient:()=>banco,Response});
  const chamar=(token,action)=>handler(new Request('https://local',{method:'POST',headers:{'x-token':token},
    body:JSON.stringify({action,chave,valor})}));
  assert.equal((await chamar('outro')).status,401);
  assert.equal((await chamar('teste','ler')).status,400);
  assert.equal(chamadas,0);
  assert.deepEqual(await (await chamar('teste')).json(),{ok:true,chave,itens:1});
  falha=true;
  const erro=await chamar('teste');
  assert.equal(erro.status,409);
  assert.doesNotMatch(await erro.text(),/interno|PENDENTE/);
  assert.equal(chamadas,2);
});
