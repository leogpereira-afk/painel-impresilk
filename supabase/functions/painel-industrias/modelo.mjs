import { cnpjValido } from '../_shared/relacionamento-comercial.mjs';
import { normalizarDocumento } from '../_shared/consulta-clientes.mjs';

const normas = new Set([
  'NR-01',
  'NR-06',
  'NR-07',
  'NR-10',
  'NR-11',
  'NR-12',
  'NR-18',
  'NR-20',
  'NR-33',
  'NR-35',
  'Quente',
  'Altura',
  'PEMT',
  'ASO',
]);
const servicos = new Map([
  ['Sinalização', []],
  ['Adesivação', []],
  ['Fachada em ACM', ['NR-18']],
  ['Letreiro luminoso', ['NR-18', 'NR-10']],
  ['Manutenção', []],
  ['Entrega', []],
]);
const situacoes = ['andamento', 'cadastrado', 'homologado', 'pendente', 'vencido', 'inativo'];
const objeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v, n = 300) =>
  typeof v === 'string' &&
  v.length <= n &&
  !/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(v.replace(/[\n\r\t]/g, ''));
const nome = (v) => texto(v) && !!v.trim();
const id = (v) =>
  typeof v === 'string' &&
  /^[a-z0-9][a-z0-9_.:-]{0,127}$/i.test(v) &&
  !['constructor', 'prototype', '__proto__'].includes(v);
const calendario = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const data = (v) => v === '' || calendario(v);
const observacao = (v) =>
  texto(v, 2000) &&
  !/\b(?:CID|CPF|diagn[oó]stico|prontu[aá]rio|medica[çc][aã]o|laudo m[eé]dico|senha)\b/iu.test(v);
