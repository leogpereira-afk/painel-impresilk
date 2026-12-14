/* Login com Google e o vínculo feito pela própria pessoa.
 *
 * O ID token é conferido de verdade (RSA), com chave gerada aqui. A rede do
 * Google não entra: o fetch só devolve essa chave. O banco é o falso de
 * tests/apoio-senha.mjs. Nada disto grava segredo nem fala com o Supabase.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { bancoFalso, carregar, cracha } from "./apoio-senha.mjs";
import { CLIENT_ID_GOOGLE_PADRAO } from "../supabase/functions/_shared/google-client-id.mjs";

const CLIENT = "cliente-teste.apps.googleusercontent.com";
const AGORA = Math.floor(Date.now() / 1000);
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const { privateKey: outraChave } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = publicKey.export({ format: "jwk" });
const CHAVE = { kid: "chave-teste", kty: "RSA", alg: "RS256", use: "sig", n: jwk.n, e: jwk.e };

function idToken(claims, { alg = "RS256", kid = "chave-teste", key = privateKey } = {}) {
  const header = Buffer.from(JSON.stringify({ alg, kid, typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const dados = `${header}.${payload}`;
  if (alg === "none") return `${dados}.`;
  const sig = createSign("RSA-SHA256").update(dados).sign(key);
  return `${dados}.${sig.toString("base64url")}`;
}

function claims(extra = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: CLIENT,
    azp: CLIENT,
    sub: "sub-karen",
    email: "Karen@Exemplo.com",
    email_verified: true,
    iat: AGORA,
    exp: AGORA + 3600,
    ...extra,
  };
}

const KAREN = {
  id: "c-karen", usuario: "karen", nome: "Karen", tipo: "pessoa", ativo: true, trocar_senha: false,
  google_sub: "sub-karen", email_google: "karen@exemplo.com",
  google_vinculado_em: "2026-12-13T11:00:00.000Z",
  google_aprovado_em: "2026-12-13T12:00:00.000Z",
  google_aprovado_por: "leonardo",
};
const LEO = {
  id: "c-leo", usuario: "leo", nome: "Léo", tipo: "pessoa", ativo: true, trocar_senha: false,
  google_sub: null, email_google: null,
};

function estado(contas) {
  return {
    acesso_conta: contas,
    acesso_papel: contas.flatMap((c) => [
      { conta_id: c.id, sistema: "painel", papel: "", ativo: true, permissoes: [], vendedor_id: "" },
      { conta_id: c.id, sistema: "pcp", papel: "operacao", ativo: true },
    ]),
    painel_contas: contas.map((c) => ({
      usuario: c.usuario, nome: c.nome, permissoes: ["orcamentos"], vendedor_id: "v1",
    })),
  };
}

function certs() {
  globalThis.fetch = async (url) => {
    if (String(url).includes("/oauth2/v3/certs")) {
      return new Response(JSON.stringify({ keys: [CHAVE] }), { status: 200 });
    }
    throw new Error(`rede desligada: ${url}`);
  };
}

async function porta(contas, { falhas, ambiente } = {}) {
  const banco = bancoFalso({ estado: estado(contas), falhas });
  const f = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT, ...ambiente });
  certs();
  return { banco, f };
}

const payload = (jwt) => JSON.parse(Buffer.from(String(jwt).split(".")[1], "base64url").toString());

let lib;
async function modulo() {
  if (lib) return lib;
  const saida = await build({
    stdin: {
      contents: `export * from "./google-login.ts";`,
      resolveDir: fileURLToPath(new URL("../supabase/functions/_shared/", import.meta.url)),
      loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent",
  });
  lib = await import("data:text/javascript;base64," + Buffer.from(saida.outputFiles[0].text).toString("base64"));
  return lib;
}

test("token válido: assinatura, aud, iss, exp e e-mail verificado", async () => {
  const { verificarIdTokenGoogle } = await modulo();
  const r = await verificarIdTokenGoogle(idToken(claims()), { clientId: CLIENT, chaves: [CHAVE], agoraSeg: AGORA });
  assert.equal(r.ok, true);
  assert.equal(r.sub, "sub-karen");
  assert.equal(r.email, "karen@exemplo.com");
});

test("token com aud errado, expirado ou e-mail não verificado é recusado", async () => {
  const { verificarIdTokenGoogle } = await modulo();
  const ver = (extra, opts) => verificarIdTokenGoogle(idToken(claims(extra), opts), { clientId: CLIENT, chaves: [CHAVE], agoraSeg: AGORA });
  assert.equal((await ver({ aud: "outro.apps.googleusercontent.com", azp: "outro.apps.googleusercontent.com" })).motivo, "aud");
  assert.equal((await ver({ exp: AGORA - 3600 })).motivo, "expirado");
  assert.equal((await ver({ email_verified: false })).motivo, "email_nao_verificado");
  assert.equal((await ver({ email_verified: "true" })).motivo, "email_nao_verificado");
  assert.equal((await ver({ iss: "https://evil.example" })).motivo, "iss");
  assert.equal((await ver({}, { alg: "none" })).motivo, "alg");
  assert.equal((await ver({}, { key: outraChave })).motivo, "assinatura");
});

test("kid desconhecido busca as chaves de novo", async () => {
  const { chavesParaConferir, esquecerChavesGoogle, verificarIdTokenGoogle } = await modulo();
  esquecerChavesGoogle();
  let n = 0;
  const obter = async () => {
    n += 1;
    const keys = n === 1 ? [{ ...CHAVE, kid: "outra" }] : [CHAVE];
    return new Response(JSON.stringify({ keys }), { status: 200 });
  };
  const token = idToken(claims());
  const chaves = await chavesParaConferir(token, obter, Date.now());
  assert.equal(n, 2);
  assert.equal((await verificarIdTokenGoogle(token, { clientId: CLIENT, chaves, agoraSeg: AGORA })).ok, true);
  esquecerChavesGoogle();
});

test("entrar com Google: token válido abre com as mesmas permissões da senha", async () => {
  const { f } = await porta([KAREN]);
  const r = await f.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.via, "google");
  assert.equal(r.body.usuario, "karen");
  assert.equal(r.body.trocarSenha, false);
  assert.equal("sessao" in r.body, false);
  const crachaPainel = payload(r.body.crachas.painel.token);
  assert.equal(crachaPainel.sub, "karen");
  assert.equal(crachaPainel.master, false);
  assert.deepEqual(crachaPainel.perms, ["orcamentos"]);
  assert.equal(crachaPainel.vend, "v1");
  assert.deepEqual(r.body.crachas.painel.permissoes, ["orcamentos"]);
  assert.equal(payload(r.body.crachas.pcp.token).sis, "pcp");
  assert.equal(payload(r.body.crachas.pcp.token).sub, "karen");
});

test("entrar com Google recusa aud errado, expirado, e-mail não verificado, conta solta, desativada e revogada", async () => {
  const token = (extra) => idToken(claims(extra));
  const aud = await (await porta([KAREN])).f.chamar("", {
    action: "entrarGoogle",
    idToken: token({ aud: "outro.apps.googleusercontent.com", azp: "outro.apps.googleusercontent.com" }),
  });
  assert.equal(aud.status, 401);
  assert.equal(aud.body.motivo, "aud");
  assert.equal(aud.body.crachas, undefined);

  const exp = await (await porta([KAREN])).f.chamar("", { action: "entrarGoogle", idToken: token({ exp: AGORA - 3600 }) });
  assert.equal(exp.status, 401);
  assert.equal(exp.body.motivo, "expirado");

  const mail = await (await porta([KAREN])).f.chamar("", { action: "entrarGoogle", idToken: token({ email_verified: false }) });
  assert.equal(mail.status, 401);
  assert.equal(mail.body.motivo, "email_nao_verificado");

  const solta = await (await porta([{ ...KAREN, google_sub: null, email_google: null }])).f.chamar("", {
    action: "entrarGoogle", idToken: token(),
  });
  assert.equal(solta.status, 401);
  assert.equal(solta.body.motivo, "nao_vinculada");
  assert.match(solta.body.erro, /Conta Google não vinculada — entre com sua senha e vincule/);

  const off = await (await porta([{ ...KAREN, ativo: false }])).f.chamar("", { action: "entrarGoogle", idToken: token() });
  assert.equal(off.status, 401);
  assert.equal(off.body.motivo, "desativada");
  assert.equal(off.body.ok, undefined);

  const rev = await (await porta([KAREN], { falhas: { revogado: true } })).f.chamar("", { action: "entrarGoogle", idToken: token() });
  assert.equal(rev.status, 401);
  assert.equal(rev.body.motivo, "revogada");
});

test("a senha continua na ação entrar, com a sessão do Auth, e ação desconhecida segue recusada", async () => {
  const banco = bancoFalso({
    estado: estado([{ ...KAREN, google_sub: null, email_google: null, auth_user_id: "auth-1" }]),
    auth: { "auth-1": { email: "karen@impresilk.local", senha: "senha-certa" } },
  });
  const f = await carregar("acesso-entrar", banco);
  const vazio = await f.chamar("", { action: "entrar", usuario: "karen", senha: "" });
  assert.equal(vazio.status, 400);
  assert.equal(vazio.body.erro, "Informe usuario e senha.");
  const estranha = await f.chamar("", { action: "nao-existe" });
  assert.equal(estranha.status, 400);
  assert.equal(estranha.body.erro, "acao desconhecida");
  const ok = await f.chamar("", { action: "entrar", usuario: "karen", senha: "senha-certa" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.sessao.access_token, "falso");
  assert.equal(ok.body.via, undefined);
  assert.equal(ok.body.crachas.painel.usuario, "karen");
  assert.deepEqual(ok.body.crachas.painel.permissoes, ["orcamentos"]);
});

test("o client id do repositório vale no aud, e o segredo só substitui se for válido", async () => {
  const sem = await carregar("acesso-entrar", bancoFalso());
  const a = await sem.chamar("", { action: "configGoogle" });
  assert.equal(a.status, 200);
  assert.equal(a.body.clientId, CLIENT_ID_GOOGLE_PADRAO);
  const mkt = await carregar("acesso-entrar", bancoFalso(), { GOOGLE_OAUTH_CLIENT_ID: "id-marketing.apps.googleusercontent.com" });
  const b = await mkt.chamar("", { action: "configGoogle" });
  assert.equal(b.body.clientId, CLIENT_ID_GOOGLE_PADRAO);
  const com = await carregar("acesso-entrar", bancoFalso(), { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  const c = await com.chamar("", { action: "configGoogle" });
  assert.equal(c.body.clientId, CLIENT);
  const ruim = await carregar("acesso-entrar", bancoFalso(), { GOOGLE_LOGIN_CLIENT_ID: "nao-e-um-client-id" });
  assert.equal((await ruim.chamar("", { action: "configGoogle" })).body.clientId, CLIENT_ID_GOOGLE_PADRAO);

  const { banco, f } = await porta([KAREN], { ambiente: { GOOGLE_LOGIN_CLIENT_ID: "" } });
  assert.equal(banco.tabelas.acesso_conta[0].usuario, "karen");
  const certo = await f.chamar("", {
    action: "entrarGoogle",
    idToken: idToken(claims({ aud: CLIENT_ID_GOOGLE_PADRAO, azp: CLIENT_ID_GOOGLE_PADRAO })),
  });
  assert.equal(certo.status, 200, certo.body.erro);
  assert.equal(certo.body.usuario, "karen");
  const outro = await f.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(outro.status, 401);
  assert.equal(outro.body.motivo, "aud");
});

async function auth(contas) {
  const banco = bancoFalso({ estado: estado(contas) });
  const f = await carregar("painel-auth", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  return { banco, f };
}

const sessao = (usuario, master = false) => cracha({ sub: usuario, nome: usuario, master, perms: master ? ["*"] : ["orcamentos"], vend: "" });

test("a pessoa vincula e desvincula a própria conta Google, dentro da sessão", async () => {
  const solta = { ...KAREN, google_sub: null, email_google: null };
  const { banco, f } = await auth([solta, LEO]);
  const sem = await f.chamar("", { action: "vincularGoogle", idToken: idToken(claims()) });
  assert.equal(sem.status, 401);

  const ok = await f.chamar(sessao("karen"), { action: "vincularGoogle", idToken: idToken(claims()), usuario: "leo" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.emailGoogle, "karen@exemplo.com");
  const karen = banco.tabelas.acesso_conta.find((c) => c.usuario === "karen");
  const leo = banco.tabelas.acesso_conta.find((c) => c.usuario === "leo");
  assert.equal(karen.google_sub, "sub-karen");
  assert.equal(karen.email_google, "karen@exemplo.com");
  assert.equal(leo.google_sub, null, "usuario no corpo não escolhe a conta");

  const deNovo = await f.chamar(sessao("karen"), { action: "vincularGoogle", idToken: idToken(claims()) });
  assert.equal(deNovo.status, 200);

  const tira = await f.chamar(sessao("karen"), { action: "desvincularGoogle" });
  assert.equal(tira.status, 200);
  assert.equal(karen.google_sub, null);
  assert.equal(karen.email_google, null);

  const entrada = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const recusa = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(recusa.body.motivo, "nao_vinculada");
});

test("a mesma conta Google não vincula em duas pessoas, e trocar a própria substitui", async () => {
  const { banco, f } = await auth([
    { ...KAREN, google_sub: null, email_google: null },
    LEO,
  ]);
  const primeiro = await f.chamar(sessao("karen"), { action: "vincularGoogle", idToken: idToken(claims()) });
  assert.equal(primeiro.status, 200);
  const duplicada = await f.chamar(sessao("leo"), { action: "vincularGoogle", idToken: idToken(claims()) });
  assert.equal(duplicada.status, 409);
  assert.equal(duplicada.body.motivo, "duplicada");
  assert.equal(banco.tabelas.acesso_conta.find((c) => c.usuario === "leo").google_sub, null);

  const mesmoEmail = await f.chamar(sessao("leo"), {
    action: "vincularGoogle",
    idToken: idToken(claims({ sub: "sub-outro" })),
  });
  assert.equal(mesmoEmail.status, 409);
  assert.equal(mesmoEmail.body.motivo, "duplicada");

  const troca = await f.chamar(sessao("karen"), {
    action: "vincularGoogle",
    idToken: idToken(claims({ sub: "sub-novo", email: "nova@exemplo.com" })),
  });
  assert.equal(troca.status, 200);
  const karen = banco.tabelas.acesso_conta.find((c) => c.usuario === "karen");
  assert.equal(karen.google_sub, "sub-novo");
  assert.equal(karen.email_google, "nova@exemplo.com");

  const entrada = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const velha = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(velha.body.motivo, "nao_vinculada");
  const nova = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims({ sub: "sub-novo", email: "nova@exemplo.com" })) });
  assert.equal(nova.status, 401);
  assert.equal(nova.body.motivo, "pendente");
  assert.match(nova.body.erro, /aguardando aprovação da direção/);
});

test("vínculo pendente não entra; a direção aprova, e quem não é direção não aprova", async () => {
  const pendente = { ...KAREN, google_aprovado_em: null, google_aprovado_por: null };
  const { f } = await porta([pendente]);
  const bloqueio = await f.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(bloqueio.status, 401);
  assert.equal(bloqueio.body.motivo, "pendente");
  assert.match(bloqueio.body.erro, /Seu vínculo com o Google está aguardando aprovação da direção — entre com sua senha/);

  const banco = bancoFalso({ estado: estado([pendente]) });
  const acesso = await carregar("painel-acesso", banco);
  const negado = await acesso.chamar(sessao("karen", false), { action: "aprovarVinculoGoogle", usuario: "karen" });
  assert.equal(negado.status, 403);
  assert.equal(banco.tabelas.acesso_conta[0].google_aprovado_em, null);
  assert.equal(banco.tabelas.acesso_conta[0].google_sub, "sub-karen");

  const ok = await acesso.chamar(sessao("leonardo", true), { action: "aprovarVinculoGoogle", usuario: "karen" });
  assert.equal(ok.status, 200);
  assert.equal(banco.tabelas.acesso_conta[0].google_aprovado_por, "leonardo");
  assert.ok(banco.tabelas.acesso_conta[0].google_aprovado_em);

  const entrada = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const entrou = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(entrou.status, 200);
  assert.equal(entrou.body.usuario, "karen");

  const recusa = await acesso.chamar(sessao("leonardo", true), { action: "recusarVinculoGoogle", usuario: "karen" });
  assert.equal(recusa.status, 200);
  const karen = banco.tabelas.acesso_conta[0];
  assert.equal(karen.google_sub, null);
  assert.equal(karen.email_google, null);
  assert.equal(karen.google_aprovado_em, null);
  assert.equal(karen.google_vinculado_em, null);
  certs();
  const depois = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(depois.body.motivo, "nao_vinculada");
});

test("a conta da direção vincula já aprovada; trocar o Google da equipe volta a pendente", async () => {
  const { banco, f } = await auth([{
    id: "c-leonardo", usuario: "leonardo", nome: "Leonardo", tipo: "pessoa", ativo: true, trocar_senha: false,
    google_sub: null, email_google: null,
  }, { ...KAREN }]);
  const tokenLeo = idToken(claims({ sub: "sub-leonardo", email: "leo.direcao@exemplo.com" }));
  const vinc = await f.chamar(sessao("leonardo", true), { action: "vincularGoogle", idToken: tokenLeo });
  assert.equal(vinc.status, 200);
  assert.equal(vinc.body.pendente, false);
  const leo = banco.tabelas.acesso_conta.find((c) => c.usuario === "leonardo");
  assert.equal(leo.google_sub, "sub-leonardo");
  assert.ok(leo.google_aprovado_em);
  assert.equal(leo.google_aprovado_por, "leonardo");

  const entrada = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const entrou = await entrada.chamar("", { action: "entrarGoogle", idToken: tokenLeo });
  assert.equal(entrou.status, 200);
  assert.equal(entrou.body.usuario, "leonardo");
  assert.equal(payload(entrou.body.crachas.painel.token).master, true);

  const karen = banco.tabelas.acesso_conta.find((c) => c.usuario === "karen");
  assert.ok(karen.google_aprovado_em);
  const troca = await f.chamar(sessao("karen"), {
    action: "vincularGoogle",
    idToken: idToken(claims({ sub: "sub-novo", email: "nova@exemplo.com" })),
  });
  assert.equal(troca.body.pendente, true);
  assert.equal(karen.google_aprovado_em, null);
  certs();
  const parado = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims({ sub: "sub-novo", email: "nova@exemplo.com" })) });
  assert.equal(parado.body.motivo, "pendente");
});

test("a direção remove o vínculo e a pessoa deixa de entrar com o Google", async () => {
  const { banco } = await auth([KAREN]);
  const direcao = await carregar("painel-acesso", banco);
  const r = await direcao.chamar(sessao("leonardo", true), { action: "limparVinculoGoogle", usuario: "karen" });
  assert.equal(r.status, 200);
  const karen = banco.tabelas.acesso_conta.find((c) => c.usuario === "karen");
  assert.equal(karen.google_sub, null);
  assert.equal(karen.email_google, null);
  const entrada = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const recusa = await entrada.chamar("", { action: "entrarGoogle", idToken: idToken(claims()) });
  assert.equal(recusa.body.motivo, "nao_vinculada");
});

test("leonardo entra master pelo Google e pela senha, com o mesmo crachá", async () => {
  const leo = {
    id: "c-leonardo", usuario: "leonardo", nome: "Direção", tipo: "pessoa", ativo: true, trocar_senha: false,
    auth_user_id: "auth-leo",
    google_sub: "sub-leonardo", email_google: "leo.direcao@exemplo.com",
    google_vinculado_em: "2026-12-13T11:00:00.000Z",
    google_aprovado_em: "2026-12-13T12:00:00.000Z",
    google_aprovado_por: "leonardo",
  };
  const banco = bancoFalso({
    estado: estado([leo]),
    auth: { "auth-leo": { email: "leonardo@impresilk.local", senha: "senha-da-direcao" } },
  });
  const f = await carregar("acesso-entrar", banco, { GOOGLE_LOGIN_CLIENT_ID: CLIENT });
  certs();
  const senha = await f.chamar("", { action: "entrar", usuario: "leonardo", senha: "senha-da-direcao" });
  const google = await f.chamar("", {
    action: "entrarGoogle",
    idToken: idToken(claims({ sub: "sub-leonardo", email: "leo.direcao@exemplo.com" })),
  });
  assert.equal(senha.status, 200);
  assert.equal(google.status, 200);
  const pelaSenha = payload(senha.body.crachas.painel.token);
  const peloGoogle = payload(google.body.crachas.painel.token);
  assert.equal(pelaSenha.master, true);
  assert.equal(peloGoogle.master, true);
  assert.equal(pelaSenha.sub, "leonardo");
  assert.equal(peloGoogle.sub, "leonardo");
  assert.deepEqual(pelaSenha.perms, ["*"]);
  assert.deepEqual(peloGoogle.perms, ["*"]);
  assert.equal(senha.body.crachas.painel.master, true);
  assert.equal(google.body.crachas.painel.master, true);
});

test("a tela mostra as duas portas e o vínculo em Minha conta", async () => {
  const login = await readFile(new URL("../src/pages/Login.jsx", import.meta.url), "utf8");
  assert.match(login, /Entrar com Google/);
  assert.match(login, /Não tem Google\? Entrar com usuário e senha/);
  assert.match(login, /aria-expanded/);
  assert.match(login, /CLIENT_ID_GOOGLE_PADRAO/);
  assert.match(login, /\{clientId && \(/);
  const id = await readFile(new URL("../supabase/functions/_shared/google-client-id.mjs", import.meta.url), "utf8");
  assert.match(id, /692175882563-v6v2u8nv8ecvh1itbi9imugtdp5334ok\.apps\.googleusercontent\.com/);
  const minha = await readFile(new URL("../src/components/central/MinhaConta.jsx", import.meta.url), "utf8");
  assert.match(minha, /Vincular conta Google/);
  assert.match(minha, /Desvincular/);
  const acessos = await readFile(new URL("../src/components/AcessoUnico.jsx", import.meta.url), "utf8");
  assert.match(acessos, /Remover vínculo do Google/);
  assert.match(acessos, /Aprovar/);
  assert.match(acessos, /Recusar/);
  assert.match(acessos, /aguardando aprovação/);
});
