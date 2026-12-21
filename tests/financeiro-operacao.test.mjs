import test from 'node:test';
import assert from 'node:assert/strict';
import {carteira,curva,pontualidade,folha,estimativa,somar,movs,periodoDe,hojeBrasilia,deslocar,parceiros} from '../src/lib/financeiro/operacao.js';
import {respostaFinanceira} from '../src/review/financeiro.js';
const hoje='2026-12-21', empresa='impresilk', banco='todos', periodo=periodoDe(hoje,'Mês');
const titulo={id:'a',empresa,tipo:'receber',pessoaId:'x',valor:400,saldo:300,vencimento:'2026-12-16',abatimento:0,baixasCompletas:true,baixas:[{id:'bb',valor:100,principal:100,data:hoje}]};
const ca=(ts)=>carteira({titulos:ts},hoje);
test('Baixas parciais e protestos não duplicam principal, nem o reprocessamento',()=>{
 const protestos=[{tituloId:'a',tipo:'receber',empresa,situacao:'Protocolado'}];
 const lista=carteira({titulos:[titulo,titulo],protestos},hoje);
 assert.equal(lista.length,1);
 assert.equal(lista[0].liquidado,100);
 assert.equal(lista[0].parcial,true);
 assert.equal(lista[0].protesto.situacao,'Protocolado');
 assert.equal(somar(lista,'saldo'),300);
 assert.equal(somar(movs(lista,periodo),'valor'),100);
 assert.equal(somar(movs(lista,{inicio:hoje,fim:hoje}),'valor'),100);
});
test('Pontualidade considera somente o abatimento já concedido até o vencimento',()=>{
 const t={...titulo,abatimento:50,baixas:[{id:'b',valor:350,principal:350,data:titulo.vencimento}]};
 const calcular=d=>pontualidade(ca([{...t,dataAbatimento:d}]),hoje);
 assert.equal(calcular('2026-12-16').porValor,'100,0%');
 assert.equal(calcular('2026-12-19').porValor,'87,5%');
 assert.equal(calcular('2026-12-19').integral,0);
 assert.equal(calcular(null).qtd,0);
});
test('Curva ABC usa acumulado anterior, mantém sem base e ajustes separados',()=>{
 const l=curva([80,15,5,-5,null].map((valor,id)=>({id:String(id),valor})));
 assert.deepEqual(l.map(r=>r.classe),['A','B','C','Ajuste','Sem base']);
 assert.equal(l[2].acumulado,'100,0%');
 assert.deepEqual(curva(l,90,75),[]);
});
test('Título igual em empresas diferentes é preservado, suspeita de duplicidade também',()=>{
 const l=ca([titulo,{...titulo,empresa:'universo'},{...titulo,id:'c'}]);
 assert.equal(l.length,3);assert.equal(l.filter(t=>t.duplicado).length,2);
 assert.equal(parceiros({},l,'receber',{hoje,periodo,empresa:'todas',banco}).length,2);
});
test('Faixas de atraso e 14 dias corridos em Brasília, com estado sem coleta',()=>{
 const dias=[0,1,7,8,15,16,30,31,60,61,90,91];
 const l=ca(dias.map(d=>({...titulo,id:'v'+d,vencimento:deslocar(hoje,-d)})));
 assert.deepEqual(l.map(x=>x.faixa),[-1,0,0,1,1,2,2,3,3,4,4,5]);
 const fluxo=estimativa(l,hoje);
 assert.equal(fluxo.length,14);assert.equal(fluxo[0].receber,300);
 assert.equal(fluxo[1].pagar,null);assert.equal(fluxo[13].dia,'2027-01-03');
 assert.equal(hojeBrasilia(new Date('2026-12-22T01:59:00Z')),hoje);
});
test('RH exige vínculo confirmado e separa custo, baixa, pendência e estorno',()=>{
 const e={id:'a',baixaId:'p',pessoaId:'pessoa',vinculoConfirmado:true,empresa,data:hoje,valor:900};
 const l=folha([e,{...e,id:'b'},{...e,id:'c',baixaId:'z',valor:-20},{...e,id:'d',baixaId:'r',tipo:'pendente'},
 {...e,id:'f',baixaId:'l',custoCompetencia:true},{...e,id:'g',baixaId:'t',vinculoConfirmado:undefined},
 {...e,id:'h',pessoaId:null}],empresa,periodo);
 assert.equal(l[0].total,880);assert.equal(l[0].pendentes.length,1);assert.equal(l[0].custos.length,1);
});
test('Demonstração básica não recebe dados individuais nem fiscais, e a completa usa o recorte',()=>{
 const demo=(extra=[],empresa='todas')=>respostaFinanceira({usuario:'operador-exemplo',permissoes:['financeiro',...extra]},{acao:'consulta',empresa},hoje);
 const basico=demo();
 for(const campo of ['eventos','documentos','empresas','notas','cartoes','regras'])assert.equal(basico[campo].length,0);
 const univ=demo(['financeiro-pessoas','financeiro-fiscal','financeiro-conferencia','documentos'],'universo');
 assert.ok(univ.eventos.length);
 for(const campo of ['titulos','eventos','documentos','empresas','notas','cartoes','regras'])assert.ok(univ[campo].every(x=>x.empresa==='universo'),campo);
});
