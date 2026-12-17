import { conciliarCobranca } from './calc/dinheiroParado.js';
import { financeiroDasLinhas, TOLERANCIA } from './calc/financeiroOS.js';
import { dadosDaPorta } from './calc/vendasEmAberto.js';
import { frescor } from './frescor.js';

const texto = v => String(v ?? '').trim();
const chave = v => texto(v).toUpperCase().replace(/\s+/g, ' ').replace(/^0+(?=\d)/, '');
const os = v => texto(v).replace(/^0+(?=\d+$)/, '');
const ordensDe = c => Array.isArray(c?.ordens) ? c.ordens : [];
const datasBR = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const hojeBR = () => datasBR.format(new Date());
const campos = ['solicitado', 'executado', 'faturado', 'recebido', 'custoReal'];
const saldos = ['aFaturar', 'aReceber', 'vencido', 'parado'];
const reais = c => c == null || !Number.isSafeInteger(c) ? null : c / 100;
const centavos = v => {
  const c = Math.round(v * 100);
  return Number.isFinite(v) && v >= 0 && Number.isSafeInteger(c) && Number(v.toFixed(2)) === v ? c : null;
};
const dia = s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0,10) === s;
const teto = (n, base) => n == null || base == null ? null : Math.max(n - base, 0);

export function valorDaOrdem(entrada, casas = 2) {
  const s = texto(entrada);
  if (!s) return null;
  // Escolher vírgula para decimais e ponto para milhar, sem arredondar entradas.
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(s) || (s.split(',')[1]?.length || 0) > casas) return NaN;
  const valor = Number(s.replaceAll('.', '').replace(',', '.'));
  return valor <= 1e11 && Number.isSafeInteger(Math.round(valor * 10 ** casas)) ? valor : NaN;
}

// O índice é de TODA a carteira. Trocar de filtro não libera uma ordem compartilhada.
// Número de solicitação é local ao contrato/processo; número de O.S. é da empresa.
export function indexarOrdens(itens = []) {
  const vistos = new Map(), conflitos = new Set();
  for (const item of itens) {
    const c = item.comando || {};
    const processo = chave(item.origemPesquisa?.processo || c.processo || item.edital);
    const orgao = chave(item.origemPesquisa?.orgao || item.identificacao);
    const contrato = chave(c.contrato);
    for (const o of ordensDe(c)) {
      const chaves = [
        ['id', chave(o.id)], ['mubi', chave(o.osId)], ['os', chave(o.osNumero)], ['pcp', chave(o.pcpId)],
        ['pedido', chave(o.numero), orgao, contrato || processo || item.id],
      ];
      for (const partes of chaves) {
        if (!partes[1]) continue;
        const k = JSON.stringify(partes);
        if (vistos.has(k)) {
          conflitos.add(vistos.get(k));
          conflitos.add(o.id || o);
        } else vistos.set(k, o.id || o);
      }
    }
  }
  return conflitos;
}

