import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {buildSync} from 'esbuild';

const js=buildSync({entryPoints:['supabase/functions/painel-pcp-comercial/fila.mjs'],
  platform:'node',format:'esm',bundle:true,write:false}).outputFiles[0].text;
const {executarPcp}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const agora='2026-12-23T12:00:00Z';
const gestao={geral:true,podeMover:true,podeAnotar:true,autor:'Quem registrou',usuario:'op',
  escopo:{ids:null,vendedores:[]}};
const vendedor={...gestao,geral:false,podeMover:false,escopo:{ids:['v'],nomes:['venda'],vendedores:[]}};
const ficha={id:'rh-1',nome:'Nome em comum',area:'Operações',cargo:'Técnico'};
const colaborador={id:ficha.id,nome:ficha.nome,areaId:'area',cargoId:'cargo',empresa:'Impresilk',statusId:'ativo'};
const motivo={setor:'Pintura',motivo:'Cor diferente da aprovada'};
function base(){
  const rh={status:[{id:'ativo',contaComoAtivo:'true'},{id:'inativo',contaComoAtivo:'false'}],
    areas:[{id:'area',nome:ficha.area}],cargos:[{id:'cargo',nome:ficha.cargo}],
    colaboradores:[{...colaborador,cpf:'oculto',email:'oculto'},{...colaborador,id:'rh-2'},
      {...colaborador,id:'rh-3',dataDesligamento:agora},{...colaborador,id:'rh-4',statusId:'inativo'},
      {...colaborador,id:'rh-5',empresa:'Outra'}, {...colaborador,id:'rh-6',apagado:true}]};
  const o={numero:'100',chave:'pcp:a',pcpId:'a',carimbo:agora,vendedor:'Venda',abertaMubisys:true,statusERP:'PRODUCAO'};
  const chamadas=[];
  let gravacoes=0;
  const sb={
    async rpc(nome,p) {
      if(nome==='painel_pcp_comercial_fila')return {data:{temBase:true,ordens:[{...o,diario:p.p_id?o.diario:undefined}]}};
      assert.equal(nome,'painel_pcp_comercial_gravar');
      assert.deepEqual(p.p_anterior,o.diario??null);
      const d=p.p_registro;
      Object.assign(o,{diario:d,ajuste:d.ajuste,origemId:d.origemId,rev:d.rev});
      gravacoes++;
      return {data:d};
    },
    from(t){
      const filtros={};
      return {
        select(cols) {
          if(t==='registros'){
            chamadas.push(t);
            assert.doesNotMatch(cols,/cpf|contato|telefone|foto|salario|email|\*|(?:^|,)registro(?:,|$)/i);
          }else assert.match(cols,/atribuicoes:registro->atribuicoes/);
          return this;
        },
        eq(k,v){filtros[k]=v;return this;},
        order(c){assert.equal(c,'id');return this;},
        range(inicio,fim){
          assert.equal(t,'registros');
          assert.equal(filtros.apagado,false);
          if(filtros.colecao==='colaboradores')assert.equal(filtros['registro->>empresa'],'Impresilk');
          const l=rh[filtros.colecao];
          if(!l)return {error:{code:500}};
          return {data:l.filter(p=>!p.apagado&&(!filtros.id||filtros.id===p.id)).slice(inicio,fim+1)};
        },
        in(_,ids){
          assert.equal(t,'painel_registros');
          return {data:ids.includes(o.chave)?[{...o.diario,id:o.chave}]:[]};
        },
      };
    },
  };
  const ler=(pedido,quem=gestao)=>executarPcp(sb,quem,pedido,agora);
  const detalhe=(quem)=>ler({action:'detalhe',id:o.chave},quem);
  const painel=async(quem)=>(await ler({action:'retrabalhos'},quem)).ocorrencias;
  async function comando(campos,quem){
    const {ordem}=await detalhe();
    const p={id:o.chave,versao:ordem.versao,chave:randomUUID(),...campos};
    return {p,...await ler(p,quem)};
  }
  const mover=(etapa='retrabalho',campos={})=>comando({action:'mover',etapa,...motivo,...campos});
  const corrigir=(eventoId,responsavelId,campos={},quem)=>comando({action:'atribuir',eventoId,responsavelId,justificativa:'Revisão da evidência',...campos},quem);
  return {o,rh,chamadas,ler,detalhe,painel,mover,corrigir,get gravacoes(){return gravacoes;}};
}
test('diretório mínimo do RH exige permissão de movimentação e mantém homônimos separados',async()=>{
  const b=base(),pedido={action:'pessoas'};
  await assert.rejects(b.ler({...pedido,podeMover:true},vendedor),{status:403});
  await assert.rejects(b.ler(pedido,{...gestao,podeMover:false}),{status:403});
  assert.equal(b.chamadas.length,0);
  const {pessoas}=await b.ler(pedido);
  assert.deepEqual(pessoas,[ficha,{...ficha,id:'rh-2'}]);
  b.rh.colaboradores.push(...Array.from({length:500},(_,i)=>({...colaborador,id:'teste-'+i})));
  assert.equal((await b.ler(pedido)).pessoas.length,502);
  b.rh.colaboradores.push({...colaborador});
  await assert.rejects(b.ler(pedido),{status:503});
  b.rh.colaboradores=null;
  await assert.rejects(b.ler(pedido),{status:503});
});
test('grava somente dados validados da ficha, conserva o retrato histórico e trata repetição com segurança',async()=>{
  const b=base();
  for(const responsavelId of ['','rh-3','rh-4','rh-5','rh-6','outro',{},2]){
    await assert.rejects(b.mover('retrabalho',{responsavelId}),{status:400});
  }
  assert.equal(b.gravacoes,0);
  const m=await b.mover('retrabalho',{responsavelId:ficha.id,responsavel:{nome:'Forjado'}});
  assert.deepEqual(m.movimentacoes[0].responsavel,ficha);
  assert.equal(m.movimentacoes[0].autor,gestao.autor);
  assert.equal(m.movimentacoes[0].eventoId,m.p.chave);
  assert.doesNotMatch(JSON.stringify(m.ordem),/Nome em comum|rh-1|Forjado/);
  b.rh.colaboradores=null;
  await b.ler(m.p);
  assert.equal(b.gravacoes,1);
  await assert.rejects(b.ler({...m.p,responsavelId:'rh-2'}),{status:409});
  const [ocorrencia]=await b.painel();
  assert.deepEqual(ocorrencia.responsavel,ficha);
  assert.equal(ocorrencia.eventoId,m.p.chave);
  assert.equal((await b.painel({...gestao,podeMover:false}))[0].eventoId,undefined);
  await assert.rejects(b.painel(vendedor),{status:403});
  assert.doesNotMatch(JSON.stringify(await b.detalhe(vendedor)),/Nome em comum|rh-1|eventoId|responsavel|atribuicoes/);
});
test('atribuições posteriores corrigem só a ocorrência indicada, sem mover, reiniciar ou alterar o evento original',async()=>{
  const b=base();
  const m=await b.mover();
  const original=structuredClone(b.o.diario.movimentacoes[0]);
  assert.equal(m.movimentacoes[0].responsavel,undefined);
  await b.mover('pronto');
  const nova=await b.mover('retrabalho',{responsavelId:'rh-2'});
  const antes=structuredClone(b.o.diario.ajuste);
  const corrigida=await b.corrigir(m.p.chave,ficha.id);
  assert.deepEqual(b.o.diario.movimentacoes[2],original);
  assert.deepEqual(b.o.diario.ajuste,antes);
  assert.equal(corrigida.ordem.etapa,nova.ordem.etapa);
  const historico=corrigida.movimentacoes.find(h=>h.eventoId===m.p.chave);
  assert.deepEqual(historico.responsavel,ficha);
  assert.deepEqual(historico.atribuicoes,[{autor:gestao.autor,em:agora,anterior:null,responsavel:ficha,justificativa:'Revisão da evidência'}]);
  await b.ler(corrigida.p);
  await assert.rejects(b.ler({...corrigida.p,responsavelId:'rh-2'}),{status:409});
  await assert.rejects(b.ler({...corrigida.p,chave:randomUUID(),responsavelId:'rh-2'}),{status:409});
  assert.equal(b.gravacoes,4);
  assert.deepEqual((await b.painel()).map(o=>o.responsavel.id),['rh-2','rh-1']);
  const outra=await b.corrigir(m.p.chave,'rh-2');
  assert.deepEqual(outra.movimentacoes[2].atribuicoes[0].anterior,ficha);
  await b.corrigir(m.p.chave,null);
  assert.equal((await b.painel())[1].responsavel,undefined);
  assert.doesNotMatch(JSON.stringify(await b.detalhe(vendedor)),/rh-1|rh-2|evidência|Nome em comum|atribuicoes/);
});
test('não aceita atribuições sem gestão PCP, justificativa, edição efetiva ou ocorrência válida',async()=>{
  const b=base();
  const m=await b.mover('retrabalho',{responsavelId:ficha.id});
  for(const perfil of [vendedor,{...gestao,podeMover:false},{...gestao,geral:false,escopo:vendedor.escopo}]){
    await assert.rejects(b.corrigir(m.p.chave,'rh-2',{},perfil),{status:403});
  }
  for(const justificativa of [' ','...','A'.repeat(501)]){
    await assert.rejects(b.corrigir(m.p.chave,'rh-2',{justificativa}),{status:400});
  }
  await assert.rejects(b.corrigir(m.p.chave,ficha.id),{status:400});
  await assert.rejects(b.corrigir(m.p.chave,undefined),{status:400});
  await assert.rejects(b.corrigir(m.p.chave,'rh-4'),{status:400});
  await assert.rejects(b.corrigir(randomUUID(),ficha.id),{status:409});
  await b.mover('producao',{desfazerDe:m.p.chave});
  await assert.rejects(b.corrigir(m.p.chave,'rh-2'),{status:409});
  assert.deepEqual(await b.painel(),[]);
  assert.equal(b.gravacoes,2);
});

