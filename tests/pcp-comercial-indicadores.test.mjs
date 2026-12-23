import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';

const file=buildSync({entryPoints:['src/lib/pcp-tempos.js'],platform:'node',format:'esm',
  bundle:true,write:false}).outputFiles[0].text;
const {tempoTotalPcp,indicadoresPcp,qualidadePcp}=await import('data:text/javascript;base64,'+Buffer.from(file).toString('base64'));
const h=n=>'2026-12-23T'+String(n).padStart(2,'0')+':00:00Z';
const hora=3600000;
const passagem=(etapa,inicio,fim)=>({etapa,inicio:h(inicio),fim:fim?h(fim):null});
const fluxo={consultadoEm:h(21),ordens:[
  {id:'os-1',numero:'105',vendedor:'Bia',etapa:'finalizado',abertaEm:h(4),concluidaEm:h(12),
    passagens:[passagem('aguardando',4,6),passagem('designer',6,9),passagem('retrabalho',9,10),passagem('producao',10,12)]},
  {id:'os-2',numero:'105',vendedor:'Bia',etapa:'finalizado',concluidaEm:h(15),
    passagens:[{...passagem('aguardando',5,8),parcial:true},passagem('producao',8,15)]},
  {id:'os-3',numero:'106',vendedor:'Vera',etapa:'designer',aguardaAprovacao:true,passagens:[passagem('designer',12)]},
  {id:'os-4',numero:'107',vendedor:'Bia',etapa:'retrabalho',
    passagens:[passagem('retrabalho',5,7),passagem('producao',7,10),passagem('retrabalho',10)]},
  {id:'os-5',numero:'108',vendedor:'Vera',etapa:'producao',passagens:[]},
  {id:'os-6',numero:'109',vendedor:'Vera',etapa:'finalizado',concluidaEm:h(2),passagens:[]},
]};
const ficha={nome:'Exemplo',id:'ficha-a'};
const incidente=(id,em,responsavel=ficha,setor='Montagem')=>({id,em:h(em),responsavel,setor,motivo:'Teste',tipoFalha:'Encaixe ou fixação'});
const ocorrencias=[incidente('os-1',9),incidente('os-4',5,{...ficha,id:'ficha-b'}),incidente('os-4',10,null,'Corte'),
  incidente('os-3',2),incidente('os-4',22),{...incidente('os-3',11),semRegistro:true},incidente('outra',10)];

test('total em horas corridas exige abertura confirmada e baixa coerente. Sem início só há um mínimo',()=>{
  const agora=Date.parse(h(21));
  assert.equal(tempoTotalPcp(fluxo.ordens[0],agora).ms,8*hora);
  assert.equal(tempoTotalPcp(fluxo.ordens[1],agora).parcial,true);
  assert.equal(tempoTotalPcp(fluxo.ordens[1],agora).ms,10*hora);
  assert.equal(tempoTotalPcp(fluxo.ordens[2],agora).ms,9*hora);
  assert.equal(tempoTotalPcp(fluxo.ordens[4],agora),null);
  assert.equal(tempoTotalPcp({...fluxo.ordens[0],abertaEm:'2026-12-23'},agora).parcial,true);
  assert.equal(tempoTotalPcp({...fluxo.ordens[0],concluidaEm:h(8)},agora),null);
  assert.equal(tempoTotalPcp({...fluxo.ordens[0],abertaEm:h(11)},agora).parcial,true);
});
test('distingue comercial e designer, seleciona a maior média, mede aprovações e ordena por permanência',()=>{
  const r=indicadoresPcp(fluxo,1);
  assert.equal(r.etapas.find(g=>g.etapa==='aguardando').media,2*hora);
  assert.equal(r.etapas.find(g=>g.etapa==='designer').media,3*hora);
  assert.equal(r.gargalo.etapa,'producao');
  assert.equal(r.finalizadas.length,2);
  assert.equal(r.ciclos.length,1);
  assert.equal(r.mediaTotal,8*hora);
  assert.deepEqual(r.aprovacao.map(l=>l.ordem.id),['os-3']);
  assert.deepEqual(r.permanencias.map(l=>l.ordem.id),['os-4','os-3']);
  assert.equal(r.carteira.length,5);
  assert.deepEqual(r.vendedores.map(v=>[v.nome,v.abertas,v.finalizadas]),[['Bia',1,2],['Vera',2,0]]);
  const vendedor=indicadoresPcp(fluxo,1,'Vera');
  assert.equal(vendedor.mediaTotal,null);
  assert.equal(vendedor.gargalo,null);
  assert.equal(vendedor.carteira.length,2);
  assert.equal(vendedor.aprovacao.length,1);
});
test('qualidade usa O.S. distintas como denominador, separa reincidências e atribui horas pelo instante da entrada',()=>{
  const r=indicadoresPcp(fluxo,1);
  const q=qualidadePcp(r,ocorrencias);
  assert.equal(q.entradas.length,3);
  assert.equal(q.distintas.length,2);
  assert.equal(q.percentual,40);
  assert.equal(q.reincidencias.length,1);
  assert.equal(q.pendentes.length,1);
  assert.equal(q.tempo,14*hora);
  assert.equal(q.pessoas.length,2);
  assert.equal(q.semRegistro.length,1);
  assert.equal(q.porSetor.find(g=>g.nome==='Montagem').total,2);
  assert.equal(q.porFalha[0].total,3);
  const p=qualidadePcp(r,ocorrencias,{setor:'Montagem',pessoa:'ficha-b'});
  assert.equal(p.tempo,2*hora);
  assert.equal(p.percentual,20);
  assert.equal(p.entradas[0].ordem.id,'os-4');
  const ap=qualidadePcp(r,ocorrencias,{pessoa:null});
  assert.equal(ap.tempo,11*hora);
  assert.equal(ap.reincidencias.length,0);
  const semDados=qualidadePcp(indicadoresPcp(fluxo,1,'inexistente'),ocorrencias);
  assert.equal(semDados.percentual,null);
  assert.equal(semDados.tempo,null);
});
test('ausência de relógio não imputa horas de outra passagem na mesma O.S.',()=>{
  const r=indicadoresPcp(fluxo,1,'Bia');
  const q=qualidadePcp(r,[incidente('os-4',8)]);
  assert.equal(q.entradas.length,1);
  assert.equal(q.horas.length,0);
  assert.equal(q.tempo,null);
});
