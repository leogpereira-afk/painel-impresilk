// O relatório preserva cada título do ERP uma vez. A resposta por O.S.
// serve para apurar o que ainda falta faturar, nunca para somar títulos.
import { numerosDeOSComercial } from '../../../supabase/functions/_shared/vinculo-financeiro-os.mjs';
import { chaveCliente, grupoCliente } from './cobrancas.js';
import { diaValido } from './contatoCobranca.js';
import { TOLERANCIA } from './financeiroOS.js';
import { vendasEmAberto } from './vendasEmAberto.js';

const SEM = 'Sem vendedor identificado';
const VARIOS = 'Vários vendedores';
const LIMITES = [30, 60, 90, 180, 365, Infinity];
// Mesmos limites inclusivos para os indicadores e para a lista que o clique abre.
export const faixaAtraso = atraso => atraso > 0 ? LIMITES.findIndex(limite => atraso <= limite) : -1;
const texto = x => String(x ?? '').trim();
const cents = x => Math.round(Number(x) * 100);
// O ERP marca Pago/Paga quando a O.S. já saiu da fila A faturar.
export const osConstaComoPaga = status => /^PAG[OA]$/.test(chaveCliente(status));
const dia = x => texto(x).slice(0, 10);
const dias = (hoje, data) => Math.round((Date.parse(hoje) - Date.parse(data)) / 86400000);
const comparar = new Intl.Collator('pt-BR', { numeric: true }).compare;
const vazio = () => ({ quantidade: 0, centavos: 0 });
function somar(total, centavos) {
  total.quantidade++;
  total.centavos += centavos;
}

function empresa(o) {
  const nome = texto(o.empresaNome || o.empresa_nome || o.empresa?.nome || (typeof o.empresa === 'string' ? o.empresa : ''));
  const chave = chaveCliente(nome).replaceAll('.', '');
  if (/^IMPRESILK( (C V|COMUNICACAO VISUAL)( LTDA)?)?$/.test(chave)) return 'Impresilk';
  if (/^UNIVERSO( (C V|COMUNICACAO VISUAL)( LTDA)?)?$/.test(chave)) return 'Universo';
  return nome;
}

function agrupar(linhas, ordens = false) {
  const porCliente = new Map(), total = vazio();
  for (const { chave, ...linha } of linhas) {
    let grupo = porCliente.get(chave);
    if (!grupo) {
      grupo = { cliente: linha.cliente, centavos: 0, linhas: [] };
      porCliente.set(chave, grupo);
    }
    grupo.linhas.push(linha);
    grupo.centavos += linha.centavos;
    somar(total, linha.centavos);
  }
  const grupos = [...porCliente.values()].sort((a, b) =>
    b.centavos - a.centavos || comparar(a.cliente, b.cliente));
  for (const g of grupos) {
    g.linhas.sort(ordens
      ? (a, b) => comparar(b.data, a.data) || comparar(b.numero, a.numero)
      : (a, b) => comparar(a.data, b.data) || comparar(a.id, b.id));
  }
  return { ...total, grupos };
}

function indexar(lista, chave) {
  const mapa = new Map();
  for (const item of lista) {
    const k = texto(item?.[chave]);
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(item);
  }
  return mapa;
}

// Resolver o vendedor antes do filtro. Compartilhar uma venda não dá
// direito a incluir o mesmo saldo inteiro em duas carteiras.
function vinculo(numeros, porNumero, cadastro, registro = {}) {
  const ordens = numeros.flatMap(n => porNumero.get(n) || []);
  const completo = numeros.length > 0 && numeros.every(n => porNumero.has(n));
  const nomes = new Set(ordens.map(o => chaveCliente(o.vendedor)));
  const empresas = new Set(ordens.map(empresa));
  const documentos = new Set([...ordens, registro].map(o => texto(o.cnpj).replace(/\D/g, '')).filter(Boolean));
  const conflito = documentos.size > 1;
  const vendedor = !completo || conflito || nomes.has('') || nomes.has('SEM VENDEDOR')
    ? SEM : nomes.size > 1 ? VARIOS : cadastro.get([...nomes][0]) || SEM;
  return {
    vendedor,
    empresa: empresa(registro) || (completo && !conflito && empresas.size === 1 && empresa(ordens[0])) || '—',
    alerta: conflito ? 'Conferir cliente da O.S.' : !completo ? 'Conferir vínculo com a O.S.'
      : vendedor === SEM ? 'Conferir vendedor' : vendedor === VARIOS ? 'Venda compartilhada' : '',
  };
}

