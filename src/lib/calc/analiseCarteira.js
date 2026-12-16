// As três séries têm datas e significados distintos. O saldo de hoje é
// distribuído pelo vencimento ou pela entrega. Só o crédito tem histórico.
import { numerosDeOSComercial } from '../../../supabase/functions/_shared/vinculo-financeiro-os.mjs';

const brasilia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const pad = n => String(n).padStart(2, '0');
const br = dia => dia.split('-').reverse().join('/');
const dias = (de, ate) => (Date.parse(ate) - Date.parse(de)) / 86400000;
const media = (total, qtd) => qtd ? Math.round(total * 10 / qtd) / 10 : null;
function valorPositivo(valor) {
  const centavos = Math.round(valor * 100);
  return Number.isFinite(valor) && centavos > 0 && Number.isSafeInteger(centavos) && Math.abs(valor * 100 - centavos) < .0001;
}
const series = ['vencido', 'faturar', 'recuperado'];
const fontes = { vencido: 'titulos', faturar: 'faturar', recuperado: 'recuperacoes', vendido: 'vendas' };
const datas = { vencido: 'vencimento', faturar: 'entregueEm', recuperado: 'em', vendido: 'dataAprovacao' };
const contagens = { vencido: 'titulos', faturar: 'entregas', recuperado: 'recebimentos' };
const especiais = new Map([['__sem__', 'Sem vendedor'], ['__compartilhado__', 'Compartilhados']]);

function dia(valor) {
  if (!/^\d{4}-\d{2}-\d{2}($|T)/.test(valor ?? '')) return '';
  const d = valor.slice(0, 10);
  if (!Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) return '';
  if (d === valor) return d;
  if (!/(Z|[+-]\d{2}:?\d{2})$/.test(valor) || !Number.isFinite(Date.parse(valor))) return '';
  return brasilia.format(new Date(valor));
}

// Índice de mês civil, independente do fuso do aparelho.
function mesCivil(indice) {
  const ano = Math.floor(indice / 12);
  const mes = indice % 12 + 1;
  const prefixo = ano + '-' + pad(mes) + '-';
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { de: prefixo + '01', ate: prefixo + ultimo };
}

function janelas(ate, periodo) {
  const [ano, mes, d] = ate.split('-').map(Number);
  const n = periodo === 'ano' ? 12 : periodo === 'semestre' ? 6 : 1;
  const indice = ano * 12 + mes - 1;
  const inicio = indice - indice % n;
  const equivalente = mesCivil(indice - n);
  const fim = ate === mesCivil(indice).ate ? equivalente.ate
    : equivalente.de.slice(0, 8) + pad(Math.min(d, Number(equivalente.ate.slice(-2))));
  return {
    atual: { de: mesCivil(inicio).de, ate },
    anterior: { de: mesCivil(inicio - n).de, ate: fim },
    meses: Array.from({ length: 12 }, (_, i) => mesCivil(indice - 11 + i)),
  };
}

function definirFontes(visao, hoje) {
  const f = visao.filtros || {};
  const c = visao.cobertura || {};
  const de = dia(f.de);
  const fim = dia(f.ate);
  const corte = (de || fim) ? de : dia(visao.corte);
  const ate = fim && fim < hoje ? fim : hoje;
  const filtro = (...campos) => campos.some(k => f[k] != null && f[k] !== '');
  const soCobranca = visao.exclusivo === true || filtro('contato', 'prioridade', 'situacao', 'marcacao');
  const semCredito = soCobranca || filtro('diasMin', 'diasMax', 'faixa');
  const base = {
    vencido: { disponivel: c.titulos !== false, parcial: c.titulosParciais, de: corte },
    faturar: { disponivel: c.faturamento && !soCobranca, parcial: c.parcial, de },
    recuperado: {
      disponivel: c.recuperacao && !semCredito, parcial: c.recuperacaoParcial,
      de: dia(c.recuperacoesDesde), ate: dia(c.recuperacoesAte),
    },
    vendido: {
      disponivel: c.vendas && !soCobranca, foraDoFiltro: soCobranca, parcial: c.vendasParciais || c.vendedores === false,
      de: dia(c.vendasDesde), ate: dia(c.vendasAte),
    },
  };
  for (const [tipo, fonte] of Object.entries(base)) {
    fonte.disponivel = Boolean(fonte.disponivel && Array.isArray(visao[fontes[tipo]]) && (tipo === 'vencido' || c.vendedores !== false));
    fonte.parcial = Boolean(fonte.parcial || visao.desatualizada);
    const pedido = tipo === 'vendido' ? corte : de;
    fonte.de = (fonte.de > pedido ? fonte.de : pedido) || '';
    fonte.ate = fonte.ate && fonte.ate < ate ? fonte.ate : ate;
    fonte.incompleta = Boolean((pedido && fonte.de > pedido) || fonte.ate < ate);
    if (fonte.de > fonte.ate) fonte.disponivel = false;
  }
  return { base, de, ate, exclusivo: soCobranca, semCredito, filtroIncompativel: semCredito || filtro('min', 'max', 'busca') };
}

