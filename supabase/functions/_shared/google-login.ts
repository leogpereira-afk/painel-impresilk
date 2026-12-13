// Conferência do ID token do Google (Identity Services) e o vínculo com
// acesso_conta. Quem decide HTTP é a function; aqui só sai motivo curto.
//
// Nada disto confia no navegador: a assinatura é a das chaves públicas do
// Google (https://www.googleapis.com/oauth2/v3/certs), e aud tem de ser o
// client id deste login. O client id é público. O segredo do OAuth de
// Marketing (GOOGLE_OAUTH_CLIENT_ID) não entra aqui — é outro cliente, com
// escopos restritos e chave secreta.

import { normalizarUsuario } from "./cripto.ts";
import { CLIENT_ID_GOOGLE_PADRAO } from "./google-client-id.mjs";

export { CLIENT_ID_GOOGLE_PADRAO };

const URL_CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const EMISSORES = new Set(["accounts.google.com", "https://accounts.google.com"]);
const FOLGA_S = 60;
const enc = new TextEncoder();

export type ChavePublicaGoogle = {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
  use?: string;
};

export type TokenGoogle =
  | { ok: true; sub: string; email: string }
  | { ok: false; motivo: string };

export function clientIdGoogle(valor: unknown): string {
  const id = String(valor ?? "").trim();
  return /^[0-9A-Za-z_-]{8,}\.apps\.googleusercontent\.com$/.test(id) ? id : "";
}

/** O segredo vale quando é um client id válido. Senão, o ID público do repositório. */
export function clientIdEmUso(ambiente: unknown): string {
  return clientIdGoogle(ambiente) || clientIdGoogle(CLIENT_ID_GOOGLE_PADRAO);
}

const FRASES: Record<string, string> = {
  formato: "Não consegui confirmar essa conta Google. Tente de novo.",
  alg: "Não consegui confirmar essa conta Google. Tente de novo.",
  assinatura: "Não consegui confirmar essa conta Google. Tente de novo.",
  aud: "Não consegui confirmar essa conta Google. Tente de novo.",
  iss: "Não consegui confirmar essa conta Google. Tente de novo.",
  expirado: "O login do Google expirou. Tente de novo.",
  email_nao_verificado: "O Google não confirmou o e-mail dessa conta.",
  sem_email: "O Google não confirmou o e-mail dessa conta.",
  sem_sub: "Não consegui confirmar essa conta Google. Tente de novo.",
};

export function fraseDoTokenGoogle(motivo: string): string {
  return FRASES[motivo] || FRASES.formato;
}

export function emailDeGoogle(valor: unknown): string {
  const email = String(valor ?? "").trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "";
  return email;
}

let cache: { expira: number; chaves: ChavePublicaGoogle[] } | null = null;

export function esquecerChavesGoogle() {
  cache = null;
}

function chaveUtil(c: any): c is ChavePublicaGoogle {
  return !!c && c.kty === "RSA" && typeof c.kid === "string" && c.kid
    && typeof c.n === "string" && c.n && typeof c.e === "string" && c.e
    && (c.alg == null || c.alg === "RS256")
    && (c.use == null || c.use === "sig");
}

export async function buscarChavesGoogle(
  obter: typeof fetch = fetch,
  agora = Date.now(),
): Promise<ChavePublicaGoogle[]> {
  if (cache && cache.expira > agora) return cache.chaves;
  const resp = await obter(URL_CERTS, { headers: { accept: "application/json" } });
  if (!resp.ok) throw new Error("certs");
  const corpo = await resp.json().catch(() => null);
  const chaves = (Array.isArray(corpo?.keys) ? corpo.keys : []).filter(chaveUtil);
  if (!chaves.length) throw new Error("certs");
  cache = { expira: agora + 60 * 60 * 1000, chaves };
  return chaves;
}

function json64(parte: string): any | null {
  try {
    return JSON.parse(new TextDecoder().decode(bytes64(parte)));
  } catch {
    return null;
  }
}

function bytes64(parte: string): Uint8Array {
  let s = parte.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function conferirAssinatura(chave: ChavePublicaGoogle, dados: string, assinatura: string): Promise<boolean> {
  let cryptoKey: CryptoKey;
  try {
    cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: chave.n, e: chave.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return false;
  }
  try {
    return await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      bytes64(assinatura),
      enc.encode(dados),
    );
  } catch {
    return false;
  }
}

