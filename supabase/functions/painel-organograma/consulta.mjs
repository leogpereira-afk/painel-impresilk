// A Direção no Painel usa master estritamente booleano. Um módulo ou "*" não dá esse acesso.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
const responder = (status, body) => new Response(JSON.stringify(body), { status, headers });
const expirada = () => responder(401, { semSessao: true, erro: 'Entre novamente no Painel.' });

export async function atenderOrganograma(req, { autenticar, revogado, carregar }) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return responder(405, { erro: 'Use POST.' });
  try {
    const sessao = await autenticar(req);
    if (
      typeof sessao?.sub !== 'string' ||
      !sessao.sub.trim() ||
      !Number.isFinite(sessao.exp) ||
      sessao.exp <= Date.now() / 1000
    )
      return expirada();
    if (sessao.master !== true) return responder(403, { erro: 'Acesso exclusivo da Direção.' });
    if ((await revogado(sessao)) !== false) return expirada();
    const corpo = await req.json().catch(() => null);
    if (corpo?.action !== 'consultar' || Object.keys(corpo).length !== 1)
      return responder(400, { erro: 'Consulta inválida.' });
    const quadro = await carregar();
    if (!quadro?.pessoas?.length) throw Error('Leitura incompleta');
    return responder(200, quadro);
  } catch {
    return responder(503, { erro: 'Não foi possível consultar o quadro do RH agora.' });
  }
}