function referencias(registro) {
  return Array.isArray(registro.numerosOS)
    ? [...new Set(registro.numerosOS.map(String).filter(s => /^\d+$/.test(s)))]
    : numerosDeOSComercial(registro.os);
}

function grupo(registro) {
  const nomes = [...new Set((registro.vendedores || []).filter(Boolean))];
  return { nomes, chave: nomes.length > 1 ? '__compartilhado__' : nomes[0] || '__sem__' };
}

// O conciliador já remove duplicatas e estornos. O mesmo título pode ter
// vários recebimentos válidos. Aqui não se deduplica por id de título.
function lerLinhas(visao, base, hoje) {
  const linhas = [];
  const vendas = new Map();
  const ambiguas = new Set();
  for (const [tipo, fonte] of Object.entries(base)) {
    if (!fonte.disponivel) continue;
    for (const r of visao[fontes[tipo]]) {
      const data = dia(r?.[datas[tipo]]);
      const valor = tipo === 'faturar' ? r?.saldo : r?.valor;
      const vencimento = tipo === 'recuperado' ? dia(r?.vencimento) : '';
      if (!data || !valorPositivo(valor) || (tipo === 'recuperado' && (!vencimento || data <= vencimento))) {
        fonte.parcial = true;
        continue;
      }
      if (data > fonte.ate || data < fonte.de || (tipo === 'vencido' && data >= hoje)) continue;
      const os = tipo === 'vendido' || tipo === 'faturar' ? [String(r.numero ?? '')].filter(n => /^\d+$/.test(n)) : referencias(r);
      const linha = {
        ...grupo(visao.cobertura?.vendedores === false ? {} : r), tipo, data, os, valor, centavos: Math.round(valor * 100), id: r.id,
        cliente: r.cliente, clienteChave: r.clienteChave,
        dias: vencimento ? dias(vencimento, data) : dias(data, hoje),
        bloqueado: Boolean(r.bloqueio),
        semContato: visao.diario === false || r.diarioDisponivel === false || typeof r.semChamado !== 'boolean' ? null : r.semChamado,
      };
      if (tipo === 'vendido') {
        const numero = os[0];
        if (!numero || vendas.has(numero) || ambiguas.has(numero)) {
          fonte.parcial = true;
          vendas.delete(numero);
          ambiguas.add(numero);
        } else vendas.set(numero, linha);
      } else linhas.push(linha);
    }
  }
  return { linhas, vendas };
}

function acumular(linhas) {
  const totais = { vencido: 0, faturar: 0, recuperado: 0, titulos: 0, entregas: 0, recebimentos: 0 };
  let prazo = 0, atraso = 0;
  const recebidos = new Set();
  for (const l of linhas) {
    totais[l.tipo] += l.centavos;
    totais[contagens[l.tipo]]++;
    if (l.tipo === 'recuperado') {
      prazo += l.dias;
      recebidos.add(l.id);
    }
    if (l.tipo === 'vencido') atraso += l.dias;
  }
  return {
    ...totais, mediaDias: media(atraso, totais.titulos),
    tempoResolucao: media(prazo, totais.recebimentos), titulosRecuperados: recebidos.size,
  };
}

