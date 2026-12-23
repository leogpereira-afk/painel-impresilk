import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {randomUUID} from 'node:crypto';

const js=buildSync({entryPoints:['supabase/functions/painel-pcp-comercial/fila.mjs'],
  platform:'node',bundle:true,format:'esm',write:false}).outputFiles[0].text;
const {acessoAtual,projetar,executarPcp}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const agora='2026-12-22T15:00:00.000Z',hoje=agora.slice(0,10);
const vendedor={id:'v1',nome:'Vendedora A'};
const individual={escopo:{ids:['v1'],nomes:['vendedora a'],vendedores:[vendedor]},geral:false,
  podeAnotar:true,podeMover:false,meuVendedor:vendedor.nome,usuario:'v1',autor:'Vendedora A'};
const gerente={...individual,geral:true,podeMover:true,usuario:'dir',autor:'Direção',escopo:{ids:null,vendedores:[vendedor]}};
const fonte={pcpId:'legado-teste',numero:'500',carimbo:agora,cliente:'Cliente teste',vendedor:'Vendedora A',
  tipo:'interno',statusERP:'PRODUCAO',whatsapp:'3800000000',totalObservacoes:0};
function banco(itens=[{...fonte}]){
  const gravacoes=[];
  const rpc=async(nome,params)=>{
    if(nome==='painel_pcp_comercial_fotos_contar')return {data:{}};
    if(nome==='painel_pcp_comercial_fila')return {data:{ordens:itens,temBase:true,sincronizacao:{ok:true,completa:true,em:agora}}};
    assert.equal(nome,'painel_pcp_comercial_gravar');
    const o=itens.find(l=>(l.chave||l.numero)===params.p_id);
    assert.equal(params.p_pcp_id,o.pcpId);
    assert.deepEqual(params.p_anterior,o.diario??null);
    const d=params.p_registro;
    gravacoes.push(params);
    Object.assign(o,{diario:d,origemId:d.origemId,rev:d.rev,ajuste:d.ajuste,totalObservacoes:d.observacoes?.length||0});
    return {data:d};
  };
  return {itens,gravacoes,rpc,rodar:(b,a=gerente)=>executarPcp({rpc},a,b,agora)};
}
const detalhe={action:'detalhe',id:fonte.numero};

test('prioridade da baixa e do cancelamento, sem depender de pagamento',()=>{
  const etapa=campos=>projetar({...fonte,...campos},gerente,hoje)?.etapa;
  assert.equal(etapa({statusERP:'PENDENTE'}),'aguardando');
  assert.equal(etapa({statusFinanceiro:'Pago',entregueEm:hoje}),'producao');
  assert.equal(etapa({statusERP:'CONCLUIDO'}),'producao');
  assert.equal(etapa({statusERP:'CONCLUIDO',liberadoPCP:true}),'pronto');
  assert.equal(etapa({tipo:'externo',liberadoPCP:true,instalacao:{data:hoje}}),'producao');
  assert.equal(etapa({tipo:'externo',saidaEm:agora}),'instalacao');
  assert.equal(etapa({tipo:'externo',saidaEm:agora,horaRetorno:'12:00'}),'producao');
  assert.equal(etapa({tipo:'externo',saidaEm:'2026-12-21',instalacao:{data:'2026-12-21',duracaoDias:2}}),'instalacao');
  assert.equal(etapa({tipo:'externo',saidaEm:'2026-12-21'}),'producao');
  assert.equal(etapa({retrabalho:true}),'retrabalho');
  assert.equal(etapa({retrabalho:true,dataResolvido:hoje}),'producao');
  assert.equal(etapa({retrabalho:true,finalizadaEm:agora}),'finalizado');
  assert.equal(etapa({cancelamento:{ativo:true,motivo:'teste'}}),undefined);
  assert.equal(etapa({cancelamento:{cancelar:true,motivo:'teste'}}),undefined);
  assert.equal(etapa({cancelamento:{ativo:true,motivo:'  '}}),'producao');
  assert.equal(etapa({canceladaERP:true,statusERP:'CANCELADA'}),'aguardando');
  assert.equal(etapa({finalizadaEm:agora,baixaAutoERP:{em:agora,status:'CANCELADA'}}),undefined);
  assert.equal(etapa({pcpId:null}),undefined);
  assert.equal(etapa({erpSaiuDaCarteiraEm:agora}),'producao');
  assert.equal(etapa({erpComSaldo:true}),'producao');
});

