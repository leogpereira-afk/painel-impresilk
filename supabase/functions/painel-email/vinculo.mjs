import {enderecoUnico} from '../_shared/pedido-email.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const valido=v=>typeof v.id==='string'&&uuid.test(v.id)&&enderecoUnico(v.email)&&v.email.endsWith('@impresilk.com.br');

// A referência do servidor é independente do titular e de suas preferências.
// Nenhum endereço, login ou nome de configuração vem do corpo do pedido.
export async function resolverVinculo(sb,s,lerSegredo){
  if(typeof s.sub!=='string'||!s.sub.trim())return null;
  const vendedor=String(s.vend??'');
  const {data:v,error}=await sb.from('painel_email_vinculos_ativos')
    .select('id,usuario,vendedor,email,credencial_id').eq('usuario',s.sub).eq('vendedor',vendedor).maybeSingle();
  if(error)throw Error('Cadastro indisponível.');
  if(!v||v.usuario!==s.sub||v.vendedor!==vendedor||!valido(v))return null;
  return conectar(v,lerSegredo);
}

function conectar(v,lerSegredo){
  if(typeof v.credencial_id!=='string'||!uuid.test(v.credencial_id))return null;
  const segredo='PAINEL_EMAIL_'+v.credencial_id.replaceAll('-','').toUpperCase();
  const senha=lerSegredo(segredo);
  if(typeof senha!=='string'||!senha.trim()||/\p{Cc}/u.test(senha))return {pendente:true};
  return {email:v.email,senha,vinculo:v.id};
}

function diretor(s){
  return s?.master===true&&typeof s.sub==='string'&&!!s.sub.trim();
}
function consulta(sb,s,colunas){
  return sb.from('painel_email_caixas_direcao').select(colunas)
    .eq('diretor',s.sub).eq('vendedor_diretor',String(s.vend??''));
}

export async function listarCaixas(sb,s){
  if(!diretor(s))return [];
  const {data,error}=await consulta(sb,s,'leitor_id,id,nome,email');
  if(error)throw Error('Consulta indisponível.');
  const caixas=(data||[]).filter(valido).map(v=>({
    id:v.id,nome:v.nome,email:v.email,propria:v.id===v.leitor_id,
  }));
  if(!caixas.some(c=>c.propria))return [];
  return caixas.sort((a,b)=>Number(b.propria)-Number(a.propria)||a.nome.localeCompare(b.nome,'pt-BR'));
}

export async function consultarCaixa(sb,s,id,acao,lerSegredo){
  if(!diretor(s)||typeof id!=='string'||!uuid.test(id)||!['pastas','listar','buscar','ler'].includes(acao))return null;
  const {data:v,error}=await consulta(sb,s,'leitor_id,id,email,credencial_id').eq('id',id).maybeSingle();
  if(error)throw Error('Consulta indisponível.');
  if(!v||v.id!==id||!uuid.test(v.leitor_id)||v.leitor_id===id||!valido(v))return null;
  const conta=conectar(v,lerSegredo);
  if(!conta||conta.pendente)return conta;
  const log=await sb.from('painel_email_consultas').insert({leitor_id:v.leitor_id,caixa_id:id,acao});
  if(log.error)throw Error('Consulta indisponível.');
  return {...conta,somenteLeitura:true};
}
