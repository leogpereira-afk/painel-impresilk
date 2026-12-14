// Decisão da entrada automática com Google, sem navegador e sem rede.
// A tela e o trecho que os outros sistemas copiam usam as mesmas regras.

export const CHAVE_SEM_AUTO = "impresilk_google_sem_auto";
export const ESPERA_SILENCIO_MS = 8000;

const AVISO_SEM_BOTAO = "Não consegui abrir o Google neste navegador. Entre com usuário e senha.";

const ABRIR_SENHA = new Set([
  "invalid_client",
  "missing_client_id",
  "unregistered_origin",
  "secure_http_required",
  "script",
  "sem-client-id",
]);

export function deveTentarSilencio({ review = false, semAuto = false } = {}) {
  return review !== true && semAuto !== true;
}

export function lerSemAuto(storage) {
  const box = storage ?? (typeof localStorage === "undefined" ? null : localStorage);
  try { return box?.getItem(CHAVE_SEM_AUTO) === "1"; }
  catch { return false; }
}

export function gravarSemAuto(storage) {
  try { storage.setItem(CHAVE_SEM_AUTO, "1"); } catch { /* o Sair ainda vale */ }
}

export function apagarSemAuto(storage) {
  try { storage.removeItem(CHAVE_SEM_AUTO); } catch { /* a próxima visita tenta de novo */ }
}

function ler(aviso, metodo) {
  try {
    if (aviso && typeof aviso[metodo] === "function") return String(aviso[metodo]() || "");
  } catch { /* aviso do navegador ilegível */ }
  return "";
}

/** O que o Google avisou no prompt silencioso. */
export function lerMomentoGis(aviso) {
  if (!aviso || typeof aviso !== "object") return { tipo: "cair", motivo: "sem-aviso" };
  try {
    if (typeof aviso.isNotDisplayed === "function" && aviso.isNotDisplayed()) {
      return { tipo: "cair", motivo: ler(aviso, "getNotDisplayedReason") || "nao-exibiu" };
    }
    if (typeof aviso.isSkippedMoment === "function" && aviso.isSkippedMoment()) {
      return { tipo: "cair", motivo: ler(aviso, "getSkippedReason") || "pulou" };
    }
    if (typeof aviso.isDismissedMoment === "function" && aviso.isDismissedMoment()) {
      const motivo = ler(aviso, "getDismissedReason") || "dispensado";
      if (motivo === "credential_returned") return { tipo: "credencial", motivo };
      return { tipo: "cair", motivo };
    }
  } catch {
    return { tipo: "cair", motivo: "aviso-ilegivel" };
  }
  return { tipo: "esperar", motivo: "" };
}

/** Cai para a tela de login. Senha aberta só quando o botão do Google não tem como aparecer. */
export function aposSilencio(momento) {
  if (momento?.tipo === "credencial") return { cair: false, entrar: true, expandirSenha: false, aviso: "" };
  if (momento?.tipo === "esperar") return { cair: false, entrar: false, expandirSenha: false, aviso: "" };
  const motivo = String(momento?.motivo || "sem-aviso");
  const expandirSenha = ABRIR_SENHA.has(motivo);
  return {
    cair: true,
    entrar: false,
    expandirSenha,
    aviso: expandirSenha ? AVISO_SEM_BOTAO : "",
    motivo,
  };
}

export function aposFalhaDeRedeOuServidor(motivo) {
  return {
    expandirSenha: ["pendente", "nao_vinculada", "desativada", "revogada", "sem_config"].includes(String(motivo || "")),
  };
}
