import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as crm from '../src/lib/calc/apresentacaoComercial.js';
import {resumirPosVenda} from '../src/lib/calc/posVendaComercial.js';

test('pesquisa comercial aceita acentos, espaços, sinal de número e prefixo de O.S.',()=>{
 const item={cliente:'Café Horizonte',numero:'7200',trabalho:'Fachada em acrílico'};
 for(const busca of ['cafe','  Café  ','Cafe   Horizonte','7200','#7200','acrilico']){
  assert.deepEqual(crm.buscarNegociacoes([item],busca),[item],busca);
 }
 assert.deepEqual(crm.buscarNegociacoes([item],'7201'),[]);
});
test('O.S. com prefixo e número como aparecem na tela encontra o mesmo pedido',()=>{
 const pedido={numero:'9100',cliente:'Café Horizonte'};
 for(const busca of ['9100','#9100','O.S. #9100','os 9100','cafe O.S. #9100']){
  assert.deepEqual(resumirPosVenda([pedido],{busca},'2026-12-16').itens,[pedido],busca);
 }
 assert.deepEqual(resumirPosVenda([pedido],{busca:'O.S. 9101'},'2026-12-16').itens,[]);
});
test('situação e etapa incompatíveis dão prioridade ao último comando',()=>{
 assert.deepEqual(crm.filtrosNegociacao('ganho','aberto','situacao'),{fase:'',situacao:'aberto'});
 assert.deepEqual(crm.filtrosNegociacao('ganho','aberto','fase'),{fase:'ganho',situacao:''});
 assert.deepEqual(crm.filtrosNegociacao('negociacao','aberto','fase'),{fase:'negociacao',situacao:'aberto'});
 assert.deepEqual(crm.filtrosNegociacao('negociacao','conferir','situacao'),{fase:'',situacao:'conferir'});
 assert.deepEqual(crm.filtrosNegociacao('inexistente','qualquer'),{fase:'',situacao:''});
});
test('histórico preserva a revisão selecionada e traz somente o vínculo autorizado por ID',()=>{
 const anterior={id:'A',numero:'7200',clienteId:'c1',valor:400,trabalho:'Primeira arte'};
 const proximaAcao={id:'A1',descricao:'Confirmar medidas'};
 const atual={id:'B',numero:'7201',clienteId:'c1',valor:600,trabalho:'Segunda arte',proximaAcao};
 const agrupada={...atual,orcamentoIds:['A','B'],revisoes:[atual,anterior]};
 const resumo={id:'A',numero:'7200',clienteId:'c1'};
 const detalhe=crm.detalharProposta(resumo,[agrupada]);
 assert.equal(detalhe.trabalho,anterior.trabalho);
 assert.equal(detalhe.numero,'7200');
 assert.equal(detalhe.valor,400);
 assert.deepEqual(detalhe.proximaAcao,proximaAcao);
 assert.equal(crm.detalharProposta({...resumo,clienteId:'c2'},[agrupada]).proximaAcao,undefined);
 assert.equal(crm.detalharProposta({...resumo,id:'C'},[agrupada]).proximaAcao,undefined);
 assert.equal(crm.detalharProposta({...anterior,valor:null},[agrupada]).valor,null);
 assert.equal(crm.detalharProposta({id:'B',clienteId:'c1'},[agrupada]).proximaAcao,proximaAcao);
});
test('a ficha recusa resposta de outro cliente e corpo incompleto',()=>{
 const dados={cliente:{id:'c1'},autorizado:true,orcamentos:[],vendas:[],acoes:[]};
 assert.equal(crm.validarContextoCliente(dados,'c1'),dados);
 assert.throws(()=>crm.validarContextoCliente(dados,'c2'),/confirmar/);
 assert.throws(()=>crm.validarContextoCliente({...dados,vendas:null},'c1'),/confirmar/);
 assert.throws(()=>crm.validarContextoCliente({...dados,acoes:[{clienteId:'c2'}]},'c1'),/confirmar/);
});
