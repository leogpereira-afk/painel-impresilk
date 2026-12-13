// O client id do login com Google é público. Ele mora no servidor
// (GOOGLE_LOGIN_CLIENT_ID) e a tela só o pede: sem id, o botão não aparece.
// O segredo do OAuth de Marketing não serve aqui.

import { API } from "./api.js";

const FORMATO = /^[0-9A-Za-z_-]{8,}\.apps\.googleusercontent\.com$/;

export async function clientIdDoGoogle() {
  try {
    const resp = await fetch(`${API}/acesso-entrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "configGoogle" }),
    });
    if (!resp.ok) return "";
    const corpo = await resp.json().catch(() => null);
    const id = String(corpo?.clientId || "");
    return FORMATO.test(id) ? id : "";
  } catch {
    return "";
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
    tag.src = "https://accounts.google.com/gsi/client";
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