export function relatorioCobrancas({ ordens, recebiveis, resposta, hoje, vendedor = '' }) {
  if (!diaValido(hoje)) throw new RangeError('Data de referência inválida.');
  const avisos = new Set();
  const vendas = Array.isArray(ordens) ? ordens : [];
  const titulos = Array.isArray(recebiveis) ? recebiveis : [];
  const entrega = o => resposta?.cobranca?.entregasPorId?.[o.id];
  const cancelada = o => o.cancelada || /cancel/i.test(o.status || '') || /cancel/i.test(entrega(o)?.statusOS || '');
  const normais = vendas.filter(o => o && !cancelada(o) && chaveCliente(o.tipo) === 'NORMAL' && /^\d{1,12}$/.test(texto(o.numero)));
  const porNumero = indexar(normais, 'numero');
  const cadastro = new Map();
  for (const o of normais) {
    const nome = texto(o.vendedor).replace(/\s+/g, ' ');
    if (nome && !cadastro.has(chaveCliente(nome))) cadastro.set(chaveCliente(nome), nome);
  }
  const opcoes = new Set();
  const filtro = nome => {
    opcoes.add(nome);
    return !vendedor || chaveCliente(vendedor) === chaveCliente(nome);
  };
  const vencidos = [], hojeTitulos = [], proximos = [], os = [];
  const parciais = vazio(), internas = vazio(), pagas = vazio();
  const faixas = LIMITES.map((limite, i) => ({
    nome: limite === Infinity ? 'Mais de 365 dias' : ((LIMITES[i - 1] || 0) + 1) + ' a ' + limite + ' dias',
    ...vazio(),
  }));
  const disponivel = Array.isArray(ordens) && Array.isArray(recebiveis) && resposta?.temPagos === true &&
    Array.isArray(resposta.abertos) && resposta.pagosPorOS && resposta.permutaDaOS;
  if (!Array.isArray(recebiveis)) avisos.add('A consulta de títulos está indisponível.');
  if (!disponivel) avisos.add('Faltam dados para conferir os pedidos sem faturamento.');
  const resumo = disponivel ? vendasEmAberto(normais, resposta, { hoje }) : null;
  const saldos = new Map(resumo?.linhas.map(l => [l.numero, l]));
  const parcelas = indexar(Array.isArray(resposta?.abertos) ? resposta.abertos : [], 'id');
  const semRateio = new Set(Array.isArray(resposta?.semRateio) ? resposta.semRateio.map(texto) : []);
  const divergentes = new Set();
  const conferir = (numeros, motivo) => {
    for (const n of numeros) divergentes.add(n);
    avisos.add(motivo);
  };

  for (const [id, grupo] of indexar(titulos, 'id')) {
    const t = grupo[0];
    const numeros = numerosDeOSComercial(t?.os);
    const partes = parcelas.get(id) || [];
    parcelas.delete(id);
    const data = dia(t?.vencimento), centavos = cents(t?.valor);
    // Uma repetição integral não aumenta o saldo. Dados conflitantes
    // para o mesmo ID exigem conferência, sem escolher a maior parcela.
    const conflito = grupo.some(x => ['os', 'vencimento', 'valor', 'pago', 'cliente', 'cnpj', 'nf', 'situacao', 'cancelada']
      .some(k => texto(x?.[k]) !== texto(t?.[k])));
    if (!id || conflito || !diaValido(data) || !Number.isSafeInteger(centavos) || t?.valor == null ||
        chaveCliente(t.situacao) === 'REVISAR') {
      conferir(grupo.flatMap(x => numerosDeOSComercial(x?.os)), 'Há títulos com dados incompletos ou divergentes fora dos totais.');
      continue;
    }
    if (t.cancelada || centavos <= 0 || !['', 'ABERTO', 'EM ABERTO', 'VENCIDO', 'PENDENTE'].includes(chaveCliente(t.situacao))) continue;
    // Em descrições como “OS 1234 5678” o extrator comercial reconhece
    // só a primeira referência. A porta bloqueia esse rateio. Não atribuir
    // ao primeiro vendedor um título que ficou sem parcelas individuais.
    const semVinculo = !partes.length && numeros.some(n => semRateio.has(n));
    const responsavel = vinculo(semVinculo ? [] : numeros, porNumero, cadastro, t);
    const alertas = new Set();
    if (responsavel.alerta) alertas.add(responsavel.alerta);
    if (numeros.some(n => semRateio.has(n)) || partes.some(p => p.incerto) || numeros.some(n => saldos.get(n)?.incerto)) {
      alertas.add('Conferir rateio');
    }
    // Os dois lotes podem ter sido lidos em momentos diferentes. Uma
    // parcela ausente no financeiro não pode reaparecer como não faturada.
    if (disponivel && numeros.some(n => porNumero.has(n))) {
      const soma = partes.reduce((s, p) => s + cents(p.valor), 0);
      const refs = new Set(partes.map(p => texto(p.os)));
      if (soma !== centavos || refs.size !== numeros.length || partes.length !== refs.size ||
          partes.some(p => p.vencimento && dia(p.vencimento) !== data) || numeros.some(n => !refs.has(n)) ||
          partes.reduce((s, p) => s + cents(p.pago ?? 0), 0) !== cents(t.pago ?? 0)) {
        conferir([...numeros, ...refs], 'Há parcelas sem conciliação entre títulos e O.S. Confira antes de cobrar.');
        alertas.add('Conferir parcelas');
      }
    }
    if ((t.valorTitulo != null && cents(t.valorTitulo) !== centavos + cents(t.pago ?? 0)) ||
        numeros.some(n => {
          const l = saldos.get(n);
          return l && cents(l.recebido) + cents(l.saldo) > cents(l.valor) + cents(TOLERANCIA);
        })) alertas.add('Conferir valores pagos e em aberto');
    for (const n of numeros) {
      for (const o of porNumero.get(n) || []) {
        if (resposta?.permutaDaOS?.[o.id]) alertas.add('Conferir permuta');
        if (osConstaComoPaga(entrega(o)?.statusFinanceiro)) alertas.add('O.S. consta como paga');
      }
    }
    const atraso = dias(hoje, data);
    if (atraso < -7 || !filtro(responsavel.vendedor)) continue;
    const linha = {
      // O campo de origem também aceita descrições livres e dados pessoais.
      // Exibir apenas os números de serviço e notas reconhecíveis.
      id, os: semVinculo ? '' : numeros.filter(n=>n.length<=9).join('-'),
      nf: /^[a-z0-9./-]{1,24}$/i.test(texto(t.nf)) ? texto(t.nf) : '', empresa: responsavel.empresa, chave: grupoCliente(t),
      cliente: texto(t.cliente) || 'Cliente não identificado', vendedor: responsavel.vendedor,
      data, dias: atraso, centavos, alerta: [...alertas].join(' · '),
    };
    if (atraso > 0) {
      vencidos.push(linha);
      somar(faixas[faixaAtraso(atraso)], centavos);
    } else if (!atraso) hojeTitulos.push(linha);
    else proximos.push(linha);
  }
  for (const partes of parcelas.values()) {
    conferir(partes.map(p => texto(p.os)), 'Há parcelas sem conciliação entre títulos e O.S. Confira antes de cobrar.');
  }
  if (resumo?.fora.naoConsultadas.n || resumo?.fora.semDado.n) avisos.add('Há O.S. sem cobertura do histórico de pagamentos.');
  if (resumo?.gruposSemRateio.length) avisos.add('Saldos sem rateio confirmado estão fora dos pedidos a faturar.');

  // Diferenças de baixa pequenas também são parciais, separadas das
  // vendas sem nenhum recebimento. Não entram no total a cobrar.
  for (const l of [...saldos.values(), ...(resumo?.conferir || [])]) {
    const centavos = cents(l.semTitulo ?? l.diferenca);
    if (!(centavos > 0) || divergentes.has(l.numero)) continue;
    const origens = porNumero.get(l.numero);
    const resp = vinculo([l.numero], porNumero, cadastro);
    if (!filtro(resp.vendedor)) continue;
    if (l.recebido > 0) {
      somar(parciais, centavos);
      continue;
    }
    if (!diaValido(l.data) || l.data > hoje || (resposta.desdeDados && l.data < resposta.desdeDados) ||
        origens.some(o => o.valorConfirmado === false)) {
      avisos.add('Pedidos sem valor confirmado ou sem data coberta pelo histórico estão fora do total.');
      continue;
    }
    // Sem título e sem recebimento, mas o ERP já deu a O.S. como paga:
    // ela saiu de A faturar e não deve inflar a lista nem os totais.
    if (origens.some(o => osConstaComoPaga(entrega(o)?.statusFinanceiro))) {
      somar(pagas, centavos);
      continue;
    }
    const interna = origens.every(o => o.interna === true || entrega(o)?.interna === true ||
      empresa({ empresa: o.cliente }) === 'Impresilk');
    const alertas = [resp.alerta];
    if (l.numeroRepetido) alertas.push('Número de O.S. repetido');
    if (l.incerto) alertas.push('Conferir rateio');
    if (origens.some(o => o.sinalPago === null)) alertas.push('Conferir sinal no pedido');
    os.push({
      numero: l.numero, empresa: resp.empresa, chave: grupoCliente(l), cliente: l.cliente, vendedor: resp.vendedor,
      data: l.data, dias: dias(hoje, l.data), centavos, interna, alerta: alertas.filter(Boolean).join(' · '),
    });
    if (interna) somar(internas, centavos);
  }
  return {
    hoje, vendedor, vendedores: [...opcoes].sort(comparar), vencidos: agrupar(vencidos), os: agrupar(os, true),
    hojeTitulos: agrupar(hojeTitulos), proximos: agrupar(proximos), parciais, internas, pagas, faixas, avisos: [...avisos],
  };
}
