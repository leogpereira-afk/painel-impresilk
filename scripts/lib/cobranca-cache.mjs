// A carga regular e o realizado já leem estas páginas do Mubisys. O índice
// privado e os recebíveis usam a mesma seleção de parcelas, sem modificar
// os objetos do ERP nem as rotinas de pagamentos e do fluxo mensal.
import { numerosDeOSComercial } from '../../supabase/functions/_shared/vinculo-financeiro-os.mjs';
import { dataAprovacaoComercial as dataISO } from '../../supabase/functions/_shared/vendas-aprovadas.mjs';
import { num } from './mubi.js';

const LIMITE_BYTES = 4 * 1024 * 1024;
const fuso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const diaLocal = em => fuso.format(new Date(em));
const texto = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const simplificar = v => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const idERP = v => /^[\w.-]{1,60}$/.test(texto(v)) && texto(v) !== 'prototype'
  && !Object.hasOwn(Object.prototype, texto(v)) && (typeof v !== 'number' || Number.isSafeInteger(v)) ? texto(v) : '';
const rotulo = v => /^[\p{L}\d .()/–-]{1,80}$/u.test(texto(v)) ? texto(v) : '';
const ordenacao = (a, b) => a.em.localeCompare(b.em) || a.id.localeCompare(b.id);

// Datas civis são literais, inclusive o vencimento. Em eventos com um fuso
// explícito, converter o instante para o dia da empresa antes de comparar.
function dia(valor, evento = true) {
  const s = texto(valor);
  const partes = /^(\d{4}-\d{2}-\d{2})(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (!partes || s.startsWith('0000') || !dataISO(s)) return null;
  if (!partes[2] || !evento) return partes[1];
  const ms = Date.parse(s.replace(' ', 'T'));
  return Number.isFinite(ms) ? diaLocal(ms) : null;
}

const cancelado = r => /^(?:CANCELAD[AO]|ESTORNAD[AO]|CANCELAMENTO|ESTORNO)$/.test(simplificar(r?.status))
  || !!dia(r?.data_cancelamento) || !!dia(r?.data_estorno)
  || r?.estornado === true || r?.estornada === true || r?.cancelado === true || r?.cancelada === true;

// num() tolera campos ilegíveis como zero nos painéis legados. Aqui uma baixa
// inválida não pode virar dinheiro, nem um cabeçalho duvidoso provar o saldo.
function centavos(v) {
  if (texto(v).length > 28 || !/^(?:\d+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+|\d+(?:\.\d{3})*,\d{1,2})$/.test(texto(v))) return null;
  const n = num(v);
  const c = Math.round(n * 100);
  return Number.isSafeInteger(c) && c >= 0 && Math.abs(n - c / 100) < 1e-7 ? c : null;
}

function evidencia(o, em) {
  const numero = texto(o.sequencial_ordem);
  const bruto = centavos(o.valor_total);
  const desconto = o.valor_desconto == null ? 0 : centavos(o.valor_desconto);
  // Não usar número de orçamento, ID interno ou previsão de entrega.
  if (!/^\d{1,12}$/.test(numero) || !Number(numero) || bruto === null || desconto === null || desconto > bruto ||
      (o.valor_sinal != null && centavos(o.valor_sinal) === null)) return null;
  const entregueEm = dia(o.data_entregue);
  return {
    numero,
    entregueEm: entregueEm && entregueEm <= diaLocal(em) ? entregueEm : null,
    statusOS: cancelado(o) ? 'Cancelada' : rotulo(o.status),
    statusFinanceiro: rotulo(o.status_financeiro),
    conferidaEm: em,
  };
}

// No receber, contar um evento identificado uma vez. Só o valor igual
// não distingue cópia de prestação, especialmente nas cargas antigas sem
// ID nem data. O mesmo evento com conteúdos incompatíveis pede revisão.
export function selecionarBaixasReceber(t) {
  const pagamentos = [], vistos = new Map(), porBaixa = new Map();
  let canceladas = false;
  for (const p of Array.isArray(t?.pagamentos) ? t.pagamentos : []) {
    if (cancelado(p)) { canceladas = true; continue; }
    const chave = idERP(p?.id);
    const bruto = p?.data_pagamento || p?.data_credito;
    const em = dia(bruto);
    const valor = centavos(p?.valor);
    const assinatura = (em || texto(bruto)) + ':' + (valor ?? texto(p?.valor));
    if (chave && vistos.has(chave)) {
      if (valor === null || vistos.get(chave) !== assinatura) return null;
      continue;
    }
    if (chave) vistos.set(chave, assinatura);
    if (em && valor) {
      if (porBaixa.has(assinatura) && (!chave || !porBaixa.get(assinatura))) return null;
      porBaixa.set(assinatura, chave);
    }
    pagamentos.push(p);
  }
  return { pagamentos, canceladas };
}

function parcelasAtrasadas(t, id, hoje, quitado) {
  const origem = [t.despesa, t.tipo, t.centro_custo, t.categoria].map(simplificar).join(' ');
  if (cancelado(t) || /\b(?:EMPRESTIM\w*|APORTES?|ESTORN\w*|TRANSFERENCIAS?)\b/.test(origem)) return [];
  const descricao = texto(t.despesa);
  const pareceData = /^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})$/.test(descricao);
  const numeros = pareceData || /^\d+\.\d{1,2}$/.test(descricao) ? [] : numerosDeOSComercial(descricao);
  const os = numeros.every(n => Number(n) > 0) ? numeros.join(',') : '';
  const vencimento = dia(t.data_vencimento, false);
  const baixas = selecionarBaixasReceber(t);
  if (!baixas) return null;
  const lista = baixas.pagamentos.length || baixas.canceladas || t.valor_pagamento == null
    ? baixas.pagamentos : [{ valor: t.valor_pagamento, data_pagamento: t.data_pagamento, data_credito: t.data_credito }];
  if (quitado && !lista.length && !baixas.canceladas) return null;
  const dias = new Map();
  for (const p of lista) {
    const valor = centavos(p?.valor);
    if (valor === 0) continue;
    const em = dia(p?.data_pagamento || p?.data_credito);
    if (valor === null || !em || em > hoje || !vencimento) return null;
    if (em <= vencimento) continue;
    if (!os || /\d{13}/.test(texto(t.despesa))) return null;
    const soma = (dias.get(em) || 0) + valor;
    if (!Number.isSafeInteger(soma)) return null;
    dias.set(em, soma);
  }
  return Array.from(dias, ([em, valor]) => ({ id, os, vencimento, em, valor: valor / 100 })).sort(ordenacao);
}

