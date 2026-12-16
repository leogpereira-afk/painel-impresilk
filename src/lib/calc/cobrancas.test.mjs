/* Os casos que fazem a carteira de cobrança mentir.
 *   node --test src/lib/calc/cobrancas.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  chaveCliente, chamadosDoCliente, carteiraDeCobranca, resumoDaCarteira,
  ordenarCarteira, filtrarCarteira,
} from "./cobrancas.js";

const HOJE = "2026-08-19";
const t = (cliente, valor, dias = 10) => ({ cliente, valor, dias });

test("junta os títulos por cliente, somando valor e pegando o maior atraso", () => {
  const c = carteiraDeCobranca([t("Alfa", 100, 5), t("Alfa", 250, 40), t("Beta", 80, 3)], {}, HOJE);
  const alfa = c.find((x) => x.cliente === "Alfa");
  assert.equal(alfa.qtd, 2);
  assert.equal(alfa.valor, 350);
  assert.equal(alfa.maiorAtraso, 40);
});

test("acento e caixa não fazem dois clientes de um", () => {
  assert.equal(chaveCliente("Construções Alfa"), chaveCliente("CONSTRUCOES ALFA"));
  const c = carteiraDeCobranca([t("Construções Alfa", 100), t("CONSTRUCOES ALFA", 50)], {}, HOJE);
  assert.equal(c.length, 1);
  assert.equal(c[0].valor, 150);
});

test("PROMESSA VENCIDA vem primeiro, antes de quem nunca foi chamado e do valor", () => {
  const cob = {
    ALFA: { chamados: { a: { data: "2026-08-01", situacao: "prometeu", promessa: "2026-08-10" } } },
    GAMA: { chamados: { g: { data: "2026-08-18", situacao: "negociar" } } },
  };
  // Beta é o maior valor e nunca foi chamado; Alfa quebrou a promessa.
  const c = carteiraDeCobranca([t("Alfa", 100), t("Beta", 9000), t("Gama", 5000)], cob, HOJE);
  assert.deepEqual(c.map((x) => x.cliente), ["Alfa", "Beta", "Gama"]);
  assert.equal(c[0].promessaVencida, true);
  assert.equal(c[1].semChamado, true);
});

test("promessa que ainda não venceu NÃO é quebrada — é para esperar, não ligar", () => {
  const cob = { ALFA: { chamados: { a: { data: "2026-08-18", situacao: "prometeu", promessa: "2026-08-25" } } } };
  const [alfa] = carteiraDeCobranca([t("Alfa", 100)], cob, HOJE);
  assert.equal(alfa.promessaVencida, false);
  assert.equal(alfa.semChamado, false);
});

test("prometeu SEM data não vira promessa vencida", () => {
  // Senão todo "prometeu" sem data cairia no topo para sempre.
  const cob = { ALFA: { chamados: { a: { data: "2026-01-01", situacao: "prometeu" } } } };
  assert.equal(carteiraDeCobranca([t("Alfa", 100)], cob, HOJE)[0].promessaVencida, false);
});

test("o último chamado é o mais recente, não o último gravado", () => {
  const cob = { ALFA: { chamados: {
    z: { data: "2026-08-01", resumo: "velho" },
    a: { data: "2026-08-15", resumo: "novo" },
  } } };
  const [alfa] = carteiraDeCobranca([t("Alfa", 100)], cob, HOJE);
  assert.equal(alfa.ultimo.resumo, "novo");
  assert.equal(alfa.chamados.length, 2);
  assert.equal(alfa.diasSemContato, 4);
});

test("cliente com chamado mas SEM dívida não aparece na carteira", () => {
  // A carteira é dos títulos vencidos. Quem pagou sai, mesmo com histórico.
  const cob = { ALFA: { chamados: { a: { data: "2026-08-01" } } } };
  assert.deepEqual(carteiraDeCobranca([t("Beta", 50)], cob, HOJE).map((c) => c.cliente), ["Beta"]);
});

test("título sem nome de cliente é descartado, não vira cartão fantasma", () => {
  const c = carteiraDeCobranca([t("", 100), t("  ", 50), t("Alfa", 10)], {}, HOJE);
  assert.deepEqual(c.map((x) => x.cliente), ["Alfa"]);
});

test("o resumo separa o que muda a ação de hoje", () => {
  const cob = {
    ALFA: { chamados: { a: { data: "2026-08-01", situacao: "prometeu", promessa: "2026-08-10" } } },
    GAMA: { chamados: { g: { data: "2026-08-18", situacao: "prometeu", promessa: "2026-08-30" } } },
  };
  const r = resumoDaCarteira(carteiraDeCobranca(
    [t("Alfa", 100), t("Beta", 200), t("Gama", 400)], cob, HOJE));
  assert.equal(r.clientes, 3);
  assert.equal(r.total, 700);
  assert.equal(r.quebradas, 1);       assert.equal(r.valorQuebrado, 100);
  assert.equal(r.semChamado, 1);      assert.equal(r.valorSemChamado, 200);
  assert.equal(r.aguardando, 1);      assert.equal(r.valorAguardando, 400);
});

test("carteira vazia não quebra o resumo", () => {
  const r = resumoDaCarteira(carteiraDeCobranca([], {}, HOJE));
  assert.deepEqual([r.clientes, r.total, r.quebradas], [0, 0, 0]);
});

test("chamado sem campo nenhum não vira NaN nem undefined na tela", () => {
  const cs = chamadosDoCliente({ chamados: { a: {} } });
  assert.equal(cs.length, 1);
  assert.deepEqual([cs[0].data, cs[0].canal, cs[0].resumo], ["", "", ""]);
});

// ------------------------------------------------------ ordenar e filtrar

const tv = (cliente, valor, dias, venc) => ({ cliente, valor, dias, vencimento: venc });

test("cada ordem responde a uma pergunta diferente", () => {
  const cob = { BETA: { chamados: { b: { data: "2026-08-18" } } } };
  const c = carteiraDeCobranca(
    [tv("Alfa", 100, 200, "2026-01-10"), tv("Alfa", 100, 5, "2026-08-10"),
     tv("Beta", 900, 10, "2026-08-05"), tv("Gama", 500, 3, "2026-08-15")],
    cob, HOJE);
  assert.deepEqual(ordenarCarteira(c, "valor").map((x) => x.cliente), ["Beta", "Gama", "Alfa"]);
  assert.deepEqual(ordenarCarteira(c, "titulos").map((x) => x.cliente)[0], "Alfa");
  assert.deepEqual(ordenarCarteira(c, "atraso").map((x) => x.cliente)[0], "Alfa");
});

test("quem nunca foi contatado é o MAIS esquecido, e nunca o mais recente", () => {
  // Tratar "sem contato" como zero dias inverteria os dois.
  const cob = { BETA: { chamados: { b: { data: "2026-08-18" } } } };
  const c = carteiraDeCobranca([tv("Alfa", 100, 5, "2026-08-01"), tv("Beta", 900, 5, "2026-08-01")], cob, HOJE);
  assert.equal(ordenarCarteira(c, "recente")[0].cliente, "Beta", "Beta falou ontem");
  assert.equal(ordenarCarteira(c, "esquecido")[0].cliente, "Alfa", "Alfa nunca foi chamado");
});

test("buscar por nome ignora acento e caixa", () => {
  const c = carteiraDeCobranca([tv("Construções Alfa", 100, 5, "2026-08-01"), tv("Beta", 50, 5, "2026-08-01")], {}, HOJE);
  assert.deepEqual(filtrarCarteira(c, { termo: "construcoes" }).map((x) => x.cliente), ["Construções Alfa"]);
  assert.deepEqual(filtrarCarteira(c, { termo: "a" }).length, 2, "termo curto não filtra");
});

test("o filtro de data RECONTA o cartão, não só esconde cliente", () => {
  // Se apenas escondesse, o valor mostrado seria o da dívida inteira e a soma
  // da tela não fecharia com a lista.
  const c = carteiraDeCobranca(
    [tv("Alfa", 100, 200, "2025-01-10"), tv("Alfa", 400, 5, "2026-08-10")], {}, HOJE);
  assert.equal(c[0].valor, 500);
  const so2026 = filtrarCarteira(c, { de: "2026-01-01" });
  assert.equal(so2026[0].valor, 400);
  assert.equal(so2026[0].qtd, 1);
  assert.equal(so2026[0].maiorAtraso, 5, "o maior atraso também é recontado");
});

test("cliente sem nenhum título no período SAI da lista", () => {
  const c = carteiraDeCobranca(
    [tv("Alfa", 100, 5, "2026-08-10"), tv("Beta", 900, 900, "2021-01-01")], {}, HOJE);
  assert.deepEqual(filtrarCarteira(c, { de: "2026-01-01" }).map((x) => x.cliente), ["Alfa"]);
});

test("título sem vencimento não sobrevive a um filtro de data", () => {
  // Sem data não dá para afirmar que está no período: incluir seria inventar.
  const c = carteiraDeCobranca([{ cliente: "Alfa", valor: 100, dias: 5 }], {}, HOJE);
  assert.equal(c.length, 1);
  assert.equal(filtrarCarteira(c, { de: "2020-01-01" }).length, 0);
  assert.equal(filtrarCarteira(c, {}).length, 1, "sem filtro ele continua lá");
});

test("os quatro números do topo SOMAM o total — nenhum cliente fica sem card", () => {
  /* Era o buraco: quem estava "negociando"/"contestou"/"não atendeu" (ou
     prometeu SEM data) não aparecia em card nenhum, e a soma de cabeça do CEO
     não fechava. Todo cartão cai em exatamente um dos quatro. */
  const hoje = "2026-08-23";
  const t = (cliente, valor) => ({ cliente, valor, dias: 10, vencimento: "2026-08-01" });
  const ch = (situacao, promessa = "") => ({ chamados: { c1: { data: "2026-08-20", situacao, promessa } } });
  const cartoes = carteiraDeCobranca(
    [t("QUEBRADA", 100), t("NUNCA", 50), t("AGUARDA", 30), t("NEGOCIA", 20), t("PROMETEU SEM DATA", 7)],
    {
      QUEBRADA: ch("prometeu", "2026-08-21"),
      AGUARDA: ch("prometeu", "2026-08-25"),
      NEGOCIA: ch("negociar"),
      "PROMETEU SEM DATA": ch("prometeu"),
    },
    hoje,
  );
  const r = resumoDaCarteira(cartoes);
  assert.equal(r.valorQuebrado, 100);
  assert.equal(r.valorSemChamado, 50);
  assert.equal(r.valorAguardando, 30);
  assert.equal(r.valorEmConversa, 27, "negociando + promessa sem data");
  assert.equal(r.valorQuebrado + r.valorSemChamado + r.valorAguardando + r.valorEmConversa, r.total,
    "os quatro fecham com o total — o controle que consegue falhar");
});