function resumir(linhas, base, janela) {
  const r = acumular(linhas);
  const parciais = {};
  for (const tipo of series) {
    const fonte = base[tipo];
    const incompleta = janela ? janela.de < fonte.de || janela.ate > fonte.ate : fonte.incompleta;
    const parcial = !fonte.disponivel || fonte.parcial || incompleta;
    parciais[tipo] = parcial;
    if (parcial && !r[contagens[tipo]]) {
      r[contagens[tipo]] = null;
      r[tipo] = null;
      if (tipo === 'recuperado') r.titulosRecuperados = null;
    } else r[tipo] /= 100;
  }
  return {
    ...r, ...janela, parciais,
    parcialRecuperacao: parciais.recuperado, parcial: Object.values(parciais).some(Boolean),
  };
}

function taxaVendas(grupo, base, filtroIncompativel) {
  const fonte = base.vendido;
  if (fonte.foraDoFiltro) {
    return { vendido: null, baseVendas: null, parcialVendas: false, vencidoVendas: null, taxa: null, taxaMotivo: 'Fora do filtro' };
  }
  const vendido = fonte.disponivel && (grupo.vendido || !(fonte.parcial || fonte.incompleta)) ? grupo.vendido / 100 : null;
  const baseVendas = !fonte.disponivel ? null : fonte.de ? br(fonte.de) + ' a ' + br(fonte.ate) : 'até ' + br(fonte.ate);
  let motivo = '';
  if (especiais.has(grupo.chave)) motivo = 'Falta um vendedor único para o cálculo.';
  else if (filtroIncompativel) motivo = 'O filtro afeta títulos e vendas de formas diferentes.';
  else if (!fonte.disponivel || !base.vencido.disponivel || fonte.parcial || fonte.incompleta || base.vencido.parcial) {
    motivo = 'A cobertura de vendas ou títulos está incompleta.';
  } else if (grupo.duvida) motivo = 'Há títulos sem vínculo seguro com uma única carteira.';
  else if (!grupo.vendido) motivo = 'Sem vendas elegíveis no período de aprovação.';
  else if (grupo.numerador > grupo.vendido) motivo = 'O vencido vinculado supera as vendas elegíveis.';
  return {
    vendido, baseVendas, parcialVendas: fonte.parcial || fonte.incompleta,
    vencidoVendas: motivo ? null : grupo.numerador / 100, taxaMotivo: motivo,
    taxa: motivo ? null : Math.round(grupo.numerador / grupo.vendido * 10000) / 100,
  };
}

