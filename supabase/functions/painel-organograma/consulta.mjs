import { pedidoGestor } from './gestor.mjs';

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
  {
    autenticar,
    revogado,
    carregar,
    lerMapa,
    conferirMapa,
    gravarMapa,
    administrador,
    vagasRH,
    alterarGestor,
    resultados,
  }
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
    if (corpo?.action === 'alterarGestor' || corpo?.action === 'resultados') {
      const troca = corpo.action === 'alterarGestor';
      if (
        troca
          ? !pedidoGestor(corpo)
          : Object.keys(corpo).length !== 3 ||
            typeof corpo.mes !== 'string' ||
            !/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(corpo.mes) ||
            !Number.isSafeInteger(corpo.versao) ||
            corpo.versao < 1
      )
        return responder(400, { erro: 'Confira os dados informados.' });
      const autor = await administrador?.(sessao.sub);
      if (!autor) return responder(403, { erro: 'É necessário acesso de administração do RH.' });
      if (!troca) {
        const salvo = await atual(lerMapa);
        if (salvo.versao !== corpo.versao) return conflito();
        return responder(200, await resultados(corpo.mes, salvo.documento));
      }
      const r = await alterarGestor(corpo, autor);
      if (r?.status === 409) return conflito();
      if (r?.status === 422) return responder(422, { erro: 'Confira as pessoas ativas e a hierarquia.' });
      if (
        r?.status !== 200 ||
        r.pessoaId !== corpo.pessoaId ||
        r.gestorId !== corpo.gestorId ||
        !Number.isSafeInteger(r.versaoRH) ||
        r.versaoRH <= corpo.versaoRH
      )
        throw Error('Sem confirmação');
      return responder(200, { pessoaId: r.pessoaId, gestorId: r.gestorId, versaoRH: r.versaoRH });
    }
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
    if (consulta) {
      const resposta = registro ? { ...quadro, organograma: registro } : quadro;
      if (administrador) {
        try {
          resposta.podeGerirRH = !!(await administrador(sessao.sub));
        } catch {
          // O quadro básico permanece disponível se falhar a consulta do acesso adicional.
          resposta.podeGerirRH = false;
          resposta.acessoRHIndisponivel = true;
        }
      }
      if (resposta.podeGerirRH && vagasRH) {
        try {
          resposta.vagasRH = await vagasRH();
        } catch {
          // Uma falha em recrutamento não significa zero vagas nem impede consultar a equipe.
          resposta.vagasRH = null;
        }
      }
      return responder(200, resposta);
    }

    let documento;
    try {
      documento = await conferirMapa(quadro, corpo.documento);
    } catch {
      return responder(422, { erro: 'Confira os setores, os vínculos e a equipe atual do RH.' });
    }
    if (!objeto(documento)) throw Error('Validação incompleta');
    // Um cliente antigo pode ignorar um campo novo e reenviar apenas o pai.
    // Para tirar o último vínculo adicional, a tela envia uma lista vazia.
    if (registro.documento?.setores?.some((s) => s.vinculos?.length)) {
      const explicitos = new Set(documento.setores.filter((s) => Array.isArray(s.vinculos)).map((s) => s.id));
      if (registro.documento.setores.some((s) => s.vinculos?.length && !explicitos.has(s.id)))
        return conflito();
    }
    // Outra aba pode ter salvo desde a leitura. O banco confere a versão atomicamente.
    const salvo = await gravarMapa(corpo.anterior, documento, sessao.sub);
    if (salvo === null) return conflito();
    if (!carimboValido(salvo) || salvo.versao !== corpo.anterior + 1) throw Error('Sem confirmação');
    return responder(200, { versao: salvo.versao, salvoEm: salvo.salvoEm });
  } catch {
    return responder(503, { erro: 'Não foi possível confirmar a operação no organograma agora.' });
  }
}
