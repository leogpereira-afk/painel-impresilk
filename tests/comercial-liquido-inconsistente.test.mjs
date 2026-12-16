import test from 'node:test';
import assert from 'node:assert/strict';
import {apurarComercial} from '../supabase/functions/_shared/comercial.mjs';
import {apurarDashboard} from '../supabase/functions/_shared/comercial-dashboard.mjs';
import {apurarCarteiraHistorica} from '../supabase/functions/_shared/carteira-historica.mjs';
import {projetarVendaCliente} from '../supabase/functions/_shared/pos-venda-comercial.mjs';

const hoje='2026-10-25', de='2026-10-01';
const os=(id,valor,extra={})=>Object.freeze({id,numero:id,data:de,dataAprovacao:de,valor,
 valorBruto:20,desconto:20-valor,tipo:'Normal',clienteId:'c',cliente:'Cliente fictício',
 vendedor:'Vendedora exemplo',empresaNome:'Impresilk',valorConfirmado:true,itens:[],...extra});
const catalogo={completo:true,vendedores:[{id:'v',nome:'Vendedora exemplo'}],produtos:[]};
const base={criterioVendas:'aprovacao',clientes:[],orcamentos:[],acoes:[],cobertura:{desde:de,ate:hoje},config:{},
 catalogo,cargaStatus:{janelas:{ordens_aprovacao:[{desde:de,ate:hoje,concluidaEm:hoje}]}}};
const dia=ordens=>apurarComercial({...base,ordens},{de,ate:hoje},hoje);
const dash=ordens=>apurarDashboard({...base,ordens},{modo:'mes',mes:'2026-10'},hoje,{master:true}).resumo;

test('valor negativo não reduz vendas nem esconde o valor zero legítimo',()=>{
 const negativa=os('1',-7),ordens=[negativa,os('2',0),os('3',8),os('4',-4,{tipo:'Parcial'}),os('5',7,{valorConfirmado:false})];
 const r=dia(ordens),d=dash(ordens);
 assert.deepEqual([r.valor,r.pedidos,r.completo,r.incompletas],[800,2,false,2]);
 assert.deepEqual([d.centavos,d.pedidos,d.completo],[800,2,false]);
 assert.deepEqual(r.valoresAConferir,[{numero:'1',bruto:20,desconto:27,motivo:'desconto_superior'}]);
 assert.equal(negativa.valor,-7);
 assert.equal(projetarVendaCliente(negativa).valor,null);
 assert.equal(projetarVendaCliente(ordens[3]).tipo,'Parcial');
 assert.equal(projetarVendaCliente(ordens[3]).valor,-4);
 assert.equal(dia([negativa]).valor,null);
 assert.equal(dia([negativa]).totalOS.valor,null);
 assert.equal(dia([negativa]).pedidos,null);
 assert.equal(dia([negativa]).totalOS.pedidos,null);
 assert.equal(dia([ordens[1]]).pedidos,1);
 assert.equal(dia([ordens[3]]).pedidos,0);
 assert.equal(dia([ordens[4]]).valor,null);
 assert.equal(dia([ordens[1]]).valor,0);
 assert.equal(dia([ordens[1]]).completo,true);
});
test('bruto menor que desconto é pendência mesmo se o cache limitou a proposta a zero',()=>{
 const incorreta=os('1',0,{desconto:27,situacao:'aberto',dataCadastro:de});
 const r=apurarComercial({...base,ordens:[],orcamentos:[incorreta]},{de,ate:hoje},hoje);
 assert.equal(r.propostas[0].valor,null);
 assert.equal(r.propostas[0].motivoValor,'desconto_superior');
 assert.equal(r.propostas[0].revisoes[0].valor,null);
 assert.equal(r.valorAbertoOperacional,null);
 assert.equal(incorreta.valor,0);
 assert.equal(dash([incorreta]).completo,false);
 assert.equal(dia([incorreta]).completo,false);
});
test('a conferência não altera o acesso à carteira nem o histórico da origem',()=>{
 const apurar=ids=>apurarCarteiraHistorica({ordens:[os('1',-7)],clientes:[{id:'c'}],orcamentos:[],catalogo,
  escopo:{ids,nomes:ids?.length?['vendedora exemplo']:[]},fontes:{},hoje});
 const r=apurar(['v']);
 assert.equal(r.coberturaHistorica.ordensIncompletas,1);
 assert.equal(r.coberturaHistorica.ordensElegiveis,0);
 assert.equal(r.clientes.length,1);
 assert.equal(r.clientes[0].valorHistorico,null);
 assert.equal(apurar([]).clientes.length,0);
});
