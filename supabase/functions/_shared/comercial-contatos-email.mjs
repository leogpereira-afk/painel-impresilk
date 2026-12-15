import {enderecoUnico} from './pedido-email.mjs';

// A lista já passou pela autorização histórica da carteira. E-mails compartilhados
// por mais de um cliente mantêm os IDs separados para a escolha do vendedor.
export function contatosCarteira(clientes){
  return clientes.flatMap(c=>{
    const email=typeof c.email==='string'?c.email.trim().toLowerCase():'';
    if(!c.id||!enderecoUnico(email))return [];
    return [{id:String(c.id),nome:typeof c.contato==='string'&&c.contato.trim()?c.contato.trim():c.nome,email,empresa:c.nome}];
  });
}
