/* O lado do navegador: o Google usa a mesma plantação de crachá da senha
   e não cai na porta antiga quando o servidor recusa. */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const guardado = new Map();
globalThis.localStorage = {
  getItem: (k) => (guardado.has(k) ? guardado.get(k) : null),
  setItem: (k, v) => guardado.set(k, String(v)),
  removeItem: (k) => guardado.delete(k),
};
let respostas = [];
const pedidos = [];
globalThis.fetch = async (url, op = {}) => {
  const corpo = JSON.parse(op.body || "{}");
  pedidos.push({ url: String(url), corpo });
  const r = respostas.shift();
  if (!r) throw new TypeError("rede desligada no teste");
  return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
};

const saida = await build({
  stdin: {
    contents: `export { entradaGoogle, entradaUnica, clientIdGoogle, configuracaoGoogle, meusSistemas } from "./lib/entradaUnica.js"; export { login, loginGoogle, getSessao } from "./lib/sessao.js"; export { CHAVE_CRACHA } from "./lib/sistemas.js";`,
    resolveDir: SRC, loader: "js", sourcefile: "entrada-google-teste.js",
  },
  bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent",
  define: { "import.meta.env": '{"MODE":"test"}' },
});
const mod = await import("data:text/javascript;base64," + Buffer.from(saida.outputFiles[0].text).toString("base64"));

const CLIENTE = "123456789012-abcdeffedcbaabcdeffedcba.apps.googleusercontent.com";
const PAINEL = { token: "cracha-painel", usuario: "ana", nome: "Ana Ficticia", permissoes: ["orcamentos"], master: false, vendedorId: "" };
const corpoOk = (trocarSenha = false) => ({
  ok: true, usuario: "ana", nome: "Ana Ficticia", trocarSenha, sessao: null,
  crachas: { painel: PAINEL, central: { token: "cracha-central", papel: "admin" }, pcp: { token: "cracha-pcp" } },
  sistemas: ["painel", "central", "pcp", "rh"],
});

test("client ID só vale no formato público do Google", () => {
  assert.equal(mod.clientIdGoogle(CLIENTE), CLIENTE);
  assert.equal(mod.clientIdGoogle(""), "");
  assert.equal(mod.clientIdGoogle("https://evil.example"), "");
  assert.equal(mod.clientIdGoogle("nao-e-id"), "");
});

test("entrar com Google manda o credential e planta os crachás, inclusive o da Central", async () => {
  guardado.clear();
  pedidos.length = 0;
  respostas = [{ corpo: corpoOk(false) }];
  const r = await mod.entradaGoogle("token-google-ficticio");
  assert.equal(pedidos[0].corpo.action, "entrar-google");
  assert.equal(pedidos[0].corpo.credential, "token-google-ficticio");
  assert.equal(pedidos[0].corpo.senha, undefined);
  assert.equal(r.token, "cracha-painel");
  assert.equal(guardado.get("cl_token"), "cracha-central");
  assert.equal(guardado.get(mod.CHAVE_CRACHA.pcp), "cracha-pcp");
  assert.ok(mod.meusSistemas().includes("central"));
});

test("senha provisória no Google também segura os outros crachás", async () => {
  guardado.clear();
  guardado.set(mod.CHAVE_CRACHA.pcp, "cracha-velho");
  respostas = [{ corpo: corpoOk(true) }];
  const r = await mod.entradaGoogle("token-google-ficticio");
  assert.equal(r.trocarSenha, true);
  assert.equal(guardado.has(mod.CHAVE_CRACHA.pcp), false);
  assert.equal(guardado.has("cl_token"), false);
});

test("recusa do Google não chama a porta antiga e mostra a frase do servidor", async () => {
  pedidos.length = 0;
  respostas = [{ status: 403, corpo: { erro: "Este e-mail do Google não está cadastrado. Peça à direção para vincular.", motivo: "desconhecido" } }];
  await assert.rejects(mod.loginGoogle("token-google-ficticio"), /não está cadastrado/);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].corpo.action, "entrar-google");
});

test("a senha continua no action entrar", async () => {
  guardado.clear();
  pedidos.length = 0;
  respostas = [{ corpo: corpoOk(false) }];
  await mod.login("ana", "senha-ficticia");
  assert.equal(pedidos[0].corpo.action, "entrar");
  assert.equal(pedidos[0].corpo.usuario, "ana");
  assert.equal(pedidos[0].corpo.senha, "senha-ficticia");
  assert.equal(mod.getSessao()?.usuario, "ana");
});

test("sem client ID na resposta o botão não tem o que mostrar", async () => {
  respostas = [{ corpo: { ok: true, clientId: "" } }, { status: 400, corpo: { erro: "acao desconhecida" } }];
  assert.equal(await mod.configuracaoGoogle(), "");
  assert.equal(await mod.configuracaoGoogle(), "");
});