test("anotar 'cobrado' não apaga a promessa vencida registrada antes", () => {
  /* O botão verde da lista grava um registro no diário. Se esse registro
     afirmasse um desfecho ("não atendeu"), ele viraria o último chamado e a
     promessa quebrada sumiria do primeiro número da aba Cobrança -- R$ 50 mil
     saindo da fila de cobrança com um clique. */
  const titulos = [{ id: 1, cliente: "ALFA", valor: 50000, dias: 30 }];
  const cobrancas = {
    [chaveCliente("ALFA")]: {
      chamados: {
        c1: { data: "2026-08-10", situacao: "prometeu", promessa: "2026-08-20", resumo: "prometeu pagar" },
        c2: { data: "2026-08-23", situacao: "", resumo: "Marcado como cobrado na lista (NF 123)" },
      },
    },
  };
  const [cartao] = carteiraDeCobranca(titulos, cobrancas, "2026-08-23");
  assert.equal(cartao.promessaVencida, true, "a promessa quebrada continua valendo");
  assert.equal(cartao.situacaoRotulo, "Prometeu pagar", "e o selo é o do desfecho real");
  assert.equal(cartao.diasSemContato, 0, "mas o contato de hoje conta como contato");
});

test('mesmo dia usa o horário real do servidor antes da ordem das chaves', () => {
  const antes = { data: HOJE, em: '2026-08-19T14:00:00+00:00', situacao: 'prometeu', promessa: HOJE };
  const depois = { data: HOJE, em: '2026-08-19T12:00:00-03:00', situacao: 'pagou' };
  for (const chamados of [{ antes, depois }, { depois, antes }]) {
    const [cartao] = carteiraDeCobranca([t('Alfa', 100)], { ALFA: { chamados } }, HOJE);
    assert.equal(cartao.desfecho.situacao, 'pagou');
  }
});

