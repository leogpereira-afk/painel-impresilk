// O client id do login com Google é público e já está no repositório.
// A tela usa esse valor na hora. Se o servidor responder outro (segredo
// GOOGLE_LOGIN_CLIENT_ID válido), esse outro passa a valer — o aud tem de
// ser o mesmo dos dois lados. O cliente do Marketing não entra aqui.

import { API } from "./api.js";
import { CLIENT_ID_GOOGLE_PADRAO } from "../../supabase/functions/_shared/google-client-id.mjs";

export { CLIENT_ID_GOOGLE_PADRAO };

const FORMATO = /^[0-9A-Za-z_-]{8,}\.apps\.googleusercontent\.com$/;

export async function clientIdDoGoogle() {
  try {
    const resp = await fetch(`${API}/acesso-entrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "configGoogle" }),
    });
    if (!resp.ok) return CLIENT_ID_GOOGLE_PADRAO;
    const corpo = await resp.json().catch(() => null);
    const id = String(corpo?.clientId || "");
    return FORMATO.test(id) ? id : CLIENT_ID_GOOGLE_PADRAO;
  } catch {
    return CLIENT_ID_GOOGLE_PADRAO;
  }
}

let script;
/** Carrega o Google Identity Services uma vez. Devolve `google.accounts.id`. */
export function scriptDoGoogle() {
  if (typeof document === "undefined") return Promise.reject(new Error("sem navegador"));
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (script) return script;
  script = new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://accounts.google.com/gsi/client?hl=pt-BR";
    tag.async = true;
    tag.onload = () => {
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else reject(new Error("sem google"));
    };
    tag.onerror = () => {
      script = null;
      reject(new Error("falha ao carregar"));
    };
    document.head.appendChild(tag);
  });
  return script;
}
