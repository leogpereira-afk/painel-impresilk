/* CORS das portas principais: allowlist dinâmica, sem `*`, sem concatenar
 * origens, e sem recusar chamada de máquina que chega sem header Origin. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import {
  ORIGENS_OFICIAIS,
  cabecalhosCors,
  origemOficial,
} from "../supabase/functions/_shared/cors-painel.mjs";

const PORTAS = {
  "painel-dados": {
    metodos: "GET, POST, OPTIONS",
    cabecalhos: "authorization, x-client-info, apikey, content-type",
  },
  "painel-comercial": {
    metodos: "POST,OPTIONS",
    cabecalhos: "authorization,content-type",
  },
  "painel-cache": {
    metodos: "POST, OPTIONS",
    cabecalhos: "authorization, content-type, x-token",
  },
  "acesso-entrar": {
    metodos: "POST, OPTIONS",
    cabecalhos: "authorization, x-client-info, apikey, content-type",
  },
};

function pedido(origem) {
  const headers = {};
  if (origem !== undefined) headers.Origin = origem;
  return new Request("https://teste.invalid", { method: "OPTIONS", headers });
}

test("a allowlist tem exatamente as 7 origens oficiais", () => {
  assert.deepEqual([...ORIGENS_OFICIAIS], [
    "https://leogpereira-afk.github.io",
    "https://www.minaslab.online",
    "https://minaslab.online",
    "https://domoconstrutora.com.br",
    "https://www.domoconstrutora.com.br",
    "https://impresilk.com.br",
    "https://www.impresilk.com.br",
  ]);
  assert.equal(origemOficial("https://leogpereira-afk.github.io"), true);
  assert.equal(origemOficial("https://evil.example"), false);
  assert.equal(origemOficial(""), false);
});

test("origem oficial é refletida sozinha, com Vary Origin e sem concatenar", () => {
  for (const origem of ORIGENS_OFICIAIS) {
    const headers = cabecalhosCors(pedido(origem), {
      "Access-Control-Allow-Headers": "authorization,content-type",
      "Access-Control-Allow-Methods": "POST,OPTIONS",
    });
    assert.equal(headers["Access-Control-Allow-Origin"], origem);
    assert.equal(headers.Vary, "Origin");
    assert.equal(headers["Access-Control-Allow-Origin"].includes(","), false);
    assert.notEqual(headers["Access-Control-Allow-Origin"], "*");
  }
});

test("pedido sem Origin não ganha Allow-Origin e não é tratado como origem oficial", () => {
  const headers = cabecalhosCors(pedido(), {
    "Access-Control-Allow-Headers": "authorization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  });
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
  assert.equal(headers.Vary, "Origin");
  assert.equal(headers["Access-Control-Allow-Methods"], "POST, OPTIONS");
});

test("origem fora da allowlist não é refletida e o Vary Origin permanece", () => {
  const headers = cabecalhosCors(pedido("https://evil.example"), {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization",
  });
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
  assert.equal(headers.Vary, "Origin");
});

async function porta(nome) {
  let handler;
  const env = {
    SUPABASE_URL: "https://banco-falso.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "service-falsa",
    PAINEL_JWT_SECRET: "segredo-ficticio-cors",
    PAINEL_TOKEN: "token-de-maquina-falso",
    ANON_KEY_IMPRESILK: "anon-falsa",
    EQUIPE_JWT_SECRET: "equipe-falso",
    PAINEL_AUTH_MASTER_USUARIO: "leonardo",
  };
  globalThis.Deno = {
    env: { get: (k) => env[k] ?? "", toObject: () => ({ ...env }) },
    serve: (fn) => { handler = fn; },
  };
  globalThis.__bancoCors = {
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: null, error: null }),
    }),
    rpc: async () => ({ data: false, error: null }),
  };
  let s = await readFile(new URL(`../supabase/functions/${nome}/index.ts`, import.meta.url), "utf8");
  const antes = s;
  s = s.replace(/import \{ createClient \} from ["']https:\/\/esm\.sh\/[^"']+["'];?/,
    "const createClient = ((b) => () => b)(globalThis.__bancoCors);");
  if (s === antes && nome !== "painel-comercial") {
    throw new Error(`nao achei o import do createClient em ${nome}`);
  }
  if (nome === "painel-comercial") {
    s = s.replace(/import \{createClient\} from ['"]https:\/\/esm\.sh\/[^'"]+['"];?/,
      "const createClient = ((b) => () => b)(globalThis.__bancoCors);");
  }
  const saida = await build({
    stdin: {
      contents: s,
      loader: "ts",
      resolveDir: fileURLToPath(new URL(`../supabase/functions/${nome}/`, import.meta.url)),
    },
    bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent",
  });
  await import("data:text/javascript;base64," + Buffer.from(saida.outputFiles[0].text + "\n//" + Math.random()).toString("base64"));
  return handler;
}

function conferirCors(resposta, { origemPermitida, metodos, cabecalhos }) {
  assert.equal(resposta.headers.get("Vary"), "Origin");
  assert.equal(resposta.headers.get("Access-Control-Allow-Methods"), metodos);
  assert.equal(resposta.headers.get("Access-Control-Allow-Headers"), cabecalhos);
  const allow = resposta.headers.get("Access-Control-Allow-Origin");
  if (origemPermitida) {
    assert.equal(allow, origemPermitida);
    assert.equal(allow.includes(","), false);
  } else {
    assert.equal(allow, null);
  }
  assert.notEqual(allow, "*");
}

for (const [nome, contrato] of Object.entries(PORTAS)) {
  test(`${nome}: preflight da origem oficial do GitHub Pages`, async () => {
    const handler = await porta(nome);
    const origem = "https://leogpereira-afk.github.io";
    const r = await handler(new Request("https://teste.invalid", {
      method: "OPTIONS",
      headers: { Origin: origem },
    }));
    assert.equal(r.status, 200);
    conferirCors(r, { origemPermitida: origem, ...contrato });
  });

  test(`${nome}: cada origem oficial é refletida no preflight`, async () => {
    const handler = await porta(nome);
    for (const origem of ORIGENS_OFICIAIS) {
      const r = await handler(new Request("https://teste.invalid", {
        method: "OPTIONS",
        headers: { Origin: origem },
      }));
      conferirCors(r, { origemPermitida: origem, ...contrato });
    }
  });

  test(`${nome}: origem estranha não é refletida`, async () => {
    const handler = await porta(nome);
    const r = await handler(new Request("https://teste.invalid", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    }));
    assert.equal(r.status, 200);
    conferirCors(r, { origemPermitida: null, ...contrato });
  });

  test(`${nome}: chamada sem Origin continua sendo atendida`, async () => {
    const handler = await porta(nome);
    const r = await handler(new Request("https://teste.invalid", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "entrar", usuario: "ninguem", senha: "x" }),
    }));
    assert.notEqual(r.status, 403);
    conferirCors(r, { origemPermitida: null, ...contrato });
    const corpo = await r.json().catch(() => null);
    assert.equal(corpo?.erro === "origem recusada", false);
  });
}

test("as quatro functions não republicam Access-Control-Allow-Origin *", async () => {
  for (const nome of Object.keys(PORTAS)) {
    const src = await readFile(new URL(`../supabase/functions/${nome}/index.ts`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /Access-Control-Allow-Origin['"]?\s*[:=]\s*['"]\*/);
    assert.match(src, /cors-painel\.mjs/);
  }
});
