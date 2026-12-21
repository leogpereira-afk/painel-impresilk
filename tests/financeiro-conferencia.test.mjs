import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarRegras, impedimento, perguntaBusca } from '../src/lib/financeiro/classificacao.js';
import { resumoCartoes, liquidoEsperado } from '../src/lib/financeiro/cartoes.js';
import { exemploConferencia } from '../src/review/financeiroConferencia.js';

const hoje='2026-12-21';
const {cartoes,regras}=exemploConferencia(hoje);
const consulta = (q,op={}) => buscarRegras(q,regras,{hoje,...op});

test('Onde aplicar bloqueia pesquisa ambígua, inclusive com exemplos validados na origem',()=>{
  for (const [busca,esperado] of [['cemig',/UC/],['Copasa',/matrícula/],['mdf 6mm',/compra/],['antecipacao',/demonstrativo/],['Instalacao',/terceirizada/],['Stone',/liquidação/]]) {
    const resultados = consulta(busca);
    assert.ok(resultados.length,busca);
    assert.ok(resultados.every(r=>!r.validada),busca);
    assert.match(perguntaBusca(busca),esperado);
  }
  assert.ok(consulta('antecipacao').some(r=>r.codigo==='2.10.5'));
  assert.ok(consulta('antecipacao').some(r=>r.codigo==='2.10.4'));
  assert.equal(consulta('fatura de cartao').find(r=>r.codigo==='2.10.7')?.validada,false);
});

test('Consulta específica separa empresa, unidade, conta e documento, sem promover referências',()=>{
  const [uc] = consulta('Cemig 000123');
  assert.equal(uc.codigo,'2.4.3.5');
  assert.equal(uc.validada,true);
  assert.equal(consulta('Cemig 000123',{empresa:'universo'}).length,0);
  const mdf = consulta('compra mdf 6 mm');
  assert.equal(mdf.filter(r=>r.validada).length,1);
  assert.ok(mdf.every(r=>r.codigo==='2.9.4.3.2'));
  assert.ok(consulta('venda mdf')[0].codigo==='1.1.1.7.2');
  assert.equal(consulta('2.10.5')[0].validada,false);
  assert.ok(consulta('2.10.5')[0].conta.includes('Juros'));
});

test('Validação exige folha exata, documento, CC ativo, empresa, vigência e aprovação',()=>{
  const r=regras[0];
  assert.equal(impedimento(r,hoje),'');
  for (const k of ['uc','fatoId','origem','documentoId','empresa','empresaConfirmada','operacao','centro','centroId',
    'centroConfirmado','vinculoConfirmado','planoId','codigo','contaId','conta','ativa','folha','lancavel','versao',
    'aprovada','aprovador','aprovacao','dataFato','vigenciaInicio']) assert.ok(impedimento({...r,[k]:null},hoje),k);
  for (const itens of [{ambigua:true},{desatualizada:true},{conflito:true},{conta:'Outros'},{codigo:'2.10.5'},
    {vigenciaFim:'2026-12-20'},{dataFato:'2026-02-31'},{aprovacao:'2027-01-01'}]) assert.ok(impedimento({...r,...itens},hoje));
  const conflito = buscarRegras('000123',[r,{...r,id:'outro',contaId:'outra'}],{hoje});
  assert.ok(conflito.length===2 && conflito.every(r=>!r.validada));
});

