import test from 'node:test';
import assert from 'node:assert/strict';
import {criarRotaComercial} from '../src/services/rotaComercial.js';

test('a consulta pesada da Central roda junto ao banco. Demais consultas e gravações preservam a rota',async()=>{
 const consultar=criarRotaComercial(),chamadas=[];
 const chamar=(s)=>{chamadas.push(s);return new Response('ok')};
 for(const [acao,projecao] of [['painel','central-v1'],['painel',null],['salvarAcao','central-v1'],['mapasMentais'],['painel','outra']])
  await consultar(acao,projecao,chamar);
 assert.deepEqual(chamadas,['?forceFunctionRegion=us-west-2','','','','']);
});
test('indisponibilidade regional permite nova tentativa na rota padrão, sem repetir o pedido',async()=>{
 for(const falha of [502,503,504,'rede']){
  let agora=0;
  const consultar=criarRotaComercial(()=>agora);
  const chamadas=[];
  const abrir=()=>consultar('painel','central-v1',s=>{
    chamadas.push(s);
    if(falha==='rede'&&chamadas.length===1)throw new Error('rede');
    return new Response(null,{status:chamadas.length===1?falha:200});
  });
  if(falha==='rede')await assert.rejects(abrir(),/rede/);
  else assert.equal((await abrir()).status,falha);
  assert.equal(chamadas.length,1);
  assert.equal((await abrir()).status,200);
  agora=300001;
  assert.equal((await abrir()).status,200);
  assert.deepEqual(chamadas,['?forceFunctionRegion=us-west-2','','?forceFunctionRegion=us-west-2']);
 }
});
test('cancelamento e falta de permissão preservam a seleção da região',async()=>{
 const consultar=criarRotaComercial(),sinal=new AbortController();
 sinal.abort();
 await assert.rejects(consultar('painel','central-v1',()=>{throw Error('abortada')},sinal.signal));
 for(const status of [401,403,429,200])await consultar('painel','central-v1',s=>{
  assert.equal(s,'?forceFunctionRegion=us-west-2');
  return new Response(null,{status});
 });
});
