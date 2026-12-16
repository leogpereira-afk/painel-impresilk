import { carteiraDeCobranca, chaveCliente, grupoCliente } from './cobrancas.js';
import { atrasouDeNovo } from './contasAtrasadas.js';
import { diaValido } from './contatoCobranca.js';

// A pontuação organiza o trabalho da equipe. O diário e a prioridade que a
// equipe escolheu permanecem independentes e nunca são alterados pelo cálculo.
export const PESOS_SILK = Object.freeze({ tempo: 30, valor: 25, promessa: 20, contato: 15, reincidencia: 10 });
const chaves = Object.keys(PESOS_SILK);
const centavos = valor => Math.round(valor * 100);
const real = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const ordemTexto = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const faixa = n => n >= 80 ? 'critico' : n >= 60 ? 'alta' : n >= 40 ? 'atencao' : 'acompanhamento';
const dias = n => n + (n === 1 ? ' dia' : ' dias');

export function validarPesos(pesos) {
  if (!pesos || Object.keys(pesos).length !== chaves.length) return false;
  return chaves.every(k => {
    const n = pesos[k];
    return Object.hasOwn(pesos, k) && Number.isFinite(n) && n >= 0 && n <= 100 && n === centavos(n) / 100;
  }) && chaves.reduce((total, k) => total + centavos(pesos[k]), 0) === 10000;
}

// Percentil 90 pelo posto mais próximo, antes dos filtros. Um único saldo
// excepcional não precisa achatar a prioridade dos demais. Valores em centavos.
function referencia(valores) {
  const lista = valores.filter(v => v > 0).sort((a, b) => a - b);
  return lista[Math.ceil(lista.length * 0.9) - 1] || null;
}

function escalas(config, titulos, faturar) {
  const ativa = new Map();
  for (const t of titulos) {
    const chave = grupoCliente(t);
    ativa.set(chave, (ativa.get(chave) || 0) + centavos(t.valor));
  }
  const idades = Array.isArray(config?.faixasIdade) ? config.faixasIdade.filter(n => Number.isFinite(n) && n > 0) : [];
  const limite = config?.parametros?.diasEscala;
  return {
    tempo: idades.length ? Math.max(...idades) : 90,
    contato: Number.isFinite(limite) && limite > 0 ? limite : 10,
    titulo: referencia([...ativa.values()]),
    entrega: referencia(faturar.map(f => centavos(f.saldo))),
  };
}

const indisponivel = motivo => ({ pontos: null, faixa: 'indisponivel', motivos: [motivo] });

// Cada fator é uma fração de 0 a 1. Atribuir as sobras do arredondamento
// às maiores frações garante que a soma dos pontos exibidos feche no total.
function pontuar(pesos, fatores) {
  if (!pesos) return indisponivel('A soma dos cinco pesos precisa ser 100%.');
  const total = fatores.reduce((s, [id]) => s + centavos(pesos[id]), 0);
  if (!total) return indisponivel('Os critérios aplicáveis a esta fila estão com peso zero.');
  const parcelas = [];
  for (const [id, fracao, descricao] of fatores) {
    if (pesos[id] === 0) continue;
    if (!Number.isFinite(fracao) || fracao < 0) return indisponivel(descricao);
    const exato = 100 * Math.min(1, fracao) * centavos(pesos[id]) / total;
    parcelas.push({ descricao, exato, pontos: Math.floor(exato) });
  }
  const pontos = Math.round(parcelas.reduce((s, x) => s + x.exato, 0));
  const faltam = pontos - parcelas.reduce((s, x) => s + x.pontos, 0);
  const sobra = p => p.exato - p.pontos;
  for (const p of [...parcelas].sort((a, b) => sobra(b) - sobra(a)).slice(0, faltam)) p.pontos++;
  const motivos = parcelas.map(p => p.pontos + (p.pontos === 1 ? ' ponto · ' : ' pontos · ') + p.descricao);
  return { pontos, faixa: faixa(pontos), motivos };
}