test('promessa antiga não vira descumprimento de dívida nova e permanece no histórico', () => {
  const registro = { chamados: { a: { data: '2026-07-10', situacao: 'prometeu', promessa: '2026-07-15' } } };
  const novo = { ...tv('Alfa', 45, 2, '2026-08-17'), emissao: '2026-08-10' };
  const [cartao] = carteiraDeCobranca([novo], { ALFA: registro }, HOJE);
  assert.equal(cartao.promessaVencida, false);
  assert.equal(cartao.chamados.length, 1);
  assert.equal(resumoDaCarteira([cartao]).aguardando, 0);
});

test('promessas de data impossível ou anterior ao contato pedem conferência', () => {
  for (const promessa of ['2026-02-30', '2026-08-09']) {
    const registro = { chamados: { a: { data: '2026-08-10', situacao: 'prometeu', promessa } } };
    const [cartao] = carteiraDeCobranca([t('Alfa', 100)], { ALFA: registro }, HOJE);
    assert.equal(cartao.promessaVencida, false);
    assert.equal(resumoDaCarteira([cartao]).aguardando, 0);
  }
});

test('diário indisponível e nomes ambíguos não viram clientes sem contato', () => {
  const [semDiario] = carteiraDeCobranca([t('Alfa', 100)], null, HOJE);
  assert.equal(semDiario.semChamado, null);
  assert.equal(semDiario.prioridade, null);
  assert.equal(semDiario.promessaVencida, null);
  assert.equal(semDiario.diarioDisponivel, false);
  const ambiguos = [1,2].map(id => ({ ...t('Alfa', 100), clienteChave: 'doc:' + id, ambiguo: true }));
  const cartoes = carteiraDeCobranca(ambiguos, { ALFA: { prioridade: 'alta', chamados: { a: { data: HOJE } } } }, HOJE);
  assert.equal(cartoes.length, 2);
  for (const c of cartoes) {
    assert.equal(c.chave, null);
    assert.equal(c.chaveDiario, null);
    assert.equal(c.diarioDisponivel, false);
    assert.equal(c.chamados.length, 0);
    assert.equal(c.semChamado, null);
  }
});

