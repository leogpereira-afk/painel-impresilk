// Conciliação da carteira no navegador. Os títulos do ERP já trazem o
// saldo líquido. Uma O.S. só acrescenta a parte que nenhum título cobriu.
import { numerosDeOSComercial } from '../../../supabase/functions/_shared/vinculo-financeiro-os.mjs';
import { dataAprovacaoComercial } from '../../../supabase/functions/_shared/vendas-aprovadas.mjs';
import { calcContasAtrasadas } from './contasAtrasadas.js';
import { VELHO_MIN } from '../frescor.js';
import { chaveCliente } from './cobrancas.js';
import { dadosDaPorta } from './vendasEmAberto.js';
import { financeiroDasLinhas, TOLERANCIA } from './financeiroOS.js';

const formatoBR = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });
const texto = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const documento = v => texto(v).replace(/\D/g, '');
const objeto = v => v != null && typeof v === 'object' && !Array.isArray(v);
const unicos = xs => [...new Set(xs.filter(Boolean))];
const diasEntre = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
const tolerancia = Math.round(TOLERANCIA * 100);
const quitada = o => ['PAGO', 'PAGA'].includes(chaveCliente(o.evidencia?.statusFinanceiro));

function instante(v) {
  if (typeof v !== 'string' || !dataAprovacaoComercial(v) || !/T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(v)) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

function dia(v) {
  if (!dataAprovacaoComercial(v)) return '';
  if (v.length === 10) return v;
  const ms = instante(v);
  if (ms != null) return formatoBR.format(ms);
  return /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(v) ? v.slice(0, 10) : '';
}

function centavos(v) {
  if (typeof v !== 'number' || v < 0) return null;
  const n = Math.round(v * 100);
  return Number.isSafeInteger(n) && Math.abs(v * 100 - n) < 0.00001 ? n : null;
}

function agrupar(itens, chave) {
  const mapa = new Map();
  for (const item of itens) {
    const k = chave(item);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(item);
  }
  return mapa;
}

function identidade(p, origem) {
  const doc = documento(p.cnpj), id = texto(p.clienteId), nome = chaveCliente(p.cliente);
  if (doc) return 'doc:' + doc;
  if (id) return 'cliente:' + id;
  return nome && nome !== 'CLIENTE' ? 'nome:' + nome : origem;
}

function responsaveis(ordens) {
  const nomes = ordens.map(o => texto(o.vendedor));
  const vendedores = nomes.every(Boolean) ? unicos(nomes) : [];
  return { vendedores, vendedor: vendedores.join(', ') };
}

// Indexar antes de qualquer filtro. Um número repetido ou o mesmo ID
// associado a números distintos não autoriza escolher a primeira venda.
function indexarOrdens(ordens, resposta) {
  const porId = agrupar(ordens, o => texto(o.id));
  const porNumero = agrupar(ordens, o => texto(o.numero));
  const unicas = new Map();
  const impedimentos = new Map();
  const consultadas = new Set(Array.isArray(resposta?.consultadas) ? resposta.consultadas.map(texto) : []);
  for (const o of ordens) {
    const id = texto(o.id), numero = texto(o.numero);
    if (!id || !/^\d{1,12}$/.test(numero) || porId.get(id).length !== 1 || porNumero.get(numero).length !== 1) {
      impedimentos.set(numero, 'Identificação da O.S. ausente ou repetida.');
      continue;
    }
    const evidencia = resposta?.cobranca?.entregasPorId?.[id];
    const cancelada = !!o.cancelada || chaveCliente(evidencia?.statusOS).startsWith('CANCELAD');
    const permuta = Object.hasOwn(resposta?.permutaDaOS || {}, id);
    const tipo = chaveCliente(o.tipo);
    const clienteChave = identidade(o, 'ordem:' + id);
    const venda = { ...o, id, numero, clienteChave, evidencia, cancelada, permuta, tipo,
      cliente: texto(o.cliente) || 'Cliente não identificado' };
    unicas.set(numero, venda);
    if (cancelada) impedimentos.set(numero, 'Venda cancelada. Confira o título no ERP.');
    else if (permuta) impedimentos.set(numero, 'O.S. em permuta. Confira o acerto antes de cobrar.');
    else if (tipo !== 'NORMAL') impedimentos.set(numero, 'O.S. sem confirmação de venda normal.');
  }
  return { unicas, impedimentos, consultadas };
}

function vincular(registro, indice, conferirNome = false) {
  const numerosOS = numerosDeOSComercial(registro.os);
  const ordens = numerosOS.map(n => indice.unicas.get(n)).filter(Boolean);
  const clientes = unicos(ordens.map(o => o.clienteChave));
  const documentos = unicos([registro, ...ordens].map(o => documento(o.cnpj)));
  const conflito = clientes.length > 1 || documentos.length > 1;
  const completa = numerosOS.length > 0 && ordens.length === numerosOS.length;
  const impedimento = numerosOS.map(n => indice.impedimentos.get(n)).find(Boolean);
  const segura = completa && !conflito && !impedimento;
  // O número da venda identifica a carteira do vendedor. Ele não permite
  // escolher o diário entre dois nomes distintos sem um documento comum.
  // O crédito projetado pelo servidor não traz nome para essa comparação.
  const nome = chaveCliente(registro.cliente);
  const doc = documento(registro.cnpj);
  const nomeIncerto = conferirNome && completa && ordens.some(o =>
    !(doc && documento(o.cnpj) === doc) && (!nome || nome === 'CLIENTE' || nome !== chaveCliente(o.cliente)));
  const clienteChave = completa && !conflito && !nomeIncerto && !doc
    ? clientes[0] : identidade(registro, 'titulo:' + registro.id);
  const bloqueio = conflito || nomeIncerto ? 'O cliente do título não confere com as O.S.' :
    impedimento || (numerosOS.length && !completa ? 'Falta confirmar o vínculo com a O.S.' : '');
  return { numerosOS, clienteChave, bloqueio, ambiguo: nomeIncerto, ...responsaveis(segura ? ordens : []) };
}

// O documento do título só resolve o agrupamento de uma venda sem
// documento quando o número da O.S. e o nome também coincidem. Nunca
// preenchemos o documento para uso de contato ou cadastro.
function resolverClientes(titulos, indice, riscos) {
  const porOrdem = new Map();
  for (const t of titulos) {
    if (t.ambiguo) continue;
    for (const n of t.numerosOS) {
      const o = indice.unicas.get(n);
      if (!o || documento(o.cnpj) || !chaveCliente(o.cliente) ||
          chaveCliente(t.cliente) !== chaveCliente(o.cliente)) continue;
      if (!porOrdem.has(n)) porOrdem.set(n, []);
      porOrdem.get(n).push(t);
    }
  }
  for (const [numero, grupo] of porOrdem) {
    const docs = unicos(grupo.map(t => documento(t.cnpj)));
    if (docs.length === 1) {
      const chave = 'doc:' + docs[0];
      indice.unicas.get(numero).clienteChave = chave;
      for (const t of grupo) if (t.numerosOS.length === 1) t.clienteChave = chave;
    } else if (docs.length > 1) {
      riscos.set(numero, 'O.S. com títulos de clientes diferentes.');
    }
  }
}

function normalizarTitulos(recebiveis, indice, hoje) {
  const porId = agrupar(recebiveis, t => texto(t?.id));
  const titulos = [], riscos = new Map();
  // A fonte de créditos pode ainda trazer uma baixa anterior. Guardar
  // os IDs rejeitados impede que ela seja recontada como quitação segura.
  const excluidos = new Set();
  for (const [id, linhas] of porId) {
    const t = linhas[0];
    const valor = centavos(t?.valor), pago = centavos(t?.pago ?? 0);
    const total = centavos(t?.valorTitulo);
    const aberta = !t?.cancelada && ['', 'ABERTO', 'EM ABERTO', 'VENCIDO', 'PENDENTE'].includes(chaveCliente(t?.situacao));
    const vencimento = dia(t?.vencimento), emissao = dia(t?.emissao);
    // Se os identificadores colidem, a posição da linha no vetor não
    // decide qual saldo cobrar. Tampouco liberar a venda como sem título.
    if (!id || linhas.length > 1 || !aberta || !vencimento || !valor || pago == null ||
        (t.valorTitulo != null && total !== valor + pago)) {
      excluidos.add(id);
      for (const linha of linhas) {
        for (const n of numerosDeOSComercial(linha?.os)) riscos.set(n, 'Título repetido ou com dados inconsistentes.');
      }
      continue;
    }
    const vinculo = vincular(t, indice, true);
    const semIdentificacao = vinculo.clienteChave.startsWith('titulo:');
    const paga = vinculo.numerosOS.some(n => indice.unicas.has(n) && quitada(indice.unicas.get(n)));
    const bloqueio = vinculo.bloqueio || (semIdentificacao ? 'Cliente sem identificação segura.' :
      paga ? 'A O.S. consta como paga, mas o título está aberto.' :
      !emissao || emissao > hoje || emissao > vencimento ? 'Confira a data de emissão do título.' : '');
    if (vinculo.bloqueio) for (const n of vinculo.numerosOS) riscos.set(n, vinculo.bloqueio);
    titulos.push({
      ...t, id, emissao, vencimento, ...vinculo, bloqueio, cliente: texto(t.cliente) || 'Cliente não identificado',
      pago: pago / 100, valor: valor / 100, cnpj: texto(t.cnpj), nf: texto(t.nf), os: texto(t.os),
    });
  }
  resolverClientes(titulos, indice, riscos);
  // O diário legado usa o nome. Não combinar homônimos nem escolher
  // arbitrariamente um diário quando um documento tem grafias diferentes.
  const porNome = agrupar(titulos, t => chaveCliente(t.cliente));
  const porCliente = agrupar(titulos, t => t.clienteChave);
  for (const grupo of porNome.values()) {
    if (unicos(grupo.map(t => t.clienteChave)).length > 1) grupo.forEach(t => { t.ambiguo = true; });
  }
  for (const grupo of porCliente.values()) {
    if (unicos(grupo.map(t => chaveCliente(t.cliente))).length > 1) grupo.forEach(t => { t.ambiguo = true; });
  }
  return { titulos, riscos, excluidos };
}

// A consulta financeira por O.S. e a lista de cobrança são leituras
// independentes. Uma parcela faltante não pode reaparecer como saldo a faturar.
function compararParcelas(normalizados, resposta, indice) {
  const { titulos, riscos } = normalizados;
  const parcelas = agrupar(resposta.abertos, p => texto(p?.id));
  const conferir = 'Parcelas divergentes nas duas consultas do ERP.';
  for (const t of titulos) {
    const partes = parcelas.get(t.id) || [];
    parcelas.delete(t.id);
    const numeros = t.numerosOS;
    if (!numeros.some(n => indice.consultadas.has(n)) && !partes.length) continue;
    if (numeros.length === 1 && partes.length === 1) {
      const p = partes[0];
      if (texto(p.os) === numeros[0] && centavos(p.valor) === centavos(t.valor) &&
          centavos(p.pago ?? 0) === centavos(t.pago) && dia(p.vencimento) === t.vencimento &&
          !p.incerto && !p.compartilhado) continue;
    } else if (numeros.length > 1 && partes.length === numeros.length) {
      const corretas = partes.every(p => p.compartilhado && !p.incerto && dia(p.vencimento) === t.vencimento &&
        centavos(p.valor) != null && centavos(p.pago ?? 0) != null);
      const porNumero = new Set(partes.map(p => texto(p.os)));
      if (corretas && numeros.every(n => porNumero.has(n)) &&
          partes.reduce((s, p) => s + centavos(p.valor), 0) === centavos(t.valor) &&
          partes.reduce((s, p) => s + centavos(p.pago ?? 0), 0) === centavos(t.pago)) {
        for (const n of numeros) riscos.set(n, 'Título compartilhado entre O.S. sem saldo individual confirmado.');
        continue;
      }
    }
    t.bloqueio ||= conferir;
    for (const n of [...numeros, ...partes.map(p => texto(p?.os))]) riscos.set(n, conferir);
  }
  for (const partes of parcelas.values()) for (const p of partes) riscos.set(texto(p?.os), conferir);
}

function valorValido(o) {
  const liquido = centavos(o.valor);
  if (!liquido || o.valorConfirmado === false) return false;
  if (o.valorBruto == null) return o.desconto == null || centavos(o.desconto) != null;
  const bruto = centavos(o.valorBruto), desconto = centavos(o.desconto ?? 0);
  return bruto != null && desconto != null && bruto === liquido + desconto;
}

function fonteComercial(fontes) {
  const { resposta: r, hoje, atualizadoEm, ordensEm } = fontes;
  const c = r?.cobranca;
  const titulos = Array.isArray(fontes.recebiveis);
  const vendedores = Array.isArray(fontes.ordens);
  const pares = [[atualizadoEm, r?.atualizadoEm], [ordensEm, r?.ordensEm]];
  const ordensVazias = vendedores && !fontes.ordens.length && r?.consultadas?.length > 0;
  // Cada carga incremental lê as entregas antes de gravar as O.S. O lote
  // auxiliar pode ficar para trás se a segunda gravação falhar. Não usar
  // conferidaEm de cada ordem aqui: vendas antigas podem não ter mudado.
  const gravacaoOrdens = instante(ordensEm) ?? instante(r?.ordensEm);
  const leituraEntregas = instante(c?.atualizadaEm);
  const entregasDefasadas = gravacaoOrdens != null && leituraEntregas != null &&
    Math.abs(gravacaoOrdens - leituraEntregas) > VELHO_MIN * 60_000;
  const divergencia = entregasDefasadas || ordensVazias || pares.some(([a, b]) =>
    instante(a) != null && instante(b) != null && instante(a) !== instante(b));
  const vendasDesde = dia(r?.desdeDados) || null;
  const vendasAte = dia(r?.ordensEm) || null;
  const vendas = !!(titulos && vendedores && !divergencia && vendasDesde && vendasDesde <= hoje &&
    objeto(r?.permutaDaOS) && Array.isArray(r?.consultadas));
  const faturamento = !!(vendas && titulos && r?.temPagos === true && objeto(r?.pagosPorOS) &&
    Array.isArray(r?.abertos) && r.abertos.every(objeto) && objeto(c?.entregasPorId));
  const recuperacoesDesde = dia(c?.recuperacoesDesde) || null;
  const recuperacoesAte = dia(c?.recuperacoesAte) || null;
  const recuperacao = !!(titulos && vendedores && !divergencia && objeto(r?.permutaDaOS) && Array.isArray(c?.recuperacoes) &&
    recuperacoesDesde && recuperacoesAte && recuperacoesDesde <= recuperacoesAte);
  // Os créditos alimentam o indicador de recuperação. Sua janela pode
  // atrasar sem impedir a conciliação independente de vencidos e entregas.
  const gravacaoPagos = instante(r?.pagosEm);
  const leituraCreditos = instante(c?.recuperacoesEm);
  const creditosDefasados = recuperacao && gravacaoPagos != null && leituraCreditos != null &&
    Math.abs(gravacaoPagos - leituraCreditos) > VELHO_MIN * 60_000;
  const avisos = [];
  if (!titulos) avisos.push('Consulta de títulos indisponível.');
  if (entregasDefasadas) avisos.push(`As consultas de entregas e de O.S. têm mais de ${VELHO_MIN} minutos de diferença. Atualize a carteira para conciliar os saldos.`);
  else if (divergencia) avisos.push('Os dados vêm de atualizações diferentes. Atualize para conciliar os saldos.');
  else if (!vendedores) avisos.push('Sem acesso às O.S. para identificar vendedores e entregas.');
  else if (!faturamento) avisos.push('Dados insuficientes para calcular o saldo a faturar.');
  if (creditosDefasados) avisos.push('O histórico de créditos está fora de sincronia com as baixas. A recuperação do mês é parcial.');
  const semCarimbo = pares.some(([a, b]) => instante(a) == null || instante(b) == null);
  const semDatas = semCarimbo || [r?.pagosEm, c?.atualizadaEm, c?.completaEm].some(t => instante(t) == null);
  if (faturamento && semDatas) avisos.push('Falta confirmar a data de atualização de uma das fontes.');
  // O ciclo completo é diário. Atualizar apenas o recorte recente pode
  // deixar a entrega de uma venda antiga sem a última alteração do ERP.
  const cargaAntiga = faturamento && dia(c.completaEm) && diasEntre(dia(c.completaEm), hoje) > 1;
  if (cargaAntiga) avisos.push('Sem carga completa de ontem ou de hoje. Entregas antigas podem ter mudado.');
  return {
    titulos, titulosParciais: !titulos, divergencia, faturamento, parcial: !faturamento || semDatas || !!cargaAntiga, vendedores,
    vendas, vendasDesde, vendasAte, vendasParciais: !vendas || semCarimbo || !vendasAte,
    recuperacao, recuperacoesDesde, recuperacoesAte, recuperacoesEm: c?.recuperacoesEm || null,
    recuperacaoParcial: !recuperacao || creditosDefasados || c.recuperacoesParciais !== false || instante(c.recuperacoesEm) == null,
    avisos, semMetadados: 0, entregasEm: c?.atualizadaEm || null, completaEm: c?.completaEm || null,
  };
}

const naoFaturada = new Set(['NAO FATURADA', 'NAO FATURADO']);
const parcial = new Set(['PARCIALMENTE FATURADA', 'PARCIALMENTE FATURADO', 'FATURADA PARCIALMENTE', 'FATURADO PARCIALMENTE']);

// A ordem comercial já é líquida. Não descontar novamente o desconto
// comercial ou somar o sinal a recebimentos que podem incluí-lo.
function apurarEntrega(o, f, resposta, risco, hoje, resultado) {
  const e = o.evidencia;
  const status = chaveCliente(e.statusFinanceiro);
  if (chaveCliente(e.statusOS) !== 'ENTREGUE' || ['FATURADA', 'FATURADO', 'PAGO', 'PAGA'].includes(status)) return;
  const entregueEm = dia(e.entregueEm);
  const linha = {
    id: o.id, numero: o.numero, cliente: o.cliente, clienteChave: o.clienteChave, cnpj: texto(o.cnpj),
    ...responsaveis([o]), valor: centavos(o.valor) == null ? null : o.valor, entregueEm,
    statusFinanceiro: texto(e.statusFinanceiro), conferidaEm: e.conferidaEm,
  };
  const revisar = motivo => resultado.revisao.push({ ...linha, motivo });
  if (risco) return revisar(risco);
  if (!dia(o.data) || dia(o.data) < dia(resposta.desdeDados) || f?.tipo === 'naoConsultada')
    return revisar('Venda fora da cobertura financeira.');
  if (!entregueEm || entregueEm < dia(o.data) || entregueEm > hoje || entregueEm > dia(e.conferidaEm))
    return revisar('Confira o número da O.S. e a data de entrega no ERP.');
  if (!valorValido(o) || centavos(o.sinalPago) == null)
    return revisar('Valor líquido ou sinal da venda sem confirmação.');
  if (!naoFaturada.has(status) && !parcial.has(status) && status !== 'PAGAMENTO SINAL')
    return revisar('Situação do faturamento sem confirmação.');
  if (!f || f.compartilhado || f.incerto || f.tipo === 'semDado')
    return revisar('Confirme os títulos ou pagamentos compartilhados entre O.S.');
  const baixas = resposta.pagosPorOS[o.numero];
  if (baixas !== undefined && (!Array.isArray(baixas) || centavos(baixas[0]) == null))
    return revisar('Valores recebidos sem confirmação.');
  if (status === 'PAGAMENTO SINAL' && !f.sinalPago)
    return revisar('O ERP indica pagamento de sinal, mas falta o valor do sinal.');
  if (parcial.has(status) && !f.aberto && !f.pagoTitulos)
    return revisar('Faturamento parcial sem título identificado.');
  const faturado = centavos(f.recebido) + centavos(f.aberto);
  const saldo = centavos(o.valor) - faturado;
  if (saldo < -tolerancia) return revisar('Títulos e recebimentos superam a venda líquida.');
  if (saldo <= tolerancia) return;
  if (!f.aberto && f.pago && saldo * 100 <= centavos(o.valor) * 2)
    return revisar('Diferença de até 2% sem título. Confira a baixa no ERP.');
  resultado.faturar.push({
    ...linha, dias: diasEntre(entregueEm, hoje), recebido: f.recebido, sinalPago: f.sinalPago,
    aberto: f.aberto, faturado: faturado / 100, saldo: saldo / 100,
    motivo: !faturado ? 'Entregue sem faturamento' : f.aberto || f.pagoTitulos > f.sinalPago
      ? 'Saldo além dos títulos e recebimentos' : 'Saldo após o sinal',
  });
}

function apurarOrdens(indice, resposta, riscos, hoje, cobertura) {
  const resultado = { faturar: [], revisao: [], vendas: [] };
  if (!cobertura.vendas) return resultado;
  const normais = [...indice.unicas.values()].filter(o => !o.cancelada && !o.permuta && o.tipo === 'NORMAL');
  const calculo = cobertura.faturamento
    ? financeiroDasLinhas(normais, dadosDaPorta(resposta), hoje).porNumero : {};
  for (const o of normais) {
    const dataAprovacao = dia(o.dataAprovacao);
    if (indice.consultadas.has(o.numero) && valorValido(o) &&
        dataAprovacao && dataAprovacao <= hoje && dataAprovacao >= cobertura.vendasDesde) {
      resultado.vendas.push({
        id: o.id, numero: o.numero, cliente: o.cliente, clienteChave: o.clienteChave,
        ...responsaveis([o]), dataAprovacao, valor: o.valor,
      });
    } else cobertura.vendasParciais = true;
    const e = o.evidencia;
    if (!objeto(e) || texto(e.numero) !== o.numero || !texto(e.statusOS) ||
        instante(e.conferidaEm) == null || dia(e.conferidaEm) > hoje ||
        (chaveCliente(e.statusOS) === 'ENTREGUE' && !texto(e.statusFinanceiro))) {
      cobertura.semMetadados++;
      continue;
    }
    if (cobertura.faturamento) apurarEntrega(o, calculo[o.numero], resposta, riscos.get(o.numero), hoje, resultado);
  }
  const omitidas = [...indice.impedimentos.keys()].filter(n => !indice.unicas.has(n) || !indice.unicas.get(n).tipo);
  if (omitidas.length) {
    cobertura.vendasParciais = true;
    if (!normais.length) cobertura.faturamento = false;
    cobertura.parcial = true;
    cobertura.avisos.push('O.S. com identificação ambígua ou tipo ausente ficaram fora dos cálculos.');
  }
  if (cobertura.semMetadados) {
    cobertura.parcial = true;
    cobertura.avisos.push(cobertura.semMetadados + ' O.S. sem dados de entrega ou faturamento.');
    if (cobertura.semMetadados === normais.length) cobertura.faturamento = false;
  }
  if (resultado.revisao.length) cobertura.parcial = true;
  return resultado;
}

// A origem já consolida as baixas no dia do crédito. O título pode ter
// pagamentos em dias distintos; seu último pagamento não representa o todo.
function apurarRecuperacoes(indice, resposta, { titulos, excluidos }, hoje, cobertura) {
  if (!cobertura.recuperacao) return [];
  const linhas = [];
  const grupos = agrupar(resposta.cobranca.recuperacoes, p => texto(p?.id));
  const atuais = new Map(titulos.map(t => [t.id, t]));
  let semConfirmacao = 0;
  for (const [id, grupo] of grupos) {
    const p = grupo[0];
    const vinculo = vincular(p || {}, indice);
    const { vendedores, vendedor, clienteChave, numerosOS } = vinculo;
    const ordem = indice.unicas.get(numerosOS[0]);
    const vencimento = dia(p?.vencimento);
    const emAberto = atuais.get(id);
    const os = numerosOS.join(',');
    const porDia = new Map();
    let consistente = id && !excluidos.has(id) && ordem && !vinculo.bloqueio && vencimento && (!emAberto ||
      (emAberto.numerosOS.join(',') === os && emAberto.vencimento === vencimento && !emAberto.bloqueio));
    for (const x of grupo) {
      const em = dia(x?.em), valor = centavos(x?.valor);
      if (!consistente || !valor || !em || em <= vencimento || em > hoje ||
          em < cobertura.recuperacoesDesde || em > cobertura.recuperacoesAte ||
          dia(x.vencimento) !== vencimento || numerosDeOSComercial(x.os).join(',') !== os ||
          (porDia.has(em) && porDia.get(em) !== valor)) {
        consistente = false;
        break;
      }
      porDia.set(em, valor);
    }
    const soma = [...porDia.values()].reduce((s, n) => s + n, 0);
    if (!consistente || (emAberto && soma > centavos(emAberto.pago))) {
      semConfirmacao++;
      continue;
    }
    for (const [em, valor] of porDia) {
      linhas.push({ id, os, em, vencimento, valor: valor / 100, clienteChave, cliente: ordem.cliente, vendedores, vendedor });
    }
  }
  if (semConfirmacao) {
    cobertura.recuperacaoParcial = true;
    cobertura.avisos.push('Há baixas sem confirmação de valor ou de vínculo comercial. Elas ficam fora dos recebimentos.');
  }
  return linhas;
}

export function conciliarCobranca(fontes = {}) {
  const { resposta, config = {}, overrides = {}, dsoHist = [] } = fontes;
  const hoje = dia(fontes.hoje) || formatoBR.format(new Date());
  const dataCorteAtrasados = dia(fontes.corte ?? config.parametros?.dataCorteAtrasados);
  const cobertura = fonteComercial({ ...fontes, hoje });
  const ordens = cobertura.vendedores ? fontes.ordens.filter(objeto) : [];
  if (cobertura.vendedores && ordens.length < fontes.ordens.length) {
    cobertura.vendasParciais = true;
    cobertura.parcial = true;
    if (!ordens.length) cobertura.faturamento = false;
    cobertura.avisos.push('Há registros de venda incompletos.');
  }
  const indice = indexarOrdens(ordens, resposta);
  const normalizados = normalizarTitulos(cobertura.titulos ? fontes.recebiveis : [], indice, hoje);
  if (normalizados.excluidos.size) {
    cobertura.titulosParciais = true;
    cobertura.parcial = true;
    cobertura.avisos.push('Títulos com dados inválidos ou identificadores repetidos ficaram fora da soma.');
  }
  if (cobertura.faturamento) compararParcelas(normalizados, resposta, indice);
  for (const t of normalizados.titulos) {
    const alerta = t.numerosOS.map(n => normalizados.riscos.get(n)).find(Boolean);
    if (alerta && t.numerosOS.length === 1) t.bloqueio ||= alerta;
  }
  const { faturar, revisao, vendas } = apurarOrdens(indice, resposta, normalizados.riscos, hoje, cobertura);
  const recuperacoes = apurarRecuperacoes(indice, resposta, normalizados, hoje, cobertura);
  const cfg = { ...config, parametros: { ...config.parametros, dataCorteAtrasados } };
  const vm = calcContasAtrasadas(normalizados.titulos, overrides || {}, cfg, dsoHist, [], hoje);
  return { vm, titulos: vm.titulos, faturar, revisao, vendas, recuperacoes, cobertura };
}
