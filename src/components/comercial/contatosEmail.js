import {chamarComercial} from '../../services/comercial.js';
import {getSessao,podeAbrir} from '../../lib/sessao.js';
import {ymdLocal} from '../../lib/format.js';
import {enderecoUnico} from '../../../supabase/functions/_shared/pedido-email.mjs';

export function sessaoAtual(usuario){
  const s=getSessao();
  return s&&s.usuario===usuario&&podeAbrir('orcamentos',s)?s:null;
}

export async function contatosDoEmail(usuario,signal){
  if(!sessaoAtual(usuario))throw Error('Reabra o Comercial com seu acesso.');
  const hoje=ymdLocal(new Date());
  const filtro={de:hoje.slice(0,7)+'-01',ate:hoje,vendedor:'',equipe:'',comparacao:'equivalente'};
  const {contatos}=await chamarComercial('contatosEmail',{filtro},signal);
  if(!sessaoAtual(usuario)||signal.aborted)throw Error('Sessão alterada.');
  // Uma resposta inválida não equivale a uma carteira vazia para a triagem.
  if(!Array.isArray(contatos)||!contatos.every(c=>typeof c?.id==='string'&&c.id&&
    typeof c.nome==='string'&&typeof c.empresa==='string'&&typeof c.email==='string'&&enderecoUnico(c.email)))
    throw Error('Carteira indisponível.');
  return {contatos,filtro};
}
