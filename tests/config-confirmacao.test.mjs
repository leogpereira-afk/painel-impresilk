import {test} from 'node:test';
import assert from 'node:assert/strict';
import {confirmarGravacao, criarSincronizacao} from '../src/lib/config-sincronizacao.js';
const patch={parametros:{limite:80},pessoas:[{nome:'A',id:1}],valor:null};
const atual={parametros:{outro:8,limite:80},pessoas:[{id:1,nome:'A'}],valor:null};
const conflito=Object.assign(Error('Recarregue'),{status:409});
const gravar=(eco,ler=()=>{throw Error('Leitura indevida')})=>confirmarGravacao(patch,async()=>{if(eco instanceof Error)throw eco;return eco},ler);
test('compara somente os campos enviados, tolera ordem das chaves e mantém ajustes de outra pessoa',async()=>{
 assert.deepEqual((await gravar({ok:true,valor:atual})).valor,atual);
});
test('recusa falso sucesso, retorno parcial, chave nula ausente e resposta antiga',async()=>{
 for(const resposta of [null,{}, {valor:atual},{ok:false,valor:atual},{ok:true,valor:{}},{ok:true,valor:{...atual,valor:undefined}},{ok:true,valor:{...atual,parametros:{limite:30}}},{ok:true,valor:{...atual,pessoas:[]}}])await assert.rejects(gravar(resposta),/confirmou/);
});
test('uma resposta perdida seguida por conflito recupera a alteração uma vez pela releitura',async()=>{
 let leituras=0;
 const r=await gravar(conflito,async()=>{leituras++;return atual});
 assert.equal(leituras,1);assert.deepEqual(r.valor,atual);
});
test('não confunde versões em conflito com uma gravação efetuada, nem reenvia sozinho',async()=>{
 await assert.rejects(gravar(conflito,async()=>({...atual,valor:1})),e=>e.status===409);
 await assert.rejects(gravar(Error('sem rede')),/sem rede/);
});
test('última confirmação pertence à sessão e não é inferida da primeira leitura',async()=>{
 let falha=true;
 const sinc=criarSincronizacao({salvar:async()=>{if(falha)throw conflito;return{valor:atual}},aoMudar(){}});
 sinc.carregar({});assert.equal(sinc.estado().confirmadoEm,null);
 sinc.alterar(()=>patch);assert.ok(sinc.estado().pendenteDesde);
 await sinc.salvar();assert.equal(sinc.estado().status,'erro');assert.equal(sinc.estado().conflito,true);assert.equal(sinc.estado().confirmadoEm,null);
 falha=false;await sinc.salvar();assert.ok(sinc.estado().confirmadoEm);assert.equal(sinc.estado().pendenteDesde,null);assert.equal(sinc.estado().conflito,false);assert.ok(sinc.estado().duracaoMs>=0);
 sinc.limpar();assert.equal(sinc.estado().confirmadoEm,null);assert.equal(sinc.estado().duracaoMs,null);
});
