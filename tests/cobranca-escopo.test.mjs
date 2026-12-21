import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recortarCobrancas } from '../supabase/functions/_shared/cobranca-escopo.mjs';
import { relatorioCobrancas } from '../src/lib/calc/relatorioCobrancas.js';

const hoje = '2026-08-18';
const eu = { vendedor:'Ágata Teste', vendedorId:'A' };
const outro = { vendedor:'Outra Pessoa', vendedorErpId:'B', cliente:'Empresa reservada' };
const os = (numero,extra) => ({ id:'o'+numero, numero, tipo:'Normal', vendedor:'Agata  Teste', cliente:'Empresa Exemplo',
  data:'2026-08-01', valor:100, sinalPago:0, itens:[{produto:'Placa',valorTotal:100}], ...extra });
const titulo = (id,os,extra) => ({ id, os, cliente:'Empresa Exemplo', valor:100, pago:0, situacao:'aberto',
  vencimento:'2026-08-04', ...extra });
const baixa = (id,os) => ({ id, os, em:'2026-08-15', vencimento:'2026-08-02', valor:100 });
function montar(ordens,recebiveis=[],extra={}) {
  return { ...eu,ordens,recebiveis,resposta:{
    consultadas:ordens.map(o=>o.numero), abertos:recebiveis.map(({id,os,valor,pago,vencimento})=>({id,os,valor,pago,vencimento})),
    pagosPorOS:{}, permutaDaOS:{}, temPagos:true, incertos:45,
    desdeDados:'2025-01-01', atualizadoEm:hoje, ordensEm:hoje, pagosEm:hoje,
    cobranca:{entregasPorId:{}}, ...extra,
  }};
}

test('carteira individual desde a resposta do servidor, inclusive dados auxiliares', () => {
  const entrada = montar(
    [os('1'),os('2',outro),os('3'),os('4'),os('5')],
    [titulo('t1','1'),titulo('t2','2',outro)],
    {
      pagosPorOS:{2:[800,0,0],3:[100,0,0]}, permutaDaOS:{o2:'reservada',o4:'Troca reservada'},
      dsoHist:['reservada'],interno:'reservada',
      cobranca:{
        entregasPorId:{o1:{numero:'1',statusOS:'Entregue',contato:'reservada'},o2:{numero:'2',statusOS:'reservada'},
          o3:{numero:'2',statusOS:'reservada'}},
        recuperacoes:[baixa('p2','2'),baixa('p3','3'),baixa('p4','2,3'),baixa('p5','55')],
        historicoPrivado:'reservada',
      },
    });
  const antes=JSON.stringify(entrada);
  const dados=recortarCobrancas(entrada);
  assert.equal(JSON.stringify(entrada),antes);
  assert.doesNotMatch(JSON.stringify(dados),/reservada|Outra Pessoa|t2|p2|p4|p5/);
  assert.deepEqual(dados.ordens.map(o=>o.numero),['1','3','4','5']);
  assert.deepEqual(dados.ordens[0].itens,entrada.ordens[0].itens);
  assert.deepEqual(dados.recebiveis.map(t=>t.id),['t1']);
  assert.deepEqual(dados.resposta.abertos.map(t=>t.id),['t1']);
  assert.deepEqual(dados.resposta.pagosPorOS,{3:[100,0,0]});
  assert.deepEqual(dados.resposta.permutaDaOS,{o4:'Permuta'});
  assert.deepEqual(dados.resposta.consultadas,['1','3','4','5']);
  assert.equal(dados.resposta.incertos,0);
  assert.deepEqual(Object.keys(dados.resposta.cobranca.entregasPorId),['o1']);
  assert.deepEqual(dados.resposta.cobranca.recuperacoes,[baixa('p3','3')]);
  const r=relatorioCobrancas({...dados,hoje});
  assert.equal(r.vencidos.centavos,10000);
  assert.equal(r.os.centavos,10000);
  assert.equal(r.os.grupos[0].linhas[0].numero,'5');
});

test('vínculo do ERP precisa ser inequívoco, inclusive quando existe ID explícito', () => {
  const ordens = [os('1',{responsavelId:'A'}), os('2',{vendedorErpId:'B'}), os('3',{responsavelId:'B'}),
    os('4',{vendedor:'Agata'}),os('5',{vendedor:''}),os('6',{vendedor:'Sem vendedor'}),os('7',{vendedor:'Ágata Teste Jr.'}),
    os('8',{tipo:'Retrabalho'}),os('9',{cancelada:true}),os('10',{vendedorErpId:'A',responsavelId:'B'}),os('11')];
  const recebiveis=ordens.map(o=>titulo('t'+o.numero,o.numero));
  const r=recortarCobrancas({ ...eu,ordens,recebiveis });
  assert.deepEqual(r.recebiveis.map(t=>t.id),['t1','t11']);
  assert.deepEqual(recortarCobrancas({ vendedor:eu.vendedor,ordens }).ordens.map(o=>o.numero),['11']);
  for (const vendedor of [null,undefined,[],{},'','   ','Sem vendedor','Todos os vendedores','Vários vendedores']) {
    const vazio=recortarCobrancas({ ...montar(ordens,recebiveis),vendedor });
    assert.deepEqual(vazio.ordens,[]);
    assert.deepEqual(vazio.recebiveis,[]);
    assert.deepEqual(vazio.resposta.consultadas,[]);
  }
});

