import { situacaoArquivoLicitacoes } from './calc/documentos-licitacoes.js';
import { IDS_ITENS_KIT, RESPONSAVEIS_KIT, normalizarResponsavelKit } from '../../supabase/functions/_shared/licitacoes-kit-habilitacao.mjs';

export { IDS_ITENS_KIT, RESPONSAVEIS_KIT, normalizarResponsavelKit };

// Conta definida para licitações em 13/12/2026. Os dados completos de outras contas ficam fora daqui.
export const CONTA_LICITACOES = Object.freeze({
  banco: 'Banco do Brasil',
  codigo: '001',
  agencia: '1479-6',
  conta: '10541-4',
  tipo: 'Conta corrente',
  definidoEm: '2026-12-13',
});

export const ATALHOS_DRIVE_LICITACOES = Object.freeze([
  { id: 'pasta', rotulo: 'Pasta 08_Licitações', url: 'https://drive.google.com/drive/folders/1C4URRv8zCIadgLW8ZaJxdaYExGeckuwD' },
  { id: 'kit', rotulo: 'Kit de habilitação', url: 'https://drive.google.com/drive/folders/1vhP4QOGZwDSbO_xEtaPVuWG5Dr5mMJ6Y' },
  { id: 'inventario', rotulo: 'Inventário Fase 1 v2', url: 'https://docs.google.com/document/d/15BtFDMj-jTOGAK_XYubpnV8FWPlQezZ47kV29ABUN34/edit' },
  { id: 'ficha', rotulo: 'Ficha de Pré-Cadastro v2', url: 'https://docs.google.com/document/d/1BTLwChqoFs4Ip2h6ZUFWQsBZh3DOWsL5-ti6JCokzsU/edit' },
]);

const DESCRICOES = {
  olis: 'Contabilidade, regularidade e documentos da empresa.',
  sst: 'Saúde, segurança do trabalho e treinamentos.',
  comercial: 'Atestados, declarações e o que o edital pede ao comercial.',
};

export const ITENS_KIT_HABILITACAO = Object.freeze([
  { id: 'cnd-federal', responsavel: 'olis', nome: 'CND Federal (RFB/PGFN)', aliases: ['cnd federal', 'certidao federal', 'pgfn'] },
  { id: 'cnd-estadual', responsavel: 'olis', nome: 'CND Estadual (SEF/MG)', aliases: ['cnd estadual', 'certidao estadual', 'sef mg'] },
  { id: 'cnd-municipal', responsavel: 'olis', nome: 'CND Municipal (Montes Claros)', aliases: ['cnd municipal', 'certidao municipal'] },
  { id: 'crf-fgts', responsavel: 'olis', nome: 'CRF / FGTS', aliases: ['crf', 'fgts'] },
  { id: 'cndt', responsavel: 'olis', nome: 'CNDT (Trabalhista)', aliases: ['cndt', 'certidao trabalhista'] },
  { id: 'cgu', responsavel: 'olis', nome: 'CND Correcional CGU', aliases: ['cgu', 'cnd correcional'] },
  { id: 'tcu', responsavel: 'olis', nome: 'Consulta consolidada TCU', aliases: ['tcu'] },
  { id: 'falencia', responsavel: 'olis', nome: 'Certidão de falência e concordata', aliases: ['falencia', 'concordata'] },
  { id: 'balanco-dre', responsavel: 'olis', nome: 'Balanço, DRE e ECD 2025', aliases: ['balanco', 'dre', 'ecd'] },
  { id: 'contrato-social', responsavel: 'olis', nome: 'Contrato social e alterações', aliases: ['contrato social', 'alteracao contratual'] },
  { id: 'cartao-cnpj', responsavel: 'olis', nome: 'Cartão CNPJ', aliases: ['cartao cnpj'] },
  { id: 'inscricao-estadual', responsavel: 'olis', nome: 'Inscrição estadual', aliases: ['inscricao estadual', 'sintegra', 'siare'] },
  { id: 'inscricao-municipal', responsavel: 'olis', nome: 'Inscrição municipal', aliases: ['inscricao municipal'] },
  { id: 'alvara', responsavel: 'olis', nome: 'Alvará de localização e funcionamento', aliases: ['alvara'] },
  { id: 'avcb', responsavel: 'olis', nome: 'AVCB / dispensas', aliases: ['avcb', 'corpo de bombeiros'] },
  { id: 'certificado-digital', responsavel: 'olis', nome: 'Certificado digital e-CNPJ', aliases: ['certificado digital', 'e-cnpj', 'ecnpj'] },
  { id: 'regime-tributario', responsavel: 'olis', nome: 'Comprovante de regime tributário', aliases: ['simples nacional', 'regime tributario'] },
  { id: 'dados-bancarios', responsavel: 'olis', nome: 'Dados bancários oficiais', fixo: 'conta' },
  { id: 'pgr', responsavel: 'sst', nome: 'PGR', aliases: ['pgr'] },
  { id: 'pcmso', responsavel: 'sst', nome: 'PCMSO', aliases: ['pcmso'] },
  { id: 'aso', responsavel: 'sst', nome: 'ASO dos colaboradores', aliases: ['aso'] },
  { id: 'nr-35', responsavel: 'sst', nome: 'NR-35 (trabalho em altura)', aliases: ['nr-35', 'nr 35', 'trabalho em altura'] },
  { id: 'nr-06', responsavel: 'sst', nome: 'NR-06 (EPI)', aliases: ['nr-06', 'nr 06', 'epi'] },
  { id: 'nr-10', responsavel: 'sst', nome: 'NR-10', aliases: ['nr-10', 'nr 10'] },
  { id: 'nr-12', responsavel: 'sst', nome: 'NR-12', aliases: ['nr-12', 'nr 12'] },
  { id: 'nr-18', responsavel: 'sst', nome: 'NR-18', aliases: ['nr-18', 'nr 18'] },
  { id: 'atestado-empominas', responsavel: 'comercial', nome: 'Atestado Empominas', aliases: ['empominas'] },
  { id: 'atestado-acelen', responsavel: 'comercial', nome: 'Atestado Acelen', aliases: ['acelen'] },
  { id: 'atestado-montes-claros', responsavel: 'comercial', nome: 'Atestado Prefeitura de Montes Claros', aliases: ['montes claros'] },
  { id: 'atestado-novo-nordisk', responsavel: 'comercial', nome: 'Atestado Novo Nordisk', aliases: ['novo nordisk', 'nordisk'] },
  { id: 'atestado-sicoob', responsavel: 'comercial', nome: 'Atestado Sicoob Credinor', aliases: ['sicoob', 'credinor'] },
  { id: 'atestado-santa-casa', responsavel: 'comercial', nome: 'Atestado Santa Casa', aliases: ['santa casa'] },
  { id: 'declaracoes', responsavel: 'comercial', nome: 'Declarações do edital', aliases: ['declaracao'] },
]);

