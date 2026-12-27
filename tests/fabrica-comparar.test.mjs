import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fotoParaConferencia} from '../src/lib/fabrica-comparar.mjs';
const bem={cod:'VEC-123',id:'teste',foto:'foto-id',tipo:'veiculo'};
const mapa=new Map([[bem.cod,bem]]), msg={cod:bem.cod,bem:bem.id};
const api='https://teste.invalid', link=api+'/storage/v1/object/sign/painel-arquivos/patrimonio/teste/foto.jpg?token=exemplo';
for (const modo of ['sem permissão','id errado','outro bem','cancelado','ok']){
 test('Conferência protegida · '+modo,async()=>{
  const controle=new AbortController(),mensagens=[];
  let final=false,consultas=0;
  if(modo==='cancelado')controle.abort();
  await fotoParaConferencia(mapa,modo==='id errado'?{...msg,bem:'outro'}:msg,
    {postMessage:m=>mensagens.push(m),close(){final=true}},
    {api,signal:controle.signal,listar:async()=>{consultas++;if(modo==='sem permissão')throw Error();return [{id:bem.foto,url:modo==='outro bem'?link.replace('/teste/','/outro/'):link}]},
    obter:async(u,o)=>u===link&&o.redirect==='error'&&o.credentials==='omit'?new Response('teste'):null,
    preparar:async(_,veiculo)=>veiculo?'miniatura':null});
  assert(final);assert.equal(consultas,['cancelado','id errado'].includes(modo)?0:1);
  assert.deepEqual(mensagens,modo==='ok'?[{cod:bem.cod,imagem:'miniatura'}]:[]);
 });
}
