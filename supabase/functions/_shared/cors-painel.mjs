// CORS dinâmico das portas principais do Painel.
//
// A origem permitida é refletida uma a uma. Nunca se concatena a lista,
// nunca se devolve `*`, e a ausência de Origin não recusa a chamada
// (GitHub Actions, curl e scripts de carga).

export const ORIGENS_OFICIAIS = Object.freeze([
  "https://leogpereira-afk.github.io",
  "https://www.minaslab.online",
  "https://minaslab.online",
  "https://domoconstrutora.com.br",
  "https://www.domoconstrutora.com.br",
  "https://impresilk.com.br",
  "https://www.impresilk.com.br",
]);

const PERMITIDAS = new Set(ORIGENS_OFICIAIS);

export function origemOficial(origem) {
  return typeof origem === "string" && PERMITIDAS.has(origem);
}

export function cabecalhosCors(req, extras = {}) {
  const origem = req?.headers?.get?.("Origin") || "";
  const headers = { ...extras };
  delete headers["Access-Control-Allow-Origin"];
  headers.Vary = "Origin";
  if (origemOficial(origem)) headers["Access-Control-Allow-Origin"] = origem;
  return headers;
}
