import { diaValido } from "./contatoCobranca.js";

/* A CARTEIRA DE COBRANÇA: um cartão por cliente que deve, com o que já foi
 * tentado.
 *
 * A tela de Contas Atrasadas responde "quem deve". A pergunta que trava a
 * cobrança é outra: "o que eu já tentei com esse aqui". Ligar de novo sem
 * saber que o cliente prometeu pagar dia 20 queima a relação e o tempo -- e é
 * exatamente o que acontece quando o histórico mora na cabeça de quem ligou.
 *
 * Este arquivo junta as duas metades: os títulos vencidos (do ERP) e os
 * chamados (o que a direção registrou). Sem rede nenhuma, para poder ser
 * testado.
 */

const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** Nome de cliente comparável: sem acento, sem caixa, sem espaço dobrado. */
export function chaveCliente(nome) {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/* Os estados em que uma conversa de cobrança termina. São poucos de propósito:
   lista longa vira campo que ninguém preenche igual duas vezes, e aí não dá
   para filtrar nem contar. `promessa` é o único que pede data. */
export const SITUACOES = [
  { id: "prometeu", rotulo: "Prometeu pagar", pedeData: true, tom: "ok" },
  { id: "negociar", rotulo: "Quer negociar", pedeData: false, tom: "warn" },
  { id: "contestou", rotulo: "Contesta a cobrança", pedeData: false, tom: "bad" },
  { id: "semResposta", rotulo: "Não atendeu / sem retorno", pedeData: false, tom: "neutral" },
  { id: "pagou", rotulo: "Disse que já pagou", pedeData: false, tom: "brand" },
];

export const CANAIS = ["Ligação", "WhatsApp", "E-mail", "Presencial"];

const situacaoDe = (id) => SITUACOES.find((s) => s.id === id) || null;

const diaBrasilia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const instante = (evento) => Date.parse(evento.em) || 0;
const ordenarDia = (ch) => diaValido(ch.data) ? ch.data
  : instante(ch) ? diaBrasilia.format(instante(ch)) : "";

function diaInformado(valor) {
  const s = String(valor ?? "").trim();
  if (/^\d{4}-\d\d-\d\dT/.test(s) && diaValido(s.slice(0, 10)) && Number.isFinite(Date.parse(s))) {
    return diaBrasilia.format(new Date(s));
  }
  return s;
}

/** O dia da ligação prevalece. No mesmo dia, desempatar pelo instante do
 * servidor, já que a ordem das chaves de um objeto JSON não é cronológica. */
export function chamadosDoCliente(registro) {
  return Object.entries(registro?.chamados || {})
    .map(([id, c]) => ({
      id,
      data: diaInformado(c?.data),
      canal: String(c?.canal ?? ""),
      contato: String(c?.contato ?? ""),
      resumo: String(c?.resumo ?? ""),
      situacao: String(c?.situacao ?? ""),
      promessa: diaInformado(c?.promessa),
      quemNome: String(c?.quemNome ?? c?.quem ?? ""),
      em: String(c?.em ?? ""),
    }))
    .sort((a, b) => ordenarDia(b).localeCompare(ordenarDia(a)) ||
      instante(b) - instante(a) || a.id.localeCompare(b.id));
}

// clienteChave identifica o grupo no relatório. Somente o nome normalizado
// identifica um diário existente no banco. Não migrar nem mesclar diários aqui.
export function grupoCliente(t) {
  const doc = String(t.cnpj ?? "").replace(/\D/g, "");
  return t.clienteChave || ([11, 14].includes(doc.length) ? "doc:" + doc : "nome:" + chaveCliente(t.cliente));
}

function agruparClientes(titulos) {
  const grupos = new Map();
  const porNome = new Map();
  for (const t of titulos || []) {
    const nome = String(t?.cliente ?? "").trim();
    if (!nome && !t?.clienteChave) continue;
    const chave = chaveCliente(nome);
    const clienteChave = grupoCliente(t);
    if (!grupos.has(clienteChave)) {
      grupos.set(clienteChave, {
        clienteChave, chave, cliente: nome || "Cliente não identificado", ambiguo: false,
        qtd: 0, valor: 0, maiorAtraso: 0, titulos: [],
      });
    }
    const c = grupos.get(clienteChave);
    const anterior = porNome.get(chave);
    if (anterior && anterior !== c) anterior.ambiguo = c.ambiguo = true;
    porNome.set(chave, c);
    if (!chave || chave === "CLIENTE" || chave === "CLIENTE NAO IDENTIFICADO" ||
        chave !== c.chave || t.ambiguo || String(clienteChave).startsWith("titulo:")) c.ambiguo = true;
    c.qtd++;
    c.valor += Math.round(num(t.valor) * 100);
    c.maiorAtraso = Math.max(c.maiorAtraso, num(t.dias));
    c.titulos.push(t);
  }
  return grupos.values();
}

// O chamado antigo era do cliente, não de um título. Exigimos algum título
// existente no dia do contato. Sem emissão, o vencimento serve como evidência.
// Só na interface legada há registros sem nenhuma dessas duas datas.
function daMesmaEpoca(ch, titulos) {
  return titulos.some(t => {
    if (diaValido(t.emissao)) return t.emissao <= ch.data;
    if (diaValido(t.vencimento)) return t.vencimento <= ch.data;
    return !t.emissao && !t.vencimento;
  });
}

const mapa = obj => !!obj && typeof obj === "object" && !Array.isArray(obj);
function anexarDiario(c, cobrancas, hoje, marcas) {
  const chave = c.ambiguo ? null : c.chave;
  const reg = chave && mapa(cobrancas) && Object.hasOwn(cobrancas, chave) ? cobrancas[chave] : {};
  const disponivel = !!chave && mapa(cobrancas) && mapa(reg) && (reg.chamados == null || mapa(reg.chamados));
  const chamados = disponivel ? chamadosDoCliente(reg) : [];
  const ultimo = chamados[0] || null;
  // A anotação "Cobrado" indica tentativa, mas não substitui um desfecho.
  const tentativa = chamados.find(ch => ch.situacao) || null;
  // Não atender a uma ligação não desfaz uma promessa nem resolve uma disputa.
  const anteriorComResposta = tentativa?.situacao === "semResposta" &&
    chamados.find(ch => ch.situacao && ch.situacao !== "semResposta");
  const informado = ["prometeu", "pagou", "contestou"].includes(anteriorComResposta?.situacao)
    ? anteriorComResposta : tentativa;
  const valido = ch => diaValido(ch?.data) && ch.data <= hoje;
  const dataIncerta = !!((ultimo && !valido(ultimo)) || (informado && !valido(informado)));
  const anterior = !!(valido(informado) && !daMesmaEpoca(informado, c.titulos));
  const promessaInvalida = informado?.situacao === "prometeu" &&
    (!diaValido(informado.promessa) || informado.promessa < informado.data);
  const desfecho = anterior || dataIncerta || promessaInvalida || !informado ? null
    : informado.situacao === "prometeu" ? informado : { ...informado, promessa: "" };
  const situacao = situacaoDe(desfecho?.situacao);
  const promessaVencida = desfecho?.situacao === "prometeu" && desfecho.promessa < hoje;

  // A marcação e o eco no diário são salvos por caminhos diferentes.
  const marcados = marcas?.get(c.clienteChave) ?? c.titulos.filter(t => t.cobrado);
  const marcaInvalida = marcados.some(t => t.cobradoHa != null &&
    (!Number.isInteger(t.cobradoHa) || t.cobradoHa < 0));
  const intervalos = marcados.map(t => t.cobradoHa).filter(n => Number.isInteger(n) && n >= 0);
  if (valido(ultimo)) intervalos.push(diasEntre(ultimo.data, hoje));
  return {
    ...c, chave, chaveDiario: chave, diarioDisponivel: disponivel, valor: c.valor / 100,
    prioridade: !disponivel ? null : ["alta", "baixa"].includes(reg.prioridade) ? reg.prioridade : "normal",
    desfecho, chamados, ultimo,
    situacaoRotulo: situacao?.rotulo || null,
    situacaoTom: situacao?.tom || "neutral",
    promessaVencida: disponivel ? promessaVencida : null,
    semChamado: disponivel ? !chamados.length && !marcados.length : null,
    diasSemContato: disponivel && intervalos.length ? Math.min(...intervalos) : null,
    revisarHistorico: dataIncerta || marcaInvalida || !!promessaInvalida || !!(informado && !situacaoDe(informado.situacao)),
    desfechoAnterior: anterior,
  };
}

// O mapa opcional reúne tentativas de toda a carteira ativa por cliente,
// inclusive de títulos que ficaram fora de um filtro de vendedor ou período.
export function carteiraDeCobranca(titulos, cobrancas, hoje, marcas) {
  const cartoes = Array.from(agruparClientes(titulos), c => anexarDiario(c, cobrancas, hoje, marcas));
  return ordenarCarteira(cartoes, "acao");
}

/* AS ORDENS POSSÍVEIS. `acao` é o padrão e é opinião: primeiro quem tem
   promessa vencida a conferir, depois quem nunca foi
   chamado, e só então o resto por valor. Ordenar só por dinheiro põe no topo o
   cliente com quem se falou ontem.

   As outras existem porque a pergunta muda: numa manhã de cobrança grande vale
   o valor; numa faxina de carteira vale o número de títulos; para achar quem
   está esquecido vale o tempo sem contato. */
export const ORDENS = [
  { id: "prioridade", rotulo: "Prioridade definida" },
  { id: "acao", rotulo: "O que fazer agora" },
  { id: "valor", rotulo: "Maior valor" },
  { id: "titulos", rotulo: "Mais títulos" },
  { id: "atraso", rotulo: "Maior atraso" },
  { id: "recente", rotulo: "Contato mais recente" },
  { id: "esquecido", rotulo: "Mais tempo sem contato" },
];

export function ordenarCarteira(cartoes, ordem) {
  const c = [...cartoes];
  /* Quem NUNCA foi contatado não tem "há quantos dias": em `recente` ele vai
     para o fim (não há contato para ser recente) e em `esquecido` vai para o
     COMEÇO, porque zero contato é o esquecimento máximo. Tratar null como zero
     inverteria os dois. */
  const semContatoNoFim = (x) => (x.diasSemContato === null ? Number.POSITIVE_INFINITY : x.diasSemContato);
  switch (ordem) {
    case "prioridade": return ordenarCarteira(c, "acao").sort((a, b) => ({alta:0,normal:1,baixa:2}[a.prioridade || "normal"]) - ({alta:0,normal:1,baixa:2}[b.prioridade || "normal"]));
    case "valor":     return c.sort((a, b) => b.valor - a.valor);
    case "titulos":   return c.sort((a, b) => b.qtd - a.qtd || b.valor - a.valor);
    case "atraso":    return c.sort((a, b) => b.maiorAtraso - a.maiorAtraso || b.valor - a.valor);
    case "recente":   return c.sort((a, b) => semContatoNoFim(a) - semContatoNoFim(b) || b.valor - a.valor);
    case "esquecido": return c.sort((a, b) => semContatoNoFim(b) - semContatoNoFim(a) || b.valor - a.valor);
    default:
      return c.sort((a, b) => {
        if (!!a.promessaVencida !== !!b.promessaVencida) return a.promessaVencida ? -1 : 1;
        if (!!a.semChamado !== !!b.semChamado) return a.semChamado ? -1 : 1;
        return b.valor - a.valor;
      });
  }
}

/* O RECORTE: nome do cliente e janela de vencimento.
 *
 * O filtro de data corta TÍTULOS, e o cartão é recontado com o que sobrou --
 * não é um filtro de cartões. Se ele apenas escondesse clientes, o valor
 * mostrado continuaria sendo o da dívida inteira e a soma da tela não fecharia
 * com a lista. Cliente que fica sem nenhum título no período sai. */
export function filtrarCarteira(cartoes, { termo = "", de = "", ate = "" } = {}) {
  const t = chaveCliente(termo);
  const recorta = de || ate;
  let fora = cartoes;
  if (t.length >= 2) fora = fora.filter((c) => chaveCliente(c.cliente).includes(t));
  if (!recorta) return fora;

  return fora
    .map((c) => {
      const titulos = c.titulos.filter((x) => {
        const v = String(x?.vencimento ?? "").slice(0, 10);
        if (!v) return false;
        if (de && v < de) return false;
        if (ate && v > ate) return false;
        return true;
      });
      if (!titulos.length) return null;
      const anterior = c.desfecho && !daMesmaEpoca(c.desfecho, titulos);
      return {
        ...c,
        ...(anterior ? {
          desfecho: null, situacaoRotulo: null, situacaoTom: "neutral", promessaVencida: false, desfechoAnterior: true,
        } : {}),
        titulos,
        qtd: titulos.length,
        valor: titulos.reduce((s, x) => s + Math.round(num(x.valor) * 100), 0) / 100,
        maiorAtraso: titulos.reduce((m, x) => Math.max(m, num(x.dias)), 0),
      };
    })
    .filter(Boolean);
}

function diasEntre(de, ate) {
  const a = new Date(`${de}T12:00:00Z`);
  const b = new Date(`${ate}T12:00:00Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000);
}

/* O RESUMO DA CARTEIRA, para os números do topo. Cada um responde a uma
   pergunta que muda o que se faz agora -- não são três jeitos de somar a mesma
   dívida. */
export function resumoDaCarteira(cartoes) {
  const r = {
    clientes: cartoes.length,
    total: 0,
    // A promessa vencida exige verificar o recebimento.
    quebradas: 0, valorQuebrado: 0,
    // Nunca foi chamado: a cobrança nem começou.
    semChamado: 0, valorSemChamado: 0,
    // Prometeu e a data ainda não chegou: não ligar, esperar.
    aguardando: 0, valorAguardando: 0,
    /* O QUARTO NÚMERO: em conversa (negociando, contestou, não atendeu,
       prometeu sem data). Sem ele os três cards não somavam o total da
       carteira -- o CEO somava de cabeça e não fechava, e a diferença ficava
       sem nome. Cada diário identificável cai em um dos quatro grupos. */
    emConversa: 0, valorEmConversa: 0,
    semHistorico: 0, valorSemHistorico: 0,
  };
  for (const c of cartoes) {
    const centavos = Math.round(c.valor * 100);
    r.total += centavos;
    if (c.diarioDisponivel === false) { r.semHistorico += 1; r.valorSemHistorico += centavos; }
    else if (c.promessaVencida) { r.quebradas += 1; r.valorQuebrado += centavos; }
    else if (c.semChamado) { r.semChamado += 1; r.valorSemChamado += centavos; }
    else if (c.desfecho?.situacao === "prometeu" && c.desfecho.promessa) {
      r.aguardando += 1; r.valorAguardando += centavos;
    } else { r.emConversa += 1; r.valorEmConversa += centavos; }
  }
  for (const k of ["total", "valorQuebrado", "valorSemChamado", "valorAguardando", "valorEmConversa", "valorSemHistorico"]) r[k] /= 100;
  return r;
}