test('centavos somados por título e chave de gravação distinta da chave visual', () => {
  const dados = [0.1, 0.2].map(valor => ({ ...t('Álfa', valor), clienteChave: 'doc:1' }));
  const [c] = carteiraDeCobranca(dados, { ALFA: { prioridade: 'alta' } }, HOJE);
  assert.equal(c.valor, 0.3);
  assert.equal(c.clienteChave, 'doc:1');
  assert.equal(c.chaveDiario, 'ALFA');
  assert.equal(c.chave, 'ALFA');
  assert.equal(c.prioridade, 'alta');
});

test('uma marcação em título não vira desfecho nem apaga promessa', () => {
  const t1 = { ...t('Alfa', 10), cobrado: true, cobradoHa: 1 };
  const [apenasMarca] = carteiraDeCobranca([t1], {}, HOJE);
  assert.equal(apenasMarca.semChamado, false);
  assert.equal(apenasMarca.diasSemContato, 1);
  assert.equal(apenasMarca.desfecho, null);
  const [comPromessa] = carteiraDeCobranca([t1], {
    ALFA: { chamados: { antigo: { data: '2026-08-10', situacao: 'prometeu', promessa: '2026-08-12' } } },
  }, HOJE);
  assert.equal(comPromessa.promessaVencida, true);
  assert.equal(comPromessa.diasSemContato, 1);
});