test('número misto, id duplicado, cliente conflitante ou cancelamento não liberam a cobrança', () => {
  const ordens=[os('1'),os('1',{...outro,id:'b'}),os('2'),os('3',{...outro,id:'o2'}),os('4',{cnpj:'111'}),os('5'),
    os('6',{clienteId:'c1'}),os('6',{clienteId:'c2',id:'x'})];
  const r=recortarCobrancas(montar(ordens,[titulo('a','1'),titulo('b','2'),titulo('c','4',{cnpj:'222'}),titulo('d','5'),
    titulo('e','6')], {cobranca:{entregasPorId:{o5:{numero:'5',statusOS:'Cancelada'}}}}));
  assert.deepEqual(r.ordens.map(o=>o.numero),['4']);
  assert.deepEqual(r.recebiveis,[]);
  assert.deepEqual(r.resposta.consultadas,[]);
  assert.equal(relatorioCobrancas({...r,hoje}).os.centavos,0);
});

test('só mostra título coletivo com todas as O.S. próprias e rateio confirmado', () => {
  const ordens=[os('1001'),os('1002'),os('1003',outro)];
  const t=titulo('t','OS 1001 e OS 1002',{valor:200});
  const abertos=['1001','1002'].map(os=>({ id:'t',os,valor:100,pago:0,compartilhado:true }));
  const r=recortarCobrancas(montar(ordens,[t],{abertos}));
  assert.equal(r.recebiveis[0].os,'1001,1002');
  assert.equal(relatorioCobrancas({...r,hoje}).vencidos.centavos,20000);
  for (const [referencia,partes] of [
    ['1001-1003',[abertos[0],{...abertos[1],os:'1003'}]],
    ['1001-9999',[abertos[0]]],
    ['1001-1002',[abertos[0]]],
    ['1001-1002',[abertos[0],{...abertos[1],incerto:true}]],
    ['Referente às OS 1001 1002',[]],
  ]) {
    const entrada=montar(ordens,[{...t,os:referencia}],{abertos:partes});
    const s=recortarCobrancas(entrada);
    assert.deepEqual(s.recebiveis,[]);
    assert.deepEqual(s.resposta.abertos,[]);
    assert.ok(!s.resposta.consultadas.includes('1001'));
    assert.equal(relatorioCobrancas({...s,hoje}).os.centavos,referencia.includes('1002')?0:10000);
  }
});

test('sem enriquecimento, também exclui referências incompletas, incertas, revisões e duplicatas', () => {
  const ordens=[os('1001'),os('1002',outro)];
  const recebiveis=[titulo('t1','1001,1002'),titulo('t2','OS 1001 1002'),titulo('t3','1001-7777'),
    titulo('t4','1001',{situacao:'revisar'}),titulo('t5','1001'),titulo('t5','1002'),titulo('t6',''),
    titulo('t7','NF 1001'),titulo('t8','OS 1001 cliente@exemplo.test')];
  const r=recortarCobrancas({...eu,ordens,recebiveis});
  assert.deepEqual(r.recebiveis.map(t=>t.id),['t8']);
  assert.equal(r.recebiveis[0].os,'1001');
  assert.equal(r.resposta,null);
});

test('pagamentos estornados, mistos ou incertos não vão para o navegador nem viram saldo a faturar', () => {
  const ordens=[os('1'),os('2',outro),os('3'),os('4'),os('5')];
  const entrada=montar(ordens,[titulo('reaberto','4')],{pagosPorOS:{1:[50,1,0],2:[50,1,0],3:[99,0,1],5:[100,0,0]}});
  entrada.recebidos={
    misto:{os:'1,2',pago:100},proprio:{os:'5',pago:100},reaberto:{os:'4',pago:10},rever:{os:'3',pago:99,incerto:true}
  };
  entrada.pagos=[{id:'misto',os:'1',pago:50,compartilhado:true},{id:'misto',os:'2',pago:50,compartilhado:true},
    {id:'rever',os:'3',pago:99,incerto:true},{id:'proprio',os:'5',pago:100},{id:'reaberto',os:'4',pago:10}];
  entrada.resposta.cobranca.recuperacoes=[baixa('misto','1'),baixa('rever','3')];
  const r=recortarCobrancas(entrada);
  assert.deepEqual(r.pagos,[{id:'proprio',os:'5',pago:100}]);
  assert.deepEqual(r.recebidos,{proprio:{os:'5',pago:100}});
  assert.deepEqual(r.resposta.consultadas,['4','5']);
  assert.deepEqual(r.resposta.pagosPorOS,{5:[100,0,0]});
  assert.deepEqual(r.resposta.cobranca.recuperacoes,[]);
  assert.equal(relatorioCobrancas({...r,hoje}).os.centavos,0);
  assert.equal(relatorioCobrancas({...r,hoje}).vencidos.centavos,10000);
});

