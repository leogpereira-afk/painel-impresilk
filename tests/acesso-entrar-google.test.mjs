/* Login com Google na entrada única.
 *
 * O ID token é de mentira, assinado com uma chave RSA que só existe aqui.
 * O fetch das chaves do Google é trocado por essa chave. Nada sai da máquina.
 * A senha não entra nestes casos: o que se prova é o token, o vínculo do
 * e-mail e o crachá no formato que os outros sistemas já conferem.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import { bancoFalso, carregar, SEGREDO } from "./apoio-senha.mjs";

const CLIENTE = "123456789012-abcdeffedcbaabcdeffedcba.apps.googleusercontent.com";
const EMAIL = "ana.ficticia@gmail.com";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = publicKey.export({ format: "jwk" });
jwk.kid = "chave-teste";
jwk.alg = "RS256";
jwk.use = "sig";

const agora = Math.floor(Date.now() / 1000);
function token(extra = {}, cab = {}) {
  const header = { alg: "RS256", typ: "JWT", kid: "chave-teste", ...cab };
  const payload = {
    iss: "https://accounts.google.com",
    aud: CLIENTE,
    azp: CLIENTE,
    sub: "google-sub-ficticio",
    email: EMAIL,
    email_verified: true,
    iat: agora,
    exp: agora + 3600,
    ...extra,
  };
  const h = Buffer.from(JSON.stringify(header)).toString("base64url");
  const b = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const dados = `${h}.${b}`;
  if (header.alg === "none") return `${dados}.`;
  const sig = createSign("RSA-SHA256").update(dados).sign(privateKey).toString("base64url");
  return `${dados}.${sig}`;
}

function payload(jwt) {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
}
function assinado(jwt, segredo) {
  const [h, p, s] = jwt.split(".");
  return createHmac("sha256", segredo).update(`${h}.${p}`).digest("base64url") === s;
}

const CONTA = {
  id: "c-ana", usuario: "ana", nome: "Ana Ficticia", tipo: "pessoa",
  ativo: true, email_google: EMAIL, trocar_senha: false,
};
const PAPEIS = [
  { conta_id: "c-ana", sistema: "painel", papel: "", ativo: true, permissoes: [], vendedor_id: "v9" },
  { conta_id: "c-ana", sistema: "central", papel: "admin", ativo: true },
  { conta_id: "c-ana", sistema: "rh", papel: "", ativo: true },
];
const PAINEL = [{ usuario: "ana", nome: "Ana Ficticia", permissoes: ["orcamentos"], vendedor_id: "v9" }];

function estado(conta = CONTA) {
  return {
    acesso_conta: [structuredClone(conta)],
    acesso_papel: structuredClone(PAPEIS),
    painel_contas: structuredClone(PAINEL),
  };
}

async function abrir(est = estado(), falhas = {}, ambiente = {}) {
  const banco = bancoFalso({ estado: est, falhas });
  const f = await carregar("acesso-entrar", banco, { ENTRADA_GOOGLE_CLIENT_ID: CLIENTE, ...ambiente });
  globalThis.fetch = async (url) => {
    if (String(url).includes("/oauth2/v3/certs")) {
      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    throw new Error("rede desligada nos testes");
  };
  return { banco, f };
}

async function entrar(f, credential) {
  return f.chamar("", { action: "entrar-google", credential });
}

test("google-config publica o client ID e esconde quando ele não tem o formato", async () => {
  const { f } = await abrir();
  const ok = await f.chamar("", { action: "google-config" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.clientId, CLIENTE);

  const sem = await abrir(estado(), {}, { ENTRADA_GOOGLE_CLIENT_ID: "" });
  const vazio = await sem.f.chamar("", { action: "google-config" });
  assert.equal(vazio.body.clientId, "");

  const lixo = await abrir(estado(), {}, { ENTRADA_GOOGLE_CLIENT_ID: "nao-e-client-id" });
  const recusado = await lixo.f.chamar("", { action: "google-config" });
  assert.equal(recusado.body.clientId, "");
});

test("token válido emite o crachá de sempre, inclusive o da Central", async () => {
  const credential = token();
  const { banco, f } = await abrir();
  const r = await entrar(f, credential);
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.usuario, "ana");
  assert.equal(r.body.nome, "Ana Ficticia");
  assert.equal(r.body.trocarSenha, false);
  assert.equal(r.body.sessao, null, "o Google não abre sessão de senha no Auth");
  assert.deepEqual(r.body.sistemas.sort(), ["central", "painel", "rh"]);

  const central = payload(r.body.crachas.central.token);
  assert.deepEqual(Object.keys(central).sort(), ["exp", "iat", "nome", "papel", "sis", "sub"]);
  assert.equal(central.sis, "central");
  assert.equal(central.sub, "ana");
  assert.equal(central.nome, "Ana Ficticia");
  assert.equal(central.papel, "admin");
  assert.equal(central.exp - central.iat, 30 * 86400);
  assert.equal(assinado(r.body.crachas.central.token, "equipe-falso"), true);
  assert.equal(r.body.crachas.central.papel, "admin");

  const painel = payload(r.body.crachas.painel.token);
  assert.deepEqual(Object.keys(painel).sort(), ["exp", "iat", "master", "nome", "perms", "sub", "vend"]);
  assert.equal(painel.sub, "ana");
  assert.equal(painel.master, false);
  assert.deepEqual(painel.perms, ["orcamentos"]);
  assert.equal(painel.vend, "v9");
  assert.equal(painel.exp - painel.iat, 12 * 3600);
  assert.equal(assinado(r.body.crachas.painel.token, SEGREDO), true);

  assert.equal(banco.tabelas.acesso_conta.length, 1, "não cria conta");
  assert.equal(banco.tabelas.acesso_conta[0].email_google, EMAIL);
  const log = banco.tabelas.equipe_acessos_log.filter((l) => l.acao === "entrou");
  assert.deepEqual(log.map((l) => l.sistema).sort(), ["central", "painel", "rh"]);
  assert.ok(log.every((l) => l.por === "entrada-google"));
  assert.equal(r.texto.includes(credential), false, "o token não volta na resposta");
  assert.equal(JSON.stringify(banco.tabelas.equipe_acessos_log).includes(credential), false);
  assert.equal(banco.ops.some((o) => o.tipo === "auth"), false, "não mexe no Auth");
});

test("e-mail do token em outro caso casa com o que está gravado em minúsculas", async () => {
  const { f } = await abrir();
  const r = await entrar(f, token({ email: "Ana.Ficticia@Gmail.com" }));
  assert.equal(r.status, 200);
  assert.equal(r.body.usuario, "ana");
});

test("aud de outro aplicativo é recusado e não consulta a conta", async () => {
  const { banco, f } = await abrir();
  const r = await entrar(f, token({ aud: "999999999999-outrooutrooutro.apps.googleusercontent.com", azp: "999999999999-outrooutrooutro.apps.googleusercontent.com" }));
  assert.equal(r.status, 401);
  assert.equal(r.body.motivo, "aud");
  assert.match(r.body.erro, /não confere/);
  assert.equal(banco.ops.some((o) => o.tabela === "acesso_conta"), false);
});

test("token expirado é recusado", async () => {
  const { f } = await abrir();
  const r = await entrar(f, token({ exp: agora - 3600 }));
  assert.equal(r.status, 401);
  assert.equal(r.body.motivo, "exp");
  assert.match(r.body.erro, /expirou/);
});

test("e-mail não verificado é recusado mesmo que a conta exista", async () => {
  const { banco, f } = await abrir();
  const r = await entrar(f, token({ email_verified: false }));
  assert.equal(r.status, 401);
  assert.equal(r.body.motivo, "email");
  assert.match(r.body.erro, /confirmado/);
  assert.equal(banco.ops.some((o) => o.tabela === "acesso_conta"), false);
  assert.equal(banco.tabelas.acesso_conta.length, 1);
});

test("e-mail que ninguém cadastrou não cria conta", async () => {
  const { banco, f } = await abrir();
  const r = await entrar(f, token({ email: "ninguem.ficticio@gmail.com" }));
  assert.equal(r.status, 403);
  assert.equal(r.body.motivo, "desconhecido");
  assert.match(r.body.erro, /não está cadastrado/);
  assert.equal(banco.tabelas.acesso_conta.length, 1);
  assert.equal(r.body.crachas, undefined);
});

test("conta desativada continua bloqueada", async () => {
  const conta = { ...CONTA, ativo: false };
  const { banco, f } = await abrir(estado(conta));
  const r = await entrar(f, token());
  assert.equal(r.status, 403);
  assert.equal(r.body.motivo, "desativada");
  assert.match(r.body.erro, /desativada/);
  assert.equal(r.body.crachas, undefined);
  assert.equal(banco.tabelas.equipe_acessos_log.some((l) => l.acao === "entrou"), false);
  assert.ok(banco.tabelas.equipe_acessos_log.some((l) => l.detalhe === "conta desativada" && l.por === "entrada-google"));
});

test("conta revogada não recebe crachá", async () => {
  const { f } = await abrir(estado(), { revogado: true });
  const r = await entrar(f, token());
  assert.equal(r.status, 403);
  assert.equal(r.body.motivo, "sem-acesso");
  assert.equal(r.body.crachas, undefined);
});

test("falha ao consultar a revogação não tranca quem está ativo", async () => {
  const { f } = await abrir(estado(), { rpc: { acesso_revogado: { message: "fora" } } });
  const r = await entrar(f, token());
  assert.equal(r.status, 200);
  assert.equal(payload(r.body.crachas.central.token).sis, "central");
});

test("algoritmo none e emissor errado não entram", async () => {
  const { f } = await abrir();
  const none = await entrar(f, token({}, { alg: "none", kid: "chave-teste" }));
  assert.equal(none.status, 401);
  assert.equal(none.body.motivo, "formato");
  const iss = await entrar(f, token({ iss: "https://evil.example" }));
  assert.equal(iss.status, 401);
  assert.equal(iss.body.motivo, "iss");
});

test("sem client ID configurado o Google fica desligado e a senha continua pedindo usuário", async () => {
  const { f } = await abrir(estado(), {}, { ENTRADA_GOOGLE_CLIENT_ID: "" });
  const g = await entrar(f, token());
  assert.equal(g.status, 503);
  assert.equal(g.body.motivo, "config");
  const senha = await f.chamar("", { action: "entrar", credential: token() });
  assert.equal(senha.status, 400);
  assert.match(senha.body.erro, /usuario e senha/i);
});

test("o freio da entrada única também vale para o Google", async () => {
  const { f } = await abrir();
  let ultimo;
  for (let i = 0; i < 11; i++) ultimo = await entrar(f, token({ email: "rajada.ficticia@gmail.com" }));
  assert.equal(ultimo.status, 429);
  assert.match(ultimo.body.erro, /15 minutos/);
});

test("dois cadastros com o mesmo e-mail não escolhem um sozinho", async () => {
  const est = estado();
  est.acesso_conta.push({ ...CONTA, id: "c-outra", usuario: "outra" });
  const { f } = await abrir(est);
  const r = await entrar(f, token());
  assert.equal(r.status, 409);
  assert.equal(r.body.motivo, "ambiguo");
  assert.equal(r.body.crachas, undefined);
});
