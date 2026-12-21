import {dataAprovacaoComercial} from '../../supabase/functions/_shared/vendas-aprovadas.mjs';
// ============================================================================
// Etapas da carga do Mubisys: buscam no ERP e normalizam recebiveis, contas a
// pagar, bancos, orcamentos e O.S. para o cache do painel.
//
// Quem roda e scripts/carregar-cache.mjs, no workflow "Cache do Mubisys" (a
// cada 20 minutos), e quem grava o resultado e a Edge Function painel-cache.
// A carga fica fora das Edge Functions de proposito: ela leva MINUTOS e uma
// Edge Function morre em 150s.
//
// Sao ~600 linhas de regra afinada no ar (janela de vencidos que escondia
// R$ 52 mil de calote, rateio das unioes de itens que inflava 23% do
// faturamento, DSO com corte). Mexer aqui mexe no painel inteiro.
// ============================================================================

import { mubiGetTudo, hojeMais, num } from "./mubi.js";
import { selecionarBaixasReceber } from './cobranca-cache.mjs';

// ---- normalizacoes (campos reais do Mubisys, confirmados em 2026-07-14) ----

// `empresa` é texto nas respostas medidas de O.S. e orçamento (11/10/2026).
// A conta da API pode conter mais de uma empresa. Nunca inferir a emissora
// pelo cliente, vendedor ou credencial; ID não é fornecido por este contrato.
// Chave ausente distingue cargas antigas de uma origem explicitamente vazia.
function empresaDaOrigem(registro) {
  if (!Object.hasOwn(registro, 'empresa')) return {};
  return { empresaNome: typeof registro.empresa === 'string' ? registro.empresa.trim().slice(0, 180) || null : null, empresaId: null };
}

/* O CONTROLE: quanto cada fonte ABATEU nesta carga.
 *
 * Existe porque este defeito ja apareceu TRES vezes, em tres lugares, com a
 * mesma cara: o painel usando o valor CHEIO onde a realidade e o liquido --
 * a O.S. sem o desconto (R$ 1,9 milhao), o recebivel sem o pagamento parcial
 * (R$ 41 mil), o orcamento sem o desconto (R$ 27 mil so em 2026). Todas as
 * tres passaram batido porque o numero errado era PLAUSIVEL: ninguem olha um
 * total e sabe que ele deveria ser menor.
 *
 * A conferencia nao tenta adivinhar o certo -- ela CONTA quanto foi abatido e
 * grava no `status`. Se um dia alguem voltar a usar o campo cheio, o numero
 * vira zero, e zero num campo que sempre teve valor e a denuncia. Uma tela que
 * mostra "abatidos R$ 0,00 em 0 titulos" na semana seguinte a "R$ 41 mil em 11"
 * diz sozinha o que aconteceu.
 *
 * Nao derruba a carga: e um TERMOMETRO, nao uma trava. Recusar a carga porque a
 * contagem mudou trocaria um erro silencioso por um painel vazio. */
export function conferirAbatimentos({ recebiveis = [], pagar = [], ordens = [], orcamentos = [] }) {
  const cem = (n) => Math.round(n * 100) / 100;
  const conta = (lista, campo) => {
    const comAbate = lista.filter((x) => num(x?.[campo]) > 0);
    return {
      total: lista.length,
      abatidos: comAbate.length,
      valor: cem(comAbate.reduce((s, x) => s + num(x[campo]), 0)),
    };
  };
  return {
    // Titulo pago em parte: o que sobrou e o que se cobra.
    recebiveis: conta(recebiveis, "pago"),
    pagar: conta(pagar, "pago"),
    // O.S. e orcamento: desconto no cabecalho do ERP.
    ordens: conta(ordens, "desconto"),
    orcamentos: conta(orcamentos, "desconto"),
  };
}

/* O QUE AINDA SE DEVE NUM TITULO: o valor menos o que ja foi pago.
 *
 * Serve a receber E a pagar -- sao o mesmo formato no ERP. Existe como funcao
 * para a regra ter UM dono: em 19/08/2026 o contas a receber somava R$ 41 mil
 * que os clientes ja tinham pago, e o contas a pagar tinha o mesmo defeito
 * apenas dormindo, porque nenhuma conta estava parcelada naquele dia.
 *
 * O PAGO VEM DA LISTA. `valor_pagamento` (topo) as vezes vem zerado e as vezes
 * traz so a ULTIMA parcela: num titulo real da VITTASAUDE ele dizia 1.500 e a
 * lista somava 4.500. O topo entra so como rede, quando a lista nao veio.
 *
 * NUNCA NEGATIVO: pagar mais que o titulo (juros e multa por fora) deixa saldo
 * ZERO. Negativo viraria credito que a tela somaria ao contrario. */
function restaDoTitulo(t) {
  const titulo = num(t?.valor_titulo);
  const lista = Array.isArray(t?.pagamentos) ? t.pagamentos : [];
  const somaLista = lista.reduce((s, p) => s + num(p?.valor), 0);
  const pago = Math.round((somaLista || num(t?.valor_pagamento)) * 100) / 100;
  return { titulo, pago, valor: Math.max(0, Math.round((titulo - pago) * 100) / 100) };
}

/* O QUE O CLIENTE AINDA DEVE -- não o valor do título.
 *
 * Um título vencido pode já ter sido pago EM PARTE, e continua VENCIDO no ERP
 * com o `valor_titulo` cheio. Conferido contra o ERP em 19/08/2026: 11 dos 146
 * vencidos tinham pagamento parcial, e não eram trocados --
 *
 *   ZEROTRINTAEOITOBURGUER  28.000 pagou 21.000  resta   7.000
 *   FCO UNIDADE 1           16.000 pagou  5.333  resta  10.667
 *   VINICIUS L. DE LEMOS     7.500 pagou  4.500  resta   3.000
 *
 * -- e o painel cobrava o valor cheio dos três. Ligar para o cliente pedindo
 * R$ 28 mil quando ele deve R$ 7 mil é o pior erro que esta tela pode cometer.
 *
 * O PAGO VEM DA LISTA `pagamentos[]`, não de `valor_pagamento`. O campo do topo
 * às vezes vem zerado e às vezes traz só a ÚLTIMA parcela: na VITTASAUDE ele
 * diz 1.500 e a lista soma 4.500. A agregação do fluxo realizado já tinha
 * descoberto isso e percorre a lista; aqui era o único lugar que ainda não.
 *
 * `valorTitulo` e `pago` ficam gravados ao lado do resultado pelo mesmo motivo
 * do bruto/desconto da O.S.: guardar só o líquido faz a conta virar um número
 * de origem desconhecida, e é assim que um erro destes dura meses.
 */
