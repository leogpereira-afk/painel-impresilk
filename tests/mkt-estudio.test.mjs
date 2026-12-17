import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {simular} from '../src/components/marketing/estudio/piloto.js';
import {linkDeCampanha} from '../src/components/marketing/estudio/links.js';
import {validarAlteracao,visaoPermitida} from '../supabase/functions/_shared/mkt-estudio.mjs';
import {indicadores} from '../supabase/functions/_shared/mkt-comercial.mjs';
const {outputFiles}=await build({entryPoints:['supabase/functions/_shared/mkt-estudio-handler.ts'],bundle:true,write:false,platform:'node',format:'esm'});
const {atenderEstudio}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const mes='2027-01', perfil={papel:'gestao',podeMigrar:true};
const partir=()=>structuredClone(simular(perfil));
const autorizacao={comercial:true,editar:true,gestao:true,quem:'direcao',agora:'2027-01-31T20:00:00Z'};
test('projeto realocado mantém código da iniciativa ao mudar de título, uma referência por versão e canal',()=>{
 const p={id:'piloto',projeto:'projeto',titulo:'Inicial',versao:1,mes,instagram:{formato:'Story'}};
 const u=new URL(linkDeCampanha(p,'instagram',237));
 assert.equal(u.searchParams.get('page_id'),'237');
 assert.match(u.searchParams.get('utm_content'),/_story_v2$/);
 assert.equal(linkDeCampanha({...p,titulo:'Novo título'},'instagram',237),u.href);
 assert.equal(linkDeCampanha(p,'email',237),'');
 assert.equal(linkDeCampanha(p,'facebook',777),'');
 const fb=new URL(linkDeCampanha(p,'facebook',237));
 assert.equal(fb.searchParams.get('utm_campaign'),u.searchParams.get('utm_campaign'));
 assert.match(fb.searchParams.get('utm_content'),/_fb_v2$/);
 assert.ok(!fb.href.includes('projeto'));
});
test('P-001 e revisão valem um orçamento, Google Ads não recebe o crédito da segunda venda',()=>{
 const {dados,base}=partir();
 const k=indicadores(dados.oportunidades,base,mes);
 assert.deepEqual(k.funil,[12,9,6,2]);
 assert.deepEqual([k.valor,k.semOrigem,k.total,k.cobertura,k.custo,k.roas],[1000,800,1800,50,33.33,10]);
 const o=dados.oportunidades.find(o=>o.origem==='desconhecida');
 Object.assign(o,{origem:'declarada',canal:'instagram',evidencia:'Atendimento piloto',historico:[{por:'inventado'}]});
 const original=partir().dados;
 const salvo=validarAlteracao({oportunidades:dados.oportunidades},original,{...autorizacao,base});
 const corrigido=salvo.oportunidades.find(x=>x.id===o.id);
 assert.equal(corrigido.historico[0].por,'direcao');
 const depois=indicadores(salvo.oportunidades,base,mes);
 assert.deepEqual([depois.valor,depois.total,depois.cobertura,depois.roas],[1800,1800,100,10]);
});
test('aceite só é gravado junto do projeto. Um novo envio não altera o gasto ou o retorno do Google',()=>{
 const {dados,base}=partir();
 const ctx={...autorizacao,base};
 const r=dados.respostas.find(x=>x.canal==='facebook');
 r.status='Encaminhado';
 const o={...dados.oportunidades[0],id:'projeto-novo',canal:'facebook',canalEntrada:'facebook',respostaId:r.id,contato:r.id,orcamentoIds:['demo-orc7'],ordemIds:[]};
 const patch={respostas:dados.respostas.map(x=>x.id===r.id?{...x,status:'Aceito pelo Comercial'}:x)};
 assert.throws(()=>validarAlteracao(patch,dados,ctx),/junto da oportunidade/);
 const falso={...r,tipo:'Reação'};
 assert.throws(()=>validarAlteracao({oportunidades:[...dados.oportunidades,o]},{...dados,respostas:[falso]},ctx),/Reação/);
 const salvo=validarAlteracao({...patch,oportunidades:[...dados.oportunidades,o]},dados,ctx);
 const k=indicadores(salvo.oportunidades,base,mes);
 assert.deepEqual([k.qualificados,k.custo,k.roas],[7,33.33,10]);
 assert.equal(salvo.oportunidades.at(-1).envioPor,'direcao');
 assert.throws(()=>validarAlteracao({oportunidades:salvo.oportunidades},dados,{...ctx,comercial:false}),/comercial/);
});
test('o backend oculta a carteira e a verba e mantém a verba original após edição do plano',async()=>{
 const {dados}=partir();
 const registros=Object.entries(dados).map(([id,conteudo])=>({id,conteudo,versao:3}));
 const visao=visaoPermitida(dados,{gestao:false,comercial:false});
 const banco={
  from(t){assert.equal(t,'painel_mkt_estudio');return {select:()=>({in:(chave,ids)=>{assert.ok(!ids.includes('oportunidades'));return {data:registros.filter(r=>ids.includes(r.id))};}})};},
  rpc(fn,{p_patch}){assert.equal(fn,'painel_mkt_estudio_salvar');assert.equal(p_patch.planos[mes].verba,180);return {data:{planos:4}};},
 };
 const chamar=(b,papel='marketing',identificado=true)=>atenderEstudio(banco,{mes,...b},{papel,identificado,sessao:{perms:['marketing'],sub:'teste'}},(x,status=200)=>({...x,status}));
 const leitura=await chamar({action:'estudio'});
 assert.equal(leitura.dados.oportunidades,undefined);
 assert.equal(leitura.dados.planos[mes].verba,null);
 assert.equal(leitura.base,null);
 visao.planos[mes].objetivo='Revisar fotos';
 const pedido={action:'salvarEstudio',versoes:{planos:3},patch:{planos:visao.planos}};
 const salvo=await chamar(structuredClone(pedido));
 assert.equal(salvo.status,200);
 assert.equal(salvo.patch.planos[mes].verba,null);
 assert.equal((await chamar({...pedido,versoes:{planos:2}})).status,409);
 assert.equal((await chamar(pedido,'visualizacao')).status,403);
 assert.equal((await chamar(pedido,'marketing',false)).status,403);
 assert.equal((await chamar({...pedido,patch:{oportunidades:[]}})).status,403);
 visao.planos[mes].verba=42;
 assert.equal((await chamar(pedido)).status,422);
});
test('plano incompleto, tentativa de aprovar mídia e capacidade sem horas não passam no servidor',()=>{
 const {dados}=partir();
 const plano={...dados.planos[mes],pcp:true};
 assert.throws(()=>validarAlteracao({planos:{[mes]:plano}},dados,autorizacao),/horas/);
 assert.throws(()=>validarAlteracao({planos:{[mes]:{...plano,pcp:false,trilhas:[]}}},dados,autorizacao));
 const proposta={id:'p',mes,prazo:'2027-01-11',status:'aprovada',titulo:'Ideia',evidencia:'Análise',risco:'Baixo volume',responsavel:'Equipe',resultado:''};
 assert.throws(()=>validarAlteracao({recomendacoes:[proposta]},dados,{...autorizacao,gestao:false}),/gestão/);
});