test('Líquido usa centavos e separa MDR, antecipação, débitos, créditos e extrato',()=>{
  assert.equal(liquidoEsperado(cartoes[0]),965);
  assert.equal(liquidoEsperado({...cartoes[0],outrosDebitos:1.11,outrosCreditos:2.23}),966.12);
  assert.equal(liquidoEsperado({...cartoes[0],mdr:undefined}),null);
  assert.equal(liquidoEsperado({...cartoes[0],antecipacao:-10}),null);
  const resultado = resumoCartoes(cartoes);
  assert.equal(resultado.diferenca,3);
  assert.equal(resultado.pendentes[0].diferenca,-3);
  assert.equal(resultado.pendentes[0].taxaMdr,2.5);
  assert.equal(resultado.lotes[1].conferido,true);
  assert.equal(resultado.lotes[1].taxaAntecipacao,null);
  assert.equal(resultado.semCorrespondencia,0);
  assert.equal(resumoCartoes([...cartoes,...cartoes]).lotes.length,2);
  assert.equal(resumoCartoes(cartoes,{empresa:'universo'}).diferenca,0);
  assert.equal(resumoCartoes(cartoes,{banco:'Stone'}).diferenca,3);
  assert.equal(resumoCartoes(cartoes,{periodo:{inicio:'2027-01-01'}}).diferenca,null);
  assert.equal(resumoCartoes([]).diferenca,null);
});

test('Não confere evento sem vínculo nem permite reaproveitar um OFX fora do filtro',()=>{
  const l=cartoes[1];
  for (const k of ['nsu','autorizacao','eventoId','os','titulo','credito','banco','parcelaId','vinculoConfirmado']) {
    const resumo=resumoCartoes([{...l,[k]:null}]);
    assert.equal(resumo.semCorrespondencia,1,k);
    assert.equal(resumo.diferenca,null,k);
    assert.equal(resumo.lotes[0].conferido,false,k);
  }
  const duplicado={...l,id:'nova-linha',data:'2026-12-20',parcelaId:'outra'};
  assert.equal(resumoCartoes([l,duplicado],{periodo:{inicio:hoje}}).semCorrespondencia,1);
  assert.equal(resumoCartoes([l,{...l,credito:100}]).lotes[0].conferido,false);
  assert.equal(resumoCartoes([{...l,contratoValido:false}]).lotes[0].referencia,null);
});

test('Depósito agrupado, taxas em data distinta e estorno são conferidos como um lote',()=>{
  const l=cartoes[1];
  const lote={...l, parcelas:[l,{...l,parcelaId:'outra',parcela:'2/2',outrosDebitos:30}],
    movimentos:[{eventoId:'e1',data:hoje,credito:1120,vinculoConfirmado:true},{eventoId:'e2',credito:-28,dataCredito:'2026-12-22',vinculoConfirmado:true},
      {eventoId:'e3',data:hoje,tipo:'Estorno',credito:-30,vinculoConfirmado:true}]};
  const [grupo]=resumoCartoes([lote]).lotes;
  assert.equal(grupo.credito,1062);
  assert.equal(grupo.liquido,1062);
  assert.equal(grupo.conferido,true);
  assert.equal(resumoCartoes([{...lote,parcelas:[l,l]}]).lotes[0].conferido,false);
});

test('Não confere um recebimento em data incerta, com taxa superior à contratada ou UC aproximada',()=>{
  const l=cartoes[1];
  assert.equal(resumoCartoes([{...l,data:'2026-02-30'}]).lotes[0].conferido,false);
  const [divergente]=resumoCartoes([{...l,taxaContratada:2.3}]).lotes;
  assert.equal(divergente.diferenca,0);
  assert.equal(divergente.conferido,false);
  assert.match(divergente.motivo,/contratada/);
  assert.equal(consulta('cemig 123').length,0);
  assert.equal(consulta('cemig 000123')[0].validada,true);
  assert.ok(impedimento({...regras[0],codigo:'2.4.3'},hoje));
});

import { carteira } from '../src/lib/financeiro/operacao.js';
import { resumirMeios, ponteFechamento, linkDre } from '../src/lib/financeiro/conferencia.js';

