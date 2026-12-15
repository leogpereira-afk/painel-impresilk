import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bytes,contarFila,desempenhoLocal,limitesValidos,medirAparelho,nivel,percentual,porSistema,reunirSituacao,situacaoCopia,tendencia} from '../src/lib/armazenamento.js';
const agora=Date.parse('2026-12-15T11:15:00Z');
const base={dia:'2026-12-15',arquivosBytes:120,bancoBytes:10,historico:[
 {dia:'2026-12-08',arquivos_bytes:100,banco_bytes:0,por_sistema:{pcp:75}},
 {dia:'2026-11-15',arquivos_bytes:140,banco_bytes:null}],
 objetos:[{sistema:'pcp',bytes:90,quantidade:3},{sistema:'rh',bytes:30,quantidade:3}],
 backups:Object.fromEntries(['pcp','rh','painel','pops','dre','brief','vof','compras'].map(id=>[id,{ok:true,em:new Date(agora-5000).toISOString()}]))};
test('ausência, zero, unidade decimal e limites no intervalo correto',()=>{
 assert.equal(bytes(0),'0 B');assert.equal(bytes(null),'Indisponível');assert.equal(bytes(1000000000),'1 GB');
 assert.equal(percentual(0,100),0);assert.equal(percentual(null,100),null);assert.equal(percentual(10,0),null);
 assert.equal(nivel(80),'atencao');assert.equal(nivel(90),'erro');assert.equal(nivel(null),'neutro');
 assert.equal(limitesValidos({atencao:85,critico:85}),false);assert.equal(limitesValidos({atencao:70,critico:85}),true);
});
test('somente a data de referência exata gera comparação e base zero não vira porcentagem',()=>{
 assert.equal(tendencia(base,7,'arquivos').percentual,20);assert.equal(tendencia(base,30,'arquivos').diferenca,-20);
 assert.equal(tendencia(base,7,'arquivos','pcp').diferenca,15);assert.equal(tendencia(base,7,'arquivos','rh'),null);
 assert.equal(tendencia(base,7,'banco').percentual,null);assert.equal(tendencia(base,30,'banco'),null);
 assert.equal(tendencia({...base,dia:'2026-12-16'},7,'arquivos'),null);
});
test('as parcelas não somam índices duas vezes, não misturam apps e respeitam cobertura incompleta',()=>{
 const a=porSistema([{sistema:'painel',bytes:50,indices:20,quantidade:3},{sistema:'painel',bytes:15,quantidade:1},{sistema:'desconhecido',bytes:2,sem_medida:1}]);
 assert.equal(a[0].total,65);assert.equal(a[0].indices,20);assert.equal(a[0].quantidade,4);
 assert.equal(a[1].total,null);assert.equal(a[1].id,'outros');
});
test('fila vazia, ausente, incompleta e malformada são diferentes',()=>{
 for(const x of [null,'{',JSON.stringify({}),'[null]','x'.repeat(1000001)])assert.equal(contarFila(x).quantidade,null);
 assert.equal(contarFila('[]').quantidade,0);
 const f=contarFila(JSON.stringify([{fila:(agora-100)+'-ab',nome:'privado'},{registro:{atualizadoEm:new Date(agora-200).toISOString()},conflito:true}]),agora);
 assert.deepEqual(f,{quantidade:2,conflitos:1,maisAntiga:agora-200});
});
test('falha na estimativa e bloqueio de armazenamento não inventam espaço ou pendências',async()=>{
 const d=await medirAparelho('teste',{navigator:{storage:{estimate(){throw Error('não')}}},get localStorage(){throw Error('não')}});
 assert.equal(d.uso,null);assert.equal(d.cota,null);assert.equal(d.livre,null);
 assert.equal(reunirSituacao(base,d,{},agora).espera,null);
 assert.equal(desempenhoLocal({}).memoria,null);
});
test('o total da origem aparece uma vez, as filas não revelam conteúdo e o perfil da DRE é o atual',async()=>{
 const d=await medirAparelho('a',{navigator:{storage:{estimate:()=>({usage:80,quota:100,usageDetails:{caches:20,indexedDB:40}})}},
 localStorage:{getItem:k=>({'dre_v2_queue:a':'[]','dre_v2_queue:b':'[{"restrito":1}]',app_sync_fila:'[{"cliente":"ficticio"}]'})[k]??null}});
 assert.equal(d.livre,20);assert.equal(d.uso,80);assert.equal(d.cache,20);assert.equal(d.filas.dre.quantidade,0);
 assert.doesNotMatch(JSON.stringify(d),/restrito|ficticio/);assert.equal(reunirSituacao(base,d,{status:'pendente'},agora).espera,2);
});
test('falha, conflito, cópia atrasada, não coberta e em curso aparecem mesmo com uso baixo',()=>{
 const m=structuredClone(base);delete m.backups.vof;
 m.backups.pcp.ok=false;m.backups.rh.emAndamento=true;
 const s=reunirSituacao(m,{}, {status:'erro',conflito:true,pendenteDesde:agora},agora);
 assert.equal(s.falhas.length,2);assert.equal(s.avisos.length,2);
 assert.equal(s.itens[0].conflito,true);assert.equal(s.maisAntiga,agora);
 assert.equal(situacaoCopia({ok:true,em:new Date(agora-37*3600000).toISOString()},agora).tom,'atencao');
 assert.equal(situacaoCopia({ok:true,fora:2},agora).tom,'erro');
});

test('PCP com pouco espaço usa a fila reserva sem somar a antiga, sem ler fotos e sem manter a base aberta',async()=>{
 let fechar=0;
 const base={objectStoreNames:{contains:s=>s==='os'},close:()=>{fechar++},transaction(s,t){
   assert.equal(s,'os');assert.equal(t,'readonly');
   return {objectStore:()=>({get:k=>{
     assert.equal(k,'fila');
     const req={result:[{action:'putPhoto',autorLocal:'privado'},{action:'upsert'}]};
     queueMicrotask(()=>req.onsuccess());
     return req;
   }})};
 }};
 const indexedDB={databases:async()=>[{name:'impresilk_inst'}],open:n=>{
   assert.equal(n,'impresilk_inst');
   const req={result:base};
   queueMicrotask(()=>req.onsuccess());return req;
 }};
 const localStorage={getItem:k=>k==='impresilk_inst_fila'?'[{}]':null};
 const d=await medirAparelho('teste',{indexedDB,localStorage});
 assert.equal(d.filas.pcp.quantidade,2);
 assert.equal(d.filas.pcp.reserva,true);
 assert.doesNotMatch(JSON.stringify(d),/putPhoto|privado/);
 assert.equal(fechar,1);
});
