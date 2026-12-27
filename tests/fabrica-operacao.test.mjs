import test from 'node:test';
import assert from 'node:assert/strict';
import {canalOperacional} from '../src/lib/fabrica-operacao.mjs';
test('quadro recebe apenas a resposta autenticada, descarta respostas antigas e fecha o canal',async()=>{
  let resposta,avisos=0;const lista=[];
  const porta={postMessage:d=>lista.push(d),close(){}};
  const teste=()=>canalOperacional(()=>new Promise(r=>{resposta=r;}),()=>avisos++);
  const c=teste(),atual=c.atender(porta);c.fechar();
  resposta(Response.json({versao:1}));await atual;
  const t=teste().atender(porta);resposta(new Response(null,{status:403}));await t;
  assert.equal(avisos,1);assert.deepEqual(lista,[]);
  const d=teste().atender(porta);resposta(Response.json({versao:1}));await d;
  assert.deepEqual(lista,[{versao:1}]);
});
