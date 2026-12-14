import {API} from '../lib/api.js';
import {comCracha} from '../lib/sessao.js';
import {validarPedidoEmail} from '../../supabase/functions/_shared/pedido-email.mjs';

const incerto='O envio não foi confirmado. Confira a pasta Enviados antes de tentar novamente.';
export async function solicitarEmail(usuario,dados,signal){
  const pedido=['preferencias','silk'].includes(dados.action)?dados:validarPedidoEmail(dados);
  if(import.meta.env.MODE==='review'){
    if(!['ana-exemplo','beatriz-exemplo','bancos-exemplo'].includes(usuario))throw Object.assign(new Error('Seu e-mail ainda não está vinculado ao Painel.'),{codigo:'sem_vinculo'});
    const {previaEmail}=await import('../review/email-comercial.mjs');
    return previaEmail(pedido,usuario);
  }
  const enviando=pedido.action==='enviar';
  let r;
  try{
    r=await comCracha(API+'/painel-email',{
      method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
      body:JSON.stringify({...pedido,usuarioEsperado:usuario}),signal,
    });
  }catch(e){
    throw enviando?new Error(incerto):e;
  }
  const b=await r.json().catch(()=>null);
  if(!r.ok||!b||enviando&&!b.enviado){
    const erro=enviando?incerto:'Não foi possível consultar o e-mail. Tente atualizar a caixa.';
    throw Object.assign(new Error(b?.erro||erro),{codigo:b?.codigo});
  }
  return b;
}
