import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {randomUUID} from 'node:crypto';

const js=buildSync({entryPoints:['supabase/functions/painel-pcp-comercial/fila.mjs'],
  platform:'node',bundle:true,format:'esm',write:false}).outputFiles[0].text;
const {executarPcp}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

const agora='2026-12-22T15:00:00Z';
const conta={usuario:'op',autor:'Equipe',podeMover:true,podeAnotar:true,geral:true,
  escopo:{ids:null,nomes:['venda a'],vendedores:[{nome:'Venda A',id:'v1'}]}};
const vendedor={...conta,geral:false,podeMover:false,escopo:{...conta.escopo,ids:['v1']}};
const modelo={pcpId:'interno01',numero:'101',chave:'pcp:teste',carimbo:agora,
  statusERP:'PRODUCAO',abertaMubisys:true,cliente:'Loja',vendedor:'Venda A'};
const causa={motivo:' Placa menor que o projeto ',setor:'Corte e usinagem'};
const painel={action:'retrabalhos'};
const detalhe={action:'detalhe',id:modelo.chave};
function banco(ordens=[{...modelo}]) {
  const gravadas=[],leituras=[];
  const sb={
    async rpc(nome,p){
      if(nome==='painel_pcp_comercial_fila'){
        const itens=ordens.filter(o=>!p.p_id||p.p_id===o.chave)
          .filter(o=>!p.p_desde||!o.finalizadaEm||o.finalizadaEm.slice(0,10)>=p.p_desde)
          .map(o=>({...o,diario:p.p_id?o.diario:undefined}));
        return {data:{ordens:itens,temBase:true}};
      }
      assert.equal(nome,'painel_pcp_comercial_gravar');
      const o=ordens.find(o=>o.chave===p.p_id);
      assert.deepEqual(o.diario??null,p.p_anterior);
      const d=p.p_registro;
      gravadas.push(d);
      Object.assign(o,{diario:d,origemId:d.origemId,rev:d.rev,ajuste:d.ajuste});
      return {data:d};
    },
    from(tabela){
      assert.equal(tabela,'painel_registros');
      return {
        select(cols){assert.doesNotMatch(cols,/observacoes|\*/);return this},
        eq(c,v){assert.equal(c,'colecao');assert.equal(v,'pcp_comercial');return this},
        in(c,ids){
          assert.equal(c,'id');
          leituras.push(ids);
          const data=ordens.filter(o=>o.diario&&ids.includes(o.legado?o.numero:o.chave)).map(o=>({
            id:o.legado?o.numero:o.chave,origemId:o.diario.origemId,
            rev:o.diario.rev,movimentacoes:o.diario.movimentacoes,
          }));
          return {data};
        }
      };
    },
  };
  const rodar=(b,a=conta,em=agora)=>executarPcp(sb,a,b,em);
  async function mover(etapa,campos={},a=conta,em=agora){
    const {ordem}=await rodar(detalhe,a,em);
    const pedido={...detalhe,action:'mover',etapa,versao:ordem.versao,chave:randomUUID(),...campos};
    return {pedido,...await rodar(pedido,a,em)};
  }
  return {rodar,mover,gravadas,ordens,leituras};
}

test('a entrada exige motivo escrito, setor permitido e permissão para movimentar',async()=>{
  const b=banco();
  for(const campos of [{},{setor:'Dobra'},{motivo:'Ajuste'}, {...causa,setor:'Inventado'},
    {...causa,tipoFalha:'Inventada'},...['   ','\u200b','---','\0x','x'.repeat(501),33,{}].map(motivo=>({...causa,motivo}))]){
    await assert.rejects(b.mover('retrabalho',campos),{status:400});
  }
  await assert.rejects(b.mover('retrabalho',causa,{...conta,podeMover:false}),{status:403});
  assert.equal(b.gravadas.length,0);
  const entrada=await b.mover('retrabalho',{...causa,autor:'Forjado',em:'2000-01-01'});
  assert.equal(entrada.ordem.etapa,'retrabalho');
  assert.deepEqual(entrada.movimentacoes,[{autor:'Equipe',em:agora,de:'producao',para:'retrabalho',eventoId:entrada.pedido.chave,
    setor:causa.setor,tipoFalha:'Sem classificação',motivo:causa.motivo.trim()}]);
  const fila=await b.rodar({action:'listar'});
  assert.equal(fila.ordens[0].motivo,causa.motivo.trim());
  assert.equal(fila.ordens[0].setor,causa.setor);
  assert.equal(fila.ordens[0].baixaLocal,false);
  await b.rodar(entrada.pedido);
  assert.equal(b.gravadas.length,1);
  for(const mudanca of [{setor:'Dobra'},{motivo:'Outros'},{tipoFalha:'Outro'}]){
    await assert.rejects(b.rodar({...entrada.pedido,...mudanca}),{status:409});
  }
});

