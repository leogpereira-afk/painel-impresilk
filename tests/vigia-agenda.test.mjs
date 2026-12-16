import test from 'node:test';
import assert from 'node:assert/strict';
import {agendarCarga} from '../supabase/functions/_shared/agendar-carga.mjs';
const padrao={precisaAtualizar:true,token:'ficticio',reservar:async()=>true};
test('não há chamada externa sem atraso ou sem credencial própria',async()=>{
  const requisitar=()=>{throw Error('não chamar');};
  assert.equal((await agendarCarga({...padrao,precisaAtualizar:false,requisitar})).estado,'recente');
  assert.equal((await agendarCarga({...padrao,token:'',requisitar})).estado,'sem_autorizacao');
});
test('reserva única e disparo exclusivamente da carga normal na main',async()=>{
  const chamadas=[];
  let reservado=false;
  const executar=()=>agendarCarga({...padrao,reservar:async()=>!reservado&&(reservado=true),
    requisitar:async(url,op)=>{chamadas.push({url,op});return op.method==='POST'?new Response(null,{status:204}):Response.json({workflow_runs:[{status:'completed'}]});}});
  const r=await Promise.all([executar(),executar()]);
  assert.deepEqual(r.map(i=>i.estado).sort(),['ja_solicitada','solicitada']);
  const posts=chamadas.filter(x=>x.op.method==='POST');assert.equal(posts.length,1);
  assert.equal(posts[0].url,'https://api.github.com/repos/leogpereira-afk/painel-impresilk/actions/workflows/cache-mubisys.yml/dispatches');
  assert.equal(posts[0].op.redirect,'error');assert.deepEqual(JSON.parse(posts[0].op.body),{ref:'main'});
});
test('não sobrepõe a fila e não interpreta consulta inválida como autorização',async()=>{
  for(const [resposta,estado] of [[{workflow_runs:[{status:'queued'}]},'em_execucao'],[{workflow_runs:[{status:'in_progress'}]},'em_execucao'],[{},'consulta_invalida']]){
    let n=0;
    assert.equal((await agendarCarga({...padrao,requisitar:async()=>{n++;return Response.json(resposta);}})).estado,estado);
    assert.equal(n,1);
  }
});
test('recusa ou timeout ficam separados de atualização efetiva e não vazam detalhes',async()=>{
  for(const status of [401,403,500]){
    const falha=()=>new Response('segredo de teste',{status});
    const negar=await agendarCarga({...padrao,requisitar:falha});
    assert.deepEqual(negar,{estado:'consulta_recusada',http:status});
    const recusar=await agendarCarga({...padrao,requisitar:async(_,o)=>o.method?falha():Response.json({workflow_runs:[]})});
    assert.deepEqual(recusar,{estado:'disparo_recusado',http:status});
  }
  assert.deepEqual(await agendarCarga({...padrao,requisitar:async()=>{throw Error('sensivel');}}),{estado:'nao_confirmada'});
});