// Um título pode aparecer em duas páginas ou nas duas consultas de ano. Se as
// cópias divergirem, nenhuma delas é tomada como a verdadeira por posição.
function extrairTitulos(brutos, em, quitados = true) {
  const titulos = new Map();
  let parcial = false;
  for (const t of brutos) {
    const id = idERP(t?.id);
    if (!id) { parcial = true; continue; }
    const linhas = parcelasAtrasadas(t, id, diaLocal(em), quitados);
    if (linhas === null || (titulos.has(id) && JSON.stringify(titulos.get(id)) !== JSON.stringify(linhas))) {
      parcial = true;
      titulos.set(id, null);
    } else titulos.set(id, linhas);
  }
  return {
    em, parcial, ids: [...titulos.keys()],
    linhas: [...titulos.values()].filter(Boolean).flat(),
  };
}

// Um título iniciado em dezembro pode voltar com todas as parcelas apenas
// na consulta de janeiro. Manter cada dia de baixa uma vez, inclusive nessa
// virada. Uma divergência entre anos impede afirmar o valor daquele dia.
function consolidarAnos(anos, porAno) {
  const periodos = anos.map(ano => porAno.get(ano));
  const dias = new Map();
  let parcial = periodos.some(p => p.parcial);
  const desde = Math.min(...anos) + '-01-01';
  for (const p of periodos) for (const linha of p.linhas) {
    if (linha.em < desde) continue;
    const chave = linha.id + ':' + linha.em;
    const outra = dias.get(chave);
    if (outra === undefined) dias.set(chave, linha);
    else if (!outra || outra.os !== linha.os || outra.vencimento !== linha.vencimento || outra.valor !== linha.valor) {
      parcial = true;
      dias.set(chave, null);
    }
  }
  return {
    em: periodos.map(p => p.em).sort()[0], desde, parcial,
    ids: [...new Set(periodos.flatMap(p => p.ids))], linhas: [...dias.values()].filter(Boolean),
  };
}

function substituirOrdens(anterior, ordens, leituras, completa, em) {
  if (!ordens?.length || !leituras.size || em < anterior.atualizadaEm) return anterior;
  const mapa = new Map();
  for (const o of ordens) {
    const id = idERP(o.id);
    if (!id || o.cancelada) continue;
    const lida = leituras.has(id) ? leituras.get(id) : !completa && anterior.entregasPorId?.[id];
    if (lida && lida.numero === texto(o.numero ?? o.sequencial_ordem)) mapa.set(id, lida);
  }
  return {
    ...anterior, entregasPorId: Object.fromEntries(mapa),
    atualizadaEm: em, completaEm: completa ? em : anterior.completaEm,
  };
}

