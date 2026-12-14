import {enderecoUnico} from '../_shared/pedido-email.mjs';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
// A referência do servidor é independente do titular e de suas preferências.
// Nenhum endereço, login ou nome de configuração vem do corpo do pedido.
export async function resolverVinculo(sb,s,lerSegredo){
  if(typeof s.sub!=='string'||!s.sub.trim())return null;
  const vendedor=String(s.vend??'');
  const {data:v,error}=await sb.from('painel_email_vinculos_ativos')
    .select('id,usuario,vendedor,email,credencial_id').eq('usuario',s.sub).eq('vendedor',vendedor).maybeSingle();
  if(error)throw Error('Cadastro indisponível.');
  if(!v||v.usuario!==s.sub||v.vendedor!==vendedor||
     !uuid.test(v.id)||!uuid.test(v.credencial_id)||
     !enderecoUnico(v.email)||!v.email.endsWith('@impresilk.com.br'))return null;
  const segredo='PAINEL_EMAIL_'+v.credencial_id.replaceAll('-','').toUpperCase();
  const senha=lerSegredo(segredo);
  if(typeof senha!=='string'||!senha.trim()||/\p{Cc}/u.test(senha))return {pendente:true};
  return {email:v.email,senha,vinculo:v.id};
}
