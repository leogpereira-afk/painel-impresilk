import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';

const codigo=buildSync({entryPoints:['supabase/functions/painel-pcp-comercial/fila.mjs'],
  platform:'node',format:'esm',bundle:true,write:false}).outputFiles[0].text;
const {executarPcp}=await import('data:text/javascript;base64,'+Buffer.from(codigo).toString('base64'));
const gestao={geral:true,podeMover:true,podeAnotar:true,escopo:{ids:null,vendedores:[]}};
const pedido={action:'metricas'};
const hora=h=>'2026-12-23T'+String(h).padStart(2,'0')+':00:00Z';
const mover=(h,de,para,chave=String(h))=>({em:hora(h),de,para,chave});
const amostra=(h,estado)=>({em:hora(h),estado});
const ordem={chave:'pcp:x',pcpId:'x',numero:'15',cliente:'Teste',whatsapp:'privado',abertaMubisys:true,statusERP:'PRODUCAO',
  movimentos:[],amostras:[]};
async function medir(extras={},b=pedido,a=gestao){
  const sb={rpc:async(nome,p)=>{
    assert.equal(nome,'painel_pcp_comercial_metricas');
    assert.equal(p.p_id,b.id??null);
    assert.equal(p.p_desde,b.id?null:'2026-09-24');
    return {data:{temBase:true,ordens:[{...ordem,...extras}]}};
  }};
  const r=await executarPcp(sb,a,b,hora(20));
  assert.doesNotMatch(JSON.stringify(r),/privado|carimbo|autor|motivo|movimentoId|versao|observacoes|desfazerDe/i);
  assert.equal(r.consultadoEm,hora(20));
  return r.ordens[0].passagens;
}
const tracos=lista=>lista.map(p=>[p.etapa,new Date(p.inicio).getUTCHours(),p.fim&&new Date(p.fim).getUTCHours(),p.parcial,p.estimada]);

test('métricas restritas à gestão. A leitura de uma O.S. não usa o corte de finalizadas',async()=>{
  await assert.rejects(executarPcp({}, {...gestao,geral:false}, {...pedido,geral:true},hora(20)),{status:403});
  assert.deepEqual(await medir({carimbo:hora(10),erpCarteira:{em:hora(9),aberta:true}},{...pedido,id:'pcp:x'}),[]);
});
test('a contagem por etapa inclui as ordens de consulta sem atribuir horários de um vínculo incerto',async()=>{
  const movimentos=[mover(10,'aguardando','producao')];
  assert.deepEqual(await medir({chave:'mubi:15',pcpId:null,movimentos}),[]);
  assert.deepEqual(await medir({origemId:'outra',movimentos}),[]);
  assert.deepEqual(tracos(await medir({movimentos},pedido,{...gestao,podeAnotar:false})),
    [['producao',10,null,false,false]]);
});
test('uma baixa de instalação anterior não apaga trabalho posterior confirmado no Comercial',async()=>{
  const movimentos=[mover(14,'retrabalho','producao'),mover(12,'producao','retrabalho')];
  const amostras=[amostra(10,{statusERP:'PRODUCAO'}),amostra(16,null)];
  assert.deepEqual(tracos(await medir({movimentos,amostras,abertaMubisys:false,finalizadaEm:hora(6)})),[
    ['producao',10,12,true,true],['retrabalho',12,14,false,false],['producao',14,16,false,true]]);
  assert.deepEqual(tracos(await medir({movimentos,amostras,abertaMubisys:false,finalizadaEm:hora(15)})).at(-1),
    ['producao',14,15,false,false]);
});
test('regularizar uma saída antiga não bloqueia o relógio de uma instalação nova',async()=>{
  const saidaEm=hora(11),horaSaida='08:00';
  const regularizacaoSaida={situacao:'regularizada',saidaReferencia:{em:hora(9),hora:'06:00'}};
  assert.deepEqual(tracos(await medir({saidaEm,horaSaida,regularizacaoSaida})),[['instalacao',11,null,false,false]]);
  regularizacaoSaida.saidaReferencia={em:saidaEm,hora:horaSaida};
  assert.deepEqual(await medir({saidaEm,horaSaida,regularizacaoSaida,retornoEm:hora(13)}),[]);
});
test('um retorno para produção abre nova passagem e a baixa fecha a última sem somar as 72h',async()=>{
  const movimentos=[mover(15,'retrabalho','producao'),mover(13,'producao','retrabalho'),mover(10,'aguardando','producao')];
  assert.deepEqual(tracos(await medir({movimentos,abertaMubisys:false,finalizadaEm:hora(18)})),[
    ['producao',10,13,false,false],['retrabalho',13,15,false,false],['producao',15,18,false,false]]);
  assert.deepEqual(tracos(await medir({movimentos,baixaLocalEm:hora(18)})).at(-1),['producao',15,null,false,false]);
});
test('desfazer restaura o contador de origem mesmo se houve sincronização no meio',async()=>{
  const movimentos=[{...mover(15,'retrabalho','producao'),desfazerDe:'13'},mover(13,'producao','retrabalho'),mover(10,'aguardando','producao')];
  const amostras=[amostra(14,{movimentoId:'13',retrabalho:true})];
  assert.deepEqual(tracos(await medir({movimentos,amostras})),[['producao',10,null,false,false]]);
});
test('primeira leitura marca mínimo. Sincronização igual não reinicia e a transição automática é sinalizada',async()=>{
  const amostras=[amostra(8,{statusERP:'PENDENTE'}),amostra(9,{statusERP:'PENDENTE'}),amostra(12,{statusERP:'PRODUCAO'})];
  assert.deepEqual(tracos(await medir({amostras})),[['aguardando',8,12,true,true],['producao',12,null,false,true]]);
});
test('a instalação usa saída e retorno confirmados inclusive entre sincronizações',async()=>{
  const movimentos=[mover(10,'aguardando','producao')];
  const saidaEm=hora(11),retornoEm=hora(13);
  assert.deepEqual(tracos(await medir({movimentos,saidaEm,retornoEm})),[
    ['producao',10,11,false,false],['instalacao',11,13,false,false]]);
  assert.deepEqual(tracos(await medir({saidaEm})),[['instalacao',11,null,false,false]]);
});
test('lacuna, hora ausente, mudança de origem ou reabertura não prolongam um contador anterior',async()=>{
  const movimentos=[mover(10,'aguardando','producao')];
  assert.deepEqual(await medir({movimentos,reabertaEm:hora(15)}),[]);
  assert.deepEqual(await medir({movimentos,statusERP:'PENDENTE'}),[]);
  assert.deepEqual(await medir({movimentos:[mover(22,'aguardando','producao'),{em:'2026-12-23',para:'producao'}]}),[]);
  const amostras=[amostra(11,null),amostra(17,{statusERP:'PRODUCAO'})];
  assert.deepEqual(tracos(await medir({movimentos,amostras})),[['producao',10,11,false,true],['producao',17,null,true,true]]);
});

