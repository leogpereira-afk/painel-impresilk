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
test('O.S. paga no ERP sai da lista, do total, do resumo e do PDF de não faturados',()=>{
  const extra={id:'9',numero:'7009',tipo:'Normal',data:'2026-08-01',cliente:'Loja Paga',
    empresaNome:'Loja',valor:80,sinalPago:0,vendedor:'Alfa'};
  const r=relatorioCobrancas({hoje,ordens:[...ordens,extra],recebiveis,resposta:{
    ...resposta,consultadas:[...resposta.consultadas,'7009'],
    cobranca:{entregasPorId:{...resposta.cobranca.entregasPorId,9:{statusFinanceiro:'Pago'}}},
  }});
  assert.equal(r.os.quantidade,2);
  assert.equal(r.pagas.quantidade,1);
  assert.equal(r.pagas.centavos,8000);
  assert.ok(r.os.grupos.flatMap(g=>g.linhas).every(l=>l.numero!=='7009'));
  const v=visaoCobrancas(r,{em});
  assert.equal(v.secoes[1].quantidade,2);
  assert.equal(v.soma,r.vencidos.centavos+r.os.centavos);
  assert.match(v.notasOS.join(' '),/1 O\.S\. que constam como pagas/);
  const arquivo=Buffer.from(pdfComercial(v)).toString('latin1');
  assert.match(arquivo,/constam como pagas/);
  assert.doesNotMatch(arquivo,/7009|Loja Paga/);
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
  for(const k of ['vencidos','os','hojeTitulos','proximos','parciais','internas','pagas']){
    assert.equal(individual[k].quantidade,filtrei[k].quantidade,k);
    assert.equal(individual[k].centavos,filtrei[k].centavos,k);
  }
  const pdf=Buffer.from(pdfComercial(visaoCobrancas(individual,{em:resposta.atualizadoEm}))).toString('latin1');
  assert.match(pdf,/Ana Exemplo/);
  assert.doesNotMatch(pdf,/Todos os vendedores|Bruno Exemplo|Clara Exemplo|Davi Exemplo/);
});

function carteiraAtrasos() {
  const itens=[1,30,31,60,61,90,91,180,181,365,366,900,0,-2,-1].map((dias,i)=>({
    id:'doc-'+i, valor:i===0?200.01:10+i, cliente:i===2?'Outra loja':'Mesmo nome',
    clienteChave:i===0||i===3?'grupo-A':'grupo-'+i,
    vencimento:new Date(Date.parse(hoje)-dias*86400000).toISOString().slice(0,10),
    empresaNome:i===0?'Impresilk':'Universo',
  }));
  return relatorioCobrancas({hoje,ordens:[],recebiveis:[...itens,itens[0],{...itens[1],id:'pago',situacao:'Pago'}],
    resposta:{...resposta,abertos:[],consultadas:[]}});
}

test('ordens de valor e vencimento mantêm totais, atraso, comparativo e ranking dos dez maiores',()=>{
  const r=carteiraAtrasos(), original=JSON.stringify(r);
  const maiores=r.vencidos.grupos.slice(0,10).map(g=>g.centavos);
  for(const ordem of ['maior','menor','antigas','novas']){
    const v=visaoCobrancas(r,{em,ordem,anterior:r});
    const s=v.secoes[0];
    assert.equal(v.recorte,null);
    assert.equal(s.centavos,r.vencidos.centavos);
    assert.deepEqual(s.maiores.map(g=>g.centavos),maiores);
    assert.deepEqual(v.movimentos,[]);
    const cliente=s.grupos.find(g=>g.linhas.length===2);
    assert.match(cliente.detalhe,/60 dias/);
    const porData=['novas','antigas'].includes(ordem);
    const sinal=['novas','maior'].includes(ordem)?-1:1;
    function ordenada(itens){
      const valores=itens.map(l=>porData?Date.parse(l.data):l.centavos);
      assert.deepEqual(valores,[...valores].sort((a,b)=>sinal*(a-b)));
    }
    ordenada(s.grupos.map(g=>({...g,data:g.linhas[0].data})));
    ordenada(cliente.linhas);
    ordenada(v.porDia[1].linhas);
  }
  assert.equal(JSON.stringify(r),original);
});