test('sem data de contato comprovada, não mostrar dias negativos nem data inventada', () => {
  for (const data of ['2026-09-02', '2026-02-31', '']) {
    const [c] = carteiraDeCobranca([t('Alfa', 100)], {
      ALFA: { chamados: { x: { data, situacao: 'semResposta' } } },
    }, HOJE);
    assert.equal(c.diasSemContato, null);
  }
});

test('horários completos seguem o dia de Brasília, inclusive na virada UTC', () => {
  const [c] = carteiraDeCobranca([t('Alfa', 10)], {
    ALFA: { chamados: { x: { data: '2026-08-19T01:30:00Z', situacao: 'semResposta' } } },
  }, HOJE);
  assert.equal(c.ultimo.data, '2026-08-18');
  assert.equal(c.diasSemContato, 1);
});

test('o filtro pelo nome visível funciona sem chave do diário e ausência não vira negociação', () => {
  const cartoes = carteiraDeCobranca([{ ...t('Alfa', 100), ambiguo: true }], {}, HOJE);
  const resultado = filtrarCarteira(cartoes, { termo: 'alfa' });
  assert.equal(resultado.length, 1);
  const r = resumoDaCarteira(resultado);
  assert.equal(r.emConversa, 0);
  assert.equal(r.semChamado, 0);
  assert.equal(r.total, 100);
  assert.equal(r.valorSemHistorico, 100);
});

test('o recorte não reaplica à dívida nova uma promessa da dívida antiga', () => {
  const registro = { chamados: { a: { data: '2026-07-10', situacao: 'prometeu', promessa: '2026-07-15' } } };
  const cartoes = carteiraDeCobranca([
    tv('Alfa', 30, 45, '2026-07-05'), tv('Alfa', 40, 2, '2026-08-17'),
  ], { ALFA: registro }, HOJE);
  const [novo] = filtrarCarteira(cartoes, { de: '2026-08-01' });
  assert.equal(cartoes[0].promessaVencida, true);
  assert.equal(novo.promessaVencida, false);
  assert.equal(novo.desfecho, null);
  assert.equal(novo.chamados.length, 1);
});

test('promessa residual em outro desfecho não vira data de agendamento', () => {
  const registro = { chamados: { a: { data: '2026-08-10', situacao: 'pagou', promessa: '2026-08-21' } } };
  const [c] = carteiraDeCobranca([t('Alfa', 100)], { ALFA: registro }, HOJE);
  assert.equal(c.desfecho.situacao, 'pagou');
  assert.equal(c.desfecho.promessa, '');
  assert.equal(c.chamados[0].promessa, '2026-08-21');
});

test('o resumo não classifica como conversa ou sem tentativa quando o diário está indisponível', () => {
  const cartoes = carteiraDeCobranca([t('Alfa', 100.10), t('Beta', 0.20)], null, HOJE);
  const resumo = resumoDaCarteira(cartoes);
  assert.equal(resumo.semHistorico, 2);
  assert.equal(resumo.valorSemHistorico, 100.30);
  assert.equal(resumo.total, 100.30);
  assert.equal(resumo.emConversa + resumo.semChamado + resumo.aguardando + resumo.quebradas, 0);
});