function apurar(o, hoje, indice) {
  const pendencias = [];
  const excluida = indice.has(o.id || o);
  const valores = {};
  for (const k of campos) valores[k] = excluida ? null : centavos(o[k]);
  if (excluida) pendencias.push('Ordem ou O.S. compartilhada. Rateio pendente, fora dos totais.');
  else {
    if (campos.some(k => o[k] != null && valores[k] == null)) pendencias.push('Há valores inválidos.');
    if (!texto(o.numero)) pendencias.push('Falta o número da ordem.');
    if (o.entregaEm && !o.entregueEm && o.entregaEm < hoje) pendencias.push('Entrega em atraso ou sem confirmação.');
    for (const [k, data] of [['executado','entregueEm'], ['faturado','faturadaEm'], ['recebido','recebidaEm']]) {
      if (o[data] && (!dia(o[data]) || o[data] > hoje)) {
        pendencias.push('Data de ' + k + ' inválida ou futura. Valor fora dos totais.');
        valores[k] = null;
      } else if (valores[k] > 0 && !o[data]) pendencias.push('Falta a data do valor ' + k + '.');
    }
    if (valores.faturado > 0 && !texto(o.notaFiscal)) pendencias.push('Falta identificar a nota fiscal.');
    if (valores.solicitado != null && valores.executado > valores.solicitado) pendencias.push('Executado acima do solicitado.');
    if (valores.solicitado != null && valores.recebido > valores.solicitado) pendencias.push('Recebido acima do solicitado.');
    if (campos.some(k => valores[k] == null)) pendencias.push('Valores incompletos. Informe zero apenas quando confirmado.');
  }
  const { executado, faturado, recebido } = valores;
  // Um adiantamento abate primeiro a parte faturada. Só o excedente reduz
  // o dinheiro ainda a faturar. Nunca compensar saldos de ordens distintas.
  const aReceber = teto(faturado, recebido);
  const cobertura = faturado == null || recebido == null ? null : Math.max(faturado, recebido);
  const aFaturar = teto(executado, cobertura);
  const vencido = aReceber === 0 ? 0 : (aReceber == null || !dia(o.vencimentoEm)) ? null :
    o.vencimentoEm < hoje ? aReceber : 0;
  if (aReceber > 0 && vencido == null) pendencias.push('Falta o vencimento do saldo faturado.');
  if (vencido > 0) pendencias.push('Há saldo faturado vencido.');
  const parado = aFaturar == null || vencido == null ? null : aFaturar + vencido;
  const acao = excluida ? 'Resolver rateio' : vencido > 0 ? 'Cobrar parcela' :
    o.entregaEm < hoje && dia(o.entregaEm) && !o.entregueEm ? 'Confirmar entrega' :
    aFaturar > 0 ? 'Verificar faturamento' : aReceber > 0 ? 'Acompanhar pagamento' :
    pendencias.length ? 'Completar registro' : 'Ver ordem';
  const dinheiro = { ...valores, aFaturar, aReceber, vencido, parado };
  return { ordem: o, excluida, pendencias, acao, ...Object.fromEntries(
    Object.entries(dinheiro).map(([k,v]) => [k, reais(v)])) };
}

function somar(linhas, k) {
  const validas = linhas.filter(l => l[k] != null);
  return validas.length ? reais(validas.reduce((n,l) => n + centavos(l[k]), 0)) : null;
}

export function resumirOrdens(comando = {}, hoje = hojeBR(), indice = indexarOrdens([{ comando }])) {
  const linhas = ordensDe(comando).map(o => apurar(o, hoje, indice));
  const validas = linhas.filter(l => !l.excluida);
  const totais = Object.fromEntries([...campos, ...saldos].map(k => [k, somar(validas, k)]));
  const parcial = linhas.some(l => [...campos, ...saldos].some(k => l[k] == null));
  const baseMargem = validas.every(l => l.executado != null && l.custoReal != null);
  const margem = baseMargem && totais.executado > 0 && totais.custoReal != null
    ? Math.round((1 - totais.custoReal / totais.executado) * 10000) / 100 : null;
  return { ...totais, margem, parcial, linhas, excluidas: linhas.length - validas.length,
    pendencias: [...new Set(linhas.flatMap(l => l.pendencias))] };
}

export function resumirCarteira(itens, selecionados, hoje) {
  const indice = indexarOrdens(itens);
  const ordens = selecionados.flatMap(item => ordensDe(item.comando));
  const resumo = resumirOrdens({ ordens }, hoje, indice);
  const fichas = new Map(selecionados.flatMap(item => ordensDe(item.comando).map(o => [o, item])));
  return { ...resumo, linhas: resumo.linhas.map(l => ({ ...l, item: fichas.get(l.ordem) })) };
}

function indiceConsulta(registros) {
  const ids = new Map(), numeros = new Map();
  for (const o of registros) {
    const id = texto(o.id), numero = os(o.numero);
    if (id) ids.set(id, ids.has(id) ? null : o);
    if (numero) numeros.set(numero, numeros.has(numero) ? null : o);
  }
  return { ids, numeros };
}