const lib=buildSync({entryPoints:['src/lib/pcp-tempos.js'],platform:'node',format:'esm',bundle:true,write:false}).outputFiles[0].text;
const {resumoTempos,temposOrdem,duracaoPcp}=await import('data:text/javascript;base64,'+Buffer.from(lib).toString('base64'));
test('card acumula reentradas por O.S., separa tempos em curso e exclui parciais da média',()=>{
  const passagens=[
    {etapa:'producao',inicio:hora(8),fim:hora(10),parcial:true},
    {etapa:'producao',inicio:hora(11),fim:hora(12),estimada:true},
    {etapa:'retrabalho',inicio:hora(12),fim:hora(13)},
    {etapa:'producao',inicio:hora(13),fim:hora(16)},
    {etapa:'producao',inicio:hora(18),fim:null},
  ];
  const o={etapa:'producao',passagens};
  const [p,r]=temposOrdem(o,Date.parse(hora(20)));
  assert.equal(p.tempo,'Pelo menos 8 h');
  assert.equal(p.visitas.length,4);
  assert.equal(r.tempo,'1 h');
  const {etapas}=resumoTempos({ordens:[o,{etapa:'producao',passagens:[]}],consultadoEm:hora(20)});
  const producao=etapas.find(g=>g.etapa==='producao');
  assert.equal(producao.media,7200000);
  assert.equal(producao.abertas.length,2);
  assert.equal(producao.parciais,1);
  assert.equal(producao.estimadas,1);
  assert.equal(producao.concluidas.length,2);
  assert.equal(duracaoPcp(27*3600000+5*60000),'27 h 05 min');
  assert.equal(duracaoPcp(null),'—');
});
test('o filtro de hoje usa o fechamento em Brasília e nunca o relógio do navegador',()=>{
  const o={etapa:'pronto',passagens:[
    {etapa:'producao',inicio:'2026-12-22T22:00:00Z',fim:'2026-12-23T02:59:59Z'},
    {etapa:'instalacao',inicio:'2026-12-23T02:59:59Z',fim:'2026-12-23T03:00:00Z'},
  ]};
  const {etapas}=resumoTempos({ordens:[o],consultadoEm:hora(20)},1);
  assert.equal(etapas.find(g=>g.etapa==='producao').media,null);
  assert.equal(etapas.find(g=>g.etapa==='instalacao').media,1000);
  assert.equal(etapas.find(g=>g.etapa==='pronto').abertas.length,1);
});