test('só a última movimentação própria pode ser desfeita, sem duplicar a ocorrência',async()=>{
  const b=banco();
  const entrada=await b.mover('retrabalho',causa);
  const saida=await b.mover('pronto');
  assert.equal(saida.ordem.motivo,undefined);
  const desfazerDe=saida.pedido.chave;
  const tentativa={...entrada.pedido,chave:randomUUID(),desfazerDe};
  await assert.rejects(b.rodar(tentativa),{status:409});
  await assert.rejects(b.mover('retrabalho',{desfazerDe},{...conta,usuario:'outro'}),{status:409});
  await assert.rejects(b.mover('retrabalho',{desfazerDe:entrada.pedido.chave}),{status:409});
  await assert.rejects(b.mover('producao',{desfazerDe}),{status:409});
  assert.equal((await b.rodar(painel)).ocorrencias[0].emRetrabalho,false);
  const volta=await b.mover('retrabalho',{desfazerDe});
  await b.rodar(volta.pedido);
  assert.equal(volta.ordem.etapa,'retrabalho');
  assert.equal(volta.ordem.motivo,causa.motivo.trim());
  assert.equal(volta.movimentacoes[0].desfaz,true);
  assert.equal(volta.movimentacoes[1].desfeita,true);
  assert.equal(b.gravadas.length,3);
  const {ocorrencias}=await b.rodar(painel);
  assert.equal(ocorrencias.length,1);
  assert.equal(ocorrencias[0].emRetrabalho,true);
  assert.equal(ocorrencias[0].motivo,causa.motivo.trim());
  await assert.rejects(b.mover('pronto',{desfazerDe:volta.pedido.chave}),{status:409});
});

test('anula entrada sem apagar o histórico. Uma nova entrada exige novo motivo',async()=>{
  const b=banco();
  const primeira=await b.mover('retrabalho',causa);
  const desfazerDe=primeira.pedido.chave;
  const volta=await b.mover('producao',{desfazerDe});
  assert.equal(volta.movimentacoes.length,2);
  assert.equal(volta.movimentacoes[1].motivo,causa.motivo.trim());
  assert.deepEqual((await b.rodar(painel)).ocorrencias,[]);
  await assert.rejects(b.mover('retrabalho'),{status:400});
  await b.mover('retrabalho',{...causa,tipoFalha:'Medida incorreta'});
  await b.mover('instalacao');
  await b.mover('retrabalho',{motivo:'Faltou encaixe',setor:'Em apuração',tipoFalha:'Outro'});
  const {ocorrencias}=await b.rodar(painel);
  assert.deepEqual(ocorrencias.map(o=>[o.emRetrabalho,o.tipoFalha]),[[true,'Outro'],[false,'Medida incorreta']]);
});

test('vendedor vê só a própria etapa, sem o painel e os motivos internos, mesmo com parâmetros forjados',async()=>{
  const b=banco([{...modelo},{...modelo,chave:'outra',numero:'202',vendedor:'Venda B'}]);
  await b.mover('retrabalho',causa);
  const lista=await b.rodar({action:'listar',geral:true},vendedor);
  assert.equal(lista.ordens.length,1);
  assert.equal(lista.ordens[0].etapa,'retrabalho');
  assert.equal(lista.ordens[0].podeMover,false);
  const d=await b.rodar(detalhe,vendedor);
  for(const o of [lista.ordens[0],d.ordem,d.movimentacoes[0]]){
    assert.equal(o.motivo,undefined);
    assert.equal(o.setor,undefined);
    assert.equal(o.tipoFalha,undefined);
  }
  await assert.rejects(b.rodar({...painel,geral:true,podeMover:true},vendedor),{status:403});
  assert.equal(b.leituras.length,0);
});