function localizar(ordem, { ids, numeros }, campoId, numeroExigido) {
  const id = texto(ordem[campoId]);
  const numero = texto(ordem.osNumero);
  const rotulo = campoId === 'pcpId' ? 'PCP' : 'Mubi';
  if (numeroExigido && !/^\d{1,12}$/.test(numero)) return { motivo: 'Informe o número exato da O.S. do Mubi.' };
  if (!id && !numero) return { motivo: 'Informe o ID ou o número da O.S.' };
  if ((id && !ids.get(id)) || (numero && !numeros.get(os(numero))))
    return { motivo: 'O.S. ausente ou repetida na consulta do ' + rotulo + '.' };
  const o = id ? ids.get(id) : numeros.get(os(numero));
  // Os exemplos locais constroem IDs pela própria numeração da demonstração.
  // Em produção o prefixo os- é sintético e não autoriza exibir saldos.
  const demonstracao = import.meta.env?.MODE === 'review' && texto(o.id) === 'os-' + numero;
  if ((numero && (texto(o.numero) !== numero || o !== numeros.get(os(numero)))) || !texto(o.id) ||
      ids.get(texto(o.id)) !== o ||
      (numeroExigido && !demonstracao && /^os-\d+$/i.test(texto(o.id)))) {
    return { motivo: 'ID e número da O.S. sem correspondência segura.' };
  }
  if (!id) return { registro:o, candidato: texto(o.id), motivo: 'Número único. Confirme o ID do ' + rotulo + ' antes de comparar.' };
  return { registro: o };
}

export function compararPCP(ordem, agenda) {
  if (!agenda?.consultadoEm || !Array.isArray(agenda.os)) return { motivo: 'Agenda do PCP indisponível.' };
  const vinculo = localizar(ordem, indiceConsulta(agenda.os), 'pcpId', false);
  if (vinculo.candidato) return { candidato:vinculo.candidato, motivo:vinculo.motivo };
  if (!vinculo.registro) return vinculo;
  const o = vinculo.registro;
  return { status: texto(o.rotuloStatus) || 'Status não informado', data: o.data, consultadoEm: agenda.consultadoEm };
}

