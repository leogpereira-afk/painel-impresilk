import { carteiraVazia, modeloValido, motivoValido, reservasValidas, vinculosValidos } from './modelo.mjs';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};
const responder = (status, corpo) => new Response(JSON.stringify(corpo), { status, headers });
const expirada = () => responder(401, { semSessao: true, erro: 'Entre novamente no Painel.' });
const conflito = () =>
  responder(409, { erro: 'Outra alteração foi salva. Atualize a carteira antes de tentar de novo.' });
const invalido = () => responder(400, { erro: 'Confira os campos do pedido.' });
const hojeBrasilia = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const limite = 4 * 1024 * 1024;
const grande = () =>
  responder(413, { erro: 'O limite da carteira é de 4 MB. Use referências aos comprovantes.' });

async function lerCorpo(req) {
  if (Number(req.headers.get('content-length')) > limite) return grande();
  if (!req.body) return invalido();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let texto = '',
    bytes = 0;
  for await (const parte of req.body) {
    bytes += parte.byteLength;
    if (bytes > limite) return grande();
    texto += decoder.decode(parte, { stream: true });
  }
  return JSON.parse(texto + decoder.decode());
}

// Permissão de Licitações não concede acesso às fichas pessoais, ao CRM ou ao ERP.
// Vínculos informados não equivalem a pessoas liberadas para executar um serviço.
function resumir(versao, dados) {
  const contagens = new Map();
  for (const p of dados.pessoas) {
    for (const h of p.habilitacoes) {
      if (h.status !== 'na') contagens.set(h.unidadeId, (contagens.get(h.unidadeId) || 0) + 1);
    }
  }
  const unidades = dados.unidades.map(({ id, nome, unidade, cidade, uf, segmento, status, validade }) => ({
    id,
    nome,
    unidade,
    cidade,
    uf,
    segmento,
    status,
    validade,
    vinculosCadastrados: contagens.get(id) || 0,
  }));
  return {
    versao,
    dados: { ...carteiraVazia(), unidades },
    podeEditar: false,
    acessoRestrito: true,
    rhIndisponivel: false,
    historico: [],
    rh: [],
  };
}

function projetar({ pessoas }) {
  if (!Array.isArray(pessoas) || !pessoas.length) throw Error('RH indisponível');
  return pessoas.map((p) => ({
    id: p.id,
    nome: p.nome,
    ativo: true,
    cargo: p.cargo || '',
    setor: p.setor || p.area || '',
    foto: p.fotoDataUrl || null,
    competencias: (p.tecnicas || '')
      .split(/[;\n]/)
      .map((t) => t.trim())
      .filter(Boolean),
  }));
}

export async function atenderIndustrial(req, api) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return responder(405, { erro: 'Use POST.' });
  try {
    const sessao = await api.autenticar(req);
    if (
      typeof sessao?.sub !== 'string' ||
      !sessao.sub.trim() ||
      sessao.sub.length > 160 ||
      !Number.isFinite(sessao.exp) ||
      sessao.exp <= Date.now() / 1000 ||
      (await api.revogado(sessao)) !== false
    )
      return expirada();
    const direcao = sessao.master === true;
    const permissoes = Array.isArray(sessao.perms) ? sessao.perms : [];
    const global = permissoes.includes('*');
    if (!direcao && !global && !permissoes.includes('licitacoes'))
      return responder(403, { erro: 'Acesso a Licitações necessário.' });
    const adminId = !direcao && global ? await api.administrador(sessao.sub) : null;
    const apenasConsulta = !direcao && !adminId;
    const corpo = await lerCorpo(req).catch(invalido);
    if (corpo instanceof Response) return corpo;
    const salvar = corpo?.action === 'salvar';
    if (!salvar && corpo?.action !== 'carregar') return invalido();
    if (salvar && apenasConsulta) return responder(403, { erro: 'Acesso de consulta.' });
    if (
      salvar
        ? Object.keys(corpo).length !== 4 ||
          !motivoValido(corpo.motivo) ||
          !Number.isSafeInteger(corpo.versao) ||
          corpo.versao < 0
        : Object.keys(corpo).length !== 1
    )
      return invalido();

    const atual = await api.ler();
    if (
      atual !== null &&
      (!Number.isSafeInteger(atual?.versao) || atual.versao < 1 || !modeloValido(atual.documento))
    )
      throw Error('Versão não reconhecida');
    let dados = atual?.documento ?? carteiraVazia();
    let versao = atual?.versao ?? 0;
    if (apenasConsulta) return responder(200, resumir(versao, dados));
    if (salvar && corpo.versao !== versao) return conflito();
    if (salvar && !modeloValido(corpo.dados)) {
      return responder(422, {
        erro: 'Confira datas, protocolos, campos permitidos, CNPJ e vínculos. Não inclua dados clínicos.',
      });
    }

    let rh;
    try {
      rh = projetar(await api.carregar());
    } catch {
      if (salvar) return responder(503, { erro: 'RH indisponível. Atualize os vínculos antes de salvar.' });
      return responder(200, { ...resumir(versao, dados), acessoRestrito: false, rhIndisponivel: true });
    }
    const ativos = new Set(rh.map((r) => r.id));
    if (!direcao && !ativos.has(adminId)) {
      if (salvar) return responder(403, { erro: 'Vínculo de administração do RH indisponível.' });
      return responder(200, resumir(versao, dados));
    }
    let historico = await api.historico(versao);
    if (salvar) {
      if (!vinculosValidos(corpo.dados, dados, ativos)) {
        return responder(422, { erro: 'Só é possível incluir ou alterar vínculos de pessoas ativas no RH.' });
      }
      if (!reservasValidas(corpo.dados, dados, (api.hoje || hojeBrasilia)())) {
        return responder(422, {
          erro: 'Confira o período, as autorizações, a cobertura documental e a disponibilidade da equipe.',
        });
      }
      if (
        sessao.exp <= Date.now() / 1000 ||
        (await api.revogado(sessao)) !== false ||
        (!direcao && (await api.administrador(sessao.sub)) !== adminId)
      )
        return expirada();
      const gravado = await api.gravar(versao, corpo.dados, sessao.sub, corpo.motivo.trim());
      if (!gravado) return conflito();
      versao = gravado.versao;
      dados = corpo.dados;
      historico = [gravado, ...historico].slice(0, 50);
    }
    for (const { id } of dados.pessoas) {
      if (!ativos.has(id))
        rh.push({
          id,
          nome: 'Fora do quadro ativo',
          ativo: false,
          cargo: '',
          setor: '',
          foto: null,
          competencias: [],
        });
    }
    return responder(200, {
      versao,
      dados,
      rh,
      historico,
      rhIndisponivel: false,
      acessoRestrito: false,
      podeEditar: true,
    });
  } catch {
    return responder(503, {
      erro: 'Não foi possível confirmar a carteira industrial. Atualize antes de editar.',
    });
  }
}
