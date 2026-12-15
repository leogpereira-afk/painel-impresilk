import { ITENS_KIT_HABILITACAO, RESPONSAVEIS_KIT, montarKitHabilitacao } from './licitacoes-kit-habilitacao.mjs';
import { linkExibivelDocumento, situacaoArquivoLicitacoes, textoBuscaDocumento } from './calc/documentos-licitacoes.js';
import { dataValida } from './calc/documentos.js';

export const CATEGORIAS_KIT = {
  todos: 'Todos', certidoes: 'Certidões e CNDs', seguranca: 'Segurança do Trabalho',
  atestados: 'Atestados e Declarações', empresa: 'Documentos da Empresa',
};

// Referências de organização da tela. Só o kit de cada edital define requisitos.
const catalogo = [
  ...ITENS_KIT_HABILITACAO.map(i => i.id.startsWith('atestado-')
    ? { ...i, aliases: i.aliases.map(a => 'atestado ' + a) } : i),
  { id: 'ltcat', nome: 'LTCAT', responsavel: 'sst', aliases: ['ltcat'] },
  { id: 'nr-33', nome: 'NR-33 (espaços confinados)', responsavel: 'sst', aliases: ['nr-33', 'nr 33'] },
  { id: 'ficha-epi', nome: 'Ficha de entrega de EPI', responsavel: 'sst', aliases: ['ficha epi', 'ficha epis'] },
  { id: 'procuracoes', nome: 'Procurações', responsavel: 'olis', aliases: ['procuração', 'procurações'] },
  { id: 'fornecimento', nome: 'Comprovantes de fornecimento', responsavel: 'comercial', aliases: ['comprovante fornecimento', 'comprovantes fornecimento'] },
  { id: 'documentos-edital', nome: 'Documentos específicos do edital', responsavel: 'comercial', aliases: ['específicos edital'] },
];
const certidoes = new Set(['cnd-federal','cnd-estadual','cnd-municipal','crf-fgts','cndt','cgu','tcu','falencia']);
const responsaveis = new Map(RESPONSAVEIS_KIT.map(r => [r.id, r.nome]));

function categoriaItem(item) {
  if (item.extra) {
    const texto = textoBuscaDocumento(item.nome + ' ' + (item.documento.categoria || ''));
    if (/\b(nr[ -]?\d+|aso|pgr|pcmso|ltcat|epi|sst)\b|seguranca do trabalho/.test(texto)) return 'seguranca';
    if (/atestado|declarac|comprovante de fornecimento/.test(texto)) return 'atestados';
    if (/certidao|\b(cndt?|crf|fgts)\b/.test(texto)) return 'certidoes';
    return 'empresa';
  }
  if (certidoes.has(item.id)) return 'certidoes';
  if (item.responsavel === 'sst') return 'seguranca';
  return item.responsavel === 'comercial' ? 'atestados' : 'empresa';
}

export function arquivoDrive(link) {
  const ok = linkExibivelDocumento(link);
  if (!ok) return '';
  const url = new URL(ok);
  if (url.origin !== 'https://drive.google.com') return '';
  return url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1] || '';
}

export function alertaPrazo(dias) {
  if (!Number.isFinite(dias)) return null;
  if (dias < 0) return 'Vencido';
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Amanhã';
  const limite = [7, 15, 30].find(prazo => dias <= prazo);
  return limite ? 'Até ' + limite + ' dias' : null;
}

function classificar(doc, situacao, temArquivo) {
  const obs = textoBuscaDocumento(doc?.observacao);
  if (doc && ((doc.emissao && !dataValida(doc.emissao)) || (doc.validade && !dataValida(doc.validade)) ||
      (doc.validade && (doc.semVencimento || doc.emissao > doc.validade)) || situacao.rotulo === 'Emissão futura')) {
    return ['pendente', 'Conferir datas'];
  }
  if (situacao.dias != null && situacao.dias < 0) return ['vencido', 'Vencido'];
  if (doc?.estado === 'renovacao') return ['pendente', 'Em renovação'];
  if (/aguardando (?:a )?assinatura|^para assinatura|falta assinatura|sem assinatura|assinatura pendente|pendente de assinatura/.test(obs)) return ['pendente', 'Falta assinatura'];
  if (/^parcial\b/.test(obs)) return ['pendente', 'Incompleto'];
  if (/^pendente\b|^nao arquivado|^irregular\b/.test(obs)) return ['pendente', 'Pendente'];
  if (!temArquivo) return ['semArquivo', 'Sem arquivo'];
  if (situacao.grupo === 'conferir') return ['pendente', 'Conferir datas'];
  if (doc.semVencimento) return ['semPrazo', 'Sem vencimento'];
  if (situacao.dias == null) return ['pendente', 'Conferir datas'];
  return situacao.dias <= 30 ? ['atencao', 'A vencer'] : ['regular', 'Em dia'];
}