export function normRecebivel(r, i) {
  return montarRecebivel(r, i, selecionarBaixasReceber(r));
}

function montarRecebivel(r, i, baixas) {
  // Apenas entradas. A conta a pagar mantém a seleção de parcelas própria.
  // Uma baixa cancelada não volta a entrar pelo valor obsoleto do cabeçalho.
  const { titulo, pago, valor: resta } = !baixas
    ? { titulo: num(r.valor_titulo), pago: null, valor: null }
    : restaDoTitulo({ ...r, pagamentos: baixas.pagamentos,
      valor_pagamento: baixas.canceladas ? 0 : r.valor_pagamento });
  return {
    id: String(r.id ?? `rec-${i}`),
    ...empresaDaOrigem(r),
    cliente: String(r.origem || "Cliente"),
    cnpj: String(r.origem_cnpj || ""),
    nf: String(r.numero_nota_fiscal || ""),
    os: String(r.despesa || ""),
    valor: resta,
    valorTitulo: titulo,
    pago,
    emissao: String(r.data_despesa || r.data_cadastro || ""),
    vencimento: String(r.data_vencimento || ""),
    situacao: baixas ? "aberto" : "revisar",
  };
}

const mesmoTitulo = (a, b) => ['cliente', 'cnpj', 'os', 'nf', 'vencimento', 'emissao', 'valorTitulo']
  .every(k => a[k] === b[k]);

// O mesmo título pode vir em duas páginas ou em vencidos e pendentes.
// Manter a primeira ou a última cópia só é seguro se ambas concordarem.
export function loteRecebiveis(brutos) {
  const porId = new Map();
  return brutos.map((bruto, i) => {
    const baixas = selecionarBaixasReceber(bruto);
    const titulo = montarRecebivel(bruto, i, baixas);
    // O mapa de quitados usa essa data para conferir estornos na janela
    // semanal. A lista tem preferência sobre o último valor do cabeçalho.
    const em = baixas?.pagamentos.map(p => String(p?.data_pagamento || p?.data_credito || ''))
      .filter(Boolean).sort().pop()
      || (baixas?.canceladas ? '' : String(bruto.data_pagamento || bruto.data_credito || '').slice(0, 10));
    const linha = { bruto, titulo, baixas, em };
    const anterior = porId.get(titulo.id);
    const outra = anterior?.titulo;
    if (outra && (!mesmoTitulo(outra, titulo) || outra.valor !== titulo.valor || outra.pago !== titulo.pago
      || anterior.em.slice(0, 10) !== em.slice(0, 10))) {
      for (const t of [outra, titulo]) {
        t.valor = null;
        t.pago = null;
        t.situacao = 'revisar';
      }
    }
    if (!outra) porId.set(titulo.id, linha);
    return linha;
  });
}

export function normPagar(s, i) {
  // origem = nome do credor (PREFEITURA, SIMPLES NACIONAL, um colaborador...);
  // despesa = o que e (IPTU, DARF). A tela precisa dos dois: o nome era jogado
  // fora e a busca por "fornecedor" nunca casava.
  const fornecedor = String(s.origem || "").trim();
  const despesa = String(s.despesa || s.descricao || "").trim();
  return {
    id: String(s.id ?? `pag-${i}`),
    fornecedor: fornecedor || "Sem credor",
    descricao: despesa || fornecedor || "Saida",
    categoria: String(s.centro_custo || s.tipo || "Fornecedor"),
    /* O QUE AINDA FALTA PAGAR, pela mesma regra do contas a receber: o titulo
       menos o que ja foi pago. Em 19/08/2026 nenhuma conta a pagar tinha
       pagamento parcial -- mas o endpoint e o MESMO (`pagamentos[]`, e o
       `valor_pagamento` do topo com a mesma armadilha da ultima parcela). Ficar
       certo por sorte nao e ficar certo: no dia em que aparecer o primeiro
       parcelado, o fluxo de caixa passaria a projetar saida a mais em silencio. */
    valor: restaDoTitulo(s).valor,
    valorTitulo: restaDoTitulo(s).titulo,
    pago: restaDoTitulo(s).pago,
    vencimento: String(s.data_vencimento || ""),
    tipo: "pagar",
  };
}

const normProvisao = (categoria) => (s, i) => ({
  id: String(s.id ?? `prov-${i}`),
  fornecedor: String(s.cap_origem || s.origem || "").trim() || categoria,
  descricao: String(s.cap_despesa || s.cap_descricao || categoria),
  categoria,
  valor: num(s.cap_valor),
  vencimento: String(s.cap_vencimento || ""),
  tipo: "provisao",
});

// Telefone pronto para o link do WhatsApp: so digitos, com o 55 na frente.
// O ERP grava em formatos variados ("+5538988276091", "553884159655").
function celularWa(bruto) {
  const d = String(bruto || "").replace(/\D/g, "");
  if (d.length < 10) return ""; // curto demais para ser um telefone util
  return d.startsWith("55") ? d : `55${d}`;
}