const url = (v, portal = false) => {
  if (v === '') return true;
  if (!texto(v, 1500) || /[\s\\]/u.test(v) || !/^https?:\/\//i.test(v)) return false;
  try {
    const u = new URL(v);
    return (
      (portal || u.protocol === 'https:') &&
      !u.username &&
      !u.password &&
      !/^(localhost|.*\.local|\[.*\]|\d+\.\d+\.\d+\.\d+)$/i.test(u.hostname) &&
      ![...u.searchParams.keys()].some((k) =>
        /^(token|access_token|x-amz-signature|signature|password|jwt)$/i.test(k),
      )
    );
  } catch {
    return false;
  }
};
const referencia = (v) =>
  url(v) || (texto(v, 240) && observacao(v) && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._()#/-]*$/u.test(v));
const intervalo = (de, ate) => !de || !ate || de <= ate;
const lista = (v, validar, limite = 500) =>
  Array.isArray(v) && v.length <= limite && v.every((a) => validar(a));
const unicos = (v, campo) => new Set(v.map((x) => (campo ? x[campo] : x))).size === v.length;
const itens = (validar) => (v) => lista(v, validar) && unicos(v);
const fichas = (v, validar, limite) => lista(v, validar, limite) && unicos(v, 'id');
const somente = (v, campos) => objeto(v) && Object.keys(v).every((k) => campos.includes(k));
const camposTexto = (v, campos, especiais = {}) => {
  const permitidos = campos.split(' ');
  return (
    objeto(v) &&
    Object.entries(v).every(([k, a]) =>
      Object.hasOwn(especiais, k) ? especiais[k](a) : permitidos.includes(k) && texto(a, 500),
    )
  );
};
const competencias = itens(nome);
const codigos = itens((v) => normas.has(v));
const ids = itens(id);

export function carteiraVazia() {
  return { unidades: [], pessoas: [], equipamentos: [], equipes: [], custos: {} };
}

// Passaportes guardam somente o identificador do RH, nunca a própria ficha ou foto.
function treinamento(t) {
  return (
    somente(t, ['id', 'nome', 'emissao', 'validade', 'comprovante', 'semVencimento']) &&
    id(t.id) &&
    normas.has(t.nome) &&
    data(t.emissao) &&
    data(t.validade) &&
    intervalo(t.emissao, t.validade) &&
    typeof t.semVencimento === 'boolean' &&
    !(t.semVencimento && t.validade) &&
    (t.nome === 'ASO'
      ? !t.semVencimento && ['', 'Conferido'].includes(t.comprovante)
      : referencia(t.comprovante))
  );
}

function habilitacao(h) {
  return (
    somente(h, ['unidadeId', 'status', 'validade', 'integracao', 'comprovante', 'servicos', 'observacao']) &&
    id(h.unidadeId) &&
    ['aprovado', 'pendente', 'bloqueado', 'na'].includes(h.status) &&
    data(h.validade) &&
    data(h.integracao) &&
    intervalo(h.integracao, h.validade) &&
    referencia(h.comprovante) &&
    itens((v) => servicos.has(v))(h.servicos) &&
    observacao(h.observacao) &&
    (h.status !== 'aprovado' || !!(h.comprovante && h.validade && h.integracao && h.servicos.length))
  );
}

function pessoa(p) {
  return (
    somente(p, ['id', 'competencias', 'treinamentos', 'habilitacoes']) &&
    id(p.id) &&
    competencias(p.competencias) &&
    fichas(p.treinamentos, treinamento) &&
    unicos(p.treinamentos, 'nome') &&
    lista(p.habilitacoes, habilitacao, 2500) &&
    unicos(p.habilitacoes, 'unidadeId')
  );
}

function equipamento(e) {
  return (
    somente(e, ['id', 'nome', 'codigo', 'validade', 'comprovante', 'unidades']) &&
    id(e.id) &&
    nome(e.nome) &&
    texto(e.codigo) &&
    data(e.validade) &&
    referencia(e.comprovante) &&
    ids(e.unidades)
  );
}

function equipe(e) {
  return (
    somente(e, [
      'id',
      'nome',
      'unidadeId',
      'servico',
      'inicio',
      'fim',
      'quantidade',
      'pessoaIds',
      'equipamentoIds',
      'extras',
      'observacao',
    ]) &&
    id(e.id) &&
    id(e.unidadeId) &&
    nome(e.nome) &&
    servicos.has(e.servico) &&
    calendario(e.inicio) &&
    calendario(e.fim) &&
    e.inicio <= e.fim &&
    Number.isSafeInteger(e.quantidade) &&
    e.quantidade >= 1 &&
    e.quantidade <= 500 &&
    ids(e.pessoaIds) &&
    ids(e.equipamentoIds) &&
    codigos(e.extras) &&
    observacao(e.observacao)
  );
}

const contato = (c) =>
  camposTexto(c, 'nome area cargo papel telefone whatsapp email canal responsavel origem', {
    id,
    ultimaConversa: data,
    retorno: data,
    resumo: observacao,
  }) && id(c.id);
const produto = (p) =>
  camposTexto(p, 'nome categoria setor origem os ordemId', {
    id,
    ultimaVenda: data,
    estado: (v) => ['fornecido', 'negociacao', 'oportunidade', 'desconhecido'].includes(v),
    quantidade: (v) => v === '' || ((typeof v === 'number' || texto(v, 20)) && Number.isFinite(+v) && +v >= 0),
  }) &&
  id(p.id) &&
  nome(p.nome);
const oportunidade = (o) =>
  camposTexto(o, 'nome setor responsavel produtoId origem estado', {
    id,
    unidadeId: id,
    prazoAcao: data,
    criadaEm: data,
    proximaAcao: observacao,
    retornoConcluido: (v) => typeof v === 'boolean',
  }) &&
  id(o.id) &&
  nome(o.nome);
const historico = (h) => camposTexto(h, 'acao status', { em: data, validade: data }) && nome(h.acao);
const vinculaveis = [
  'nome',
  'cidade',
  'contatoCadastro',
  'portal',
  'responsavel',
  'proximaAcao',
  'prazoAcao',
  'protocolo',
  'validade',
  'exigencias',
  'titularId',
];

function unidade(u) {
  return (
    camposTexto(
      u,
      'nome cnpj unidade segmento cidade uf responsavel clienteId codigo protocolo contatoCadastro titularId origem cadastroId empresaId tecnico atualizadoEm',
      {
        id,
        dataHomologacao: data,
        validade: data,
        prazoAcao: data,
        editadoEm: data,
        logo: (v) => url(v),
        portal: (v) => url(v, true),
        comprovante: referencia,
        exigencias: observacao,
        restricoes: observacao,
        proximaAcao: observacao,
        requisitos: codigos,
        status: (v) => situacoes.includes(v),
        setores: itens(nome),
        contatos: (v) => fichas(v, contato),
        produtos: (v) => fichas(v, produto, 5000),
        oportunidades: (v) => fichas(v, oportunidade) && v.every((o) => !o.unidadeId || o.unidadeId === u.id),
        historico: (v) => lista(v, historico, 2500),
        documentoIds: ids,
        crmIds: ids,
        camposVinculados: itens((k) => vinculaveis.includes(k)),
      },
    ) &&
    id(u.id) &&
    nome(u.nome) &&
    situacoes.includes(u.status) &&
    (!u.cnpj || cnpjValido(u.cnpj)) &&
    intervalo(u.dataHomologacao, u.validade) &&
    (!u.documentoIds?.length || id(u.titularId))
  );
}

export function modeloValido(d) {
  if (
    !somente(d, ['unidades', 'pessoas', 'equipamentos', 'equipes', 'custos']) ||
    !fichas(d.unidades, unidade, 2500) ||
    !fichas(d.pessoas, pessoa, 1500) ||
    !fichas(d.equipamentos, equipamento) ||
    !fichas(d.equipes, equipe, 2000) ||
    !objeto(d.custos) ||
    !Object.entries(d.custos).every(([k, v]) => normas.has(k) && Number.isFinite(v) && v >= 0 && v <= 1e8)
  )
    return false;
  const unidades = new Set(d.unidades.map((u) => u.id));
  const pessoas = new Set(d.pessoas.map((p) => p.id));
  const equipamentos = new Set(d.equipamentos.map((e) => e.id));
  return (
    unicos(d.unidades.map((u) => normalizarDocumento(u.cnpj)).filter(Boolean)) &&
    unicos(d.unidades.map((u) => u.clienteId).filter(Boolean)) &&
    d.pessoas.every((p) => p.habilitacoes.every((h) => unidades.has(h.unidadeId))) &&
    d.equipamentos.every((e) => e.unidades.every((u) => unidades.has(u))) &&
    d.equipes.every(
      (e) =>
        unidades.has(e.unidadeId) &&
        e.pessoaIds.every((p) => pessoas.has(p)) &&
        e.equipamentoIds.every((a) => equipamentos.has(a)),
    )
  );
}

// O jsonb não preserva a ordem das chaves de objetos.
function igual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && igual(a[k], b[k]))
  );
}