test('cliques nas seis faixas reconciliam os centavos sem repetir título ou incluir o dia atual',()=>{
  const r=carteiraAtrasos(),ids=[];
  for(const [faixa,f] of r.faixas.entries()){
    const v=visaoCobrancas(r,{em,ordem:'antigas',selecao:{faixa}});
    const s=v.recorte;
    assert.equal(s.quantidade,2);
    assert.equal(s.centavos,f.centavos);
    assert.equal(s.quantidade,f.quantidade);
    assert.equal(v.secoes[0].quantidade,12);
    const linhas=s.grupos.flatMap(g=>g.linhas);
    assert.deepEqual(linhas.map(l=>l.dias),[[30,1],[60,31],[90,61],[180,91],[365,181],[900,366]][faixa]);
    ids.push(...linhas.map(l=>l.id));
    assert.equal(linhas.reduce((n,l)=>n+l.centavos,0),f.centavos);
  }
  assert.equal(new Set(ids).size,12);
});

test('cliente em duas faixas vê toda a dívida da carteira, sem homônimos ou outras seções no PDF',()=>{
  const r=carteiraAtrasos();
  const v=visaoCobrancas(r,{em,selecao:{faixa:0}});
  const g=v.recorte.grupos[0];
  assert.equal(g.centavos,20001);
  assert.equal(g.totalCliente,21301);
  assert.equal(v.recorte.empresas,'Impresilk R$ 200,01   ·   Universo R$ 11,00');
  const pdf=x=>Buffer.from(pdfComercial(x)).toString('latin1');
  assert.match(pdf(v),/1 a 30 dias/);
  assert.doesNotMatch(pdf(v),/doc-3|Outra loja|Resumo de cobranças/);
  const c=visaoCobrancas(r,{em,ordem:'antigas',selecao:{faixa:0,titulo:g.linhas[0].id}});
  assert.equal(c.recorte.centavos,21301);
  assert.equal(c.recorte.grupos.length,1);
  assert.deepEqual(c.recorte.grupos[0].linhas.map(l=>l.id),['doc-3','doc-0']);
  const texto=pdf(c);
  assert.match(texto,/R\$ 213,01/);
  assert.match(texto,/doc-3[\s\S]*doc-0/);
  assert.doesNotMatch(texto,/doc-1|Outra loja|Vencendo hoje|Resumo de cobranças|Pedidos não faturados/);
  const fora=visaoCobrancas(r,{em,selecao:{titulo:'ausente'}});
  assert.equal(fora.recorte.quantidade,0);
  assert.doesNotMatch(pdf(fora),/Mesmo nome|Outra loja/);
});

test('vendedor por título no PDF dos vencidos distingue venda compartilhada e ausência de vínculo',()=>{
  const itens=[...recebiveis,{...recebiveis[0],id:'12',os:'7001-7002'},{...recebiveis[0],id:'13',os:''}];
  const r=relatorioCobrancas({hoje,ordens,recebiveis:itens,resposta});
  const v=visaoCobrancas(r,{em,selecao:{faixa:0}});
  const linhas=v.recorte.grupos.flatMap(g=>g.linhas);
  assert.deepEqual(Object.fromEntries(linhas.map(l=>[l.id,l.vendedor])),
    {'10':'Alfa','11':'Beta','12':'Vários vendedores','13':'Sem vendedor identificado'});
  const texto=Buffer.from(pdfComercial(v)).toString('latin1');
  assert.match(texto,/VENDEDOR/);
  const campos=[...texto.matchAll(/\(([^()]*)\) Tj/g)].map(m=>m[1].trim());
  for(const nome of ['Alfa','Beta','Vários vendedores','Sem vendedor','identificado'])assert.ok(campos.includes(nome),nome);
  const recorte=relatorioCobrancas({hoje,ordens,recebiveis:itens,resposta,vendedor:'Alfa'});
  assert.equal(visaoCobrancas(recorte,{em,selecao:{titulo:'12'}}).recorte.quantidade,0);
});