const SITUACAO_CONTA = Object.freeze({ grupo: 'ok', nivel: 'ok', rotulo: 'Conta oficial definida', dias: null });
const SITUACAO_ACERVO = Object.freeze({ grupo: 'acervo', nivel: 'acervo', rotulo: 'Ainda não vinculado ao acervo', dias: null });

export function textoContaLicitacoes(conta = CONTA_LICITACOES) {
  return `${conta.banco} (${conta.codigo})\nAgência ${conta.agencia}\n${conta.tipo} ${conta.conta}`;
}

function textoLivre(valor) {
  return String(valor || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

function casaAlias(texto, alias) {
  const alvo = textoLivre(alias).trim();
  if (!alvo) return false;
  const partes = alvo.split(/\s+/);
  return partes.every(parte => new RegExp(`(?:^|[^a-z0-9])${parte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(texto));
}

function documentoDeKit(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.titularTipo === 'pessoa' || item.origem === 'incendio') return false;
  if (item.tipo && item.tipo !== 'documento') return false;
  if (item.usoLicitacoes === false && !item.kitItemId && !item.responsavelKit) return false;
  return !!(item.nome || item.kitItemId || item.responsavelKit);
}

function pontuar(documento, item) {
  if (item.fixo) return 0;
  if (documento.kitItemId && documento.kitItemId === item.id) return 1000;
  if (documento.kitItemId && documento.kitItemId !== item.id) return 0;
  const texto = textoLivre(`${documento.nome || ''} ${documento.categoria || ''}`);
  let melhor = 0;
  for (const alias of item.aliases || []) {
    if (casaAlias(texto, alias)) melhor = Math.max(melhor, textoLivre(alias).length);
  }
  return melhor;
}

export function montarKitHabilitacao(documentos, hoje, catalogo = ITENS_KIT_HABILITACAO) {
  const elegiveis = (Array.isArray(documentos) ? documentos : []).filter(documentoDeKit);
  const pares = [];
  for (const item of catalogo) {
    for (const documento of elegiveis) {
      const pontos = pontuar(documento, item);
      if (pontos) pares.push({ item, documento, pontos });
    }
  }
  pares.sort((a, b) => b.pontos - a.pontos || String(a.documento.id || '').localeCompare(String(b.documento.id || '')));
  const documentoUsado = new Set();
  const itemUsado = new Set();
  const vinculo = new Map();
  for (const par of pares) {
    const documentoId = par.documento.id || par.documento.nome;
    if (documentoUsado.has(documentoId) || itemUsado.has(par.item.id)) continue;
    documentoUsado.add(documentoId);
    itemUsado.add(par.item.id);
    vinculo.set(par.item.id, par.documento);
  }
  return RESPONSAVEIS_KIT.map(responsavel => {
    const itens = catalogo.filter(item => item.responsavel === responsavel.id).map(item => {
      if (item.fixo === 'conta') return { ...item, documento: null, situacao: SITUACAO_CONTA };
      const documento = vinculo.get(item.id) || null;
      const situacao = documento ? situacaoArquivoLicitacoes(documento, hoje) : SITUACAO_ACERVO;
      return { ...item, documento, situacao };
    });
    const extras = elegiveis.filter(documento => {
      const documentoId = documento.id || documento.nome;
      return !documentoUsado.has(documentoId) && normalizarResponsavelKit(documento.responsavelKit) === responsavel.id;
    }).map(documento => ({
      id: `extra:${documento.id || documento.nome}`,
      nome: documento.nome || 'Documento do acervo',
      responsavel: responsavel.id,
      documento,
      situacao: situacaoArquivoLicitacoes(documento, hoje),
      extra: true,
    }));
    return { ...responsavel, descricao: DESCRICOES[responsavel.id], itens, extras };
  });
}