export function vinculosValidos(dados, anterior, ativos) {
  const fichas = new Map(dados.pessoas.map((p) => [p.id, p]));
  const equipes = new Map(anterior.equipes.map((e) => [e.id, e]));
  // Preservar passaportes históricos, inclusive ao editar outras pessoas.
  const anteriores = new Map(anterior.pessoas.map((p) => [p.id, p]));
  for (const [id, p] of anteriores) {
    if (!ativos.has(id) && !igual(fichas.get(id), p)) return false;
  }
  return (
    dados.pessoas.every((p) => ativos.has(p.id) || anteriores.has(p.id)) &&
    dados.equipes.every((e) => e.pessoaIds.every((p) => ativos.has(p)) || igual(e, equipes.get(e.id)))
  );
}

// Uma reserva pode perder cobertura depois de salva. Só revalidar a reserva
// que está sendo criada ou alterada, sem impedir correções nos documentos.
export function reservasValidas(dados, anterior, hoje) {
  const antes = new Map(anterior.equipes.map((e) => [e.id, e]));
  const novas = dados.equipes.filter((e) => !igual(e, antes.get(e.id)));
  if (!novas.length) return true;
  const unidades = new Map(dados.unidades.map((u) => [u.id, u]));
  const pessoas = new Map(dados.pessoas.map((p) => [p.id, p]));
  const equipamentos = new Map(dados.equipamentos.map((e) => [e.id, e]));
  const ocupacao = new Map();
  for (const e of dados.equipes) {
    for (const chave of [...e.pessoaIds.map((p) => 'p:' + p), ...e.equipamentoIds.map((a) => 'e:' + a)]) {
      if (!ocupacao.has(chave)) ocupacao.set(chave, []);
      ocupacao.get(chave).push(e);
    }
  }
  for (const e of novas) {
    const u = unidades.get(e.unidadeId);
    if (
      e.inicio < hoje ||
      e.pessoaIds.length !== e.quantidade ||
      u.status !== 'homologado' ||
      !u.validade ||
      u.validade < e.fim ||
      u.dataHomologacao > hoje ||
      !(u.protocolo?.trim() || u.comprovante?.trim())
    )
      return false;
    const ocupado = (k) => ocupacao.get(k).some((r) => r.id !== e.id && r.inicio <= e.fim && r.fim >= e.inicio);
    const requisitos = new Set([...(u.requisitos || []), ...servicos.get(e.servico), ...e.extras]);
    if (requisitos.has('NR-35')) requisitos.add('Altura');
    for (const id of e.pessoaIds) {
      const p = pessoas.get(id);
      const h = p.habilitacoes.find((a) => a.unidadeId === u.id);
      if (
        ocupado('p:' + id) ||
        h?.status !== 'aprovado' ||
        !habilitacao(h) ||
        h.validade < e.fim ||
        h.integracao > hoje ||
        !h.servicos.includes(e.servico)
      )
        return false;
      for (const codigo of requisitos) {
        const t = p.treinamentos.find((t) => t.nome === codigo);
        if (!t?.emissao || t.emissao > hoje || !t.comprovante || (!t.semVencimento && t.validade < e.fim))
          return false;
      }
    }
    const ativos = e.equipamentoIds.map((id) => equipamentos.get(id));
    if (requisitos.has('PEMT') && !ativos.some((a) => /plataforma|pemt/i.test(a.nome))) return false;
    if (
      ativos.some(
        (a) => ocupado('e:' + a.id) || !a.unidades.includes(u.id) || a.validade < e.fim || !a.comprovante,
      )
    )
      return false;
  }
  return true;
}

export const motivoValido = (v) => texto(v, 240) && !!v.trim() && observacao(v);