const montarConsulta = ({lotes=cartoes,conferencia=true,titulos,periodo,banco='todos',empresa='todas'}={})=>{
  const dados={acesso:{conferencia},cartoes:lotes,titulos:titulos||[
    {id:'R-101',empresa:'impresilk',tipo:'receber',os:'101',parcela:'1/1',valor:1000,saldo:0,
      vencimento:hoje,emissao:'2026-12-19',banco:'Stone',forma:'Crédito à vista',baixas:[{id:'b1',data:hoje,valor:1000}]},
    {id:'R-102',empresa:'universo',tipo:'receber',os:'102',parcela:'1/1',valor:560,saldo:0,
      vencimento:hoje,emissao:'2026-12-19',banco:'Sicoob',forma:'Crédito à vista',baixas:[{id:'b2',data:hoje,valor:560}]},
  ]};
  return {dados,titulos:carteira(dados,hoje,empresa,banco),periodo:periodo||{inicio:hoje,fim:hoje},banco,empresa,tipo:'receber'};
};

test('Meios cruza somente empresa, banco, título, O.S. e parcela comprovados e respeita a permissão de conferência',()=>{
  const {grupos,total}=resumirMeios(montarConsulta());
  assert.equal(total,1560);
  assert.equal(grupos.length,2);
  assert.deepEqual(grupos.map(g=>[g.prazo,g.valor,g.custo,g.liquido,g.credito,g.divergencia]),[[2,1000,35,965,962,3],[2,560,14,546,546,0]]);
  const semAcesso=montarConsulta({conferencia:false});
  assert.ok(resumirMeios(semAcesso).grupos.every(g=>g.credito===null&&g.custo===null));
  assert.equal(ponteFechamento(semAcesso).credito,null);
  for(const k of ['empresa','banco','os','titulo','parcela','baixaId']){
    const grupo=resumirMeios(montarConsulta({lotes:[{...cartoes[0],[k]:'distinto'}]})).grupos[0];
    assert.equal(grupo.liquido,null,k);
    assert.equal(grupo.divergencia,null,k);
  }
  assert.equal(resumirMeios(montarConsulta({banco:'Stone'})).total,1000);
});

test('Crédito de lote comum a duas formas não se duplica por meio nem se reparte por aproximação',()=>{
  const p=montarConsulta();
  p.titulos[1].empresa='impresilk';
  p.titulos[1].baixas[0].banco='Stone';
  p.titulos[1].baixas[0].forma='Crédito parcelado';
  p.dados.cartoes=[{...cartoes[0],parcelas:[cartoes[0],{...cartoes[1],empresa:'impresilk'}],credito:1511}];
  const grupos=resumirMeios(p).grupos;
  assert.ok(grupos.every(g=>g.credito===null));
  assert.equal(ponteFechamento(p).credito,1511);
  assert.equal(ponteFechamento(p).liquido,1511);
});

test('Fechamento distingue baixa parcial, competência, conta gerencial e data do extrato',()=>{
  const op=montarConsulta({lotes:[{...cartoes[0],dataCredito:'2026-12-22'}]});
  op.titulos[0].saldo=400;
  op.titulos[0].parcial=true;
  op.titulos[0].competencia='2026-11';
  op.titulos[0].contaDre='1.1';
  const f=ponteFechamento(op);
  assert.equal(f.bruto,1000);
  assert.equal(f.credito,null);
  assert.equal(f.incompletos.length,1);
  const linhas=f.lados[0].linhas;
  assert.equal(linhas.find(l=>l.nome.includes('parciais')).total,1000);
  assert.equal(linhas.find(l=>l.nome.includes('gerencial')).total,1000);
  assert.equal(linhas.find(l=>l.nome.includes('meses de competência')).total,null);
  const novo=ponteFechamento({...op,periodo:{inicio:'2026-12-22',fim:'2026-12-23'}});
  assert.equal(novo.bruto,null);
  assert.equal(novo.credito,962);
  const periodoMaior=ponteFechamento({...op,periodo:{inicio:'2026-11-25',fim:hoje}});
  assert.equal(periodoMaior.lados[0].linhas.find(l=>l.nome.includes('meses de competência')).total,1000);
  assert.equal(linkDre('2026-17','caixa'),null);
  assert.match(linkDre('2026-12','competencia'),/#tela=dre&mes=Dez%2F2026&comparar=&base=competencia$/);
});
