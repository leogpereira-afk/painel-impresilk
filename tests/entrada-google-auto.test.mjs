import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  CHAVE_SEM_AUTO, deveTentarSilencio, lerMomentoGis, aposSilencio,
  aposFalhaDeRedeOuServidor, gravarSemAuto, apagarSemAuto, lerSemAuto,
} from "../src/lib/entradaGoogleAuto.mjs";
import { tentarEntradaSilenciosa } from "../src/lib/googleLogin.js";

const aviso = (flags, motivos = {}) => ({
  isNotDisplayed: () => !!flags.nao,
  isSkippedMoment: () => !!flags.pulou,
  isDismissedMoment: () => !!flags.dispensou,
  getNotDisplayedReason: () => motivos.nao || "",
  getSkippedReason: () => motivos.pulou || "",
  getDismissedReason: () => motivos.dispensou || "",
});

test("não tenta sozinho depois do Sair, nem na prévia", () => {
  assert.equal(deveTentarSilencio({}), true);
  assert.equal(deveTentarSilencio({ semAuto: true }), false);
  assert.equal(deveTentarSilencio({ review: true }), false);
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  gravarSemAuto(storage);
  assert.equal(lerSemAuto(storage), true);
  const anterior = globalThis.localStorage;
  globalThis.localStorage = storage;
  try { assert.equal(lerSemAuto(), true); }
  finally { globalThis.localStorage = anterior; }
  assert.equal(mem.get(CHAVE_SEM_AUTO), "1");
  assert.equal(deveTentarSilencio({ semAuto: lerSemAuto(storage) }), false);
  apagarSemAuto(storage);
  assert.equal(deveTentarSilencio({ semAuto: lerSemAuto(storage) }), true);
});

test("FedCM, cookie e sessão ausente caem na tela sem abrir a senha; script quebrado abre a senha", () => {
  for (const motivo of ["opt_out_or_no_session", "suppressed_by_user", "unknown_reason", "auto_cancel", "user_cancel"]) {
    const q = aposSilencio(lerMomentoGis(aviso({ nao: true }, { nao: motivo })));
    assert.equal(q.cair, true, motivo);
    assert.equal(q.expandirSenha, false, motivo);
    assert.equal(q.aviso, "");
  }
  const fedcm = aposSilencio({ tipo: "cair", motivo: "fedcm_disabled" });
  assert.equal(fedcm.expandirSenha, false);
  const script = aposSilencio(lerMomentoGis(aviso({ nao: true }, { nao: "invalid_client" })));
  assert.equal(script.expandirSenha, true);
  assert.match(script.aviso, /Entre com usuário e senha/);
  const voltou = aposSilencio(lerMomentoGis(aviso({ dispensou: true }, { dispensou: "credential_returned" })));
  assert.equal(voltou.entrar, true);
  assert.equal(voltou.cair, false);
});

test("resposta pendente ou sem vínculo pede a senha; timeout não", () => {
  assert.equal(aposFalhaDeRedeOuServidor("pendente").expandirSenha, true);
  assert.equal(aposFalhaDeRedeOuServidor("nao_vinculada").expandirSenha, true);
  assert.equal(aposFalhaDeRedeOuServidor("desativada").expandirSenha, true);
  assert.equal(aposFalhaDeRedeOuServidor("").expandirSenha, false);
  assert.equal(aposSilencio({ tipo: "cair", motivo: "timeout" }).expandirSenha, false);
});

test("o prompt silencioso devolve o token ou cai sem travar", async () => {
  let callback;
  const gis = {
    initialize(op) { callback = op.callback; assert.equal(op.auto_select, true); assert.equal(op.itp_support, true); assert.equal(op.use_fedcm_for_prompt, true); },
    prompt(fn) { fn(aviso({ nao: true }, { nao: "opt_out_or_no_session" })); },
    cancel() {},
  };
  const queda = await tentarEntradaSilenciosa("abc.apps.googleusercontent.com", { gis, esperarMs: 50 });
  assert.equal(queda.cair, true);
  assert.equal(queda.motivo, "opt_out_or_no_session");

  const gisOk = {
    initialize(op) { callback = op.callback; },
    prompt() {},
    cancel() {},
  };
  const prometido = tentarEntradaSilenciosa("abc.apps.googleusercontent.com", { gis: gisOk, esperarMs: 1000 });
  callback({ credential: "token-ficticio" });
  const entrou = await prometido;
  assert.equal(entrou.credential, "token-ficticio");

  const semId = await tentarEntradaSilenciosa("", { gis: gisOk });
  assert.equal(semId.expandirSenha, true);
});

test("Sair sem motivo desliga o automático; expirar o crachá não", async () => {
  const src = await readFile(new URL("../src/lib/sessao.js", import.meta.url), "utf8");
  assert.match(src, /if \(!motivo\) desligarAutoGoogle\(\)/);
  assert.match(src, /ligarAutoGoogle\(\)/);
  const login = src.slice(src.indexOf("export async function login("), src.indexOf("export async function loginComGoogle"));
  assert.equal(login.includes("ligarAutoGoogle"), false);
});
