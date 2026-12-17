import { etapaInicial, statusComando } from '../../supabase/functions/_shared/licitacoes-comando.mjs';
import {dataValida} from './calc/documentos.js';
import { pontuarSilk, simularPreco } from './licitacoes-precos.mjs';
import { indexarOrdens, resumirOrdens } from './licitacoes-execucao.mjs';
import { calcularProntidao } from './prontidao-licitacoes.mjs';
import { situacaoCadastro } from './licitacoes-cadastros.mjs';
import { urlOficialSegura } from './licitacoes-pesquisa.mjs';

export const ETAPAS = {
  identificada:'Identificada', analise:'Em análise', aprovada:'Participação aprovada',
  precificacao:'Precificação', preparada:'Proposta pronta', enviada:'Enviada',
  disputa:'Em disputa', resultado:'Aguardando resultado', classificada:'Classificada',
  adjudicada:'Adjudicada', credenciada:'Credenciada', ganha:'Ganha informada',
  homologada:'Homologada', assinatura:'Assinatura', contratada:'Contratada',
  execucao:'Em execução', recebida:'Recebida', perdida:'Perdida',
  desistencia:'Não participou', suspensa:'Suspensa', cancelada:'Cancelada',
};
export const FASES = {
  'Selecionar':['identificada','analise'],
  'Preparar':['aprovada','precificacao','preparada'],
  'Disputar':['enviada','disputa'],
  'Aguardar resultado':['resultado','classificada','adjudicada','credenciada'],
  'Formalizar':['ganha','homologada','assinatura'],
  'Executar':['contratada','execucao','recebida'],
  'Rever':['perdida','desistencia','suspensa','cancelada'],
};
export const DATAS = {
  esclarecimentoEm:'Esclarecimento', impugnacaoEm:'Impugnação', credenciamentoEm:'Credenciamento',
  propostaEm:'Proposta', sessaoEm:'Sessão', diligenciaEm:'Diligência', recursoEm:'Recurso',
  convocacaoEm:'Convocação',
};
export const normal = v => String(v??'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const hojeBR = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
export function agoraBrasilia(data=new Date()){return hojeBR.format(data).replace(' ','T')}
export const dataBR = v => v ? v.slice(0,10).split('-').reverse().join('/')+(v.length>10?' · '+v.slice(11,16):'') : 'A confirmar';
export const reais = n => Number.isFinite(n) ? n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : '—';
const positivo = n => Number.isFinite(n)&&n>0;
const cent = n => Math.round(n*100);
export function obterComando(item) {
  const c=item.comando||{}, origem=item.origemPesquisa;
  return {...c,versao:1,etapa:ETAPAS[c.etapa]&&statusComando(c.etapa)===item.status ? c.etapa : etapaInicial(item.status),
    processo:origem?.processo||c.processo||item.edital||'',item:origem?.item||c.item||'',lote:origem?.lote||c.lote||'',
    natureza:c.natureza || (/credencia/.test(normal(item.categoria))?'credenciamento':'disputa')};
}
function chaves(item,c){
  const url=urlOficialSegura(c.fonteEdital||item.url);
  const cod=url&&new URL(url).href.match(/^https:\/\/pncp\.gov\.br\/app\/editais\/([a-z0-9]{14})\/(\d{4})\/(\d+)\/?(?:[?#].*)?$/i);
  const proc=normal(c.processo),ent=normal(item.origemPesquisa?.orgao||item.identificacao);
  const base=cod ? 'pncp/'+[cod[1].toUpperCase(),cod[2],Number(cod[3])].join('/') : (ent&&proc?JSON.stringify([ent,proc]):'');
  const parcela=[c.item,c.lote].map(t=>normal(t).replace(/^0+(?=\d+$)/,''));
  return {chaveProcesso:base,identidade:base&&parcela.some(Boolean)?JSON.stringify([base,...parcela]):''};
}
function documentacao(item,c,acervo,hoje){
  if(!acervo?.permitido)return {alerta:'Consulta de documentos restrita'};
  const base=acervo.base;
  if(!base||base.erro||!Array.isArray(base.kits))return {alerta:'Acervo ainda não confirmado'};
  const kits=base.kits.filter(k=>k.licitacaoId===item.id&&k.estado!=='lixeira');
  if(!kits.length)return {alerta:'Vincular o kit do edital'};
  const empresas=new Set(kits.map(k=>k.titularId));
  const titularId=kits[0].titularId;
  if(empresas.size!==1||!titularId||!base.titulares?.some(t=>t.id===titularId))return {alerta:'Conferir empresa do kit'};
  const dataExigida=[c.propostaEm,c.sessaoEm,c.credenciamentoEm].filter(Boolean).sort().pop()?.slice(0,10);
  const r=calcularProntidao({...base,hoje,edital:item,titularId,dataExigida}).todos;
  const vencidos=r.itens.filter(i=>i.estado==='vencido').length;
  return {titularId,total:r.total,atendidos:r.atendidos,vencidos,
    alerta:vencidos?'Renovar '+vencidos+' documento(s) do kit':!r.total?'Conferir requisitos do kit':r.pendentes?r.pendentes+' requisito(s) a conferir':''};
}
export function diferencaPublicada(c){
  const p=c.preco?.referencia,q=c.quantidade,v=c.totalPublicado;
  if(!positivo(p)||!positivo(q)||!positivo(v))return null;
  const delta=p*q-v;
  return Math.abs(delta)>.01+.00005*q+1e-8?cent(delta)/100:0;
}
function marcos(item,c,agora,emPreparo,encerrada,ganha){
  if(encerrada)return [];
  const lista=[],hoje=agora.slice(0,10);
  const add=(tipo,v,preciso=true,passados=true)=>{
    if(!v||!(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v)))return;
    const limite=v.length===10?v+'T23:59':v;
    const venceu=v.length===10?v<hoje:limite<=agora;
    if(passados||!venceu)lista.push({tipo,v,limite,preciso,venceu});
  };
  add('Ação interna',item.acompanhamento?.prazoAcao,false);
  if(emPreparo){
    add('Credenciamento',c.credenciamentoEm);
    add('Proposta',c.propostaEm);
    add('Esclarecimento',c.esclarecimentoEm,true,false);
    add('Impugnação',c.impugnacaoEm,true,false);
  }
  if(!ganha){
    if(['identificada','analise','aprovada','precificacao','preparada','enviada','disputa'].includes(c.etapa)){
      if(c.sessaoEm)add('Sessão',c.sessaoEm);
      else if(!item.origemPesquisa?.pendente&&item.validade)add('Agenda a confirmar',item.validade+(item.hora?'T'+item.hora.slice(0,5):''),false);
    }
    add('Recurso',c.recursoEm);
  }
  add('Diligência',c.diligenciaEm);
  add('Convocação',c.convocacaoEm);
  if(ganha){
    add('Vigência',c.fim,false);
    for(const o of c.ordens||[]){
      if(!o.entregueEm)add('Entrega',o.entregaEm,false);
      if(positivo(o.faturado)&&Number.isFinite(o.recebido)&&o.faturado>o.recebido)add('Recebimento',o.vencimentoEm,false);
    }
  }
  return lista.sort((a,b)=>a.limite.localeCompare(b.limite));
}
function contar(entradas){
 const m=new Map(); for(const k of entradas)if(k)m.set(k,1+(m.get(k)||0));return k=>k&&m.get(k)>1;
}
const proxima={
  identificada:'Ler o objeto e o termo de referência', analise:'Conferir o edital e decidir se vale disputar',
  aprovada:'Validar requisitos e menor remessa', precificacao:'Simular o piso por ordem',
  preparada:'Checar a sala e guardar o recibo de envio', enviada:'Acompanhar a sala',disputa:'Respeitar o piso e acompanhar convocações',
  resultado:'Verificar o resultado oficial', classificada:'Acompanhar habilitação e recursos',adjudicada:'Conferir homologação',
  ganha:'Anexar a evidência do resultado', homologada:'Verificar a convocação', assinatura:'Registrar o instrumento assinado',
  contratada:'Aguardar ordem autorizada', execucao:'Conferir entregas e recebimentos', recebida:'Comparar a margem realizada',
  perdida:'Registrar o motivo e o aprendizado', desistencia:'Registrar o motivo da decisão',suspensa:'Consultar novo aviso',cancelada:'Arquivar evidência',
  credenciada:'Aguardar convocação e ordem formal',
};
export function montarCarteira(itens,{agora=agoraBrasilia(),acervo,cadastros}={}){
 const hoje=agora.slice(0,10),indice=indexarOrdens(itens);
 const base=itens.map(item=>{
   const comando=obterComando(item);
   const contrato=comando.contrato?.trim()&&normal(item.identificacao)?JSON.stringify([normal(item.identificacao),normal(comando.contrato)]):'';
   return {item,comando,contrato,...chaves(item,comando)};
 });
 const repetida=contar(base.map(i=>i.identidade)),contratoComum=contar(base.map(i=>i.contrato));
 const atos=base.flatMap(({item,comando:c,chaveProcesso})=>['propostaEm','sessaoEm','credenciamentoEm'].flatMap(campo=>{
   if(!c[campo]||c[campo]<agora||['ganha','perdida','fora'].includes(item.status)||c.etapa==='suspensa')return [];
   return [{hora:c[campo],id:item.id,chaveProcesso,operador:normal(item.responsavel)}];
 }));
 return base.map(({item,comando:c,identidade,chaveProcesso,contrato})=>{
   const a=item.acompanhamento||{},etapa=c.etapa,orgao=item.origemPesquisa?.orgao||item.identificacao||'Órgão a confirmar';
   const cred=c.natureza==='credenciamento',ganha=item.status==='ganha',perdida=item.status==='perdida';
   const encerrada=perdida||item.status==='fora'||etapa==='recebida';
   const preparo=!encerrada&&!ganha&&['identificada','analise','aprovada','precificacao','preparada'].includes(etapa);
   const duplicada=!!repetida(identidade),mesmoContrato=!!contratoComum(contrato);
   const doc=documentacao(item,c,acervo,hoje);
   const portal=cadastros?.find(p=>p.id===c.cadastroId&&p.id);
   const portalValido=portal&&(!doc.titularId||doc.titularId===portal.titularId)&&portal.situacao==='ativo'&&
     ((dataValida(portal.validade)&&portal.validade>=[hoje,c.propostaEm,c.sessaoEm,c.credenciamentoEm].filter(Boolean).sort().at(-1).slice(0,10))||(!portal.validade&&portal.semVencimento));
   const evidenciado=!!(identidade&&c.situacaoResultado==='homologado'&&c.resultadoEm&&c.resultadoEm<=hoje&&urlOficialSegura(c.fonteResultado));
   const decidida=!!(!duplicada&&!cred&&(ganha||perdida)&&evidenciado);
   const envioComprovado=!!(c.envioEm&&c.envioEm<=agora&&(c.protocolo?.trim()||urlOficialSegura(c.comprovanteUrl)));
   const eventos=marcos(item,c,agora,preparo,encerrada,ganha);
   const faltas=[],impedimentos=[];
   if(duplicada)impedimentos.push('Mesmo processo e item repetidos');
   if(!chaveProcesso)faltas.push('Identificar órgão e processo');
   if(!c.item&&!c.lote)faltas.push('Confirmar item ou lote');
   if(!encerrada){
    if(!item.responsavel?.trim())faltas.push('Definir responsável');
    if(!a.proximaAcao?.trim()||!a.prazoAcao)faltas.push('Combinar ação e prazo interno');
    if(etapa==='suspensa')impedimentos.push('Processo suspenso');
    if(c.situacaoResultado==='anulado')impedimentos.push('Resultado anulado');
    if(c.retificacaoEm&&(!c.conferidoEm||c.conferidoEm<c.retificacaoEm))impedimentos.push('Revisar a retificação mais recente');
    if(c.impedimento?.trim())impedimentos.push(c.impedimento.trim());
    if(c.habilitacao==='impedida')impedimentos.push('Habilitação impedida');
    if(a.checklist?.some(r=>!r.feito))faltas.push('Finalizar o checklist');
    if(preparo){
     if(!c.fonteEdital||!c.conferidoEm||c.conferidoEm>agora)faltas.push('Validar edital e retificações na fonte');
     if(!c.portalUrl)faltas.push('Confirmar sala de participação');
     if(!portalValido)faltas.push(portal?'Verificar acesso ao portal · '+situacaoCadastro(portal,hoje).rotulo:'Vincular cadastro no portal');
     if(!c.habilitacao||c.habilitacao==='pendente')faltas.push('Conferir habilitação');
     if(!c.criterio)faltas.push('Identificar critério do edital');
     if(c.criterio&&c.criterio!=='unitario'&&!cred)faltas.push('Avaliar o critério integral do edital');
     if(cred?!c.credenciamentoEm:!c.propostaEm)faltas.push(cred?'Confirmar fim do credenciamento':'Confirmar limite da proposta');
     if(!cred&&!c.sessaoEm)faltas.push('Confirmar sessão');
     if(!cred&&c.sessaoEm&&c.propostaEm&&c.propostaEm>c.sessaoEm)impedimentos.push('Proposta após a sessão · revisar datas');
     if(!cred&&c.propostaEm&&c.propostaEm<=agora)impedimentos.push('Prazo de proposta encerrado');
     if(c.credenciamentoEm&&c.credenciamentoEm<=agora&&!c.habilitacaoConfirmadaEm)impedimentos.push('Credenciamento encerrado · conferir comprovante');
     if(c.loteCompleto==='sim'&&c.coberturaLote!=='ok')impedimentos.push('Comprovar atendimento ao lote inteiro');
     if(!c.loteCompleto&&(cred||c.lote))faltas.push('Conferir se todo o lote é exigido');
     if(doc.alerta)(doc.vencidos?impedimentos:faltas).push(doc.alerta);
     if(!c.diasEntrega||!c.prazoPagamento)faltas.push('Confirmar entrega e recebimento');
    }
    if(!cred&&item.status==='enviada'&&!envioComprovado)faltas.push('Vincular protocolo de envio');
    if(atos.some(x=>x.id===item.id&&atos.some(y=>x.id!==y.id&&(!x.chaveProcesso||x.chaveProcesso!==y.chaveProcesso)&&(!x.operador||!y.operador||x.operador===y.operador)&&Math.abs(Date.parse(x.hora+'Z')-Date.parse(y.hora+'Z'))<=1800000)))faltas.push('Outra sala em até 30 min · prever apoio');
   }
   if((ganha||perdida)&&!evidenciado)faltas.push('Documentar o resultado oficial por item');
   if(mesmoContrato)faltas.push('Contrato compartilhado · conferir rateio');
   if(perdida&&!c.motivoPerda)faltas.push('Registrar o motivo da perda');
   const delta=diferencaPublicada(c);
   if(delta)impedimentos.push('Total publicado diverge da quantidade × preço');
   const preco=simularPreco(c.preco,c.natureza);
   const restricoes=[...impedimentos,...(preparo?faltas:[])];
   const silk=pontuarSilk(c,impedimentos);
   if(preparo&&faltas.length&&!silk.bloqueios.length)silk.recomendacao='Completar análise';
   const financeiro=resumirOrdens(c,hoje,indice);
   const bloqueios=[...new Set([...impedimentos,...(preparo?(silk.bloqueios||[]).filter(b=>!faltas.includes(b)):[])])];
   const pendencias=[...new Set([...faltas,...(preparo?silk.pendencias||[]:[]),...(ganha?financeiro.pendencias||[]:[])])].filter(b=>!bloqueios.includes(b));
   const ev=eventos[0],prazo=ev?.v||'',tipoPrazo=ev?.tipo||'';
   const data=c.resultadoEm||c.propostaEm?.slice(0,10)||c.credenciamentoEm?.slice(0,10)||c.sessaoEm?.slice(0,10)||c.dataBase||item.validade||a.prazoAcao||'';
   const prioridade=encerrada?'Encerrada':ev?.venceu||bloqueios.length?'Urgente':prazo.slice(0,10)===hoje?'Hoje':pendencias.length||prazo?'Planejar':'Acompanhar';
   const regular=!duplicada&&ganha&&!mesmoContrato&&c.situacaoResultado!=='anulado';
   const referencia=delta||duplicada||c.totalPublicado===0?null:positivo(c.totalPublicado)?c.totalPublicado:positivo(c.quantidade)&&positivo(c.preco?.referencia)?cent(c.quantidade*c.preco.referencia)/100:null;
   return {item,comando:c,orgao,processo:c.processo,chaveProcesso,produto:c.produto||item.nome,etapa,rotulo:ETAPAS[etapa],
     prazo,tipoPrazo,eventos,data,prioridade,preco,silk,financeiro,doc,portalValido,bloqueios,pendencias,ganha,perdida,decidida,duplicada,envioComprovado,
     preparo,evidenciado,cred,referencia,mesmoContrato,restricoes,valorGanho:ganha&&decidida&&positivo(c.valorVencedor)?c.valorVencedor:null,
     contratado:regular&&c.tipoContrato!=='ata'&&c.contrato?.trim()&&positivo(a.valorContratado)?a.valorContratado:null,
     proximaAcao:a.proximaAcao||bloqueios[0]||pendencias[0]||proxima[etapa]};
 });
}
export function somar(linhas,ler){
  const valores=linhas.filter(l=>!l.duplicada&&l.comando.situacaoResultado!=='anulado').map(ler).filter(Number.isFinite);
  return {valor:valores.length?valores.reduce((s,v)=>s+cent(v),0)/100:null,n:valores.length};
}
export function indicadores(linhas){
 const unicas=linhas.filter(l=>!l.duplicada),decididas=unicas.filter(l=>l.decidida);
 const vitorias=decididas.filter(l=>l.ganha).length;
 const exec=unicas.filter(l=>l.ganha&&l.comando.situacaoResultado!=='anulado');
 const r={processos:new Set(unicas.map(l=>l.chaveProcesso).filter(Boolean)).size,identificados:unicas.filter(l=>l.chaveProcesso).length,
  itens:unicas.length,repetidas:linhas.length-unicas.length,ativas:unicas.filter(l=>l.preparo).length,
  decididas:decididas.length,vitorias,taxa:decididas.length?100*vitorias/decididas.length:null,ganhas:exec.length,
  urgentes:unicas.filter(l=>['Urgente','Hoje'].includes(l.prioridade)).length,envios:unicas.filter(l=>l.envioComprovado&&!l.cred).length,
  referencia:somar(unicas.filter(l=>l.preparo),l=>l.referencia),homologado:somar(exec,l=>l.valorGanho),
  ata:somar(exec,l=>!l.mesmoContrato&&l.comando.tipoContrato==='ata'?l.comando.valorAta:null),contratado:somar(exec,l=>l.contratado)};
 for(const k of ['solicitado','executado','faturado','recebido','custoReal','aFaturar','aReceber','parado','vencido'])r[k]=somar(exec,l=>l.financeiro[k]);
 return r;
}
export function filtrarCarteira(linhas,f={},hoje=agoraBrasilia().slice(0,10)){
 const q=normal(f.busca).split(' ').filter(Boolean);
 const periodo=f.periodo||'tudo';
 const inicio=periodo==='mes'?hoje.slice(0,7)+'-01':periodo==='ano'?hoje.slice(0,4)+'-01':
  periodo==='semestre'?hoje.slice(0,4)+(hoje.slice(5,7)<='06'?'-01-01':'-07-01'):f.de||'';
 const fim=periodo==='mes'?hoje.slice(0,7)+'-31':periodo==='ano'?hoje.slice(0,4)+'-12-31':
  periodo==='semestre'?hoje.slice(0,4)+(hoje.slice(5,7)<='06'?'-06-30':'-12-31'):f.ate||'';
 const ordem=['Urgente','Hoje','Planejar','Acompanhar','Encerrada'];
 return linhas.filter(l=>{
  const {item:i,comando:c}=l;
  const texto=normal([l.orgao,l.processo,c.item,c.lote,c.codigoItem,l.produto,i.nome,c.municipio,c.uf,c.vencedor,i.responsavel,i.categoria].join(' '));
  const data=f.base==='resultado'?c.resultadoEm:f.base==='proposta'?c.propostaEm?.slice(0,10):f.base==='captacao'?c.dataBase:l.data;
  if(periodo==='semData'&&data)return false;
  if(!['tudo','semData'].includes(periodo)&&(!data||data<inicio||(fim&&data>fim)))return false;
  return q.every(t=>texto.includes(t))&&(!f.responsavel||f.responsavel===(i.responsavel||'A definir'))&&
    (!f.etapa||l.etapa===f.etapa)&&(!f.urgente||['Urgente','Hoje'].includes(l.prioridade))&&(!f.risco||l.bloqueios.length||l.pendencias.length)&&
    (!f.escopo||({preparo:l.preparo,envio:l.envioComprovado&&!l.cred,ganhas:l.ganha&&l.comando.situacaoResultado!=='anulado',decididas:l.decidida,perdidas:l.perdida&&l.comando.situacaoResultado!=='anulado',parado:l.ganha&&!l.duplicada&&l.comando.situacaoResultado!=='anulado'&&l.financeiro.parado>0})[f.escopo]);
 }).sort((a,b)=>{
  if(f.ordem==='preco')return (b.referencia??-1)-(a.referencia??-1);
  if(f.ordem==='nota')return (b.silk.nota??-1)-(a.silk.nota??-1);
  if(f.ordem==='novas')return b.data.localeCompare(a.data);
  return (f.ordem==='prazo'?0:ordem.indexOf(a.prioridade)-ordem.indexOf(b.prioridade))||(a.prazo||'9999').localeCompare(b.prazo||'9999');
 });
}
