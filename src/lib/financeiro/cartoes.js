import { normalizarBusca, temTexto } from '../calc/inventario.js';
import { dataValida } from '../calc/documentos.js';
import { noRecorte } from './operacao.js';

const centavos = n => Number.isFinite(n) && Number.isSafeInteger(Math.round(n*100)) &&
  Math.abs(n*100-Math.round(n*100)) < 0.000001 ? Math.round(n*100) : null;
const reais = c => Number.isSafeInteger(c) ? c / 100 : null;

function somar(lista, chave, permiteNegativo = false) {
  let soma = 0;
  for (const item of lista) {
    const valor = centavos(item?.[chave]);
    if (valor === null || (!permiteNegativo && valor < 0)) return null;
    soma += valor;
  }
  return lista.length ? reais(soma) : null;
}

export function liquidoEsperado({bruto, mdr, antecipacao, outrosDebitos, outrosCreditos}) {
  const valores = [bruto, mdr, antecipacao, outrosDebitos, outrosCreditos].map(centavos);
  if (valores.some(c => c === null || c < 0)) return null;
  const [venda, taxa, adiantamento, debitos, creditos] = valores;
  return reais(venda - taxa - adiantamento - debitos + creditos);
}

const parcelasDe = l => Array.isArray(l.parcelas) ? l.parcelas : [l];
const eventosDe = l => Array.isArray(l.movimentos) ? l.movimentos : [l];
const campos = ['bruto','mdr','antecipacao','outrosDebitos','outrosCreditos','baseMdr','baseAntecipada'];
const taxa = (v, base) => v != null && base > 0 ? v * 100 / base : null;

// A duplicidade precisa ser verificada antes do recorte por data ou banco.
// A chave de cada evento é a do extrato, nunca a coincidência entre valores.
function conflitos(lotes) {
  const contagem = new Map();
  const chaves = l => [
    ...eventosDe(l).filter(e => temTexto(e?.eventoId)).map(e => 'ofx/'+e.eventoId),
    ...parcelasDe(l).filter(p => temTexto(p?.parcelaId)).map(p => 'parcela/'+l.empresa+'/'+p.parcelaId),
  ];
  for (const l of lotes) {
    for (const k of chaves(l)) contagem.set(k, (contagem.get(k) || 0) + 1);
  }
  return l => chaves(l).some(k => contagem.get(k) > 1);
}

function conferir(l, conflito) {
  const parcelas = parcelasDe(l), eventos = eventosDe(l);
  const totais = Object.fromEntries(campos.map(k => [k, somar(parcelas,k)]));
  const liquido = liquidoEsperado(totais);
  const credito = somar(eventos,'credito',true);
  const idCompleto = l.id && ['impresilk','universo'].includes(l.empresa) && l.vinculoConfirmado === true &&
    dataValida(l.data) && [l.banco,l.adquirente,l.lote].every(temTexto) && parcelas.length &&
    parcelas.every(p => p && [p.os,p.titulo,p.nsu,p.autorizacao,p.parcela,p.parcelaId].every(temTexto) &&
      p.vinculoConfirmado === true && (!p.empresa || p.empresa === l.empresa)) &&
    eventos.length && eventos.every(e => e && temTexto(e.eventoId) && e.vinculoConfirmado === true &&
      (!e.banco || e.banco === l.banco) && (!e.empresa || e.empresa === l.empresa) && dataValida(e.dataCredito || e.data));
  const identificado = Boolean(idCompleto && !conflito && credito != null);
  const diferenca = identificado && liquido != null ? reais(centavos(credito) - centavos(liquido)) : null;
  const taxaMdr = taxa(totais.mdr,totais.baseMdr);
  const taxaAntecipacao = taxa(totais.antecipacao,totais.baseAntecipada);
  const referencia = l.contratoValido === true && Number.isFinite(l.taxaContratada) && l.taxaContratada >= 0 ? l.taxaContratada : null;
  // Uma diferença entre o contrato e a MDR precisa ser explicada mesmo se o OFX fechar.
  const divergeContrato = referencia != null && (taxaMdr == null ||
    centavos(totais.mdr) !== Math.round(centavos(totais.baseMdr) * referencia / 100));
  const motivo = conflito ? 'Evento, parcela ou lote duplicado. Revise os vínculos antes de conciliar.'
    : !idCompleto ? 'Confirme o CNPJ, a conta, a O.S., a autorização, a parcela e o vínculo do extrato.'
    : credito == null ? 'Falta o movimento confirmado no OFX.'
    : liquido == null ? 'Faltam valores no demonstrativo da adquirente.'
    : diferenca !== 0 ? 'Solicite o demonstrativo e confira taxas, ajustes e datas de crédito.'
    : divergeContrato ? 'Confira a base elegível e a MDR cobrada em relação à taxa contratada.'
    : l.pendencia ? 'Resolva a pendência registrada na origem.'
    : 'Lote vinculado ao extrato e valores conferidos até o centavo.';
  return {...l, ...totais, credito, liquido, diferenca, identificado, taxaMdr, taxaAntecipacao,
    referencia, motivo, conferido: diferenca === 0 && !l.pendencia && !divergeContrato, eventos, itens:parcelas};
}

export function resumoCartoes(cartoes, {empresa='todas', banco='todos', periodo, busca=''}={}) {
  const unicos = new Map(), distintos = new Set();
  for (const l of Array.isArray(cartoes) ? cartoes : []) {
    if (!l) continue;
    const chave = l.id ? [l.empresa,l.id].join('/') : Symbol();
    if (!unicos.has(chave)) unicos.set(chave,l);
    else if (JSON.stringify(unicos.get(chave)) !== JSON.stringify(l)) distintos.add(chave);
  }
  const registros = [...unicos.values()];
  const repetido = conflitos(registros);
  const q = normalizarBusca(busca).trim();
  const lotes = registros.filter(l =>
    noRecorte(l,empresa,banco) &&
    (!periodo?.inicio || l.data >= periodo.inicio) && (!periodo?.fim || l.data <= periodo.fim) &&
    (!q || normalizarBusca([l.id,l.lote,l.adquirente,l.bandeira,l.modalidade,l.banco,l.empresa,
      ...parcelasDe(l).flatMap(p => [p?.os,p?.titulo,p?.nsu,p?.autorizacao])].join(' ')).includes(q))
  ).map(l => conferir(l, repetido(l) || distintos.has(l.empresa+'/'+l.id)));
  const pendentes = lotes.filter(l => !l.conferido);
  const comparaveis = lotes.filter(l => l.diferenca !== null);
  const diferenca = comparaveis.length ? reais(comparaveis.reduce((s,l) => s + Math.abs(centavos(l.diferenca)), 0)) : null;
  return {lotes, pendentes, diferenca, semCorrespondencia: lotes.filter(l => !l.identificado).length, comparaveis:comparaveis.length};
}
