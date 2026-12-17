import test from 'node:test';
import assert from 'node:assert/strict';
import {agregar} from '../scripts/lib/fiscal-mubi.mjs';
const nota={id:1,serie:1,numero:'10',status:'Aprovada',data_emissao:'2026-12-03',
  emitente_cnpj:'00.000.000/0001-00',tipo:'Saída',finalidade:'NF-e normal',
  cfop:5101,itens:[{cfop:5101}],valor_total:32.51,valor_descontos:7.50,destinatario:'NOME PRIVADO'};
const gerar=(produtos,servicos=[])=>agregar({desde:'2026-12-01',ate:'2026-12-17',produtos,servicos}).linhas;
test('emissor vem do documento, considera o total final e só repassa os totais',()=>{
 const rows=gerar([nota,{...nota,emitente_cnpj:'00000000000200',id:2,itens:[{cfop:5102}]}]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].dados.producao,3251);
 assert.equal(rows[1].dados.revenda,3251);
 assert.equal(rows[1].dados.revisar,1);
 assert.ok(!JSON.stringify(rows).includes('PRIVADO'));
});
test('isola venda mista, remessa, cancelamento, rejeição, devolução e complemento',()=>{
 const list=[{itens:[{cfop:5101},{cfop:5102}]},{itens:[{cfop:5949}],cfop:5949},{status:'Cancelada'},
  {status:'Denegada'},{tipo:'Entrada'},{finalidade:'NF-e complementar'},{data_cancelamento:'2026-12-03'}];
 const [{dados:d}]=gerar(list.map((o,j)=>({...nota,...o,id:j+1,numero:j+1})));
 assert.deepEqual([d.nfe,d.outras,d.canceladas,d.excluidas,d.revisar],[1,3251,2,4,1]);
});
test('NFS-e não usa valor_faturado zerado ou a retenção como receita',()=>{
 const [{dados:d}]=gerar([nota],[{...nota,valor_faturado:0,valor_retencao_iss:2,valor_retencao:2,data_competencia:'2026-11-02'}]);
 assert.deepEqual([d.nfe,d.nfse,d.servicos,d.retencoes,d.competencia],[1,1,3251,200,1]);
});
test('duplicidade, período, ausência de identificação e valor inválido interrompem o lote',()=>{
 for(const patch of [{id:1,numero:2},{id:2,numero:nota.numero},{data_emissao:'2026-12-18'},{emitente_cnpj:null},{valor_total:null},{valor_total:-1}])
  assert.throws(()=>gerar([nota,{...nota,id:3,numero:3,...patch}]), JSON.stringify(patch));
});