test('o painel separa vínculo ambíguo e legado, preserva as baixas após 72 h',async()=>{
  const b=banco([{...modelo,legado:true,whatsapp:'contato'}, {...modelo,chave:'pcp:privada',numero:'202',
    pcpId:'outra',ambigua:true,vendedor:'Venda B',origemId:'outra',rev:1,ajuste:{},diario:{origemId:'outra',rev:1,
      movimentacoes:[{para:'retrabalho',motivo:'restrito',setor:'Dobra',em:agora}]}},
    {...modelo,chave:'pcp:sem',pcpId:'sem',numero:'303',osOriginal:'202'},
    {...modelo,chave:'pcp:trocada',pcpId:'novo',numero:'404',origemId:'antigo',rev:1,ajuste:{}}]);
  await b.mover('retrabalho',causa);
  Object.assign(b.ordens[0],{abertaMubisys:false,finalizadaEm:agora});
  const depois='2027-01-02T12:00:00Z';
  assert.ok(!(await b.rodar({action:'listar'},conta,depois)).ordens.some(o=>o.numero==='101'));
  const r=await b.rodar({...painel,geral:true,vendedor:'Venda B'},conta,depois);
  assert.equal(r.consultadoEm,depois);
  assert.doesNotMatch(JSON.stringify(r),/contato|interno01|restrito|Venda B|404|usuario|chave/);
  assert.equal(r.ocorrencias.length,2);
  const registrada=r.ocorrencias.find(o=>o.numero==='101'),sem=r.ocorrencias.find(o=>o.numero==='303');
  assert.equal(registrada.em,agora);
  assert.equal(registrada.semRegistro,false);
  assert.equal(registrada.emRetrabalho,false);
  assert.equal(sem.semRegistro,true);
  assert.equal(sem.em,null);
  assert.equal(sem.emRetrabalho,true);
  assert.equal(b.leituras.length,1);
  assert.ok(!b.leituras.flat().includes('pcp:privada'));
  b.ordens[0].diario.rev+=1;
  await assert.rejects(b.rodar(painel,conta,depois),{status:409});
});

test('somente os 90 dias de entradas locais, sem depender da janela de Finalizado',async()=>{
  const b=banco();
  await b.mover('retrabalho',causa,conta,'2026-09-24T02:59:59Z');
  await b.mover('producao',{},conta,'2026-09-24T02:59:59Z');
  await b.mover('retrabalho',{...causa,setor:'Medição'},conta,'2026-09-24T03:00:00Z');
  const r=await b.rodar(painel);
  assert.deepEqual(r.ocorrencias.map(o=>o.setor),['Medição']);
});

test('baixa local só sinaliza O.S. ainda aberta. Atualização de origem invalida o ajuste anterior',async()=>{
  const b=banco([{...modelo,baixaLocalEm:agora}]);
  const entrada=await b.mover('retrabalho',causa);
  assert.equal(entrada.ordem.baixaLocal,true);
  b.ordens[0].statusERP='PENDENTE';
  const {ordem}=await b.rodar(detalhe);
  assert.equal(ordem.etapa,'aguardando');
  assert.equal(ordem.motivo,undefined);
  assert.equal((await b.rodar(painel)).ocorrencias[0].emRetrabalho,false);
  Object.assign(b.ordens[0],{abertaMubisys:false,finalizadaEm:agora});
  const fim=await b.rodar(detalhe);
  assert.equal(fim.ordem.etapa,'finalizado');
  assert.equal(fim.ordem.baixaLocal,false);
});

test('o painel dispensa diários sem retrabalho e lê os demais em lotes, inclusive os antigos',async()=>{
  const b=banco();
  await b.mover('pronto');
  assert.deepEqual((await b.rodar(painel)).ocorrencias,[]);
  assert.equal(b.leituras.length,0);
  for(let i=1;i<=123;i++){
    const numero=String(i+200),pcpId='id'+numero;
    const evento={em:agora,autor:'Equipe',de:'producao',para:'retrabalho',chave:randomUUID()};
    b.ordens.push({...modelo,numero,pcpId,chave:'pcp:'+numero,rev:1,origemId:pcpId,ajuste:{etapa:'retrabalho'},
      diario:{rev:1,origemId:pcpId,movimentacoes:[evento]}});
  }
  const {ocorrencias}=await b.rodar(painel);
  assert.equal(ocorrencias.length,123);
  assert.ok(ocorrencias.every(o=>o.semRegistro&&o.em===agora));
  assert.equal(b.leituras.length,4);
  assert.ok(b.leituras.every(lote=>lote.length<=80));
});