test('conta por registro do PCP e não cruza dados ou observações de números repetidos ou em branco',async()=>{
  const itens=[
    {...fonte,chave:'pcp:a',numeroRepetido:true},
    {...fonte,chave:'pcp:b',pcpId:'filha',numeroRepetido:true,osOriginal:'500',whatsapp:'outro'},
    {...fonte,chave:'pcp:c',pcpId:'local',numero:'',cliente:'',vendedor:'',osOriginal:'500'},
    {...fonte,chave:'pcp:d',pcpId:'erp',numero:'600',erpSaiuDaCarteiraEm:agora},
    {...fonte,chave:'pcp:e',pcpId:'baixa',numero:'700',finalizadaEm:agora},
    {...fonte,numero:'800',pcpId:null},
  ];
  const b=banco(itens);
  const r=await b.rodar({action:'listar'});
  assert.deepEqual(r.ordens.map(o=>o.id),['pcp:a','pcp:b','pcp:c','pcp:d','pcp:e']);
  assert.equal(r.ordens[2].numero,'Sem número');
  assert.equal(r.ordens[1].etapa,'retrabalho');
  assert.equal(r.ordens.filter(o=>o.etapa!=='finalizado').length,4);
  assert.equal(r.ordens[0].telefone,fonte.whatsapp);
  assert.equal(r.ordens[1].telefone,'outro');
  await assert.rejects(b.rodar(detalhe),{status:404});
  const nota={action:'observar',chave:randomUUID(),texto:'Contato da segunda ordem',id:'pcp:b'};
  await b.rodar(nota);
  assert.equal(b.gravacoes[0].p_id,'pcp:b');
  assert.equal((await b.rodar({...detalhe,id:'pcp:a'})).observacoes.length,0);
  assert.equal((await b.rodar({...detalhe,id:'pcp:b'})).observacoes[0].texto,nota.texto);
  await assert.rejects(b.rodar({...detalhe,id:'pcp:c'},individual),{status:404});
});

test('Mubisys controla as abertas, até na baixa manual local ou antes do vínculo com o PCP',async()=>{
  const ativa={...fonte,abertaMubisys:true,baixaLocalEm:'2026-09-10T12:00:00Z'};
  const nova={...ativa,baixaLocalEm:null,pcpId:null,chave:'mubi:599',numero:'599',statusERP:'PENDENTE'};
  const b=banco([ativa,nova,{...fonte,numero:'551',abertaMubisys:false},
    {...fonte,numero:'600',abertaMubisys:false,finalizadaEm:agora},
    {...fonte,numero:'700',abertaMubisys:false,finalizadaEm:'2026-10-01T08:00:00Z'}]);
  const {ordens}=await b.rodar({action:'listar'});
  assert.deepEqual(ordens.map(o=>[o.numero,o.etapa]),[['500','producao'],['599','aguardando'],['600','finalizado']]);
  assert.match(ordens[0].pendencia,/baixa.*PCP.*Mubisys/i);
  assert.equal(ordens[0].concluidaEm,null);
  assert.equal(ordens[1].podeMover,false);
  assert.equal(ordens[1].podeAnotar,false);
  assert.equal((await b.rodar({action:'detalhe',id:nova.chave})).ordem.numero,'599');
  await assert.rejects(b.rodar({action:'detalhe',id:'551'}),{status:404});
  assert.equal(b.gravacoes.length,0);
});

test('listagem, detalhe e ações revalidam a carteira sem expor o diário ou campos internos',async()=>{
  const b=banco([{...fonte,fotos:['privado'],diario:{observacoes:[{texto:'interno'}]},valor:912},
    {...fonte,numero:'501',vendedor:'Outro'}, {...fonte,numero:'502',vendedorERP:'Outro'},
    {...fonte,numero:'503',ambigua:true}]);
  const d=await b.rodar({action:'listar',geral:true,vendedor:'Outro'},individual);
  assert.deepEqual(d.ordens.map(o=>o.numero),['500']);
  assert.doesNotMatch(JSON.stringify(d),/privado|interno|912|diario|whatsapp|pcpId/);
  for(const id of ['501','502','503','999'])for(const action of ['detalhe','observar','mover'])
    await assert.rejects(b.rodar({action,id},individual),{status:404});
  await assert.rejects(b.rodar({...detalhe,action:'mover',podeMover:true},individual),{status:403});
  assert.equal((await b.rodar({...detalhe,id:'503'})).ordem.telefone,'');
  assert.equal(b.gravacoes.length,0);
});