// O acervo usa os mesmos critérios do painel e conserva os grupos legados.
export function situacaoAcervo(doc, hoje) {
  const prazo = situacaoArquivoLicitacoes({ ...doc, alertaDias: 30 }, hoje);
  if (prazo.grupo === 'encerrado') return prazo;
  const [estado, rotulo] = classificar(doc, prazo, doc.temArquivo || arquivoDrive(doc.linkOficial));
  if (estado === 'vencido' && prazo.grupo !== 'vencido') return { ...prazo, grupo: 'vencido', rotulo };
  if (estado === 'pendente' || estado === 'semArquivo') return { ...prazo, grupo: 'conferir', rotulo };
  return prazo;
}

export function painelDocumentos(documentos, hoje, pessoas = []) {
  const ativos = documentos.filter(d => !['cancelado', 'encerrado'].includes(d.estado) &&
    d.titularTipo !== 'pessoa' && d.origem !== 'incendio' && (!d.tipo || d.tipo === 'documento') &&
    (d.usoLicitacoes || d.kitItemId || d.responsavelKit));
  const itens = montarKitHabilitacao(ativos, hoje, catalogo).flatMap(g => g.itens.filter(i => !i.fixo));
  const usados = new Set(itens.map(i => i.documento?.id));
  for (const documento of ativos) {
    if (!usados.has(documento.id)) itens.push({
      id: 'extra:' + documento.id, nome: documento.nome, extra: true,
      documento, situacao: situacaoArquivoLicitacoes(documento, hoje),
    });
  }
  const ordem = Object.keys(CATEGORIAS_KIT);
  return itens.map(item => {
    const doc = item.documento;
    const driveId = arquivoDrive(doc?.linkOficial);
    const temArquivo = !!(doc?.temArquivo || driveId);
    const [statusKit, rotulo] = classificar(doc, item.situacao, temArquivo);
    const prazoIncoerente = rotulo === 'Conferir datas' && (!dataValida(doc?.validade) ||
      doc.semVencimento || doc.emissao > doc.validade);
    const nomeResponsavel = pessoas.find(p => p.id === doc?.responsavelId)?.nome || doc?.responsavel ||
      responsaveis.get(doc?.responsavelKit) || responsaveis.get(item.responsavel) || 'Não informado';
    const nome = doc?.nome || item.nome;
    const categoria = categoriaItem(item);
    const termo = textoBuscaDocumento([nome, item.nome, nomeResponsavel, CATEGORIAS_KIT[categoria], rotulo, doc?.categoria,
      doc?.orgaoEmissor, doc?.observacao, doc?.titularNome, ...(item.aliases || [])].join(' '));
    return { ...item, nome, categoria, nomeResponsavel, statusKit, rotulo, driveId, temArquivo, termo,
      alerta: prazoIncoerente ? null : alertaPrazo(item.situacao.dias) };
  }).sort((a, b) => ordem.indexOf(a.categoria) - ordem.indexOf(b.categoria));
}

// Prazos e ausência de arquivo são filtros independentes. Um item pode exigir as duas ações.
export const FILTROS_KIT = {
  todos: () => true,
  regular: i => ['regular', 'semPrazo'].includes(i.statusKit),
  atencao: i => !!i.alerta && i.situacao.dias >= 0,
  vencido: i => i.statusKit === 'vencido',
  pendente: i => i.statusKit === 'pendente',
  semArquivo: i => !i.temArquivo,
};