test('desfazer uma saída retoma a pessoa corrigida, sem duplicar contagens ou depender do RH atual',async()=>{
  const b=base();
  const entrada=await b.mover('retrabalho',{responsavelId:ficha.id});
  await b.corrigir(entrada.p.chave,'rh-2');
  b.rh.colaboradores=null;
  const saida=await b.mover('instalacao');
  await b.mover('retrabalho',{desfazerDe:saida.p.chave});
  const painel=await b.painel();
  assert.equal(painel.length,1);
  assert.equal(painel[0].emRetrabalho,true);
  assert.equal(painel[0].responsavel.id,'rh-2');
  assert.equal(painel[0].eventoId,entrada.p.chave);
  await assert.rejects(b.corrigir(entrada.p.chave,ficha.id),{status:503});
  assert.equal(b.gravacoes,4);
});

test('sem motivo legado não recebe responsável. Uma baixa real conserva a ficha e aceita apuração posterior',async()=>{
  const b=base();
  const entrada=await b.mover('retrabalho',{responsavelId:null});
  const legado={...b.o.diario.movimentacoes[0],chave:randomUUID(),motivo:''};
  b.o.diario.movimentacoes.push(legado);
  await assert.rejects(b.corrigir(legado.chave,ficha.id),{status:409});
  Object.assign(b.o,{abertaMubisys:false,finalizadaEm:agora});
  const d=await b.corrigir(entrada.p.chave,ficha.id);
  assert.equal(d.ordem.etapa,'finalizado');
  const painel=await b.painel();
  assert.equal(painel[0].responsavel.id,ficha.id);
  assert.equal(painel[0].emRetrabalho,false);
  assert.equal(painel[1].semRegistro,true);
  assert.equal(painel[1].responsavel,undefined);
  assert.equal(painel[1].eventoId,undefined);
});