function fatorValor(valor, teto) {
  return teto ? ['valor', centavos(valor) / teto, 'Saldo de ' + real.format(valor) +
    ' com peso máximo a partir de ' + real.format(teto / 100) + ' (percentil 90).']
    : ['valor', null, 'Sem referência de valor disponível para esta carteira.'];
}

function pontosCliente(c, pesos, escala) {
  if (!c.diarioDisponivel) return indisponivel(c.ambiguo ? 'Não há vínculo seguro com o diário.' : 'Diário de cobrança indisponível.');
  if (c.revisarHistorico) return indisponivel('Confira as datas ou a situação do último registro.');
  const repetiu = atrasouDeNovo(c.titulos.filter(t => !t.antiga));
  const semContato = c.semChamado ? c.maiorAtraso : c.diasSemContato;
  const motivoContato = semContato == null ? 'Tentativa registrada sem data confirmada.'
    : (c.semChamado ? 'Sem tentativa registrada desde o vencimento mais antigo' : 'Desde a última tentativa') +
      ' · ' + dias(semContato) + '. Peso máximo a partir de ' + dias(escala.contato) + '.';
  return pontuar(pesos, [
    ['tempo', c.maiorAtraso / escala.tempo, 'Maior atraso de ' + dias(c.maiorAtraso) + '. Peso máximo a partir de ' + dias(escala.tempo) + '.'],
    fatorValor(c.valor, escala.titulo),
    ['promessa', c.promessaVencida ? 1 : 0, c.promessaVencida
      ? 'Promessa vencida, com saldo a conferir.' : 'Sem promessa vencida vinculada ao recorte.'],
    ['contato', semContato == null ? null : semContato / escala.contato, motivoContato],
    ['reincidencia', repetiu ? 1 : 0, repetiu
      ? 'Há notas ou O.S. distintas em atraso neste recorte.' : 'Sem repetição comprovada no recorte ativo.'],
  ]);
}

// Há bloqueios mesmo quando a tela exibe só uma parte dos títulos. O recorte
// não deve liberar uma mensagem que a ficha completa exige revisar primeiro.
function impedimento(t, hoje) {
  if (t.ambiguo || t.bloqueio) return 'Confira no Mubisys o cliente e a origem dos títulos antes de qualquer contato.';
  if (!diaValido(t.vencimento) || t.vencimento >= hoje ||
      !diaValido(t.emissao) || t.emissao > t.vencimento) {
    return 'Confira as datas de emissão e vencimento no Mubisys.';
  }
  if (t.grupo === 'interna') return 'Resolva a pendência interna com a equipe antes de falar com o cliente.';
  if (t.tag === 'disputa') return 'Confira os documentos e resolva a divergência de valor.';
  if (t.tag === 'nfNaoEnviada') return 'Verifique a emissão e a entrega da nota fiscal ao cliente.';
  if (t.grupo === 'processo') return 'Confira o andamento do serviço e a documentação com a equipe.';
  return '';
}

function orientar(c, impedido, pontos) {
  if (c.ambiguo || impedido) return impedido || 'Confirme a identidade do cliente antes de associar o diário.';
  if (!c.diarioDisponivel) return 'Atualize o histórico antes de avaliar um novo contato.';
  if (c.revisarHistorico) return 'Revise o último contato e as datas do combinado no diário.';
  if (c.desfechoAnterior) return 'O combinado anterior não tem vínculo confirmado com estes títulos. Confira o histórico.';
  const situacao = c.desfecho?.situacao;
  if (situacao === 'pagou') return 'Confira o comprovante e a baixa no Mubisys antes de retomar o contato.';
  if (situacao === 'contestou') return 'Confira a contestação e os documentos com a equipe.';
  if (c.promessaVencida) return 'Confira se houve pagamento antes de retomar a promessa vencida.';
  if (situacao === 'prometeu') return 'Aguarde a data combinada e confira o pagamento no dia seguinte.';
  if (c.diasSemContato === 0) return 'Já houve uma tentativa hoje. Registre o próximo passo e evite repetir o contato.';
  if (!c.semChamado && c.diasSemContato == null) return 'Confirme a data da última tentativa no diário.';
  if (c.titulos.some(t => t.antiga)) return 'Revise os títulos anteriores ao corte com a gestão.';
  if (pontos == null) return 'Confira a base da prioridade antes de prosseguir.';
  return '';
}

