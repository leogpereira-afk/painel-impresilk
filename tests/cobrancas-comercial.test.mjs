import test from 'node:test';
import assert from 'node:assert/strict';
import {loteRecebiveis} from '../scripts/lib/mubi-cache.mjs';
import {relatorioCobrancas} from '../src/lib/calc/relatorioCobrancas.js';
import {visaoCobrancas} from '../src/components/cobranca/visaoCobrancas.js';
import {pdfComercial} from '../src/components/cobranca/pdfComercial.js';

const hoje='2026-08-09',em='2026-08-09T17:54:00Z';
const os=(i,vendedor='Alfa')=>({id:String(i),numero:String(7000+i),tipo:'Normal',data:'2026-08-01',cliente:'Loja '+vendedor,
  empresaNome:'Loja',valor:123.45,sinalPago:0,vendedor});
const ordens=[os(1),os(2,'Beta'),os(3),os(4,'Beta'),os(5)];
const recebiveis=[{id:'10',os:'OS 7001 cliente@exemplo.com',vencimento:'2026-08-08',valor:123.45,cliente:'Loja Alfa',nf:'998'},
  {id:'11',os:'7002',vencimento:'2026-08-02',valor:123.45,cliente:'Loja Beta'}];
const resposta={temPagos:true,abertos:recebiveis.map((t,i)=>({...t,os:String(7001+i)})),pagosPorOS:{},
  consultadas:ordens.map(o=>o.numero),permutaDaOS:{},cobranca:{entregasPorId:{5:{statusOS:'Cancelada'}}}};

test('o nome da empresa do título tem prioridade sobre o da O.S.',()=>{
  const [{titulo}]=loteRecebiveis([{id:'10',origem:'Loja Alfa',empresa:'Universo C. V Ltda',despesa:'7001',
    valor_titulo:123.45,pagamentos:[],data_vencimento:'2026-08-08'}]);
  assert.equal(titulo.empresaNome,'Universo C. V Ltda');
  const r=relatorioCobrancas({hoje,ordens,recebiveis:[titulo],resposta});
  assert.equal(r.vencidos.grupos[0].linhas[0].empresa,'Universo');
});
test('relatório e PDF são o mesmo recorte, com OS cancelada e texto livre fora',()=>{
  const r=relatorioCobrancas({hoje,ordens,recebiveis,resposta,vendedor:'Alfa'});
  assert.equal(r.os.quantidade,1);
  assert.equal(r.vencidos.quantidade,1);
  const v=visaoCobrancas(r,{em});
  assert.equal(v.soma,24690);
  const arquivo=Buffer.from(pdfComercial(v)).toString('latin1');
  assert.ok(arquivo.indexOf('1. Títulos vencidos')>0);
  assert.ok(arquivo.indexOf('2. Pedidos não faturados')>arquivo.indexOf('1. Títulos vencidos'));
  assert.match(arquivo,/R\$ 246,90/);
  assert.match(arquivo,/OS 7001/);
  assert.match(arquivo,/NF 998/);
  assert.match(arquivo,/7003/);
  assert.doesNotMatch(arquivo,/Loja Beta|cliente@exemplo|7005/);
});
test('movimentações preservam datas e só reconhecem baixa comprovada depois da leitura',()=>{
  const anterior=relatorioCobrancas({ordens,recebiveis,resposta,hoje});
  const r=relatorioCobrancas({ordens:[],recebiveis:[],resposta:{...resposta,abertos:[]},hoje:'2026-08-10'});
  const v=visaoCobrancas(r,{anterior,baixas:[{id:'10',em:hoje,valor:123.45},{id:'11',em:r.hoje,valor:123.45}]});
  assert.equal(v.movimentos.filter(m=>m.motivo==='Pagamento registrado').length,1);
  assert.equal(v.movimentos.find(m=>m.motivo==='Pagamento registrado').ref,'Título 11');
  assert.match(v.movimentos.find(m=>m.ref==='Título 10').motivo,/conferir/);
});

test('prévia individual limita as três fontes, o resumo e o PDF ao vendedor autorizado',async()=>{
  const {carteiraDemo}=await import('../src/review/cobranca-escopo.mjs');
  const todos=carteiraDemo('?perfil=comercial-direcao');
  const propria=carteiraDemo('?perfil=comercial-carteira&vendedor=Bruno');
  assert.deepEqual(todos.resposta.escopoCobranca,{tipo:'geral'});
  const supervisao=carteiraDemo('?perfil=comercial-carteira&cenario=supervisao');
  assert.deepEqual(supervisao,todos);
  assert.deepEqual(propria.resposta.escopoCobranca,{tipo:'individual',vendedor:'Ana Exemplo'});
  const {ordens,recebiveis,resposta}=propria;
  assert.ok(ordens.length>0 && ordens.length<todos.ordens.length);
  assert.ok(recebiveis.length>0 && recebiveis.length<todos.recebiveis.length);
  assert.ok(ordens.every(o=>o.vendedor==='Ana Exemplo'));
  const numeros=new Set(ordens.map(o=>o.numero)), ids=new Set(ordens.map(o=>o.id));
  assert.ok(recebiveis.every(t=>numeros.has(t.os)));
  assert.ok(resposta.abertos.every(t=>numeros.has(t.os)));
  assert.ok(resposta.consultadas.every(n=>numeros.has(n)));
  assert.ok(Object.keys(resposta.pagosPorOS).every(n=>numeros.has(n)));
  assert.ok(Object.keys(resposta.cobranca.entregasPorId).every(id=>ids.has(id)));
  assert.ok(resposta.cobranca.recuperacoes.every(t=>numeros.has(t.os)));
  const dia=resposta.atualizadoEm.slice(0,10);
  const ler=c=>relatorioCobrancas({...c,hoje:dia,vendedor:resposta.escopoCobranca.vendedor});
  const individual=ler(propria), filtrei=ler(todos);
  for(const k of ['vencidos','os','hojeTitulos','proximos','parciais','internas']){
    assert.equal(individual[k].quantidade,filtrei[k].quantidade,k);
    assert.equal(individual[k].centavos,filtrei[k].centavos,k);
  }
  const pdf=Buffer.from(pdfComercial(visaoCobrancas(individual,{em:resposta.atualizadoEm}))).toString('latin1');
  assert.match(pdf,/Ana Exemplo/);
  assert.doesNotMatch(pdf,/Todos os vendedores|Bruno Exemplo|Clara Exemplo|Davi Exemplo/);
});