/** Confere assinatura, aud, iss, exp e email_verified. `agoraSeg` é Unix. */
export async function verificarIdTokenGoogle(
  tokenBruto: unknown,
  opcoes: { clientId: string; chaves: ChavePublicaGoogle[]; agoraSeg?: number },
): Promise<TokenGoogle> {
  const token = typeof tokenBruto === "string" ? tokenBruto.trim() : "";
  if (!token || token.length > 8192) return { ok: false, motivo: "formato" };
  const partes = token.split(".");
  if (partes.length !== 3 || !partes[0] || !partes[1]) return { ok: false, motivo: "formato" };
  const cab = json64(partes[0]);
  const corpo = json64(partes[1]);
  if (!cab || !corpo) return { ok: false, motivo: "formato" };
  // alg none (e qualquer coisa que não seja RS256) sai antes da assinatura:
  // um token sem assinatura não pode parecer só "malformado".
  if (cab.alg !== "RS256") return { ok: false, motivo: "alg" };
  if (!partes[2] || typeof cab.kid !== "string" || !cab.kid) return { ok: false, motivo: "formato" };
  const dados = `${partes[0]}.${partes[1]}`;
  const chave = opcoes.chaves.find((c) => c.kid === cab.kid);
  if (!chave) return { ok: false, motivo: "assinatura" };
  if (!await conferirAssinatura(chave, dados, partes[2])) return { ok: false, motivo: "assinatura" };

  const clientId = opcoes.clientId;
  const aud = corpo.aud;
  const audOk = aud === clientId || (Array.isArray(aud) && aud.length > 0 && aud.every((x: unknown) => typeof x === "string") && aud.includes(clientId));
  if (!audOk) return { ok: false, motivo: "aud" };
  if (typeof corpo.azp === "string" && corpo.azp && corpo.azp !== clientId) return { ok: false, motivo: "aud" };
  if (!EMISSORES.has(corpo.iss)) return { ok: false, motivo: "iss" };

  const agora = opcoes.agoraSeg ?? Math.floor(Date.now() / 1000);
  if (typeof corpo.exp !== "number" || !Number.isFinite(corpo.exp)) return { ok: false, motivo: "formato" };
  if (corpo.exp < agora - FOLGA_S) return { ok: false, motivo: "expirado" };
  if (typeof corpo.iat !== "number" || !Number.isFinite(corpo.iat)) return { ok: false, motivo: "formato" };
  if (corpo.iat > agora + FOLGA_S) return { ok: false, motivo: "formato" };

  if (corpo.email_verified !== true) return { ok: false, motivo: "email_nao_verificado" };
  const email = emailDeGoogle(corpo.email);
  if (!email) return { ok: false, motivo: "sem_email" };
  const sub = typeof corpo.sub === "string" ? corpo.sub.trim() : "";
  if (!sub || sub.length > 255 || /\s/.test(sub)) return { ok: false, motivo: "sem_sub" };
  return { ok: true, sub, email };
}

export async function chavesParaConferir(
  token: string,
  obter: typeof fetch = fetch,
  agora = Date.now(),
): Promise<ChavePublicaGoogle[]> {
  let chaves = await buscarChavesGoogle(obter, agora);
  const cab = typeof token === "string" ? json64(token.split(".")[0] || "") : null;
  const kid = typeof cab?.kid === "string" ? cab.kid : "";
  if (kid && !chaves.some((c) => c.kid === kid)) {
    esquecerChavesGoogle();
    chaves = await buscarChavesGoogle(obter, agora);
  }
  return chaves;
}

async function uma(sb: any, tabela: string, coluna: string, valor: string) {
  const { data, error } = await sb.from(tabela).select("*").eq(coluna, valor).maybeSingle();
  if (error) throw new Error(error.message || "leitura");
  return data ?? null;
}

