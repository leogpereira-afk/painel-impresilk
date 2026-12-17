const origem = 'https://leogpereira-afk.github.io';
const headers = {
  'Access-Control-Allow-Origin': origem,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Vary': 'Origin'
};
const json = (status, dados = {}) => Response.json(dados, { status, headers });
const expirou = () => json(401, { semSessao: true });
const versao = 'v2-20261217-735f1d7094d7';
const arquivos = new Map([
  ['app', 'Impresilk-Ecommerce.html'],
  ['caderno', 'Caderno-dos-pilotos.pdf'],
  ['pacote', 'Impresilk-Ecommerce-v2.zip'],
]);

export async function atender(req, { autenticar, revogado, assinar }) {
  const site = req.headers.get('Origin');
  if (site && site !== origem) return json(403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json(405);
  try {
    const s = await autenticar(req);
    if (typeof s?.sub !== 'string' || !s.sub.trim() || !Number.isFinite(s.exp)
      || s.exp <= Date.now() / 1000) return expirou();
    if (s.master !== true || s.trocarSenha === true) return json(403);
    const bloqueado = await revogado(s);
    if (bloqueado === true) return expirou();
    if (bloqueado !== false) return json(503);
    const item = new URL(req.url).searchParams.get('item');
    if (item === 'sessao') return json(200, { exp: s.exp, versao });
    const nome = arquivos.get(item);
    if (!nome) return json(400);
    const url = await assinar(versao + '/' + nome, 60);
    if (!url) return json(503);
    return json(200, { nome, url, versao, exp: s.exp });
  } catch {
    return json(503);
  }
}
