import {enderecoUnico} from '../../../supabase/functions/_shared/pedido-email.mjs';

export function emailDoCliente(consulta,clienteId){
  const cliente=consulta?.cliente;
  if(consulta?.autorizado!==true||clienteId==null||cliente?.id==null||
    !String(clienteId).trim()||String(cliente.id)!==String(clienteId))return null;
  if(typeof cliente.email!=='string'||/[\r\n]/.test(cliente.email))return null;
  const endereco=cliente.email.trim();
  return enderecoUnico(endereco)?{endereco}:null;
}
