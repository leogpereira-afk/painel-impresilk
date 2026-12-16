// O DIÁRIO DE COBRANÇA, por cliente.
//
// Mora no painel-config (chave "cobrancas"), mas NÃO pelo merge genérico:
// passa pela função `cobranca_mexer` do banco, pelas mesmas duas razões da
// permuta.
//
//   1. O merge lê, calcula e grava em três passos e perde escrita simultânea.
//      Aqui o que se perderia é o registro de uma ligação que JÁ ACONTECEU --
//      e ninguém liga de novo para conferir se anotou.
//   2. Quem falou e quando são carimbados pelo SERVIDOR. Diário de cobrança
//      que a própria pessoa data não serve para a conversa com o cliente nem
//      para a direção saber quem prometeu o quê.

import { comCracha, mensagemDoStatus } from "../lib/sessao.js";
import { API } from "../lib/api.js";

const BASE = `${API}/painel-config`;

const objeto = v=>v!==null && typeof v==="object" && !Array.isArray(v);

async function chamar(action, corpo, signal) {
  const resp = await comCracha(BASE, {
    method: "POST", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...corpo }),
  });
  const body = await resp.json().catch(() => null);
  if (!resp.ok) {
    const erro=new Error(mensagemDoStatus(resp.status));
    erro.status=resp.status;
    throw erro;
  }
  const mapa=body?.valor;
  if(!objeto(body) || body.ok===false || !Object.hasOwn(body,'valor') || !objeto(mapa)
    || Object.values(mapa).some(c=>!objeto(c) || (c.chamados!=null && (!objeto(c.chamados)||Object.values(c.chamados).some(ch=>!objeto(ch)))))){
    throw new Error("Não foi possível confirmar os dados do diário de cobrança.");
  }
  return mapa;
}

export const lerCobrancas = signal => chamar("get", { chave: "cobrancas" },signal);

/* Grava ou apaga UM chamado. Devolve o pacote inteiro que o servidor passou a
   ter -- quem chama usa ESSE retorno como novo estado.

   `chamado = null` apaga. Cliente que fica sem nenhum chamado some do banco:
   registro vazio só serviria para inflar contagem. */
export const salvarChamado = (clienteChave, { cliente, chamadoId, chamado }) =>
  chamar("merge", {
    chave: "cobrancas",
    patch: { [clienteChave]: { cliente, chamadoId, chamado: chamado ?? null } },
  });

export const salvarPrioridade = (clienteChave, { cliente, prioridade }) =>
  chamar("merge", { chave: "cobrancas", patch: { [clienteChave]: { cliente, prioridade } } });
