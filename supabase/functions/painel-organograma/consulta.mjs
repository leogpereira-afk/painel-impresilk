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

const conflito = () =>
  responder(409, { erro: 'O organograma mudou. Atualize o quadro antes de salvar de novo.' });
const limite = 512 * 1024;
const grande = () => responder(413, { erro: 'O pedido excede o limite de 512 KB.' });
const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const carimboValido = (v) =>
  Number.isSafeInteger(v?.versao) &&
  v.versao > 0 &&
  typeof v.salvoEm === 'string' &&
  Number.isFinite(Date.parse(v.salvoEm));

// O tamanho declarado pode faltar. Limitar os bytes recebidos antes de interpretar o JSON.
async function lerCorpo(req) {
  if (Number(req.headers.get('content-length')) > limite) return grande();
  if (!req.body) return null;
  const dec = new TextDecoder('utf-8', { fatal: true });
  let texto = '',
    bytes = 0;
  for await (const parte of req.body) {
    bytes += parte.byteLength;
    if (bytes > limite) return grande();
    texto += dec.decode(parte, { stream: true });
  }
  return JSON.parse(texto + dec.decode());
}

async function atual(lerMapa) {
  const registro = await lerMapa();
  if (registro === null) return { versao: 0, documento: null, salvoEm: null };
  if (!carimboValido(registro) || !objeto(registro.documento)) throw Error('Leitura incompleta');
  const { versao, documento, salvoEm } = registro;
  return { versao, documento, salvoEm };
}

export async function atenderOrganograma(
  req,
  { autenticar, revogado, carregar, lerMapa, conferirMapa, gravarMapa }
) {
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
    const corpo = await lerCorpo(req).catch(() => null);
    if (corpo instanceof Response) return corpo;
    const consulta = corpo?.action === 'consultar' && Object.keys(corpo).length === 1;
    const escrita =
      corpo?.action === 'salvar' &&
      Object.keys(corpo).length === 3 &&
      Number.isSafeInteger(corpo.anterior) &&
      corpo.anterior >= 0 &&
      objeto(corpo.documento);
    if (!consulta && !escrita) return responder(400, { erro: 'Pedido inválido.' });

    // Só o adaptador legado, sem persistência configurada, aceita consulta sem mapa.
    if (escrita && (typeof conferirMapa !== 'function' || typeof gravarMapa !== 'function'))
      throw Error('Gravação indisponível');
    const registro = consulta && lerMapa === undefined ? null : await atual(lerMapa);
    if (escrita && corpo.anterior !== registro.versao) return conflito();
    const quadro = await carregar({ comFotos: consulta });
    if (!Array.isArray(quadro?.pessoas) || !quadro.pessoas.length) throw Error('Leitura incompleta');
    if (consulta) return responder(200, registro ? { ...quadro, organograma: registro } : quadro);

    let documento;
    try {
      documento = await conferirMapa(quadro, corpo.documento);
    } catch {
      return responder(422, { erro: 'Confira os setores, os vínculos e a equipe atual do RH.' });
    }
    if (!objeto(documento)) throw Error('Validação incompleta');
    // Outra aba pode ter salvo desde a leitura. O banco confere a versão atomicamente.
    const salvo = await gravarMapa(corpo.anterior, documento, sessao.sub);
    if (salvo === null) return conflito();
    if (!carimboValido(salvo) || salvo.versao !== corpo.anterior + 1) throw Error('Sem confirmação');
    return responder(200, { versao: salvo.versao, salvoEm: salvo.salvoEm });
  } catch {
    return responder(503, { erro: 'Não foi possível confirmar a operação no organograma agora.' });
  }
}
