// Camada unica de acesso aos dados do ERP Mubi(sys). O React NUNCA fala com o
// Mubi direto: le o cache que o servidor guarda (Edge Function painel-dados),
// carregado do Mubisys pelo GitHub Actions (scripts/carregar-cache.mjs).

import {mesmoEscopoCobranca} from "../lib/escopo-cobranca.js";
import * as demo from "./demo/dados.js";
import { comCracha } from "../lib/sessao.js";
import { leituraComPrazo } from "./leituraComPrazo.js";

// MODO_DEMO desligado em 2026-07-14: o painel le os dados reais do Mubisys.
// Religar (true) so para demonstracoes.
export const MODO_DEMO = import.meta.env.MODE === "review";

import { API } from "../lib/api.js";

// Os quatro modulos de leitura viraram UMA function (?modulo=).
const BASE = `${API}/painel-dados`;

// O carimbo acompanha a lista que o store recebeu. Uma consulta paralela
// (Cliente 360) não pode emprestar sua data nem seu histórico a essa lista.
let porLista = new WeakMap();
let porFonte = {};
let dsoHist = [];
let geracao = 0;

export function zerarFrescor() {
  geracao++;
  porLista = new WeakMap();
  porFonte = {};
  dsoHist = [];
}

async function chamarFunction(nome, params = {}, tentativa = 1, signal) {
  const inicio = geracao;
  const url = new URL(BASE);
  url.searchParams.set("modulo", nome);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const resp = await comCracha(url.toString(), {signal});
  const body = await resp.json().catch(() => null);
  if (inicio !== geracao || signal?.aborted) throw new Error("A sessão mudou durante a consulta.");
  if (!resp.ok) {
    if (body?.preparando) {
      throw new Error(
        "Os dados do Mubisys estao sendo preparados (primeira carga leva uns 2 minutos). Clique em Tentar de novo daqui a pouco."
      );
    }
    if (tentativa < 2 && resp.status >= 500) {
      return chamarFunction(nome, params, tentativa + 1, signal);
    }
    throw Object.assign(new Error(body?.erro || `Function ${nome} respondeu ${resp.status}`), {status:resp.status});
  }
  if (["contas-atrasadas", "produtos"].includes(nome) && !Array.isArray(body?.itens)) {
    throw new Error("O Mubisys não retornou uma lista válida.");
  }
  if (body && typeof body === "object") {
    const fonte = params.parte ? `${nome}:${params.parte}` : nome;
    const em = Number.isFinite(Date.parse(body.atualizadoEm)) ? body.atualizadoEm : null;
    porFonte[fonte] = em;
    if (nome === "contas-atrasadas") dsoHist = Array.isArray(body.dsoHist) ? body.dsoHist : [];
    if (Array.isArray(body.itens)) porLista.set(body.itens, {em, escopo:body.escopoCobranca, dsoHist:nome === "contas-atrasadas" ? dsoHist : []});
  }
  return body;
}

export function getUltimaAtualizacao(fonte, itens) {
  if (MODO_DEMO) return ["contas-atrasadas", "produtos"].includes(fonte) ? demo.INSTANTE_CARTEIRA : null;
  if (itens) return porLista.get(itens)?.em ?? null;
  if (fonte) return porFonte[fonte] ?? null;
  return Object.values(porFonte).filter(Boolean).sort((a,b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}
export function getEscopoCobranca(recebiveis,ordens) {
  const a = porLista.get(recebiveis)?.escopo;
  const b = porLista.get(ordens)?.escopo;
  return mesmoEscopoCobranca(a,b) ? a : null;
}

async function itensRevisao(chave) {
  await demora();
  const {carteiraDemo,escopoCobrancaDemo} = await import('../review/cobranca-escopo.mjs');
  const itens = carteiraDemo()[chave];
  porLista.set(itens,{escopo:escopoCobrancaDemo()});
  return itens;
}

export function getDsoHistorico(itens) {
  if (MODO_DEMO) return [];
  return itens ? porLista.get(itens)?.dsoHist ?? [] : dsoHist;
}

// Simula latencia leve no demo para exercitar os estados de carregamento.
const demora = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export async function getRecebiveis() {
  if (MODO_DEMO) return itensRevisao('recebiveis');
  const itens = (await leituraComPrazo(signal => chamarFunction("contas-atrasadas", {}, 1, signal))).itens;
  if (!Array.isArray(itens)) throw new Error("A consulta de recebíveis não retornou uma lista válida.");
  return itens;
}

export async function getPagar() {
  if (MODO_DEMO) {
    await demora();
    return demo.getPagar();
  }
  return (await chamarFunction("fluxo-caixa")).itens || [];
}

export async function getContasBancarias() {
  if (MODO_DEMO) {
    await demora();
    return demo.getContasBancarias();
  }
  return (await chamarFunction("fluxo-caixa", { parte: "bancos" })).itens || [];
}

// Fluxo REALIZADO mes a mes (por ano). { anos: {"2026": {entradas, saidas}}, disponiveis: [...] }
export async function getFluxoMensal() {
  if (MODO_DEMO) {
    await demora();
    return demo.getFluxoMensal ? demo.getFluxoMensal() : { anos: {}, disponiveis: [] };
  }
  const r = await chamarFunction("fluxo-caixa", { parte: "mensal" });
  return { anos: r.anos || {}, disponiveis: r.disponiveis || [] };
}

export async function getOrcamentos() {
  if (MODO_DEMO) {
    await demora();
    return demo.getOrcamentos();
  }
  return (await chamarFunction("orcamentos")).itens || [];
}

export async function getOrdensServico() {
  if (MODO_DEMO) return itensRevisao('ordens');
  return (await leituraComPrazo(signal => chamarFunction("produtos", {}, 1, signal))).itens;
}

// Em demo o catalogo e fixo; com o Mubi real ele e derivado dos itens das OS
// (a categoria ja vem aplicada pelo join acima).
export function getProdutosCatalogo(ordens) {
  if (MODO_DEMO) return demo.PRODUTOS;
  const mapa = new Map();
  for (const os of ordens || []) {
    for (const it of os.itens || []) {
      if (!mapa.has(it.produtoId)) {
        mapa.set(it.produtoId, {
          id: it.produtoId,
          nome: it.produto || it.produtoId,
          categoria: it.categoria || "Geral",
        });
      }
    }
  }
  return [...mapa.values()];
}

// Sementes das marcacoes manuais (motivos, cobrado) para o app ja nascer vivo.
export function getSeedOverridesRecebiveis() {
  return MODO_DEMO ? demo.getSeedOverridesRecebiveis() : {};
}
export function getSeedOverridesOrcamentos() {
  return MODO_DEMO ? demo.getSeedOverridesOrcamentos() : {};
}
