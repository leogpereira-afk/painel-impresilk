import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarVisao, FILTROS_INICIAIS, erroRecorte, rotuloRecorte, diaBrasilia, intervaloMes, sugerirPrazo } from './resumoCarteira.js';

const hoje = '2026-03-18';
const em = '2026-03-18T17:00:00Z';
const cobertura = { faturamento: true, parcial: false, recuperacao:true, recuperacaoParcial:false,
  recuperacoesDesde:'2025-01-01', recuperacoesAte:hoje, vendas:true, vendedores:true, avisos:[] };
const listas = {
  titulos: [{id:'a',valor:210.03,pago:49.97,dias:91},{id:'b',valor:84.02,dias:90}],
  carteira: [{chave:'a',diarioDisponivel:true,semChamado:true},{chave:'b',diarioDisponivel:true,promessaVencida:true}],
  faturar: [{id:'x',valor:1000,sinalPago:175.45,recebido:175.45,aberto:300,saldo:524.55}],
  recuperacoes:[{em:'2026-02-28',valor:450},{em:'2026-03-01',valor:18.01},{em:hoje,valor:24.72}],
  vendas:[],revisao:[],
};
function montar({fontes={},f={},linhas={},...op}={}) {
  return montarVisao({hoje,atualizadoEm:em,ordensEm:em,pagosEm:em,diario:true,filtrado:{...listas,...linhas},
    cobertura:{...cobertura,...fontes},filtros:{...FILTROS_INICIAIS,...f},...op});
}
test('dinheiro parado soma saldos, nunca o bruto, o sinal, as baixas ou a parcela futura',()=>{
  const {kpis:k}=montar();
  assert.equal(k.dinheiroParado,818.6);
  assert.equal(k.vencido,294.05);
  assert.equal(k.faturar,524.55);
  assert.equal(k.recuperado,42.73);
  assert.equal(k.acima90,210.03);
  assert.deepEqual([k.clientes,k.titulos,k.entregas,k.semContato,k.promessas],[2,2,1,1,1]);
});
test('fonte indisponível, recorte parcial e consulta zerada têm resultados distintos',()=>{
  const sem=montar({fontes:{faturamento:false,recuperacao:false},diario:false}).kpis;
  assert.deepEqual([sem.dinheiroParado,sem.faturar,sem.recuperado,sem.promessas,sem.semContato],[null,null,null,null,null]);
  assert.equal(sem.vencido,294.05);
  const parcial=montar({fontes:{parcial:true}}).kpis;
  assert.equal(parcial.dinheiroParado,818.60);
  assert.equal(parcial.parcial,true);
  const zerado=montar({linhas:{faturar:[],titulos:[],carteira:[],recuperacoes:[]}}).kpis;
  assert.deepEqual([zerado.dinheiroParado,zerado.recuperado,zerado.semContato],[0,0,0]);
});
test('recortes específicos de contato não induzem zero de venda, nem recuperação',()=>{
  const v=montar({f:{situacao:'vencida'},linhas:{faturar:[],recuperacoes:[]}});
  assert.equal(v.kpis.faturar,null);
  assert.equal(v.kpis.recuperado,null);
  assert.equal(v.kpis.dinheiroParado,null);
  assert.equal(v.cobertura.faturamento,false);
  assert.equal(montar({f:{diasMin:'1'}}).kpis.recuperado,null);
  assert.equal(montar({f:{ate:'2026-02-01'}}).kpis.recuperado,null);
});
test('normaliza a data de Brasília, o limite de mês e um prazo interno sugerido',()=>{
  assert.equal(diaBrasilia(new Date('2026-01-01T02:59:59Z')),'2025-12-31');
  assert.deepEqual(intervaloMes('2024-02'),{de:'2024-02-01',ate:'2024-02-29'});
  assert.equal(sugerirPrazo('2026-03-14','2026-03-14'),'2026-03-16');
});
test('valores inválidos não simulam carteira vazia, busca livre não aparece no cabeçalho',()=>{
  assert.ok(erroRecorte({de:'2025-06-01',ate:'2024-05-01'}));
  assert.ok(erroRecorte({min:'450',max:'4'}));
  assert.ok(erroRecorte({diasMax:'4.7'}));
  assert.equal(erroRecorte({min:'0.01',max:'0.50'}),'');
  const rotulo=rotuloRecorte({...FILTROS_INICIAIS,busca:'texto privado',vendedores:['__compartilhado__'],ordem:'antigas'});
  assert.doesNotMatch(rotulo,/texto privado/);
  assert.match(rotulo,/compartilhad/i);
  assert.match(rotulo,/antiga/i);
});
test('bloqueia saldo aparente quando há filtro sem fonte e marca leitura defasada',()=>{
 const v=montar({desatualizada:true});
 assert.equal(v.kpis.parcial,true);
 assert.ok(v.cobertura.avisos.length);
 const rec=montar({fontes:{vendedores:false},f:{vendedores:['Exemplo']}});
 assert.equal(rec.kpis.vencido,null);
 assert.equal(rec.kpis.dinheiroParado,null);
});
test('período inválido deve bloquear os totais mesmo com listas de entrada',()=>{
 const v=montar({f:{de:'2026-06-01',ate:'2026-01-01'}});
 assert.ok(v.erro);
 assert.equal(v.kpis.vencido,null);
 assert.equal(v.kpis.dinheiroParado,null);
});
test('não confundir diário faltante, sem contato e cliente com identidade ambígua',()=>{
 const v=montar({linhas:{carteira:[{diarioDisponivel:false,ambiguo:true},{diarioDisponivel:true,semChamado:true}]}});
 assert.equal(v.kpis.semContato,1);
 assert.equal(v.kpis.diariosAusentes,1);
});
test('somar individualmente em centavos preserva as casas de centavos do relatório',()=>{
 const v=montar({linhas:{titulos:Array.from({length:3000},(_,i)=>({id:i,valor:0.19,dias:1})),faturar:[{saldo:0.01}]}});
 assert.equal(v.kpis.dinheiroParado,570.01);
});