// Melhor contato do cliente: o primeiro ativo que tenha celular. Sem isso o
// vendedor nao tem como agir a partir da tela.
function melhorContato(lista) {
  const cs = Array.isArray(lista) ? lista : [];
  const bom =
    cs.find((c) => celularWa(c?.celular) && String(c?.status || "").toLowerCase() === "ativo") ||
    cs.find((c) => celularWa(c?.celular)) ||
    cs[0];
  if (!bom) return { contatoNome: "", celular: "", email: "" };
  return {
    // O ERP as vezes guarda o nome com aspas e emoji no meio.
    contatoNome: String(bom.nome_contato || "").replace(/["]/g, "").trim(),
    celular: celularWa(bom.celular),
    email: String(bom.email || "").trim(),
  };
}

// Um estado novo do ERP precisa de conferência, nunca de aprovação presumida.
// Após a conversão em O.S., o ERP também retorna estes estados operacionais.
// Lista conferida com O.S. de mesmo ID/cliente na carga real de 07/10/2026.
const SITUACAO_ORCAMENTO = new Map([
  ["ABERTO", "aberto"], ["EM ABERTO", "aberto"],
  ["APROVADO", "ganho"],
  ["ENTREGUE", "ganho"], ["EM PRODUÇÃO", "ganho"],
  ["CONCLUÍDA", "ganho"], ["ORDEM DE SERVIÇO", "ganho"],
  ["PAUSADA", "ganho"],
  ["CANCELADO", "perdido"], ["REPROVADO", "perdido"],
  ["CANCELADA", "perdido"],
  ["RECUSADO", "perdido"], ["PERDIDO", "perdido"],
]);

export function normOrcamento(o, i) {
  const statusErp = String(o.status ?? "");
  const s = statusErp.trim().replace(/\s+/g, " ").toUpperCase();
  const situacao = SITUACAO_ORCAMENTO.get(s) || "conferir";
  /* O VALOR DO ORCAMENTO E O FINAL: total menos desconto -- a mesma regra da
     O.S., pelo mesmo motivo. `valor_total` e o BRUTO. Conferido contra o ERP em
     19/08/2026: 38 de 200 orcamentos de 2026 tem desconto no cabecalho,
     R$ 27.311 so nessa amostra. Sem descontar, o funil e a conversao mostram
     um numero que nunca foi proposto ao cliente. */
  const vt = num(o.valor_total);
  const bruto =
    vt > 0
      ? vt
      : (Array.isArray(o.itens) ? o.itens : []).reduce(
          (acc, it) => acc + (num(it.valor_final) || num(it.sub_total)),
          0
        );
  const descontoOrc = num(o.valor_desconto);
  const valor = Math.max(0, Math.round((bruto - descontoOrc) * 100) / 100);
  const vendedor = String(o.vendedor || "").trim() || "Sem vendedor";
  return {
    id: String(o.id ?? `orc-${i}`),
    ...empresaDaOrigem(o),
    numero: String(o.sequencial_orcamento || o.id || ""),
    cliente: String(o.cliente || "Cliente"),
    clienteId: String(o.cliente_id ?? ""),
    vendedorId: vendedor,
    vendedorNome: vendedor,
    valor,
    valorConfirmado: o.valor_total != null && String(o.valor_total).trim() !== '' || (Array.isArray(o.itens) && o.itens.some(it => it.valor_final != null || it.sub_total != null)),
    situacao,
    statusErp,
    dataCadastro: String(o.data_cadastro || ""),
    dataEnvio: String(o.data_cadastro || ""),
    dataFechamento: o.data_aprovacao || o.data_cancelamento || null,
    trabalho: String(o.nome_trabalho || ""),
    // --- campos que o ERP ja tinha e o painel ignorava ---
    // Margem: o que sobra de verdade. Faturamento alto com margem baixa nao e
    // prioridade; sem isto a mesa de acao ordenaria pelo numero errado.
    // Bruto e desconto ao lado do resultado, pelo mesmo motivo da O.S.: guardar
    // so o liquido faz a conta virar numero de origem desconhecida.
    valorBruto: bruto,
    desconto: descontoOrc,
    margem: num(o.valor_margem),
    custo: num(o.valor_custo),
    // Validade em dias a partir do cadastro: da a urgencia real do que esta na mesa.
    validade: Math.round(num(o.validade)),
    // Motivo da perda que o vendedor ja preencheu no ERP. Antes a direcao
    // remarcava isto a mao no painel, um a um, para um dado que ja existia.
    motivoErp: String(o.motivo_cancelamento || "").trim(),
    // Ultimo toque no orcamento (melhor sinal de "parado" que a data de cadastro).
    dataAtualizacao: String(o.data_atualizacao || ""),
    ...melhorContato(o.cliente_contato),
  };
}

// Rotulos de familia para os dois furos de cadastro. Sao coisas diferentes e
// tem conserto diferente no ERP, entao nao podem cair no mesmo balde:
export const SEM_CATEGORIA = "Sem categoria";   // produto existe no catalogo, categoria em branco
export const FORA_CATALOGO = "Fora do catalogo"; // nome usado na OS que nao existe mais no catalogo

function itemProduto(it, categoriaPorNome, valorTotal) {
  const nome = String(it.item || "").trim();
  const k = chaveProduto(nome);
  const categoria = categoriaPorNome.has(k)
    ? categoriaPorNome.get(k) || SEM_CATEGORIA
    : FORA_CATALOGO;
  return {
    produtoId: nome,
    produto: nome,
    categoria,
    modelo: String(it.modelo || ""),
    quantidade: num(it.quantidade) || 1,
    valorUnit: num(it.valor_unitario),
    valorTotal,
  };
}

const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");

export function normOS(os, i, categoriaPorNome) {
  const itens = [];
  for (const it of Array.isArray(os.itens) ? os.itens : []) {
    const bruto = num(it.valor_final) || num(it.sub_total);

    // Item normal: tem produto direto.
    if (String(it.item || "").trim()) {
      itens.push(itemProduto(it, categoriaPorNome, bruto));
      continue;
    }

    // UNIAO de itens: o Mubisys nao repete `item` no pai, poe os produtos reais
    // em `itens_agrupados`. Ignorar isso jogava 23% do faturamento num falso
    // produto "Outros". Os agrupados ja vem com quantidade e valor totais.
    const agrupados = (Array.isArray(it.itens_agrupados) ? it.itens_agrupados : []).filter((g) =>
      String(g.item || "").trim()
    );
    if (!agrupados.length) continue; // uniao vazia: nao ha produto a atribuir

    // A uniao pode ser vendida com desconto sobre a soma das partes. Rateia
    // proporcionalmente para que a soma dos itens seja exatamente o valor
    // cobrado -- sem rateio, o faturamento infla.
    const soma = agrupados.reduce((s, g) => s + (num(g.valor_final) || num(g.sub_total)), 0);
    const fator = soma > 0 && bruto > 0 ? bruto / soma : 1;
    for (const g of agrupados) {
      const v = (num(g.valor_final) || num(g.sub_total)) * fator;
      itens.push({ ...itemProduto(g, categoriaPorNome, v), emUniao: true });
    }
  }

  return {
    id: String(os.id ?? `os-${i}`),
    ...empresaDaOrigem(os),
    numero: String(os.sequencial_ordem || os.sequencial_orcamento || os.id || ""),
    // Campo `tipo` do ERP (Normal / Retrabalho / Amostra / Cortesia).
    // Sem ele, um pedido de retrabalho parecia uma nova venda não quitada.
    // Ausência permanece explícita até a próxima carga completa.
    tipo: String(os.tipo || "").trim(),

    /* O VALOR FINAL DA O.S.: bruto menos desconto. E o que o cliente deve.
     *
     * A 19386 (Empominas, 03/06/2025) mostra a regra inteira:
     *     itens ......... 1.443,00 + 695,64 = 2.138,64   = `valor_total`
     *     descontos .....                      138,64    = `valor_desconto`
     *     valor final ...                    2.000,00
     *
     * O ERP NAO TEM CAMPO DE VALOR FINAL -- a tela dele calcula, e nos tambem.
     * `valor_total` e o BRUTO, igual a soma dos itens. Foi por isso que o erro
     * durou: conferi 200 O.S. comparando `valor_total` com a soma dos itens,
     * vi que batiam mesmo nas 26 com desconto, e conclui que o desconto ja
     * vinha aplicado. Batiam porque sao a mesma coisa. O controle que escolhi
     * nao detectava o erro que eu procurava.
     *
     * O BRUTO E O DESCONTO VAO JUNTO, e nao so o resultado: guardar so o final
     * faz a conta virar um numero de origem desconhecida, que e o que permitiu
     * isto passar. Com os tres, a tela mostra "2.138,64 - 138,64" e qualquer
     * pessoa confere contra o PDF do ERP.
     *
     * `valor_frete` fica de FORA de proposito: nao encontrei nenhuma O.S. com
     * frete para saber se ele ja esta dentro do `valor_total` ou se soma por
     * cima, e somar sem saber arrisca cobrar duas vezes. Se aparecer uma, o
     * proprio `bruto` gravado denuncia a diferenca contra o PDF.
     */
    valorBruto: num(os.valor_total),
    valorConfirmado: os.valor_total != null && String(os.valor_total).trim() !== '',
    desconto: num(os.valor_desconto),
    // Adiantamento confirmado na própria O.S. (Sinal pago na tela do ERP).
    // Ausência não é zero: só uma nova consulta pode afirmar o sinal.
    sinalPago: os.valor_sinal == null ? null : Math.max(0, num(os.valor_sinal)),
    valor: Math.round((num(os.valor_total) - num(os.valor_desconto)) * 100) / 100,

    cliente: String(os.cliente || "Cliente"),
    clienteId: String(os.cliente_id ?? ""),
    /* O CNPJ/CPF de quem comprou. A O.S. e identificada pelo NOME do cliente em
       todo o painel, e nome nao e chave: a mesma empresa aparece como duas
       razoes sociais (SPE ... e ... CONSTRUTORA) e duas empresas do mesmo grupo
       aparecem como uma so na hora de somar. Na tela de Permutas isso decide o
       saldo, porque uma permuta costuma abranger mais de um CNPJ do mesmo dono.

       O CAMPO CHAMA `cliente_cnpj_cpf`. Conferido contra o ERP em 19/08/2026,
       pedindo uma O.S. e lendo os nomes de campo que voltaram. A primeira
       versao copiou a lista de nomes do PCP (`cpf_cnpj`, `cpfcnpj`, `cnpj`,
       `cpf`) -- nenhum deles existe aqui, e o resultado foi um campo sempre
       vazio que eu quase reportei como "o ERP nao manda CNPJ". Os outros nomes
       ficam como rede, porque o PCP os le em algum cadastro.

       Vazio e resposta legitima (pessoa fisica sem cadastro completo), entao a
       tela nao pode EXIGIR o CNPJ -- ele qualifica o nome, nao substitui. */
    cnpj: soDigitos(
      os.cliente_cnpj_cpf ?? os.cpf_cnpj ?? os.cpfcnpj ?? os.cnpj ?? os.cpf ?? "",
    ),
    // Quem vendeu. O contas-receber do Mubisys nao tem vendedor: a cobranca
    // descobre com quem falar ligando o titulo (campo `despesa` = numero da OS)
    // a esta OS. Ver src/lib/calc/contasAtrasadas.js.
    vendedor: String(os.vendedor || "").trim(),
    data: String(os.data_cadastro || ""),
    ...(Object.hasOwn(os, "data_aprovacao") ? {dataAprovacao: dataAprovacaoComercial(os.data_aprovacao)} : {}),
    cancelada: /cancel/i.test(String(os.status || "")),
    itens,
  };
}

function dedup(lista, chave = (x) => x.id) {
  const vistos = new Set();
  const out = [];
  for (const x of lista) {
    const k = chave(x);
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push(x);
  }
  return out;
}

// Dia local do Brasil (UTC-3) em AAAA-MM-DD, e DSO ponderado por valor.
function diaBR() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}
function diasDesde(iso) {
  if (!iso) return 0;
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00Z");
  const hoje = new Date(diaBR() + "T00:00:00Z");
  return Math.round((hoje - d) / 86400000);
}
// Corte do historico: precisa ser o MESMO da tela (config.parametros
// .dataCorteAtrasados, padrao 2025-01-01). O cartao de DSO ja respeita o corte;
// se a serie gravada aqui somasse tudo, a curva e a seta de tendencia
// contariam uma historia diferente do numero exibido ao lado.
export const CORTE_ATRASADOS = "2025-01-01";

export function calcDso(recebiveis) {
  const ativos = recebiveis.filter((r) => String(r.vencimento || "") >= CORTE_ATRASADOS);
  const base = ativos.length ? ativos : recebiveis;
  const tot = base.reduce((s, r) => s + (r.valor || 0), 0) || 1;
  const acc = base.reduce((s, r) => s + (r.valor || 0) * diasDesde(r.emissao), 0);
  return Math.round(acc / tot);
}

// ---------------------------------------------------------------- etapas
// (nenhuma etapa grava nada; todas RETORNAM os dados montados)

// A correção de uma parcela incerta não deve congelar a lista inteira.
// O último saldo só pode voltar com a marca de revisão e para o mesmo
// título. Se nem isso for seguro, conservar a fonte anterior por inteiro.
async function conservarSaldos(lista, lerAnteriores) {
  const anteriores = await lerAnteriores?.();
  if (!Array.isArray(anteriores)) return null;
  const anterioresPorId = new Map();
  for (const t of anteriores) anterioresPorId.set(t.id, anterioresPorId.has(t.id) ? null : t);
  for (const atual of lista) {
    if (atual.situacao !== 'revisar') continue;
    const t = anterioresPorId.get(atual.id);
    if (!t || !atual.id || /^rec-\d+$/.test(atual.id)
      || !mesmoTitulo(t, atual)
      || !Number.isFinite(t.valor) || !(t.valor > 0) || !Number.isFinite(t.pago) || t.pago < 0
      || Math.round((t.valor + t.pago) * 100) !== Math.round(t.valorTitulo * 100)) return null;
    atual.valor = t.valor;
    atual.pago = t.pago;
  }
  return lista;
}

export async function etapaRapidos(cobranca, lerAnteriores) {
  // Recebiveis: PENDENTE olha a janela curta (o que esta por vencer), mas
  // VENCIDO precisa varrer TUDO. Com datainicial de -365 dias o painel escondia
  // 33 titulos / R$ 52 mil de calote antigo (medido em 2026-07-21) e o KPI
  // "maior atraso" batia em 364 dias -- que era o limite da janela, nao o
  // atraso real (1.782 dias). Divida velha e a que mais precisa aparecer.
  const jRec = { filtrodata: "VENCIMENTO", datainicial: hojeMais(-365), datafinal: hojeMais(90) };
  const jRecVencido = { filtrodata: "VENCIMENTO", datainicial: "2015-01-01", datafinal: hojeMais(0) };
  const jPag = { filtrodata: "VENCIMENTO", datainicial: hojeMais(-30), datafinal: hojeMais(60) };
  // Vencidos a PAGAR precisam varrer tudo, pelo mesmo motivo dos a receber: a
  // janela de -30 dias escondia 9 titulos / R$ 3.276 em atraso, um deles de
  // 2.174 dias (medido em 2026-07-31). A correcao foi feita nos recebiveis e
  // nao aqui -- divida velha e a que mais precisa aparecer, dos dois lados.
  const jPagVencido = { filtrodata: "VENCIMENTO", datainicial: "2015-01-01", datafinal: hojeMais(60) };

  // Recursos independentes: em paralelo. Em serie, so esta etapa ja comia
  // metade do tempo da carga.
  //
  // TOLERANTE A FALHA POR FONTE. Antes era Promise.all cru: um timeout do
  // Mubisys em UMA fonte derrubava o ciclo inteiro e NADA era gravado -- foi o
  // que congelou o painel por 8 horas em 2026-07-22 ("contas-pagar: timeout de
  // 280s"). Agora cada fonte que falha devolve null, o ciclo segue com as
  // outras, e quem gravou por ultimo mantem o valor anterior daquela fonte.
  const falhas = [];
  const tentar = async (nome, promessa) => {
    try {
      return await promessa;
    } catch (e) {
      console.warn(`mubi-cache: fonte "${nome}" falhou:`, e?.message || e);
      falhas.push(nome);
      return null;
    }
  };

  const [vencidos, pendentes, pagPend, pagVenc, fixa, cartao, folha, bancosBrutos] =
    await Promise.all([
      tentar("receber-vencido", mubiGetTudo("contas-receber", { ...jRecVencido, status: "VENCIDO" })),
      tentar("receber-pendente", mubiGetTudo("contas-receber", { ...jRec, status: "PENDENTE" })),
      tentar("pagar-pendente", mubiGetTudo("contas-pagar", { ...jPag, status: "PENDENTE" })),
      tentar("pagar-vencido", mubiGetTudo("contas-pagar", { ...jPagVencido, status: "VENCIDO" })),
      tentar("provisao-fixa", mubiGetTudo("contas-pagar-provisao/despesa-fixa", jPag)),
      tentar("provisao-cartao", mubiGetTudo("contas-pagar-provisao/cartao-credito", jPag)),
      tentar("provisao-folha", mubiGetTudo("contas-pagar-provisao/folha-pagamento", jPag)),
      tentar("bancos", mubiGetTudo("conta-bancaria")),
    ]);

  // Uma fonte que falhou vira null (nao array vazio!): confundir os dois faria
  // o painel gravar "zero contas a pagar" e o gestor achar que nao deve nada.
  const recebOk = vencidos !== null && pendentes !== null;
  const pagarOk = pagPend !== null && pagVenc !== null && fixa !== null && cartao !== null && folha !== null;
  const bancosOk = bancosBrutos !== null;

  if (recebOk) cobranca?.abertos([...vencidos, ...pendentes]);
  let titulos = recebOk ? loteRecebiveis([...vencidos, ...pendentes]).map(linha => linha.titulo) : null;
  const revisar = titulos?.filter(t => t.situacao === 'revisar');
  if (revisar?.length) {
    falhas.push('receber-baixas-divergentes');
    for (const t of revisar) cobranca?.revisar(t.os);
    titulos = await tentar('receber-ultima-copia', conservarSaldos(titulos, lerAnteriores));
    console.warn(titulos
      ? `Receber: ${revisar.length} título(s) com saldo anterior para revisão.`
      : 'Receber: divergência sem referência segura, preservada a fonte anterior.');
  }
  const recebiveis = titulos ? dedup(titulos).filter(r => r.valor > 0) : null;

  const pagar = !pagarOk ? null : dedup(
    [
      ...pagPend.map(normPagar),
      ...pagVenc.map(normPagar),
      ...fixa.map(normProvisao("Despesa fixa")),
      ...cartao.map(normProvisao("Cartao")),
      ...folha.map(normProvisao("Folha")),
    ],
    (x) => `${x.tipo}:${x.id}`
  ).filter((s) => s.valor > 0);

  const bancos = !bancosOk ? null : bancosBrutos
    .filter((b) => String(b.status || "").toLowerCase() === "ativo")
    .filter((b) => !/permuta/i.test(String(b.titulo || "")))
    .map((b, i) => ({
      id: String(b.id ?? `cb-${i}`),
      banco: String(b.titulo || "Conta"),
      conta: String(b.empresa || ""),
      saldo: num(b.valor_saldo),
    }));

  return { recebiveis, pagar, bancos, falhas };
}

// Chave de join produto->catalogo. O nome vem digitado nos dois lados, entao
// normaliza acento, espaco duplo e caixa, senao "Iluminacao" e "Iluminação"
// viram dois produtos diferentes.
export const chaveProduto = (nome) =>
  String(nome || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

export async function catalogoCategorias() {
  const catalogo = await mubiGetTudo("produto");
  // Lista vazia nao e catalogo: o ERP pode responder 200 com [] e, seguindo,
  // TODO item do ano viraria "Fora do catalogo". Preserva as O.S. anteriores
  // e informa a falha; os orçamentos podem atualizar independentemente.
  if (!catalogo.length) throw new Error("catalogo de produtos veio vazio");
  // Guarda a categoria CRUA (pode ser ""). Quem decide o rotulo e o normOS:
  // categoria vazia no ERP e produto fora do catalogo sao problemas diferentes.
  return new Map(catalogo.map((p) => [chaveProduto(p.nome), String(p.categoria || "").trim()]));
}

// ---------------------------------------------------------------------------
// FLUXO REALIZADO MES A MES: o que de fato ENTROU (contas-receber PAGO) e SAIU
// (contas-pagar PAGO), agrupado pelo mes do PAGAMENTO.
//
// Portado da rotina antiga do realizado, que parou de rodar na migracao para o
// Supabase e deixou o grafico do Fluxo congelado no ultimo valor gravado. A
// logica e a mesma, palavra por palavra -- inclusive a sutileza abaixo, que
// custou uma conferencia inteira contra o ERP para ser descoberta.
//
// SUTILEZA DAS PARCELAS: um titulo pode ser pago em PARCELAS, em datas (e
// meses) diferentes. O valor real de cada pagamento esta no array
// `pagamentos[]`, cada um com sua `data_pagamento` e seu `valor`. Somar o campo
// do topo (`valor_pagamento`) perderia as parcelas -- e as vezes ele vem
// zerado. Por isso a agregacao percorre `pagamentos[]`. Validado contra 2026
// (1.550 receber + 3.081 pagar pagos): fecha.
//
// Fica SEPARADO da carga completa de proposito: sao ~11 paginas por ano por
// endpoint, e a completa ja leva ~25 min. Juntar os dois num ciclo so encostaria
// no teto de 45 min do job. O historico mensal muda pouco: uma vez por dia basta.
// ---------------------------------------------------------------------------

/** Quantos anos para tras trazer, alem do corrente, para permitir comparar. */
export const ANOS_REALIZADO_ATRAS = 1;

const mesDe = (s) => (s ? String(s).slice(0, 7) : null); // "AAAA-MM"

function acumularPagamentos(destino, titulos, ano) {
  for (const t of titulos) {
    const pagamentos =
      Array.isArray(t.pagamentos) && t.pagamentos.length
        ? t.pagamentos
        : t.data_pagamento
          ? [{ data_pagamento: t.data_pagamento, valor: t.valor_pagamento }]
          : [];
    for (const p of pagamentos) {
      const mes = mesDe(p.data_pagamento || p.data_credito);
      if (!mes || !mes.startsWith(String(ano))) continue;
      destino[mes] = (destino[mes] || 0) + (num(p.valor) || 0);
    }
  }
}

/* Mesma varredura, agora guardando TAMBEM o centro de custo.
   O ERP nao diz "esta nota e do carro X" -- nao ha placa, nem patrimonio, nem
   numero de pedido no contas-pagar. Mas ele diz em QUE CONTA o pagamento foi
   lancado (`centro_custo`, o mesmo campo que vira `categoria` no resto do
   painel), e "Manutencao de Veiculos" e uma dessas contas na Impresilk.
   Isso nao casa titulo com lancamento -- nao da, e fingir que da produziria
   numero errado. Serve para outra coisa, que e o que interessa: comparar o que
   foi DIGITADO na tela com o que de fato SAIU do caixa naquele mes. */
function acumularPorCategoria(destino, titulos, ano) {
  for (const t of titulos) {
    const cat = String(t.centro_custo || t.tipo || "").trim();
    if (!cat) continue;
    const pagamentos =
      Array.isArray(t.pagamentos) && t.pagamentos.length
        ? t.pagamentos
        : t.data_pagamento
          ? [{ data_pagamento: t.data_pagamento, valor: t.valor_pagamento }]
          : [];
    for (const p of pagamentos) {
      const mes = mesDe(p.data_pagamento || p.data_credito);
      if (!mes || !mes.startsWith(String(ano))) continue;
      if (!destino[cat]) destino[cat] = {};
      destino[cat][mes] = (destino[cat][mes] || 0) + (num(p.valor) || 0);
    }
  }
}

async function realizadoDoAno(ano, cobranca) {
  const janela = {
    status: "PAGO",
    filtrodata: "PAGAMENTO",
    datainicial: `${ano}-01-01`,
    // ano+1: a datafinal do ERP corta na meia-noite; "ate 31/12" perderia o
    // proprio 31/12 (pagamento tem hora). O upsert nao duplica o excedente.
    datafinal: `${ano + 1}-01-01`,
  };
  const [receber, pagar] = await Promise.all([
    mubiGetTudo("contas-receber", janela),
    mubiGetTudo("contas-pagar", janela),
  ]);
  const entradas = {};
  const saidas = {};
  cobranca?.realizado(ano, receber);
  acumularPagamentos(entradas, receber, ano);
  acumularPagamentos(saidas, pagar, ano);
  // So das SAIDAS: categoria de conta a receber e cliente, nao despesa.
  const saidasPorCategoria = {};
  acumularPorCategoria(saidasPorCategoria, pagar, ano);
  return {
    entradas,
    saidas,
    saidasPorCategoria,
    contagens: { receber: receber.length, pagar: pagar.length },
  };
}

/**
 * Realizado dos anos pedidos. `anterior` e o que ja esta gravado: os anos novos
 * entram POR CIMA, sem apagar anos que outra corrida tenha trazido.
 *
 * Devolve null se NENHUM ano vier -- o gravador preserva o anterior em vez de
 * substituir o grafico por um objeto vazio.
 */
export async function etapaRealizado(anoBase = new Date().getUTCFullYear(), anterior = null, cobranca) {
  const anos = [];
  for (let a = anoBase; a > anoBase - 1 - ANOS_REALIZADO_ATRAS; a--) anos.push(a);

  const porAno = {};
  const contagens = {};
  const falhas = [];
  for (const ano of anos) {
    try {
      const r = await realizadoDoAno(ano, cobranca);
      porAno[ano] = {
        entradas: r.entradas,
        saidas: r.saidas,
        saidasPorCategoria: r.saidasPorCategoria,
      };
      contagens[ano] = r.contagens;
    } catch (e) {
      // Um ano que falhou nao pode derrubar o outro: o ano anterior muda pouco
      // e ja esta gravado; o corrente e o que interessa hoje.
      console.warn(`realizado ${ano} falhou:`, e?.message || e);
      falhas.push(`realizado:${ano}`);
    }
  }
  if (!Object.keys(porAno).length) return { valor: null, falhas };

  const anosMescla = { ...(anterior?.anos || {}), ...porAno };
  return {
    valor: {
      em: new Date().toISOString(),
      anos: anosMescla,
      disponiveis: Object.keys(anosMescla).map(Number).sort((a, b) => b - a),
      contagens,
    },
    falhas,
  };
}

/* SO O HISTORICO DE O.S., para a busca da permuta alcancar 2020.
 *
 * Etapa SEPARADA da carga normal por causa do relogio: a completa ja leva
 * ~25 min e o job tem teto de 45. Nao mexe em `painel_cache` NENHUM -- so
 * devolve as O.S. normalizadas para quem chamou gravar na TABELA. O cache
 * continua sendo 2025 em diante, que e ate onde as outras telas precisam e ate
 * onde cabe viajar no login.
 *
 * UMA FATIA POR CHAMADA, E FATIA PEQUENA. A primeira versao pedia o periodo
 * inteiro de uma vez, com 500 por pagina, e a corrida morreu. Medindo o ERP
 * direto (19/08/2026):
 *
 *   500 O.S. desde 2025 ......... 63 s
 *   100 O.S. desde 2020 ......... 23 s
 *   500 O.S. desde 2020 ......... nao voltou em 150 s
 *
 * O custo cresce com o TAMANHO DA PAGINA e com o tamanho do intervalo, e as
 * duas coisas juntas passam de qualquer paciencia. Fatiado por ano e com
 * pagina menor, cada chamada volta em segundos -- e, o que importa mais, uma
 * fatia que falhe nao leva as outras junto: quem chama grava ano a ano e o
 * upsert por id torna reenvio inofensivo.
 *
 * (Ressalva honesta sobre esses numeros: eu os medi em sequencia, martelando o
 * mesmo ERP. Parte da lentidao do fim pode ter sido eu. A conclusao que
 * sustenta o desenho e a comparacao de baixo para cima, nao o valor absoluto.)
 */
export const PAGINA_HISTORICO = 100;

/* Traduz "ate DIA X, inclusive" para o Mubisys, que compara a data final na
   meia-noite: pedir `datafinal=X` deixa de fora tudo de X que tem hora. Somar
   um dia inclui o dia X inteiro; o excedente (algo cadastrado exatamente a
   meia-noite do dia seguinte) e inofensivo -- upsert por id nao duplica.
   Ver o comentario em janelaDe7Dias (scripts/carregar-cache.mjs): foi assim
   que as O.S. do proprio dia ficaram invisiveis por meses. */
export function diaSeguinte(iso) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/* QUAIS ANOS A CARGA DO HISTORICO PRECISA FAZER NESTA CORRIDA.
 *
 * Os 45 minutos do job sao o recurso escasso. Em 06/09/2026 a carga gastou 40
 * deles refazendo 2026..2022 -- que a carga COMPLETA ja atualiza todo dia -- e
 * morreu no teto, no "ano 2021". Como ela sempre recomeca do ano mais novo,
 * morria no mesmo lugar toda semana: 2020 e 2021 nunca chegavam.
 *
 * A ORDEM NAO MUDA: do mais novo para o mais velho, sempre. O que muda e nao
 * gastar tempo com o que ja esta fresco.
 *
 * Decide, e nada mais -- quem busca e grava e o chamador. Fica aqui, com teste,
 * porque pular um ano e deixar de atualizar dado de dinheiro.
 *
 * `completaHa` — horas desde a ultima carga completa (Infinity se nunca rodou)
 * `pedidoAMao` — alguem pediu um periodo explicito (HISTORICO_DESDE/ATE)
 */
export function anosDoHistorico(todas, { completaHa = Infinity, pedidoAMao = false, corte = CORTE_ATRASADOS } = {}) {
  const lista = Array.isArray(todas) ? todas : [];
  // A completa so pode ser levada em conta se rodou DE VERDADE, e ha pouco.
  const completaFresca = Number.isFinite(completaHa) && completaHa <= 48;
  // Pedido explicito manda: ninguem pede um periodo para receber outro.
  if (!completaFresca || pedidoAMao) return { fatias: lista, pulados: 0, motivo: pedidoAMao ? "pedido a mao" : "completa atrasada" };
  const restantes = lista.filter((f) => String(f?.de ?? "") < String(corte));
  // NUNCA pular todos: uma corrida que nao faz nada e diz "sucesso" e pior que
  // uma corrida lenta. Acontece quando o periodo pedido esta todo dentro do
  // alcance da completa.
  if (!restantes.length) return { fatias: lista, pulados: 0, motivo: "todos os anos seriam pulados" };
  return { fatias: restantes, pulados: lista.length - restantes.length, motivo: "a completa cobre esses anos" };
}

export async function etapaHistoricoOS(desde, ate) {
  const base = { status: "TODOS", filtrodata: "CADASTRO" };
  /* SEM CATALOGO DE PRODUTOS, de proposito.
     O catalogo existe para classificar ITENS por categoria, e a tabela
     `painel_ordens` -- a unica coisa que esta etapa alimenta -- nao guarda
     item nenhum: guarda numero, cliente, data e valor. Buscar o catalogo aqui
     nao mudava um numero sequer, e virou ponto unico de falha: em 19/08/2026 o
     ERP devolveu 500 em `produto` e a carga inteira morreu antes de pedir a
     primeira O.S., com sete anos de historico esperando por um dado que ela ia
     jogar fora. Dependencia que nao muda o resultado nao entra no caminho. */
  const cat = new Map();
  const brutas = await mubiGetTudo(
    "ordem-servico",
    { ...base, datainicial: desde, datafinal: diaSeguinte(ate) },
    PAGINA_HISTORICO,
  );
  // A cancelada nao entra -- mesma regra da carga normal. Quem ja aceitou uma
  // O.S. que depois foi cancelada continua vendo o abatimento na permuta, com
  // o aviso: quem decide tirar e a direcao (ver linhasDaPermuta).
  const ordens = brutas.map((os, i) => normOS(os, i, cat)).filter((o) => !o.cancelada);
  const canceladas = brutas
    .filter((os) => /cancel/i.test(String(os.status || "")))
    .map((os) => String(os.id));
  return { ordens, canceladas, brutas: brutas.length };
}

/* As fatias de ano entre duas datas, da mais NOVA para a mais velha.
   Mais nova primeiro porque e a que a direcao vai usar antes: se a corrida
   estourar o tempo no meio, o que ficou de fora e o passado distante, nao o
   ano passado. */
export function fatiasPorAno(desde, ate) {
  const a0 = Number(String(desde).slice(0, 4));
  const a1 = Number(String(ate).slice(0, 4));
  if (!Number.isFinite(a0) || !Number.isFinite(a1) || a1 < a0) return [];
  const fatias = [];
  for (let a = a1; a >= a0; a--) {
    fatias.push({
      ano: a,
      de: a === a0 ? String(desde) : `${a}-01-01`,
      ate: a === a1 ? String(ate) : `${a}-12-31`,
    });
  }
  return fatias;
}

export async function etapaCompleta(ordensAnteriores = [], orcamentosAnteriores = [], cobranca) {
  /* DUAS REGUAS PARA A MESMA TELA, agora uma so.
     A tela trata como cobranca ATIVA tudo que vence a partir de CORTE_ATRASADOS
     (2025-01-01). O cache buscava O.S. so a partir de 1o de janeiro do ano
     CORRENTE -- entao um titulo de 2025, que a tela mostra e cobra, jamais
     encontrava a O.S. dele e saia "vendedor nao localizado". Pior: em 1o de
     janeiro a carga completa reconstruia o mapa so com as O.S. cadastradas no
     ano novo (quase nenhuma), e o backlog de dezembro ficava sem vendedor para
     sempre, porque nenhuma carga futura volta a buscar aquele periodo.

     As O.S. seguem a mesma regua da tela. A consulta de ORCAMENTOS continua
     no ano corrente, preservando os períodos anteriores já importados pela
     carga comercial. Esta consulta não reconfirma a cobertura desses anos. */
  const desdeOS = CORTE_ATRASADOS;
  const desdeOrc = `${new Date().getFullYear()}-01-01`;
  // hojeMais(1): o ERP corta a datafinal na meia-noite -- terminar "hoje"
  // exclui o dia de hoje inteiro (ver diaSeguinte, acima).
  const base = { status: "TODOS", filtrodata: "CADASTRO", datafinal: hojeMais(1) };
  const janela = { ...base, datainicial: desdeOrc };
  const janelasConsultadas = {};
  let osCanceladasComerciais = [];

  // Orçamentos não dependem do catálogo. Cada ramo termina antes de devolver
  // o resultado, inclusive quando o outro falha; não deixa consultas órfãs.
  const falhas = [];
  const carregarOrcamentos = async () => {
    try {
      if (orcamentosAnteriores != null && !Array.isArray(orcamentosAnteriores)) throw new Error('base anterior de orçamentos inválida');
      const anteriores = orcamentosAnteriores || [];
      const novos = (await mubiGetTudo("orcamento", janela)).map(normOrcamento);
      // Não deixar o histórico antigo tornar uma resposta vazia aparentemente
      // válida e apagar silenciosamente os documentos do ano corrente.
      if (!novos.length && anteriores.length) throw new Error('orçamentos vazios sobre base preenchida; cópia anterior preservada');
      const foraDaJanela = anteriores.filter((o) => {
        const data = String(o.dataCadastro || o.dataEnvio || '').slice(0, 10);
        return !/^\d{4}-\d{2}-\d{2}$/.test(data) || data < desdeOrc || data >= base.datafinal;
      });
      janelasConsultadas.orcamentos = janelaConsultada(janela);
      return [...new Map([...foraDaJanela, ...novos].map((o) => [String(o.id), o])).values()];
    } catch (e) {
      console.warn("carga completa: orçamentos indisponíveis:", e?.message || e);
      falhas.push("orcamentos");
      return null;
    }
  };
  const carregarOrdens = async () => {
    let categoriaPorNome;
    let catalogoOk = true;
    try {
      categoriaPorNome = await catalogoCategorias();
    } catch (e) {
      console.warn("carga completa: catálogo indisponível; valores das O.S. serão consultados:", e?.message || e);
      falhas.push("catalogo-indisponivel");
      catalogoOk = false;
      categoriaPorNome = new Map();
      for (const os of Array.isArray(ordensAnteriores) ? ordensAnteriores : []) {
        for (const item of os.itens ?? []) {
          const categoria = String(item.categoria || "");
          if (categoria && categoria !== SEM_CATEGORIA && categoria !== FORA_CATALOGO) categoriaPorNome.set(chaveProduto(item.produto), categoria);
        }
      }
    }
    try {
      const cadastradas = await mubiGetTudo("ordem-servico", { ...base, datainicial: desdeOS });
      const aprovadas = await mubiGetTudo("ordem-servico", { ...base, filtrodata:"APROVACAO", datainicial: desdeOS });
      validarRespostaAprovacao(aprovadas);
      const brutas = [...new Map([...cadastradas,...aprovadas].map(o=>[String(o.id),o])).values()];
      cobranca?.ordens(brutas);
      const normalizadas = brutas.map((os, i) => {
        const ordem = normOS(os, i, categoriaPorNome);
        // Sem catálogo, desconhecido não significa fora do catálogo.
        if (!catalogoOk) for (const item of ordem.itens) if (item.categoria === FORA_CATALOGO) item.categoria = "";
        return ordem;
      });
      osCanceladasComerciais = normalizadas.filter((o) => o.cancelada).map((o) => String(o.id));
      janelasConsultadas.ordens = janelaConsultada({ ...base, datainicial: desdeOS });
      janelasConsultadas.ordens_aprovacao = janelaConsultada({ ...base, datainicial: desdeOS });
      return normalizadas.filter((o) => !o.cancelada);
    } catch (e) {
      console.warn("carga completa: ordens indisponíveis:", e?.message || e);
      falhas.push("ordens");
      return null;
    }
  };
  const [orcamentos, ordens] = await Promise.all([carregarOrcamentos(), carregarOrdens()]);
  return { orcamentos, ordens, falhas, janelasConsultadas, osCanceladasComerciais };
}

// O ERP usa limite final exclusivo. O comprovante descreve a consulta feita,
// não a amplitude do cache mesclado nem o horário da gravação desse cache.
export function janelaConsultada({ datainicial, datafinal }) {
  return { desde: datainicial, ate: new Date(Date.parse(`${datafinal}T12:00:00Z`) - 864e5).toISOString().slice(0, 10) };
}

export function validarRespostaAprovacao(ordens) {
 if(!Array.isArray(ordens)||ordens.some(o=>o.id==null||!String(o.id).trim()||!dataAprovacaoComercial(o.data_aprovacao)))throw new Error('Consulta de aprovação com identificador ou data inválida; cobertura não confirmada.');
 return ordens;
}
