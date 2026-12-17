import {test} from 'node:test';
import assert from 'node:assert/strict';
import {amostraFiscal} from '../src/review/fiscal.mjs';
import {prepararBase} from '../src/lib/fiscal/base.mjs';
import {Fiscal} from '../src/lib/fiscal/calculo.mjs';

test('48 registros sem cruzar emissores e valores em reais',()=>{
 const {base,periodos}=prepararBase(amostraFiscal());
 assert.equal(periodos.length,24);
 const [a,b]=base.map(x=>x['2026-12']);
 assert.equal(a.I,40000);assert.equal(a.II,60000);assert.equal(b.I,25000);
});
test('mês ou emissor faltante, repetido, valor inválido e janelas abertas falham fechadas',()=>{
 const raw=amostraFiscal();
 for(const change of [x=>x.splice(3,1),x=>x.push(x[0]),x=>x[0].empresa='outra',x=>x[2].dados.nfe=-1,
   x=>x[1].dados.servicos=null,x=>x[20].ate='2025-11-25',x=>x[0].mes='2025-00',x=>x.splice(12,2)]){
   const data=structuredClone(raw);change(data);assert.throws(()=>prepararBase(data));
 }
});
test('NFS-e e especiais não recebem anexo sem classificação',()=>{
 const raw=amostraFiscal();Object.assign(raw[46].dados,{servicos:1045,outras:3525});
 const {base}=prepararBase(raw);
 assert.deepEqual(base[0]['2026-12'],{I:40000,II:60000,III:0,IV:0,V:0,pendente:45.7});
});
test('janela 2026/27 e exemplos conferidos nas duas empresas',()=>{
 const {base}=prepararBase(amostraFiscal());const period='2026-12';
 assert.deepEqual(Fiscal.windowKeys(period),Fiscal.windowKeys('2027-01'));
 assert.equal(Fiscal.windowKeys('2027-02').at(-1),'2026-12');
 const calculos=base.map(serie=>{
  const rbt=Fiscal.windowKeys(period).reduce((s,k)=>s+Object.values(serie[k]).reduce((a,b)=>a+b,0),0);
  const {pendente,...amounts}=serie[period];return Fiscal.calc({period,rbt,amounts});
 });
 assert.deepEqual(calculos.map(c=>c.tax),[8500,1150]);
 assert.equal((calculos[0].tax+calculos[1].tax)*100/125000,7.72);
});