test('baixas rejeitadas não viram zero confirmado',()=>{
  for(const r of [[],[{em:'2026-02-27',valor:1}]]){
    const linhas={recuperacoes:r};
    assert.equal(montar({fontes:{recuperacaoParcial:true},linhas}).kpis.recuperado,null);
    assert.equal(montar({desatualizada:true,linhas}).kpis.recuperado,null);
    assert.equal(montar({linhas}).kpis.recuperado,0);
  }
  const k=montar({fontes:{recuperacaoParcial:true}}).kpis;
  assert.equal(k.recuperado,42.73);
  assert.equal(k.recuperadoParcial,true);
});
test('marcação de cobrança acompanha o relatório e não depende do diário',()=>{
  for(const marcacao of ['pendentes','reincidentes']){
    const v=montar({f:{marcacao},diario:false});
    assert.ok(!v.erro);
    assert.match(v.rotuloFiltros,/Pendentes de cobrança|Reincidentes/);
    assert.deepEqual([v.kpis.faturar,v.kpis.recuperado,v.kpis.dinheiroParado],[null,null,null]);
    assert.equal(v.kpis.vencido,294.05);
  }
});

test('nenhuma linha aproveitável em base incompleta não indica dinheiro parado zero',()=>{
  const linhas={faturar:[],titulos:[],carteira:[],recuperacoes:[]};
  const {kpis:k}=montar({linhas,fontes:{parcial:true,titulosParciais:true}});
  assert.deepEqual([k.vencido,k.faturar,k.dinheiroParado,k.clientes,k.acima90,k.promessas],Array(6).fill(null));
  const v=montar({linhas:{faturar:[],revisao:[{}]}});
  assert.equal(v.kpis.vencido,294.05);
  assert.equal(v.kpis.faturar,null);
  assert.equal(v.kpis.dinheiroParado,null);
  assert.equal(montar({f:{ate:'2026-02-28'}}).kpis.recuperacaoFora,true);
  assert.equal(montar({fontes:{recuperacao:false}}).kpis.recuperacaoFora,false);
});
