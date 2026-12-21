// Somente na revisão local. A URL escolhe um perfil fictício, nunca o filtro.
import {getOrdensServico,getRecebiveis} from '../services/demo/dados.js';
import {recortarCobrancas} from '../../supabase/functions/_shared/cobranca-escopo.mjs';
import {respostaDemo} from '../services/demo/vendasEmAberto.js';

export function escopoCobrancaDemo(busca=globalThis.location?.search){
  const params=new URLSearchParams(busca);
  return params.get('perfil')==='comercial-carteira'&&params.get('cenario')!=='supervisao'
    ? {tipo:'individual',vendedor:'Ana Exemplo'} : {tipo:'geral'};
}

export function carteiraDemo(busca=globalThis.location?.search){
  const escopoCobranca=escopoCobrancaDemo(busca);
  const ordens=getOrdensServico(), recebiveis=getRecebiveis();
  const resposta={...respostaDemo(),escopoCobranca};
  if(escopoCobranca.tipo==='geral')return {ordens,recebiveis,resposta};

  const propria=recortarCobrancas({ordens,recebiveis,resposta,vendedor:escopoCobranca.vendedor,vendedorId:'101'});
  const cenario=new URLSearchParams(busca).get('cenario');
  if(cenario==='escopo-ausente')delete propria.resposta.escopoCobranca;
  else propria.resposta.escopoCobranca=cenario==='escopo-divergente'?{tipo:'geral'}:escopoCobranca;
  return propria;
}
