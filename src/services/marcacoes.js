import { confirmarGravacao } from '../lib/config-sincronizacao.js';
import { comCracha, mensagemDoStatus, podeAbrir } from "../lib/sessao.js";

import { API } from "../lib/api.js";

const BASE = `${API}/painel-config`;

async function chamar(action, corpo) {
  const resp = await comCracha(BASE, {
    method: "POST",
    // keepalive: o botao "Chamar" grava e MANDA a pessoa para o WhatsApp no
    // mesmo gesto. Sem isto o navegador (o iPhone principalmente) descarta o
    // pedido ao jogar a aba para o fundo, e "eu chamei" nunca vira fato.
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...corpo }),
  });
  const body = await resp.json().catch(() => null);
  if (!resp.ok) throw Object.assign(new Error(body?.erro || mensagemDoStatus(resp.status)), {status: resp.status});
  return body;
}

// A configuração é compartilhada. As marcações só acompanham quem precisa delas.
async function ler(chave) {
  const resposta = await chamar('get', {chave});
  if (!resposta || !Object.hasOwn(resposta, 'valor') || (chave==='config' && resposta.ok!==true)) throw new Error('Resposta de configuração incompleta.');
  return resposta.valor;
}
export const carregarConfig = () => ler('config');

export async function carregarMarcacao(fonte) {
  if (fonte === 'recebiveis' && podeAbrir('contas-atrasadas')) return ler('ov_rec');
  if (fonte === 'orcamentos' && podeAbrir('orcamentos')) return ler('ov_orc');
  return {};
}

export function salvarConfig(patch, antes) {
  return confirmarGravacao(patch, () => chamar("merge", { chave: "config", patch, antes }), carregarConfig);
}

// patch = { [id]: {campos} } -- funde campo a campo por id no servidor.
export function mesclarOverrideRecebivel(id, campos) {
  return chamar("merge", { chave: "ov_rec", patch: { [id]: campos } });
}
export function mesclarOverrideOrcamento(id, campos) {
  return chamar("merge", { chave: "ov_orc", patch: { [id]: campos } });
}

// Varios orcamentos de uma vez, num pedido SO. Nao trocar por um laco de
// mesclarOverrideOrcamento: o servidor faz le-altera-grava do registro inteiro,
// entao dois merges seguidos podem se atropelar e um sobrescrever o outro (foi
// assim que o ativos.js perdeu dado em 2026-07).
export function mesclarOverridesOrcamento(patch) {
  return chamar("merge", { chave: "ov_orc", patch });
}

export const lerConferenciasBaixas = () => chamar('get', { chave: 'ov_rec' }).then(r => r.valor || {});
