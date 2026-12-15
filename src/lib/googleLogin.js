// O client id do login com Google é público e já está no repositório.
// A tela usa esse valor na hora. Se o servidor responder outro (segredo
// GOOGLE_LOGIN_CLIENT_ID válido), esse outro passa a valer — o aud tem de
// ser o mesmo dos dois lados. O cliente do Marketing não entra aqui.

import { API } from "./api.js";
import { CLIENT_ID_GOOGLE_PADRAO } from "../../supabase/functions/_shared/google-client-id.mjs";
import {
  CHAVE_SEM_AUTO, ESPERA_SILENCIO_MS, aposSilencio, lerMomentoGis,
  gravarSemAuto, apagarSemAuto, lerSemAuto,
} from "./entradaGoogleAuto.mjs";

export { CHAVE_SEM_AUTO, lerSemAuto as marcouSemAuto };

export { CLIENT_ID_GOOGLE_PADRAO };

const FORMATO = /^[0-9A-Za-z_-]{8,}\.apps\.googleusercontent\.com$/;

export async function clientIdDoGoogle() {
  // Consulta pública. Sem resposta, continua com o mesmo ID padrão do servidor.
  const controle = new AbortController();
  const limite = setTimeout(() => controle.abort(), 2200);
  try {
    const resp = await fetch(`${API}/acesso-entrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "configGoogle" }),
      signal: controle.signal,
    });
    if (!resp.ok) return CLIENT_ID_GOOGLE_PADRAO;
    const corpo = await resp.json().catch(() => null);
    const id = String(corpo?.clientId || "");
    return FORMATO.test(id) ? id : CLIENT_ID_GOOGLE_PADRAO;
  } catch {
    return CLIENT_ID_GOOGLE_PADRAO;
  } finally {
    clearTimeout(limite);
  }
}

const memoria = () => (typeof localStorage === "undefined" ? null : localStorage);

export function desligarAutoGoogle() {
  const box = memoria();
  if (box) gravarSemAuto(box);
  try { window.google?.accounts?.id?.disableAutoSelect?.(); } catch { /* sem o script, a trava local basta */ }
}

export function ligarAutoGoogle() {
  const box = memoria();
  if (box) apagarSemAuto(box);
}

let cancelarSilencio = () => {};

export function cancelarEntradaSilenciosa() {
  const cancelar = cancelarSilencio;
  cancelarSilencio = () => {};
  try { cancelar(); } catch { /* o prompt já tinha ido embora */ }
}

/**
 * One Tap com auto_select. Sem sessão Google, com FedCM ou cookie de terceiros
 * bloqueado, ou no Safari sem o fluxo do ITP, devolve queda para a tela normal.
 * `gis` entra nos testes; no navegador carrega o script.
 */
export async function tentarEntradaSilenciosa(clientId, { gis, esperarMs = ESPERA_SILENCIO_MS } = {}) {
  if (!clientId) {
    return { cair: true, motivo: "sem-client-id", expandirSenha: true, aviso: "Não consegui abrir o Google neste navegador. Entre com usuário e senha." };
  }
  let api = gis;
  if (!api) {
    try { api = await scriptDoGoogle(); }
    catch { return { cair: true, motivo: "script", expandirSenha: true, aviso: "Não consegui abrir o Google neste navegador. Entre com usuário e senha." }; }
  }
  return new Promise((resolve) => {
    let terminou = false;
    const fim = (valor) => {
      if (terminou) return;
      terminou = true;
      clearTimeout(timer);
      cancelarSilencio = () => {};
      resolve(valor);
    };
    const timer = setTimeout(() => {
      fim({ cair: true, motivo: "timeout", expandirSenha: false, aviso: "" });
      try { api.cancel?.(); } catch { /* já encerrado */ }
    }, esperarMs);
    cancelarSilencio = () => {
      try { api.cancel?.(); } catch { /* já cancelado */ }
      fim({ cair: true, motivo: "cancelado", expandirSenha: false, aviso: "" });
    };
    try {
      api.initialize({
        client_id: clientId,
        callback: (resp) => {
          if (resp?.credential) fim({ credential: resp.credential, cair: false, expandirSenha: false, aviso: "" });
          else fim({ cair: true, motivo: "sem-credencial", expandirSenha: false, aviso: "" });
        },
        auto_select: true,
        cancel_on_tap_outside: false,
        itp_support: true,
        use_fedcm_for_prompt: true,
        context: "signin",
      });
      api.prompt((aviso) => {
        const queda = aposSilencio(lerMomentoGis(aviso));
        if (queda.cair) {
          try { api.cancel?.(); } catch { /* o aviso já encerrou o prompt */ }
          fim(queda);
        }
      });
    } catch {
      fim({ cair: true, motivo: "script", expandirSenha: true, aviso: "Não consegui abrir o Google neste navegador. Entre com usuário e senha." });
    }
  });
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
    const falhou = () => {
      clearTimeout(limite);
      tag.onerror = tag.onload = null;
      tag.remove();
      script = null;
      reject(new Error("falha ao carregar"));
    };
    const limite = setTimeout(falhou, 4000);
    tag.onload = () => {
      clearTimeout(limite);
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else falhou();
    };
    tag.onerror = falhou;
    document.head.appendChild(tag);
  });
  return script;
}