test('observação idempotente, histórico de etapa, atualização operacional, baixa e reabertura',async()=>{
  const b=banco();
  const nota={...detalhe,action:'observar',chave:randomUUID(),autor:'Forjado',em:'2020-01-01',texto:' Avisar ao terminar. '};
  const inicial=await b.rodar(detalhe);
  await b.rodar(nota,individual);
  const d=await b.rodar(nota,individual);
  assert.deepEqual(d.observacoes,[{autor:'Vendedora A',em:agora,texto:'Avisar ao terminar.'}]);
  assert.equal(b.gravacoes.length,1);
  await assert.rejects(b.rodar({...nota,texto:'teste'},individual),{status:409});
  const mov={...detalhe,action:'mover',etapa:'pronto',versao:d.ordem.versao,chave:randomUUID()};
  await assert.rejects(b.rodar({...mov,versao:inicial.ordem.versao}),{status:409});
  await assert.rejects(b.rodar({...mov,etapa:'finalizado'}),{status:400});
  const mudou=await b.rodar(mov);
  assert.equal(mudou.ordem.etapa,'pronto');
  assert.deepEqual(mudou.movimentacoes,[{autor:'Direção',em:agora,de:'producao',para:'pronto'}]);
  await b.rodar(mov);
  assert.equal(b.gravacoes.length,2);
  const [o]=b.itens;
  o.erpComSaldo=true;
  assert.match((await b.rodar(detalhe)).ordem.pendencia,/conferir a entrega/);
  o.finalizadaEm=agora;
  const fim=await b.rodar(detalhe);
  assert.equal(fim.ordem.etapa,'finalizado');
  assert.equal(fim.ordem.podeMover,false);
  assert.deepEqual(fim.observacoes,d.observacoes);
  o.finalizadaEm='';o.reabertaEm=agora;
  const volta=await b.rodar(detalhe);
  assert.equal(volta.ordem.etapa,'pronto');
  assert.deepEqual(volta.observacoes,d.observacoes);
  o.tipo='externo';o.saidaEm=agora;
  assert.equal((await b.rodar(detalhe)).ordem.etapa,'instalacao');
});

test('a baixa sai da tela ao completar 72 h até em abas antigas, sem apagar histórico ou cortar abertas',async()=>{
  const b=banco([{...fonte,criadoEm:'2020-02-02'},
    {...fonte,numero:'300',finalizadaEm:'2026-12-19T12:00:00-03:00'},
    {...fonte,numero:'400',finalizadaEm:'2026-12-19T15:00:00.001Z'},
    {...fonte,numero:'600',finalizadaEm:'2026-12-21T15:03:00Z'},
    {...fonte,numero:'700',finalizadaEm:'2026-10-01T08:00:00Z'}]);
  for(const periodo of [undefined,0,1,7,30]){
    const {ordens}=await b.rodar({action:'listar',periodo});
    assert.deepEqual(ordens.map(o=>o.numero),['500','400','600']);
  }
  assert.equal((await b.rodar({...detalhe,id:'300'})).ordem.etapa,'finalizado');
  assert.equal(b.gravacoes.length,0);
  for(const data of [null,{ordens:[]},{temBase:false,ordens:[]}]){
    await assert.rejects(executarPcp({rpc:async()=>({data})},gerente,{action:'listar'}),{status:503});
  }
});

test('não salva texto vazio, etapa fabricada ou ordem sem vínculo e informa conflito de versão',async()=>{
  const b=banco();
  for(const texto of ['   ','x'.repeat(1001),{},'\u0000']){
    await assert.rejects(b.rodar({...detalhe,action:'observar',chave:randomUUID(),texto}),{status:400});
  }
  const nota={...detalhe,action:'observar',chave:randomUUID(),texto:'Mensagem'};
  await assert.rejects(executarPcp({rpc:(n,p)=>n.endsWith('_gravar')?{error:{code:'40001'}}:b.rpc(n,p)},gerente,nota,agora),{status:409});
  b.itens[0].pcpId=null;
  await assert.rejects(b.rodar(nota),{status:404});
  assert.equal(b.gravacoes.length,0);
});

