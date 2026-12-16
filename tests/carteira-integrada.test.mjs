import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG_PADRAO} from '../src/config/defaults.js';
import {conciliarCobranca} from '../src/lib/calc/dinheiroParado.js';
import {filtrarCobranca, PESOS_SILK} from '../src/lib/calc/cobrancaSilk.js';
import {montarVisao, FILTROS_INICIAIS} from '../src/lib/calc/resumoCarteira.js';
import {analisarCarteira} from '../src/lib/calc/analiseCarteira.js';

const hoje='2026-06-25', em='2026-06-25T15:00:00.000Z', corte='2025-01-01';
const os=(n,vendedor,valor,cliente,sinalPago=0)=>({
 id:'ordem'+n,numero:String(n),cliente,valor,valorConfirmado:true,vendedor,sinalPago,
 tipo:'Normal',data:'2026-06-03',dataAprovacao:'2026-06-04',desconto:0,valorBruto:valor,
});
const ordens=[os(32001,'Azul',300.15,'Oficina Demo',50),os(32002,'Verde',401.02,'Ateliê Demo'),os(32003,'Azul',240.29,'Vitrine Demo'),os(32004,'Verde',87.55,'Exposição Demo')];
const titulo=(id,n,valor,pago=0,vencimento='2026-06-18')=>({
 id:String(id),cliente:ordens[n].cliente,nf:'000'+id,os:ordens[n].numero,valor,pago,valorTitulo:valor+pago,emissao:'2026-06-04',vencimento,situacao:'aberto',
});
const recebiveis=[titulo(77,0,150.15,50),titulo(78,0,100,0,'2026-07-02'),titulo(79,2,120.20)];
const resposta={
 atualizadoEm:em,ordensEm:em,pagosEm:em,temPagos:true,desdeDados:corte,consultadas:ordens.map(o=>o.numero),
 abertos:recebiveis.map(({id,os,valor,pago,vencimento})=>({id,os,valor,pago,vencimento,compartilhado:false,incerto:false})),
 pagosPorOS:{32004:[87.55,0,0]},permutaDaOS:{},incertos:0,
 cobranca:{
  completaEm:em,atualizadaEm:em,recuperacoesEm:em,recuperacoesParciais:false,recuperacoesDesde:corte,recuperacoesAte:hoje,
  recuperacoes:[{id:'70',os:'32004',valor:87.55,em:'2026-06-23',vencimento:'2026-06-20'}],
  entregasPorId:Object.fromEntries(ordens.map((o,i)=>[o.id,{numero:o.numero,entregueEm:'2026-06-11',statusOS:'Entregue',conferidaEm:em,
   statusFinanceiro:['Faturada','Não faturada','Parcialmente faturada','Pago'][i]}]))
 }
};
function preparar(f={},alteracoes={}){
 const filtros={...FILTROS_INICIAIS,...f};
 const base=conciliarCobranca({recebiveis,ordens,resposta,hoje,corte,atualizadoEm:em,ordensEm:em,config:CONFIG_PADRAO,overrides:{},dsoHist:[],...alteracoes});
 const filtrado=filtrarCobranca({base,cobrancas:{},hoje,corte,filtros,pesos:PESOS_SILK,config:CONFIG_PADRAO});
 return montarVisao({filtrado,cobertura:base.cobertura,hoje,corte,atualizadoEm:em,ordensEm:em,pagosEm:em,filtros,diario:true});
}
test('integração da carteira • entrega parcial, sinal, parcela futura e quitação sem sobreposição',()=>{
 const visao=preparar(),k=visao.kpis;
 assert.equal(k.vencido,270.35);
 assert.equal(k.faturar,521.11);
 assert.equal(k.dinheiroParado,791.46);
 assert.equal(k.recuperado,87.55);
 assert.deepEqual(visao.faturar.map(o=>o.numero).sort(),['32002','32003']);
 assert.equal(visao.faturar.find(o=>o.numero==='32003').saldo,120.09);
 const a=analisarCarteira({visao,hoje,periodo:'mes'});
 assert.equal(a.porVendedor.reduce((s,v)=>s+Math.round(v.vencido*100)+Math.round(v.faturar*100),0),79146);
});
test('integração da carteira • filtrar vendedor e trocar a ordem reconcilia cada saldo',()=>{
 const azul=preparar({vendedores:['Azul']}),verde=preparar({vendedores:['Verde']});
 assert.equal(azul.kpis.dinheiroParado,390.44);
 assert.equal(verde.kpis.dinheiroParado,401.02);
 for(const ordem of ['novas','antigas','maior','menor','silk']){
   const v=preparar({vendedores:['Verde','Azul'],ordem});
   assert.equal(v.kpis.dinheiroParado,791.46);
 }
});
test('integração da carteira • versão anterior do servidor não afirma carteira de entregas vazia',()=>{
 const v=preparar({},{resposta:{...resposta,cobranca:undefined}});
 assert.equal(v.kpis.vencido,270.35);
 assert.equal(v.kpis.faturar,null);
 assert.equal(v.kpis.dinheiroParado,null);
 assert.equal(v.kpis.recuperado,null);
});
