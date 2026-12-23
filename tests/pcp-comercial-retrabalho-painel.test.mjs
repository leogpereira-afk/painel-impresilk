import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';

const js=buildSync({entryPoints:['src/lib/pcp-retrabalho.js'],
  platform:'node',bundle:true,format:'esm',write:false}).outputFiles[0].text;
const {resumirRetrabalhos}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const item=(id,em,campos={})=>({
  id,em,vendedor:'Equipe A',setor:'Pintura',tipoFalha:'Cor divergente',motivo:'Cor diferente da prova',
  emRetrabalho:false,...campos,
});
const dados={
  consultadoEm:'2026-05-04T02:30:00Z', // 23h30 de 03/05 em Brasília
  ocorrencias:[
    item('a','2026-05-04T01:00:00Z',{emRetrabalho:true}),
    item('a','2026-05-02T15:00:00Z',{setor:'Montagem'}),
    item('b','2026-05-03T03:00:00Z',{tipoFalha:'Outro',vendedor:'Equipe B'}),
    item('c','2026-04-04T03:00:00Z',{emRetrabalho:true}),
    item('d','2026-04-04T02:59:59Z'),
    item('e',null,{semRegistro:true,motivo:'',emRetrabalho:true}),
    item('f','2026-05-02T15:00:00Z',{semRegistro:true,motivo:''}),
  ],
};
const resumo=f=>resumirRetrabalhos(dados,f);
test('o período usa o calendário de Brasília e conta reentradas, ordens distintas e saídas separadamente',()=>{
  const r=resumo();
  assert.equal(r.desde,'2026-04-04');
  assert.equal(r.ate,'2026-05-03');
  assert.deepEqual(r.entradas.map(o=>o.id),['a','b','a','c']);
  assert.deepEqual([r.distintas,r.abertas,r.saidas],[3,2,2]);
  assert.deepEqual(resumo({dias:1}).entradas.map(o=>o.id),['a','b']);
  assert.equal(resumo({dias:90}).entradas.length,5);
});
test('os gráficos preservam opções do próprio eixo e respeitam o filtro do outro gráfico',()=>{
  const r=resumo({setor:'Pintura',tipoFalha:'Cor divergente'});
  assert.deepEqual(r.setores,[{nome:'Pintura',total:2},{nome:'Montagem',total:1}]);
  assert.deepEqual(r.falhas,[{nome:'Cor divergente',total:2},{nome:'Outro',total:1}]);
  assert.deepEqual(r.entradas.map(o=>o.id),['a','c']);
  assert.equal(r.saidas,0);
  assert.equal(r.distintas,2);
});
test('vendedor e situação filtram o conjunto todo, casos sem registro ficam separados dos indicadores',()=>{
  const r=resumo({vendedor:'Equipe A',situacao:'saiu'});
  assert.deepEqual(r.entradas.map(o=>o.id),['a']);
  assert.deepEqual(r.setores,[{nome:'Montagem',total:1}]);
  assert.deepEqual(r.semRegistro.map(o=>o.id),['f']);
  assert.deepEqual(resumo({situacao:'aberto'}).semRegistro.map(o=>o.id),['e']);
  const vazio=resumo({vendedor:'Equipe B',situacao:'aberto'});
  assert.deepEqual([vazio.distintas,vazio.abertas,vazio.saidas],[0,0,0]);
  assert.deepEqual(vazio.setores,[]);
  assert.deepEqual(vazio.semRegistro,[]);
});