// Rascunhos para revisão. Não usar nomes, documentos, destinatários, números de
// título, notas internas, condições ou alegações sobre o comportamento do cliente.
function orientarCliente(c, impedido, avaliacao) {
  const acao = orientar(c, impedido, avaliacao.pontos);
  if (acao) return { ...avaliacao, acao, liberarMensagem: false, whatsapp: '', email: '' };
  const negociar = c.desfecho?.situacao === 'negociar';
  const pergunta = negociar
    ? 'Podemos combinar um horário para conversar sobre as opções de pagamento?'
    : 'Você pode confirmar o contato do financeiro para conferirmos um título em aberto?';
  return {
    ...avaliacao,
    acao: negociar ? 'Verifique com a gestão as condições autorizadas antes da negociação.'
      : c.semChamado ? 'Confirme o saldo em aberto e o destinatário antes do primeiro contato.'
      : 'Revise a última tentativa, confira o saldo e combine uma data de retorno.',
    liberarMensagem: true,
    whatsapp: 'Olá! Aqui é da Impresilk. ' + pergunta,
    email: 'Olá!\n\nEstamos conciliando os pagamentos da Impresilk. ' + pergunta + '\n\nAgradecemos a atenção.\nEquipe Impresilk',
  };
}

function silkEntrega(f, repetida, pesos, escala) {
  // Só há evidência de entrega, saldo e outras O.S. Por isso redistribuímos
  // os pesos nesses três critérios, sem usar o diário de cobrança do cliente.
  const resultado = pontuar(pesos, [
    ['tempo', f.dias / escala.tempo, (f.dias === 0 ? 'Entrega hoje' : 'Entrega há ' + dias(f.dias)) + '. Peso máximo a partir de ' + dias(escala.tempo) + '.'],
    fatorValor(f.saldo, escala.entrega),
    ['reincidencia', repetida ? 1 : 0, repetida
      ? 'Há outras O.S. entregues com saldo a faturar deste cliente.' : 'Sem outra entrega vinculada no recorte.'],
  ]);
  const referencia = /^\d+$/.test(String(f.numero)) ? 'da O.S. ' + f.numero : 'da O.S.';
  const mensagem = 'Equipe de faturamento, confiram a entrega e o saldo sem título ' + referencia +
    ' no Mubisys. Verifiquem o sinal, os títulos já emitidos e o que falta faturar.';
  return {
    ...resultado,
    acao: 'Confira a entrega, o sinal e os títulos vinculados com o faturamento. Emita somente o saldo confirmado.',
    liberarMensagem: false, whatsapp: mensagem, email: mensagem,
  };
}

export function filtrarLinha(filtros) {
  const { de, ate, min, max, diasMin, diasMax } = filtros;
  const definido = n => n != null && n !== '';
  const termo = chaveCliente(filtros.busca);
  const doc = /^[\d./ -]+$/.test(termo) ? termo.replace(/\D/g, '') : '';
  const vendedores = new Set(filtros.vendedores || []);
  const valor = n => (!definido(min) || (Number.isFinite(n) && centavos(n) >= centavos(min))) &&
    (!definido(max) || (Number.isFinite(n) && centavos(n) <= centavos(max)));
  const idade = n => (!definido(diasMin) || (Number.isFinite(n) && n >= Number(diasMin))) &&
    (!definido(diasMax) || (Number.isFinite(n) && n <= Number(diasMax)));
  function comum(x, dia) {
    if (de && (!diaValido(de) || !diaValido(dia) || dia < de)) return false;
    if (ate && (!diaValido(ate) || !diaValido(dia) || dia > ate)) return false;
    const nomes = x.vendedores || [];
    if (vendedores.size && !nomes.some(n => vendedores.has(n)) &&
        !(nomes.length === 0 && vendedores.has('__sem__')) &&
        !(nomes.length > 1 && vendedores.has('__compartilhado__'))) return false;
    if (!termo) return true;
    // Baixas e vendas já têm chave resolvida pelo conciliador. Use-a para
    // a busca local sem replicar documentos nem preencher o cadastro.
    if (doc && (String(x.cnpj || '').replace(/\D/g, '').includes(doc) ||
        (x.clienteChave?.startsWith('doc:') && x.clienteChave.slice(4).includes(doc)))) return true;
    return chaveCliente([x.cliente, x.nf, x.os, x.numero, x.vendedor, ...nomes].join(' ')).includes(termo);
  }
  return {
    comum, valor, idade,
    porIdade: definido(diasMin) || definido(diasMax),
    soTitulos: !!(filtros.contato || filtros.prioridade || filtros.situacao || filtros.marcacao),
    porFaixa: s => !filtros.faixa || filtros.faixa === s.faixa,
  };
}

