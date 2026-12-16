// A chave 'cobranca' contém também material interno da carga. Só estas duas
// projeções são públicas para quem já acessa Vendas em aberto.
const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const idSeguro = id => typeof id === 'string' && /^[\w.-]{1,60}$/.test(id)
  && !['__proto__','constructor','prototype'].includes(id);
const dia = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v ? v : null;
const instante = v => typeof v === 'string' && dia(v.slice(0,10))
  && /T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)
  && Number.isFinite(Date.parse(v)) ? v : null;
const status = v => typeof v === 'string' && v.length <= 80 ? v.trim() : '';

function entregas(cache, ordens) {
  if (!objeto(cache.entregasPorId) || !instante(cache.atualizadaEm)) return null;
  const porId = Object.create(null);
  for (const ordem of ordens) {
    const id = String(ordem?.id ?? '');
    const numero = String(ordem?.numero ?? '').trim();
    const item = cache.entregasPorId[id];
    // Na carga incremental, um ID antigo pode sobreviver no cache auxiliar.
    if (!idSeguro(id) || !/^\d{1,12}$/.test(numero) || !objeto(item)
      || String(item.numero) !== numero || !instante(item.conferidaEm)) continue;
    porId[id] = {
      numero, entregueEm:dia(item.entregueEm), statusOS:status(item.statusOS),
      statusFinanceiro:status(item.statusFinanceiro), conferidaEm:item.conferidaEm,
    };
  }
  return porId;
}

function recuperar(cache) {
  const recuperacoesDesde = dia(cache.recuperacoesDesde);
  const recuperacoesAte = dia(cache.recuperacoesAte);
  const recuperacoesEm = instante(cache.recuperacoesEm);
  const janela = {recuperacoesDesde, recuperacoesAte, recuperacoesEm};
  if (!Array.isArray(cache.recuperacoes) || !recuperacoesEm || !recuperacoesDesde ||
      !recuperacoesAte || recuperacoesAte < recuperacoesDesde) {
    return {...janela, recuperacoes:null, recuperacoesParciais:true};
  }

  // A origem consolida as baixas de cada título por dia. Em caso de
  // conflito não escolhemos uma das duas somas. Uma repetição idêntica
  // conta uma vez. O histórico pode incluir O.S. fora do catálogo atual.
  let parcial = cache.recuperacoesParciais !== false;
  const unicas = new Map();
  for (const item of cache.recuperacoes) {
    const {id, os, em, vencimento, valor} = item ?? {};
    if (!idSeguro(id) || typeof os !== 'string' || !/^\d{1,12}(,\d{1,12})*$/.test(os)
        || !dia(em) || !dia(vencimento) || em <= vencimento || em < recuperacoesDesde || em > recuperacoesAte
        || !Number.isFinite(valor) || valor <= 0 || !Number.isSafeInteger(Math.round(valor * 100))
        || Math.round(valor * 100) / 100 !== valor) {
      parcial = true;
      continue;
    }
    const chave = id + ':' + em;
    const anterior = unicas.get(chave);
    if (anterior === undefined) {
      unicas.set(chave,{id,os,em,vencimento,valor});
    } else {
      parcial = true;
      if (anterior && (anterior.os !== os || anterior.valor !== valor || anterior.vencimento !== vencimento)) {
        unicas.set(chave,null);
      }
    }
  }
  const linhas = [...unicas.values()].filter(Boolean);
  return {
    ...janela, recuperacoes: !linhas.length && parcial ? null : linhas,
    recuperacoesParciais: parcial,
  };
}

export function projetarCobranca(cache, ordens) {
  if (cache?.versao !== 1) return null;
  return {
    entregasPorId:entregas(cache,ordens), completaEm:instante(cache.completaEm),
    atualizadaEm:instante(cache.atualizadaEm), ...recuperar(cache),
  };
}