// Ler as fontes inteiras ANTES do recorte. A régua de cobrança precisa ver
// conflitos com O.S. de outros clientes e títulos reabertos, mesmo fora da lista.
export function compararMubi(ordens, fontes, agora = Date.now()) {
  const { resposta: r, hoje, corte } = fontes;
  const motivoGeral = motivo => ordens.map(() => ({ motivo }));
  const base = conciliarCobranca(fontes);
  const { cobertura } = base;
  if (!cobertura.faturamento || cobertura.divergencia || !dia(hoje) || !dia(corte))
    return motivoGeral(cobertura.avisos[0] || 'Cobertura financeira indisponível.');
  const idades = [fontes.ordensEm, fontes.atualizadoEm, r.pagosEm, r.cobranca.atualizadaEm].map(t => frescor(t, agora));
  const completa = Date.parse(r.cobranca.completaEm);
  const ontem = new Date(Date.parse(hoje) - 86400000).toISOString().slice(0,10);
  if (idades.some(x => !x || x.parado || x.idadeMin < -5) ||
      !Number.isFinite(completa) || datasBR.format(completa) < ontem || completa > agora + 300000 ||
      !r.ordensEm || !r.atualizadoEm) return motivoGeral('Carga antiga ou sem data segura. Atualize o Comercial.');
  const semRateio = new Set((r.semRateio || []).map(texto));
  const consultadas = new Set(r.consultadas.map(texto));
  const validas = fontes.ordens.filter(Boolean);
  const indice = indiceConsulta(validas);
  const vinculadas = indexarOrdens(ordens.map((o,i) => ({ id:i+1, comando:{ ordens:[o] } })));
  const financeiro = financeiroDasLinhas(validas.filter(v => /^\d{1,12}$/.test(texto(v.numero))), dadosDaPorta(r), hoje).porNumero;
  return ordens.map(ordem => {
    if (vinculadas.has(ordem.id || ordem)) return { motivo: 'O.S. compartilhada. Confira o rateio antes de comparar.' };
    const vinculo = localizar(ordem, indice, 'osId', true);
    if (!vinculo.registro) return vinculo;
    const venda = vinculo.registro;
    const id = texto(venda.id), numero = texto(venda.numero);
    const e = r.cobranca.entregasPorId[id];
    const dataVenda = texto(venda.data).slice(0,10);
    if (venda.cancelada || /^cancelad/i.test(e?.statusOS) || Object.hasOwn(r.permutaDaOS, id) ||
      chave(venda.tipo) !== 'NORMAL' || venda.valorConfirmado === false || !centavos(venda.valor) ||
      centavos(venda.sinalPago) == null || !consultadas.has(numero) || !dia(dataVenda) ||
      dataVenda < r.desdeDados || dataVenda > hoje || texto(e?.numero) !== numero ||
      !texto(e?.statusOS) || !texto(e?.statusFinanceiro) || !Number.isFinite(Date.parse(e?.conferidaEm)) ||
      datasBR.format(Date.parse(e.conferidaEm)) > hoje) {
      return { motivo: 'Venda ou entrega sem confirmação suficiente no Mubi.' };
    }
    if (vinculo.candidato) return { candidato:vinculo.candidato, motivo:vinculo.motivo };
    const pagamentos = r.pagosPorOS[numero];
    const parcelas = r.abertos.filter(p => texto(p.os) === numero);
    if (pagamentos !== undefined && (!Array.isArray(pagamentos) || centavos(pagamentos[0]) == null))
      return { motivo:'Baixa sem confirmação de valor no Mubi.' };
    const titulos = base.titulos.filter(t => t.numerosOS.includes(numero));
    if (semRateio.has(numero) || pagamentos?.[1] || pagamentos?.[2] ||
        parcelas.some(p => p.compartilhado || p.incerto) || titulos.some(t => t.numerosOS.length !== 1))
      return { motivo: 'Título ou baixa compartilhada. Falta rateio individual confirmado.' };
    const revisao = base.revisao.find(v => v.id === id);
    const bloqueio = titulos.find(t => t.bloqueio || t.ambiguo);
    if (revisao || bloqueio || cobertura.titulosParciais)
      return { motivo: revisao?.motivo || bloqueio?.bloqueio || 'Títulos incompletos ou com vínculo incerto.' };
    const f = base.faturar.find(v => v.id === id);
    const vencidos = titulos.filter(t => !t.antiga && t.vencimento >= corte && t.vencimento < hoje);
    const vencido = vencidos.reduce((n,t) => n + centavos(t.valor), 0);
    // Ausência da projeção não equivale a saldo zero sem evidência fiscal.
    const faturada = /^(FATURAD[AO]|PAG[AO])$/i.test(texto(e.statusFinanceiro));
    const calculo = financeiro[numero];
    if (!calculo || calculo.compartilhado || calculo.incerto ||
        calculo.recebido + calculo.aberto > venda.valor + TOLERANCIA ||
        (venda.valorBruto != null && (centavos(venda.valorBruto) == null || centavos(venda.desconto ?? 0) == null ||
          centavos(venda.valorBruto) !== centavos(venda.valor)+centavos(venda.desconto ?? 0))))
      return { motivo:'Valor, desconto ou pagamento incoerente no Mubi.' };
    const coberta = calculo.recebido + calculo.aberto >= venda.valor - TOLERANCIA;
    const aFaturar = f ? centavos(f.saldo) : faturada && coberta ? 0 : null;
    return {
      status: [e.statusOS, e.statusFinanceiro].join(' · '),
      recebido: calculo.recebido, aberto: calculo.aberto, vencido: reais(vencido),
      aFaturar: reais(aFaturar), parado: aFaturar == null ? null : reais(vencido + aFaturar),
      quantidade: vencidos.length, titulos: vencidos.map(t => ({ id: t.id, vencimento: t.vencimento, valor: t.valor })),
      aviso: aFaturar == null ? 'Saldo a faturar sem comprovação suficiente.' :
        idades.some(x => x.velho) ? 'Há dados com atualização atrasada.' : '',
    };
  });
}