function filtrarDiario(c, { prioridade, contato, situacao }) {
  if (prioridade && prioridade !== c.prioridade) return false;
  if (contato === 'sem' && c.semChamado !== true) return false;
  if (contato === 'com' && c.semChamado !== false) return false;
  if (situacao === 'vencida') return c.promessaVencida === true;
  return !situacao || c.desfecho?.situacao === situacao;
}

const manual = { alta: 0, normal: 1, baixa: 2 };
const porSilk = (a, b) => (b.silk?.pontos ?? -1) - (a.silk?.pontos ?? -1);
const porCliente = (a, b) => ordemTexto.compare(a.cliente, b.cliente);
const porAtraso = (a, b) => (b.maiorAtraso ?? b.dias ?? -1) - (a.maiorAtraso ?? a.dias ?? -1);

function ordenar(lista, ordem, campoData, campoValor = 'valor') {
  const porValor = (a, b) => {
    const va = a[campoValor], vb = b[campoValor];
    if (va == null || vb == null) return Number(va == null) - Number(vb == null);
    return ordem === 'menor' ? va - vb : vb - va;
  };
  const porData = (a, b) => {
    const da = a[campoData], db = b[campoData];
    if (!da || !db) return Number(!da) - Number(!db);
    return (ordem === 'novas' ? -1 : 1) * da.localeCompare(db);
  };
  const criterios = {
    novas: porData,
    antigas: porData,
    maior: porValor,
    menor: porValor,
    atraso: porAtraso,
    manual: (a, b) => (manual[a.prioridade] ?? 3) - (manual[b.prioridade] ?? 3),
    cliente: porCliente,
  };
  const comparar = Object.hasOwn(criterios, ordem) ? criterios[ordem] : porSilk;
  return lista.sort((a, b) => comparar(a, b) || porSilk(a, b) || porAtraso(a, b) || porValor(a, b) ||
    porCliente(a, b) || ordemTexto.compare(a.id ?? a.clienteChave, b.id ?? b.clienteChave));
}

function detalharCartao(c, silk, ordem) {
  const { diarioDisponivel, semChamado, diasSemContato, promessaVencida, prioridade, clienteChave } = c;
  const datas = c.titulos.map(t => t.vencimento).filter(Boolean).sort();
  const titulos = c.titulos.map(t => ({
    ...t, clienteChave, ambiguo: c.ambiguo, diarioDisponivel, semChamado, diasSemContato, promessaVencida, prioridade, silk,
  }));
  return {
    ...c, silk, titulos: ordenar(titulos, ordem, 'vencimento'),
    vendedores: [...new Set(titulos.flatMap(t => t.vendedores || []))],
    maisAntigo: datas[0], maisRecente: datas.at(-1),
  };
}

