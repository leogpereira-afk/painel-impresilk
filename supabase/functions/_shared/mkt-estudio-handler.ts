import { lerBaseComercial } from './mkt-comercial-base.ts';
import { mesValido, projetarEstudio, secoes, visaoPermitida, validarAlteracao } from './mkt-estudio.mjs';
import { ehDirecaoMarketing } from './marketing.mjs';

type Contexto = {sessao:any, papel:string, identificado:boolean};
export async function atenderEstudio(sb:any, b:any, ctx:Contexto, json:(x:any,status?:number)=>Response){
  const {sessao,papel,identificado}=ctx;
  const comercial=ehDirecaoMarketing(sessao);
  const gestao=papel==='gestao';
  const editar=identificado && (gestao||papel==='marketing');
  const escrita=b.action==='salvarEstudio';
  if(!mesValido(b.mes))return json({erro:'Selecione um mês válido.'},400);
  if(escrita && (!editar || (!comercial && b.patch?.oportunidades!==undefined)))return json({erro:'Acesso insuficiente para esta edição.'},403);
  const chaves=secoes.filter((k:string)=>comercial||k!=='oportunidades');
  const r=await sb.from('painel_mkt_estudio').select('id,conteudo,versao').in('id',chaves);
  if(r.error) return json({erro:'Não foi possível ler o planejamento. Os canais continuam disponíveis.'},503);
  const {dados,versoes}=projetarEstudio(r.data,{comercial,gestao:escrita || gestao});
  let base:any=null;
  const avisos:string[]=[];
  if(comercial && (!escrita || b.patch?.oportunidades)){
    try{ base=await lerBaseComercial(sb,sessao,b.mes,dados.oportunidades); }
    catch{ avisos.push('Comercial indisponível. Verifique a sincronização das ordens e propostas.'); }
  }
  if(!escrita){
    let edicoes:any[]=[];
    if(comercial||sessao.perms?.includes('campanhas')){
      const lista=await sb.from('painel_registros').select('id,nome:registro->>nome,ano:registro->>ano,desde:registro->>desde,ate:registro->>ate').eq('colecao','campanhas').order('id').limit(1000);
      if(!lista.error) edicoes=lista.data||[];
      if(lista.error || edicoes.length===1000) avisos.push('A lista de edições pode estar incompleta.');
    }
    return json({ok:true,dados:{...dados,edicoes},versoes,base,avisos,comercial,editar,gestao});
  }
  const patch=b.patch, quem=sessao.sub;
  if(!patch || typeof patch!=='object' || Object.keys(patch).some(k=>!chaves.includes(k)))return json({erro:'Área inválida.'},400);
  const conflito=()=>json({erro:'Outra pessoa alterou estes dados. Atualize antes de gravar novamente.'},409);
  if(Object.keys(patch).some(k=>versoes[k]!==b.versoes?.[k]))return conflito();
  let validado;
  try{validado=validarAlteracao(patch,dados,{comercial,gestao,editar,quem,base,agora:new Date().toISOString()});}
  catch(e){return json({erro:e instanceof Error && !(e instanceof TypeError) ?e.message:'Registro inválido. Confira os campos.'},422);}
  const salvo=await sb.rpc('painel_mkt_estudio_salvar',{p_patch:validado,p_versoes:b.versoes,p_quem:quem});
  if(salvo.error?.message==='versao_estudio')return conflito();
  if(salvo.error)return json({erro:'Alteração não confirmada. Recarregue para conferir.'},503);
  return json({ok:true,patch:visaoPermitida(validado,{comercial,gestao}),versoes:salvo.data,...(base?{base}:{})});
}