test('cada conta move em sua carteira e a visão ampliada não concede gestão nem amplia o Comercial',async()=>{
  const fonte={
    acesso_conta:{id:10,ativo:true,nome:'Equipe'},
    acesso_papel:[{sistema:'painel',ativo:true},{sistema:'pcp',ativo:true,papel:'montagem'}],
    painel_contas:{permissoes:['orcamentos'],vendedor_id:'v1'},
    painel_cache:{valor:{completo:true,vendedores:[vendedor]}},
    painel_registros:{registro:{}},equipe_contas:{ativo:true,papel:'pcp'},
  };
  const sb={from:t=>({select(){return this},eq(){return this},in(){return {data:fonte[t]}},maybeSingle(){return {data:fonte[t]}}})};
  const s={sub:'teste',perms:['orcamentos']};
  const comum=await acessoAtual(sb,s);
  assert.equal(comum.podeMover,true);
  assert.equal(comum.geral,false);
  assert.equal(comum.gestao,false);
  fonte.painel_pcp_comercial_visao={conta_id:10};
  const ampliado=await acessoAtual(sb,s);
  assert.equal(ampliado.geral,true);
  assert.equal(ampliado.podeMover,true);
  assert.equal(ampliado.gestao,false);
  assert.equal(ampliado.meuVendedor,vendedor.nome);
  for(const action of ['metricas','pessoas','retrabalhos','atribuir']){
    await assert.rejects(executarPcp(sb,ampliado,{action,gestao:true},agora),{status:403});
  }
  delete fonte.painel_pcp_comercial_visao;
  fonte.acesso_papel[1].papel='pcp';
  const autorizado=await acessoAtual(sb,s);
  assert.equal(autorizado.geral,false);
  assert.equal(autorizado.podeMover,true);
  fonte.painel_contas.permissoes=[];
  await assert.rejects(acessoAtual(sb,s),{status:403});
  fonte.painel_contas.permissoes=['*'];
  fonte.acesso_papel[1].ativo=false;
  const supervisor=await acessoAtual(sb,{...s,perms:['*']});
  assert.equal(supervisor.geral,true);
  assert.equal(supervisor.podeMover,true);
  assert.equal(supervisor.gestao,true);
  fonte.painel_contas.permissoes=['orcamentos'];fonte.painel_contas.vendedor_id='';
  fonte.acesso_papel[0].vendedor_id='v1'; // vínculo antigo não supre o cadastro comercial
  await assert.rejects(acessoAtual(sb,s),{status:403});
  fonte.acesso_conta.ativo=false;
  await assert.rejects(acessoAtual(sb,{...s,master:true}),{status:403});
});

test('vendedor move só as suas O.S., Designer acompanha aprovação sem reiniciar a etapa e Desfazer a restaura',async()=>{
  const a={...individual,podeMover:true,gestao:false};
  const b=banco([{...fonte,statusERP:'PENDENTE'},{...fonte,numero:'999',vendedor:'Outra'}]);
  const ler=async()=> (await b.rodar(detalhe,a)).ordem;
  async function enviar(action,campos){
    const corpo={action,id:'500',chave:randomUUID(),versao:(await ler()).versao,...campos};
    await b.rodar(corpo,a);
    return corpo;
  }
  for(const action of ['mover','aprovacao','anexar','foto','fotos']){
    await assert.rejects(b.rodar({action,id:'999',geral:true},a),{status:404});
  }
  await assert.rejects(enviar('aprovacao',{aguardaAprovacao:true}),{status:409});
  const entrada=await enviar('mover',{etapa:'designer'});
  const ordem=await ler();
  assert.equal(ordem.etapa,'designer');
  const alterar=await enviar('aprovacao',{aguardaAprovacao:true});
  await b.rodar(alterar,a);
  assert.equal(b.gravacoes.length,2);
  assert.equal((await ler()).aguardaAprovacao,true);
  assert.equal(b.itens[0].diario.movimentacoes.length,1);
  assert.equal(b.itens[0].diario.movimentacoes[0].chave,entrada.chave);
  await assert.rejects(b.rodar({...alterar,chave:randomUUID(),aguardaAprovacao:false},a),{status:409});
  const saida=await enviar('mover',{etapa:'producao'});
  assert.ok(!(await ler()).aguardaAprovacao);
  await enviar('mover',{etapa:'designer',desfazerDe:saida.chave});
  assert.equal((await ler()).aguardaAprovacao,true);
  await enviar('aprovacao',{aguardaAprovacao:false});
  assert.equal((await ler()).aguardaAprovacao,false);
  const dados={etapa:'retrabalho',setor:'Montagem',motivo:'Conferir encaixe'};
  await assert.rejects(enviar('mover',{...dados,responsavelId:'forjado'}),{status:403});
  await enviar('mover',{...dados,responsavelId:null});
  assert.doesNotMatch(JSON.stringify(await b.rodar(detalhe,a)),/Conferir encaixe|responsavel|atribuicoes/);
  assert.equal((await b.rodar(detalhe,gerente)).ordem.motivo,dados.motivo);
});
