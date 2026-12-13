// Confere o ID token do Google Identity Services (o botão "Entrar com Google").
//
// O navegador só ENTREGA o token. Quem decide se ele vale é aqui: assinatura
// RS256 com a chave pública do Google, aud igual ao nosso client ID, emissor,
// prazo e e-mail confirmado. Nada que o browser afirme por conta própria entra.
//
// O client ID é público (vai no HTML de qualquer site com login Google). O que
// não pode vazar é aceitar um token emitido para OUTRO aplicativo: por isso o
// aud é comparado com ENTRADA_GOOGLE_CLIENT_ID e um token "none"/HS256 morre
// antes de qualquer leitura de conta.

const enc = new TextEncoder();
const dec = new TextDecoder();

const URL_CHAVES = "https://www.googleapis.com/oauth2/v3/certs";
const EMISSORES = new Set(["accounts.google.com", "https://accounts.google.com"]);
const FOLGA_SEG = 60;
const TOKEN_MAX = 8192;

export type MotivoToken =
  | "formato"
  | "assinatura"
  | "aud"
  | "iss"
  | "exp"
  | "email"
  | "chaves";

export type ResultadoToken =
  | { ok: true; email: string; sub: string; nome: string }
  | { ok: false; motivo: MotivoToken };

// O mesmo formato que o Google publica no client ID de um app Web.
const CLIENTE = /^[0-9]{5,30}-[A-Za-z0-9_-]{8,80}\.apps\.googleusercontent\.com$/;

export function idClienteGoogle(valor: unknown): string {
  const id = String(valor ?? "").trim();
  return CLIENTE.test(id) ? id : "";
}

export function normalizarEmailGoogle(valor: unknown): string {
  return String(valor ?? "").trim().toLowerCase();
}

export function emailGoogleAceito(email: string): boolean {
  return email.length > 0
    && email.length <= 254
    && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email);
}

function bytesB64url(s: string): Uint8Array | null {
  try {
    let t = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    if (!t || /[^A-Za-z0-9+/=]/.test(t)) return null;
    while (t.length % 4) t += "=";
    const bin = atob(t);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function jsonB64url(s: string): any | null {
  const b = bytesB64url(s);
  if (!b) return null;
  try {
    return JSON.parse(dec.decode(b));
  } catch {
    return null;
  }
}

type Jwk = { kid?: string; kty?: string; n?: string; e?: string; alg?: string; use?: string };

let cacheChaves: { ate: number; keys: Jwk[] } | null = null;

async function baixarChaves(buscar: () => Promise<Jwk[]>, forcar: boolean): Promise<Jwk[]> {
  if (!forcar && cacheChaves && cacheChaves.ate > Date.now()) return cacheChaves.keys;
  const keys = await buscar();
  cacheChaves = { ate: Date.now() + 60 * 60 * 1000, keys };
  return keys;
}

async function chavePublica(jwk: Jwk): Promise<CryptoKey | null> {
  if (jwk.kty !== "RSA" || !jwk.n || !jwk.e) return null;
  if (jwk.alg && jwk.alg !== "RS256") return null;
  if (jwk.use && jwk.use !== "sig") return null;
  try {
    return await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return null;
  }
}

async function assinaturaConfere(token: string, chaves: Jwk[]): Promise<boolean> {
  const partes = token.split(".");
  if (partes.length !== 3 || !partes[2]) return false;
  const cab = jsonB64url(partes[0]);
  if (!cab || cab.alg !== "RS256" || !cab.kid) return false;
  const assinatura = bytesB64url(partes[2]);
  if (!assinatura) return false;
  const dados = enc.encode(`${partes[0]}.${partes[1]}`);
  for (const jwk of chaves) {
    if (jwk.kid !== cab.kid) continue;
    const chave = await chavePublica(jwk);
    if (!chave) continue;
    try {
      if (await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, chave, assinatura, dados)) return true;
    } catch {
      /* chave que não verifica não autentica ninguém */
    }
  }
  return false;
}

async function chavesDoGoogle(): Promise<Jwk[]> {
  const resp = await fetch(URL_CHAVES, { headers: { accept: "application/json" } });
  if (!resp.ok) throw new Error("chaves");
  const corpo = await resp.json();
  return Array.isArray(corpo?.keys) ? corpo.keys : [];
}

export async function verificarIdTokenGoogle(
  token: unknown,
  opcoes: { clientId: string; agora?: number; buscarChaves?: () => Promise<Jwk[]> },
): Promise<ResultadoToken> {
  const clientId = idClienteGoogle(opcoes.clientId);
  if (!clientId) return { ok: false, motivo: "aud" };
  const cru = String(token ?? "");
  if (!cru || cru.length > TOKEN_MAX) return { ok: false, motivo: "formato" };
  const partes = cru.split(".");
  if (partes.length !== 3) return { ok: false, motivo: "formato" };
  const cab = jsonB64url(partes[0]);
  if (!cab || cab.alg !== "RS256" || typeof cab.kid !== "string" || !cab.kid) {
    return { ok: false, motivo: "formato" };
  }

  const buscar = opcoes.buscarChaves ?? chavesDoGoogle;
  let chaves: Jwk[];
  try {
    chaves = await baixarChaves(buscar, false);
  } catch {
    return { ok: false, motivo: "chaves" };
  }
  let ok = await assinaturaConfere(cru, chaves);
  if (!ok) {
    // Chave girou: busca de novo uma vez, sem confiar no cache.
    try {
      chaves = await baixarChaves(buscar, true);
    } catch {
      return { ok: false, motivo: "chaves" };
    }
    ok = await assinaturaConfere(cru, chaves);
  }
  if (!ok) return { ok: false, motivo: "assinatura" };

  const payload = jsonB64url(partes[1]);
  if (!payload || typeof payload !== "object") return { ok: false, motivo: "formato" };

  if (!EMISSORES.has(String(payload.iss || ""))) return { ok: false, motivo: "iss" };

  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(clientId)) return { ok: false, motivo: "aud" };
  if (payload.azp != null && payload.azp !== clientId) return { ok: false, motivo: "aud" };

  const agora = opcoes.agora ?? Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= agora - FOLGA_SEG) {
    return { ok: false, motivo: "exp" };
  }
  if (typeof payload.nbf === "number" && payload.nbf > agora + FOLGA_SEG) return { ok: false, motivo: "exp" };

  if (payload.email_verified !== true && payload.email_verified !== "true") return { ok: false, motivo: "email" };
  const email = normalizarEmailGoogle(payload.email);
  if (!emailGoogleAceito(email)) return { ok: false, motivo: "email" };
  if (typeof payload.sub !== "string" || !payload.sub.trim()) return { ok: false, motivo: "formato" };

  const nome = String(payload.name ?? "").trim().slice(0, 120);
  return { ok: true, email, sub: payload.sub.trim(), nome };
}
