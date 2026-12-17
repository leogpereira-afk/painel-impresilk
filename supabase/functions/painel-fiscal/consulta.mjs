import { CargaInvalida, mesPublico, montarMeses } from './meses.mjs';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
const responder = (status, body) => new Response(JSON.stringify(body), { status, headers });
const expirada = () => responder(401, { semSessao: true, erro: 'Entre novamente no Painel.' });
const limite = 512 * 1024;
const grande = () => responder(413, { erro: 'Carga fiscal muito grande.' });
const calendario = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

function tokenValido(recebido, segredo) {
  if (!recebido || !segredo?.trim() || recebido.length !== segredo.length) return false;
  let diferenca = 0;
  for (let i = 0; i < segredo.length; i++)
    diferenca |= recebido.charCodeAt(i) ^ segredo.charCodeAt(i);
  return diferenca === 0;
}

async function lerCarga(req) {
  const declarado = req.headers.get('content-length');
  if (Number(declarado) > limite) return grande();
  if (!req.body) return null;
  const decodificar = new TextDecoder('utf-8', { fatal: true });
  let texto = '', bytes = 0;
  for await (const parte of req.body) {
    bytes += parte.byteLength;
    if (bytes > limite) return grande();
    texto += decodificar.decode(parte, { stream: true });
  }
  if (declarado !== null && bytes !== Number(declarado)) return null;
  return JSON.parse(texto + decodificar.decode());
}

export async function atenderFiscal(req, {
  autenticar, revogado, senhaProvisoria, carregar, emitentes, gravar, token, agora = () => new Date(),
}) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    if (req.method === 'GET') {
      if (req.headers.has('x-token')) return expirada();
      const sessao = await autenticar(req);
      if (typeof sessao?.sub !== 'string' || !sessao.sub.trim() ||
          !Number.isFinite(sessao.exp) || sessao.exp <= Date.now() / 1000)
        return expirada();
      if (sessao.master !== true || sessao.trocarSenha)
        return responder(403, { erro: 'Acesso exclusivo da Direção.' });
      if ((await revogado(sessao)) !== false) return expirada();
      if ((await senhaProvisoria(sessao.sub)) !== false)
        return responder(403, { erro: 'Atualize sua senha antes de consultar o Fiscal.' });
      return responder(200, { meses: (await carregar()).map(mesPublico) });
    }
    if (req.method !== 'POST') return responder(405, { erro: 'Método não permitido.' });

    // A integração é servidor a servidor. A sessão do painel não autoriza carga.
    if (!tokenValido(req.headers.get('x-token'), token))
      return responder(401, { erro: 'Carga não autorizada.' });
    const body = await lerCarga(req).catch(() => null);
    if (body instanceof Response) return body;
    if (!body) return responder(400, { erro: 'Carga fiscal inválida.' });
    const instante = agora();
    const [cadastro, anteriores] = await Promise.all([emitentes(), carregar()]);
    const meses = montarMeses(body, cadastro, anteriores, calendario.format(instante));
    await gravar(meses, instante.toISOString());
    return responder(200, { ok: true });
  } catch (e) {
    if (e instanceof CargaInvalida)
      return responder(422, { erro: 'Carga fiscal inválida ou incompleta.' });
    return responder(503, { erro: 'Não foi possível confirmar a operação fiscal.' });
  }
}