function porVendedor(linhas, vendas, base, filtroIncompativel, diarioDisponivel) {
  const grupos = new Map();
  function obter(chave) {
    if (!grupos.has(chave)) grupos.set(chave, { chave, linhas: [], vendido: 0, numerador: 0, duvida: false });
    return grupos.get(chave);
  }
  for (const v of vendas.values()) obter(v.chave).vendido += v.centavos;
  for (const l of linhas) {
    const g = obter(l.chave);
    g.linhas.push(l);
    if (l.tipo !== 'vencido') continue;

    // Apenas o saldo ligado a vendas elegíveis da mesma base de aprovação.
    // Se o título é de vários vendedores, nenhum recebe um rateio presumido.
    const vinculadas = l.os.map(n => vendas.get(n)).filter(Boolean);
    if (l.bloqueado || !l.os.length || vinculadas.some(v => v.chave !== g.chave) || (vinculadas.length && vinculadas.length !== l.os.length)) {
      g.duvida = true;
      for (const v of vinculadas) obter(v.chave).duvida = true;
    } else if (vinculadas.length) g.numerador += l.centavos;
  }

  return Array.from(grupos.values(), g => {
    const resumo = resumir(g.linhas, base);
    const dinheiroParado = resumo.vencido == null || resumo.faturar == null ? null
      : (Math.round(resumo.vencido * 100) + Math.round(resumo.faturar * 100)) / 100;
    const clientes = new Set(), semContato = new Set(), semDiario = new Set();
    for (const l of g.linhas) {
      if (l.tipo !== 'vencido') continue;
      clientes.add(l.clienteChave);
      if (l.semContato === null) semDiario.add(l.clienteChave);
      else if (l.semContato) semContato.add(l.clienteChave);
    }
    return {
      ...resumo, ...taxaVendas(g, base, filtroIncompativel), dinheiroParado,
      chave: g.chave, nome: especiais.get(g.chave) || g.chave,
      clientes: resumo.titulos == null ? null : clientes.size, semDiario: semDiario.size,
      semContato: !diarioDisponivel || resumo.titulos == null || (clientes.size && semDiario.size === clientes.size) ? null : semContato.size,
      linhas: g.linhas,
    };
  }).sort((a, b) => {
    const posicao = chave => chave === '__sem__' ? 2 : chave === '__compartilhado__' ? 1 : 0;
    const total = r => Math.round((r.vencido + r.faturar) * 100);
    return posicao(a.chave) - posicao(b.chave) || total(b) - total(a) || a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

export function analisarCarteira({ visao, hoje = visao.hoje, periodo = 'mes' }) {
  if (visao.erro || !dia(hoje)) {
    return { mensal: [], porVendedor: [], comparacao: null, avisos: [visao.erro || 'Data de referência indisponível.'] };
  }
  const { base, de, ate, exclusivo, semCredito, filtroIncompativel } = definirFontes(visao, dia(hoje));
  const { linhas, vendas } = lerLinhas(visao, base, dia(hoje));
  const { atual, anterior, meses } = janelas(ate, periodo);
  const rotulo = j => br(j.de) + ' a ' + br(j.ate);
  const recorte = j => ({
    ...resumir(linhas.filter(l => l.data >= j.de && l.data <= j.ate), base, j),
    exclusivo, semCredito, foraDoFiltro: j.ate < de || j.de > ate,
  });
  const mensal = meses.map(j => {
    const fim = j.ate > ate ? ate : j.ate;
    const r = recorte({ de: j.de, ate: fim });
    const inicioRecorte = de > j.de && !r.foraDoFiltro ? de : j.de;
    const emAndamento = fim === dia(hoje) && fim < j.ate;
    const recorteParcial = !r.foraDoFiltro && (inicioRecorte > j.de || (!emAndamento && fim < j.ate));
    return {
      ...r, mes: j.de.slice(0, 7), emAndamento, inicioRecorte, recorteParcial,
      parcial: r.parcial || recorteParcial,
    };
  });
  const comparacao = {
    rotulo: rotulo(atual), anteriorRotulo: rotulo(anterior),
    atual: recorte(atual), anterior: recorte(anterior),
  };
  comparacao.parcial = comparacao.atual.parcial || comparacao.anterior.parcial;
  const avisos = [];
  const vendedoresDisponiveis = visao.cobertura?.vendedores !== false;
  if (!vendedoresDisponiveis) avisos.push('Origem dos vendedores indisponível.');
  if (mensal.some(m => m.parciais.vencido)) avisos.push('Há vencimentos fora do recorte ou sem cobertura completa.');
  if (exclusivo) avisos.push('O filtro selecionado considera só títulos vencidos.');
  else if (mensal.some(m => m.parciais.faturar)) avisos.push('A faturar pode refletir só as entregas identificadas.');
  if (!exclusivo && mensal.some(m => m.parcialRecuperacao)) avisos.push('Os recebimentos têm cobertura limitada pelas datas, fontes ou filtros.');
  return {
    mensal, comparacao, avisos, linhas, vendedoresDisponiveis, exclusivo, semCredito,
    periodoCreditos: base.recuperado.disponivel && base.recuperado.de ? rotulo(base.recuperado) : null,
    porVendedor: vendedoresDisponiveis ? porVendedor(linhas, vendas, base, filtroIncompativel, visao.diario !== false) : [],
  };
}