/** A conta da pessoa que o crachá nomeia. Apelido da ficha também, como na entrada por senha. */
export async function contaPorLogin(sb: any, usuarioBruto: unknown) {
  const usuario = normalizarUsuario(usuarioBruto);
  if (!usuario) return null;
  const direta = await uma(sb, "acesso_conta", "usuario", usuario);
  if (direta) return direta;
  const { data: ficha, error } = await sb.from("registros")
    .select("id").eq("colecao", "colaboradores").eq("apagado", false)
    .eq("registro->>apelido", usuario).maybeSingle();
  if (error) throw new Error(error.message || "leitura");
  if (!ficha?.id) return null;
  return await uma(sb, "acesso_conta", "colaborador_id", ficha.id);
}

export async function contaPeloGoogle(sb: any, sub: string, email: string) {
  const porSub = await uma(sb, "acesso_conta", "google_sub", sub);
  if (porSub) return { conta: porSub, por: "sub" as const };
  const porEmail = await uma(sb, "acesso_conta", "email_google", email);
  if (porEmail) return { conta: porEmail, por: "email" as const };
  return { conta: null, por: "" as const };
}

function duplicado(error: any) {
  return error?.code === "23505" || /duplicate key/i.test(String(error?.message ?? ""));
}

/** Grava sub e e-mail nesta conta. Recusa se já são de outra pessoa.
 *  Conta Google diferente volta a pendente, salvo `aprovar` (a direção).
 *  O mesmo sub mantém a aprovação que já tinha. */
export async function gravarVinculo(
  sb: any,
  conta: any,
  sub: string,
  email: string,
  opcoes: { aprovar?: boolean; por?: string } = {},
) {
  const contaId = conta?.id;
  if (!contaId) throw new Error("conta");
  const porSub = await uma(sb, "acesso_conta", "google_sub", sub);
  if (porSub && porSub.id !== contaId) return { ok: false as const, motivo: "duplicada" };
  const porEmail = await uma(sb, "acesso_conta", "email_google", email);
  if (porEmail && porEmail.id !== contaId) return { ok: false as const, motivo: "duplicada" };
  const mesmo = conta.google_sub === sub && !!conta.google_sub;
  const agora = new Date().toISOString();
  const valores: Record<string, unknown> = {
    google_sub: sub,
    email_google: email,
    atualizado_em: agora,
    google_vinculado_em: mesmo && conta.google_vinculado_em ? conta.google_vinculado_em : agora,
  };
  if (opcoes.aprovar) {
    valores.google_aprovado_em = agora;
    valores.google_aprovado_por = opcoes.por || "";
  } else if (!mesmo) {
    valores.google_aprovado_em = null;
    valores.google_aprovado_por = null;
  }
  const { error } = await sb.from("acesso_conta").update(valores).eq("id", contaId);
  if (error) {
    if (duplicado(error)) return { ok: false as const, motivo: "duplicada" };
    throw new Error(error.message || "gravacao");
  }
  const pendente = opcoes.aprovar ? false : !(mesmo && conta.google_aprovado_em);
  return { ok: true as const, pendente };
}

export async function limparVinculo(sb: any, contaId: string) {
  const { error } = await sb.from("acesso_conta").update({
    google_sub: null,
    email_google: null,
    google_vinculado_em: null,
    google_aprovado_em: null,
    google_aprovado_por: null,
    atualizado_em: new Date().toISOString(),
  }).eq("id", contaId);
  if (error) throw new Error(error.message || "gravacao");
}

export async function aprovarVinculo(sb: any, contaId: string, por: string) {
  const agora = new Date().toISOString();
  const { error } = await sb.from("acesso_conta").update({
    google_aprovado_em: agora,
    google_aprovado_por: por,
    atualizado_em: agora,
  }).eq("id", contaId);
  if (error) throw new Error(error.message || "gravacao");
}

/** O sub já é desta conta e o Google mudou o e-mail: atualiza, se ninguém mais usa o novo. */
export async function sincronizarEmailGoogle(sb: any, conta: any, email: string) {
  if (!conta?.id || conta.email_google === email) return;
  const outra = await uma(sb, "acesso_conta", "email_google", email);
  if (outra && outra.id !== conta.id) return;
  const { error } = await sb.from("acesso_conta").update({
    email_google: email,
    atualizado_em: new Date().toISOString(),
  }).eq("id", conta.id).eq("google_sub", conta.google_sub);
  if (error && !duplicado(error)) throw new Error(error.message || "gravacao");
}