// Busca e vendedor são comuns. Dinheiro e idade recortam títulos e entregas
// ANTES de agrupar. A faixa Silk é aplicada ao cartão já recalculado, e seus
// títulos herdam a mesma nota. O histórico não muda a base de vendas usada
// para a taxa. Baixas têm filtro de valor por pagamento, sem idade ou diário.
export function filtrarCobranca({
  base, cobrancas, hoje, corte = '', filtros = {}, pesos = PESOS_SILK, config,
}) {
  const f = filtrarLinha(filtros);
  const { ordem } = filtros;
  const periodo = !!(filtros.de || filtros.ate);
  const noCorte = dia => !corte || (diaValido(dia) && dia >= corte);
  const titulosBase = base?.titulos || [];
  const entregasBase = base?.faturar || [];
  const ativos = [];
  const recorte = [];
  const impedidos = new Map();
  const marcas = new Map();
  for (const t of titulosBase) {
    const antigo = !!t.antiga || !noCorte(t.vencimento);
    if (!antigo) ativos.push(t);
    if (antigo && !periodo) continue;
    const incluir = f.comum(t, t.vencimento) && f.valor(t.valor) && f.idade(t.dias)
      && (filtros.marcacao !== 'pendentes' || !t.cobrado)
      && (filtros.marcacao !== 'reincidentes' || t.reincidente);
    if (incluir) recorte.push(antigo && !t.antiga ? { ...t, antiga: true } : t);
    if (!antigo || incluir) {
      const chave = grupoCliente(t);
      const motivo = impedimento(t, hoje);
      if (motivo) impedidos.set(chave, motivo);
      if (t.cobrado) {
        if (!marcas.has(chave)) marcas.set(chave, []);
        marcas.get(chave).push(t);
      }
    }
  }
  const escala = escalas(config, ativos.length ? ativos : recorte, entregasBase);
  const ponderacao = validarPesos(pesos) ? pesos : null;
  const carteira = [];
  for (const c of carteiraDeCobranca(recorte, cobrancas, hoje, marcas)) {
    if (!filtrarDiario(c, filtros)) continue;
    const pontos = pontosCliente(c, ponderacao, escala);
    if (!f.porFaixa(pontos)) continue;
    const silk = orientarCliente(c, impedidos.get(c.clienteChave), pontos);
    carteira.push(detalharCartao(c, silk, ordem));
  }

  const entregas = f.soTitulos ? [] : entregasBase.filter(x =>
    f.comum(x, x.entregueEm) && f.valor(x.saldo) && f.idade(x.dias));
  const numeros = new Map();
  for (const x of entregas) {
    if (!x.clienteChave || !x.numero) continue;
    if (!numeros.has(x.clienteChave)) numeros.set(x.clienteChave, new Set());
    numeros.get(x.clienteChave).add(x.numero);
  }
  const faturar = entregas.map(x => ({
    ...x, silk: silkEntrega(x, numeros.get(x.clienteChave)?.size > 1, ponderacao, escala),
  })).filter(x => f.porFaixa(x.silk));

  const revisao = f.soTitulos || filtros.faixa ? [] : (base?.revisao || []).filter(x => {
    if (!f.comum(x, x.entregueEm) || !f.valor(x.valor)) return false;
    if (!f.porIdade) return true;
    const intervalo = diaValido(x.entregueEm) ? (Date.parse(hoje) - Date.parse(x.entregueEm)) / 86400000 : null;
    return f.idade(intervalo);
  });
  const vendas = (base?.vendas || []).filter(x =>
    (periodo || noCorte(x.dataAprovacao)) && f.comum(x, x.dataAprovacao));
  const recuperacoes = f.soTitulos || f.porIdade || filtros.faixa ? [] :
    (base?.recuperacoes || []).filter(x => f.comum(x, x.em) && f.valor(x.valor));

  return {
    carteira: ordenar(carteira, ordem, ordem === 'novas' ? 'maisRecente' : 'maisAntigo'),
    titulos: ordenar(carteira.flatMap(c => c.titulos), ordem, 'vencimento'),
    faturar: ordenar(faturar, ordem, 'entregueEm', 'saldo'),
    revisao: ordenar(revisao, ordem, 'entregueEm'),
    vendas: ordenar(vendas, ordem, 'dataAprovacao'),
    recuperacoes: ordenar(recuperacoes, ordem, 'em'),
  };
}