test('osFinanceiro não expõe parcelas de outra carteira nem permite consulta indireta por ID', () => {
  const ordens=[os('1'),os('2',outro),os('3'),os('4')];
  const pagos=[{id:'ab',os:'1',pago:50,compartilhado:true},{id:'ab',os:'2',pago:50,compartilhado:true},
    {id:'aa',os:'3',pago:100,compartilhado:true},{id:'aa',os:'4',pago:100,compartilhado:true}];
  const r=recortarCobrancas(montar(ordens,[],{pagos,permutaDaOS:{o2:'reservada'}}));
  assert.deepEqual(r.resposta.pagos,pagos.slice(2));
  assert.deepEqual(r.resposta.consultadas,['3','4']);
  assert.deepEqual(r.resposta.permutaDaOS,{});
  const semProva=recortarCobrancas(montar(ordens,[],{pagos:[pagos[0]],consultadas:['1']}));
  assert.deepEqual(semProva.resposta.pagos,[]);
  assert.deepEqual(semProva.resposta.consultadas,[]);
});

test('separadores misturados não escondem outra O.S. do título nem do histórico', () => {
  const ordens=[os('1001'),os('1002'),os('1003',outro)];
  for (const descricao of ['OS 1001, 1002 1003','O.S. 1001/1002 1003','OS 1001 1002 e OS 1003']) {
    const dados=recortarCobrancas({...eu,ordens,recebiveis:[titulo('t',descricao)],
      recebidos:{p:{os:descricao,pago:100}}});
    assert.deepEqual(dados.recebiveis,[]);
    assert.deepEqual(dados.recebidos,{});
  }
});

test('consulta parcial não traz números fora do pedido nem marca O.S. não consultada como não faturada', () => {
  const dados=recortarCobrancas(montar([os('1'),os('2')],[titulo('t','2')],{abertos:[],consultadas:['1'],pagos:[]}));
  assert.deepEqual(dados.resposta.semRateio,[]);
  assert.deepEqual(dados.resposta.consultadas,['1']);
  assert.equal(relatorioCobrancas({...dados,hoje}).os.centavos,10000);
});

test('a carteira conferida coincide em centavos com a seleção do gestor nas quatro seções', () => {
  const ordens=Array.from({length:10},(_,i)=>os(String(i+1),i%2?outro:{}));
  const recebiveis=ordens.slice(0,6).map((o,i)=>titulo('t'+o.numero,o.numero,
    {cliente:o.cliente,vencimento:['2026-08-12',hoje,'2026-08-21'][Math.floor(i/2)]}));
  const geral=montar(ordens,recebiveis,{pagosPorOS:{9:[15.67,0,0],10:[28.18,0,0]}});
  const resumo=relatorioCobrancas({...geral,hoje});
  const individual=relatorioCobrancas({...recortarCobrancas(geral),hoje});
  for (const k of ['vencidos','hojeTitulos','proximos','os','parciais','internas','pagas','faixas']) {
    assert.deepEqual(individual[k],resumo[k],k);
  }
  assert.deepEqual(individual.vendedores,['Agata Teste']);
});

test('parciais do mesmo cliente e vendedor não escondem a ordem principal nem dobram o saldo',()=>{
  const principal=os('900',{clienteId:'1'});
  const parcela=os('900',{clienteId:'1',id:'p1',tipo:'Parcial',valor:25});
  const carteira=recortarCobrancas(montar([principal,parcela]));
  assert.deepEqual(carteira.ordens.map(o=>o.id),[principal.id]);
  assert.equal(relatorioCobrancas({...carteira,hoje}).os.centavos,10000);
  for (const extra of [outro,{clienteId:'2'},{tipo:'Retrabalho'}]){
    assert.deepEqual(recortarCobrancas(montar([principal,{...parcela,...extra}])).ordens,[]);
  }
  assert.deepEqual(recortarCobrancas(montar([parcela])).ordens,[]);
});