function conciliar(anterior, abertos, pagos, anual) {
  // Antes da primeira leitura dos abertos não se pode distinguir uma quitação
  // de um estorno. Não usar uma varredura anual para renovar esse carimbo.
  if (!abertos || !pagos) return anterior;
  const em = abertos.em < pagos.em ? abertos.em : pagos.em;
  if (em < anterior.recuperacoesEm) return anterior;
  const ate = diaLocal(em);
  const idsAbertos = new Set(abertos.ids);
  // O realizado substitui o período, não o título inteiro. Ao girar a
  // janela anual, uma parcela anterior à janela continua valendo.
  const substituir = new Set([...(anual ? [] : pagos.ids), ...(pagos.removidos || []), ...(anterior.abertos?.ids || [])]);
  const antigas = (anterior.recuperacoes || []).filter(r =>
    !substituir.has(r.id) && (!anual || r.em < pagos.desde));
  // A O.S. pode ter recebido um sinal refletido num título. Só se contam as
  // baixas do próprio título. No conflito entre pago e aberto, prevalecem as
  // parcelas do aberto, inclusive quando a lista de baixas voltou a ser vazia.
  const confirmadas = [...antigas, ...pagos.linhas].filter(r => !idsAbertos.has(r.id));
  const desde = anterior.recuperacoesDesde && anterior.recuperacoesDesde < pagos.desde ?
    anterior.recuperacoesDesde : pagos.desde;
  const linhas = [...confirmadas, ...abertos.linhas].filter(r => r.em >= desde && r.em <= ate);
  const lacuna = anterior.recuperacoesAte
    ? Date.parse(pagos.desde) - Date.parse(anterior.recuperacoesAte) > 86400000 : !anual;
  return {
    ...anterior, abertos,
    recuperacoes: linhas.sort(ordenacao), recuperacoesEm: em,
    recuperacoesDesde: desde, recuperacoesAte: ate,
    recuperacoesParciais: abertos.parcial || pagos.parcial || lacuna || (!anual && anterior.recuperacoesParciais),
  };
}

function vazio() {
  return {
    versao: 1, entregasPorId: null, completaEm: null, atualizadaEm: null, abertos: null,
    recuperacoes: null, recuperacoesEm: null, recuperacoesDesde: null, recuperacoesAte: null, recuperacoesParciais: true,
  };
}

// Os observadores são opcionais para as rotinas antigas. Falha ao enriquecer
// uma fonte nunca interrompe a publicação das seis fontes regulares.
export function coletorCobranca(agora = () => new Date().toISOString()) {
  const ordens = new Map(), porAno = new Map(), divergentes = new Set();
  let abertos = null, pagos = null, erro = false, emOrdens = null;
  const observar = fn => (...args) => {
    try { fn(...args); } catch { erro = true; }
  };
  return {
    revisar: observar(os => {
      for (const n of numerosDeOSComercial(os)) divergentes.add(n);
    }),
    ordens: observar(brutas => {
      emOrdens = agora();
      for (const o of brutas) {
        const id = idERP(o?.id);
        if (id) ordens.set(id, evidencia(o, emOrdens));
      }
    }),
    abertos: observar(brutos => { abertos = extrairTitulos(brutos, agora(), false); }),
    pagos: observar((brutos, desde, removidos = []) => {
      pagos = { ...extrairTitulos(brutos, agora()), desde, removidos };
    }),
    realizado: observar((ano, brutos) => { porAno.set(ano, extrairTitulos(brutos, agora())); }),
    compor(anterior, { modo, ordens: vigentes, recebimentos, anos }) {
      if (erro) throw new Error('Falha ao preparar o recorte da cobrança.');
      const base = anterior ?? vazio();
      let r = base;
      if (modo === 'realizado') {
        if (!base.abertos || !anos?.length || anos.some(ano => !porAno.get(ano)?.ids.length)) return anterior;
        r = conciliar(base, base.abertos, consolidarAnos(anos, porAno), true);
      } else {
        r = substituirOrdens(base, vigentes, ordens, modo === 'completo', emOrdens);
        // Um título incerto, inclusive sem cópia anterior, não é prova
        // de que a O.S. pode ser cobrada como não faturada.
        if (divergentes.size && r.entregasPorId) {
          const entregasPorId = { ...r.entregasPorId };
          for (const [id, e] of Object.entries(entregasPorId)) {
            if (divergentes.has(e.numero)) entregasPorId[id] = { ...e, statusFinanceiro: '' };
          }
          r = { ...r, entregasPorId };
        }
        if (recebimentos) r = conciliar(r, abertos, pagos, false);
        if ((recebimentos === false || divergentes.size) && !r.recuperacoesParciais) r = { ...r, recuperacoesParciais: true };
      }
      return r === base ? anterior : r;
    },
  };
}

// O workflow serializa regular e realizado pelo mesmo grupo cache-mubisys.
// Ler ao final da coleta evita recompor uma fonte sobre o retrato do início.
export async function publicarCobranca(coleta, chamar, opcoes) {
  try {
    const r = await chamar({ action: 'ler', chave: 'cobranca' });
    if (r.existe === true ? r.valor?.versao !== 1 : r.existe !== false || r.valor != null) return false;
    const anterior = r.valor ?? null;
    const valor = coleta.compor(anterior, opcoes);
    if (!valor || valor === anterior) return true;
    const corpo = { chave: 'cobranca', valor };
    if (Buffer.byteLength(JSON.stringify(corpo)) > LIMITE_BYTES) return false;
    const gravada = await chamar(corpo);
    return gravada?.ok === true && !gravada.recusouVazio && !gravada.pulou;
  } catch {
    return false;
  }
}
