// Vínculo opcional do kit de habilitação. Ausente nos registros antigos.
// A projeção só publica identificadores do catálogo; qualquer outro valor fica no banco.

export const RESPONSAVEIS_KIT = Object.freeze([
  { id: 'olis', nome: 'OLIS' },
  { id: 'sst', nome: 'SST Engenharia' },
  { id: 'comercial', nome: 'Comercial' },
]);

export const IDS_ITENS_KIT = Object.freeze([
  'cnd-federal', 'cnd-estadual', 'cnd-municipal', 'crf-fgts', 'cndt', 'cgu', 'tcu', 'falencia',
  'balanco-dre', 'contrato-social', 'cartao-cnpj', 'inscricao-estadual', 'inscricao-municipal',
  'alvara', 'avcb', 'certificado-digital', 'regime-tributario', 'dados-bancarios',
  'pgr', 'pcmso', 'aso', 'nr-35', 'nr-06', 'nr-10', 'nr-12', 'nr-18',
  'atestado-empominas', 'atestado-acelen', 'atestado-montes-claros', 'atestado-novo-nordisk', 'atestado-sicoob', 'atestado-santa-casa',
  'declaracoes',
]);

const IDS = new Set(IDS_ITENS_KIT);
const ROTULOS = new Map([
  ['olis', 'olis'],
  ['sst', 'sst'],
  ['sst engenharia', 'sst'],
  ['sst-engenharia', 'sst'],
  ['comercial', 'comercial'],
]);

export function normalizarResponsavelKit(valor) {
  if (typeof valor !== 'string') return '';
  const texto = valor.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
  return ROTULOS.get(texto) || '';
}

export function vinculoKitPublico(registro) {
  if (!registro || typeof registro !== 'object') return {};
  const out = {};
  if (typeof registro.kitItemId === 'string' && IDS.has(registro.kitItemId)) out.kitItemId = registro.kitItemId;
  const responsavel = normalizarResponsavelKit(registro.responsavelKit);
  if (responsavel) out.responsavelKit = responsavel;
  return out;
}
