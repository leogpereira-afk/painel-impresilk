// Espelho de pcp-sync/perfFonte e performance.js. Somente para leitura da Direção.
// O fechamento é a fonte definitiva, inclusive se a O.S. for reaberta depois.
const lista = (v) => (Array.isArray(v) ? v : []);
const chave = (v) => String(v ?? '').trim();
const idPCP = (v) => /^\d{6}$/.test(chave(v));
const calendario = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
function dia(v) {
  if (!v || !Number.isFinite(Date.parse(v))) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : calendario.format(new Date(v));
}
function centavos(v) {
  if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return null;
  const n = Number(String(v).includes(',') ? v.replace(/\./g, '').replace(',', '.') : v);
  return n >= 0 && Number.isSafeInteger(Math.round(n * 100)) ? Math.round(n * 100) : null;
}

// Rateio individual do PCP. Primeiro calcula a parte de TODOS os membros,
// inclusive os de fora do quadro. A sobra vai às maiores frações, depois ao menor ID.
function dividir(total, pesos, desempate) {
  const soma = pesos.reduce((a, b) => a + BigInt(b), 0n);
  const partes = pesos.map((p, i) => {
    const v = BigInt(total) * BigInt(p);
    return { i, valor: Number(v / soma), resto: v % soma };
  });
  const sobra = total - partes.reduce((s, p) => s + p.valor, 0);
  const ordem = [...partes].sort((a, b) =>
    a.resto === b.resto ? desempate(a.i, b.i) : a.resto > b.resto ? -1 : 1
  );
  for (let i = 0; i < sobra; i++) ordem[i].valor++;
  return partes.map((p) => p.valor);
}

const soma100 = (itens) =>
  itens.length > 0 &&
  itens.every((m) => Number.isInteger(m?.cota) && m.cota >= 0 && m.cota <= 10000) &&
  itens.reduce((s, m) => s + m.cota, 0) === 10000;

// Critério de pcp-divisao.mjs. Não usar a sugestão de cotas iguais da interface
// nem a cópia "final" que pode ter ficado desatualizada.
function divisao(grupos, equipe) {
  if (!soma100(grupos) || grupos.length > 10) return null;
  const todos = new Set(),
    equipes = new Set(),
    partes = [];
  for (const g of grupos) {
    const ms = lista(g.membros);
    if (!soma100(ms) || ms.length > 50 || equipes.has(g.equipeId)) return null;
    if (g.equipeId != null) equipes.add(g.equipeId);
    const lideres = ms.filter((m) => m.papel === 'lider');
    if (lideres.length !== 1 || lideres[0].pessoaId !== g.liderId) return null;
    const destino = lideres[0].cota ? lideres[0] : ms.find((m) => m.cota);
    let sobra = g.cota,
      alvo;
    for (const m of ms) {
      const id = chave(m.pessoaId);
      if (!idPCP(id) || todos.has(id) || !['lider', 'ajudante'].includes(m.papel)) return null;
      todos.add(id);
      const parte = { id, cota: Math.floor((g.cota * m.cota) / 10000) };
      if (m === destino) alvo = parte;
      partes.push(parte);
      sobra -= parte.cota;
    }
    alvo.cota += sobra;
  }
  if (equipe && (equipe.size !== todos.size || [...todos].some((id) => !equipe.has(id)))) return null;
  return partes.filter((p) => p.cota > 0);
}

function acumulador(pessoas) {
  const ids = new Map(),
    porPessoa = new Map();
  for (const p of pessoas) {
    const k = chave(p.idPessoa);
    if (idPCP(k)) ids.set(k, ids.has(k) ? null : p.id);
  }
  for (const id of ids.values()) if (id) porPessoa.set(id, { quantidade: 0, centavos: 0 });
  const resultado = { porPessoa, pendentes: 0 };
  function somar(partes, total) {
    const validas = soma100(partes) && new Set(partes.map((p) => p.id)).size === partes.length;
    const valores =
      validas && total != null
        ? dividir(
            total,
            partes.map((p) => p.cota),
            (i, j) => partes[i].id.localeCompare(partes[j].id)
          )
        : null;
    let pendente = !valores;
    const contados = new Set();
    partes.forEach(({ id }, i) => {
      const atual = porPessoa.get(ids.get(id));
      if (!atual) {
        pendente = true;
        return;
      }
      if (contados.has(id)) return;
      contados.add(id);
      atual.quantidade++;
      atual.centavos = valores && atual.centavos != null ? atual.centavos + valores[i] : null;
    });
    if (pendente) resultado.pendentes++;
  }
  function aberta(o, data, valor, alocacao, equipe) {
    const equipeAtual = equipe && new Set(equipe.map(chave).filter(Boolean));
    const partes =
      alocacao?.desatualizada !== true &&
      alocacao?.conferirRH !== true &&
      divisao(lista(alocacao?.grupos), equipeAtual);
    const perda = data >= '2026-10-01' && o.retrabalho && o.etapaOrigem === 'Instalação';
    // Se a divisão falhou, só a equipe efetiva da O.S. inteira comprova participação.
    if (!partes)
      somar(
        [...(equipeAtual || [])].map((id) => ({ id })),
        null
      );
    else somar(partes, perda ? 0 : valor);
  }
  function fechada(r) {
    if (r.erroConferencia) {
      resultado.pendentes++;
      return;
    }
    const partes = lista(r.membros).map((m) => ({
      id: chave(m?.chave),
      cota: Math.round(m?.percentual * 100),
    }));
    const valor =
      r.confirmado === true && !r.avisoValor && partes.every((p) => p.cota > 0)
        ? r.perda
          ? 0
          : centavos(r.valor)
        : null;
    somar(partes, valor);
  }
  return { resultado, aberta, fechada };
}

function quantidadeItem(it) {
  const bruto = it.qtde == null || it.qtde === '' ? it.qtd : it.qtde;
  const m = /^(\d+(?:[.,]\d+)*)\s*(.*)$/.exec(
    chave(bruto)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  );
  if (
    !m ||
    !/^(un|und|unid|unids|unidade|unidades|pc|pcs|pca|pcas|peca|pecas|cj|cjs|conj|conjunto|conjuntos|kit|kits|jg|jogo|jogos|placa|placas)?\.?$/.test(
      m[2]
    )
  )
    return 1;
  const n = Number(m[1].includes(',') ? m[1].replace(/\./g, '').replace(',', '.') : m[1]);
  return Number.isInteger(n) && n > 1 && n <= 1000000 ? n : 1;
}

// pcp-conferencia-entrega.mjs. Reconstituir o acumulado até o fim do mês,
// para o saldo de um item entregue em meses diferentes fechar no centavo.
function parciais(itens, conferencias, total) {
  const pesos = itens.length === 1 ? [1] : itens.map((it) => centavos(it?.subtotal));
  const valores =
    total != null && !pesos.includes(null) && pesos.some((p) => p > 0)
      ? dividir(total, pesos, (i, j) => pesos[j] - pesos[i] || i - j)
      : null;
  const catalogo = new Map(),
    saida = new Map();
  for (const [i, it] of itens.entries()) {
    if (!it) return null;
    const identidade = JSON.stringify(
      [it.item || '', it.descricao || '', it.medidas || '', it.qtde ?? it.qtd ?? '', it.unidade || ''].map(
        String
      )
    );
    const k = it.uid ? 'uid:' + it.uid : 'item:' + identidade;
    catalogo.set(k, catalogo.has(k) ? null : { i, identidade, n: quantidadeItem(it), usado: 0 });
  }
  for (const e of conferencias) {
    if (!e.id || saida.has(e.id) || !lista(e.itens).length) return null;
    let valor = 0;
    const vistos = new Set();
    for (const p of e.itens) {
      const it = catalogo.get(p?.chave);
      if (
        !it ||
        p.identidade !== it.identidade ||
        vistos.has(p.chave) ||
        !Number.isInteger(p.qtde) ||
        p.qtde <= 0 ||
        it.usado + p.qtde > it.n
      )
        return null;
      vistos.add(p.chave);
      const acumulado = (n) => Math.floor(((valores?.[it.i] ?? 0) * n) / it.n);
      valor += acumulado(it.usado + p.qtde) - acumulado(it.usado);
      it.usado += p.qtde;
    }
    saida.set(e.id, valores ? valor : null);
  }
  return saida;
}

async function ler(criar, ordem = 'id') {
  const linhas = [];
  for (let i = 0; i < 50000; i += 200) {
    const { data, error } = await criar()
      .order(ordem)
      .range(i, i + 199);
    if (error || !Array.isArray(data)) throw Error('Falha ao consultar entregas.');
    linhas.push(...data);
    if (data.length < 200) return linhas;
  }
  throw Error('Leitura de entregas incompleta.');
}

async function lotes(ids, buscar, ordem) {
  const dados = [];
  for (let i = 0; i < ids.length; i += 75) {
    dados.push(...(await ler(() => buscar(ids.slice(i, i + 75)), ordem)));
  }
  return dados;
}

async function fechamentos(pcp, de, ate, acc) {
  const cabecalhos = await ler(() =>
    pcp(
      'performance_fechamentos',
      'id,de:registro->>de,ate:registro->>ate,revisao:registro->>revisao,inteiras:registro->inteiras'
    )
  );
  const periodos = new Map();
  for (const f of cabecalhos) {
    const k = f.de + ':' + f.ate;
    if (!periodos.has(k) || Number(f.revisao) >= Number(periodos.get(k).revisao)) periodos.set(k, f);
  }
  const vale = [...periodos.values()];
  const desteMes = (f) => f.de <= ate && f.ate >= de;
  const inteiras = new Set(),
    selos = vale.filter(desteMes);
  // O formato antigo não traz o índice "inteiras". Ler registros só para o
  // período em consulta ou para construir o índice que falta no selo antigo.
  const ids = vale.filter((f) => desteMes(f) || !Array.isArray(f.inteiras)).map((f) => f.id);
  const linhas = await lotes(ids, (lote) =>
    pcp('performance_fechamentos', 'id,registros:registro->registros').in('id', lote)
  );
  const porId = new Map(linhas.map((r) => [r.id, r.registros]));
  const vistos = new Set();
  for (const f of vale) {
    const regs = porId.get(f.id);
    if ((desteMes(f) || !Array.isArray(f.inteiras)) && !Array.isArray(regs))
      throw Error('Fechamento incompleto.');
    for (const r of f.inteiras ?? regs.filter((r) => !String(r.id).includes('::entrega:')))
      inteiras.add(r.id);
    if (!desteMes(f)) continue;
    for (const r of regs) {
      if (r.dia < de || r.dia > ate || vistos.has(r.id)) continue;
      vistos.add(r.id);
      acc.fechada(r);
    }
  }
  return {
    inteiras,
    fechado: (data) => selos.some((s) => data >= s.de && data <= s.ate),
    completo: selos.some((s) => s.de <= de && s.ate >= ate),
  };
}

const camposOS = [
  'id',
  'numero:registro->>numero',
  'tipo:registro->>tipo',
  'fim:registro->>finalizadaEm',
  'lancada:registro->entregaLancada->>data',
  'baixa:registro->baixaAutoERP->>em',
  'statusERP:registro->baixaAutoERP->>status',
  'classificacao:registro->conferenciaERP->>classificacao',
  'cancelada:registro->cancelamento->ativo',
  'cancelar:registro->cancelamento->cancelar',
  'retrabalho:registro->retrabalho',
  'etapaOrigem:registro->>etapaOrigem',
  'equipe:registro->equipe',
  'grupos:registro->alocacao->grupos',
  'desatualizada:registro->alocacao->desatualizada',
  'conferirRH:registro->alocacao->conferirRH',
  'valor:registro->valorTotal',
  'conferencias:registro->conferenciasEntrega',
].join(',');

export async function entregasDoMes(sb, mes, pessoas) {
  if (!/^20\d\d-(0[1-9]|1[012])$/.test(mes)) throw Error('Mês inválido.');
  const [a, m] = mes.split('-').map(Number);
  const data = (d) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10);
  const de = mes + '-01',
    ate = data(0);
  const pcp = (colecao, campos) =>
    sb.from('pcp_registros').select(campos).eq('colecao', colecao).eq('apagado', false);
  const acc = acumulador(pessoas);
  const { completo, fechado, inteiras } = await fechamentos(pcp, de, ate, acc);
  if (completo) return acc.resultado;

  // O primeiro dia UTC seguinte pode ainda pertencer ao mês em Brasília.
  // A data definitiva é a da entrega física ou da conferência por item.
  const periodo = (campo) => 'and(' + campo + '.gte.' + de + ',' + campo + '.lt.' + data(2) + ')';
  const filtro = [
    periodo('registro->>finalizadaEm'),
    periodo('registro->entregaLancada->>data'),
    'registro->>conferenciasEntrega.like.*' + mes + '-*',
  ].join(',');
  const os = (campos) => pcp('os', campos).or(filtro);
  // Consulte somente os IDs para as condições que usam o operador ou o histórico.
  const [linhas, automaticas, alteradas] = await Promise.all([
    ler(() => os(camposOS)),
    ler(() => os('id').ilike('registro->>finalizadoPor', 'Mubisys%')),
    ler(() => os('id').filter('registro->erpAlteracoes', 'cs', '[{"campos":[{"campo":"valorTotal"}]}]')),
  ]);
  const auto = new Set(automaticas.map((o) => o.id)),
    mudou = new Set(alteradas.map((o) => o.id));
  const aberto = (d) => d >= de && d <= ate && !fechado(d);
  const entregues = [];
  for (const o of linhas) {
    if (
      o.tipo === 'interno' ||
      inteiras.has(o.id) ||
      ['retirada', 'baixa_administrativa'].includes(o.classificacao)
    )
      continue;
    if (lista(o.conferencias).length) {
      const conf = o.conferencias
        .filter((e) => e?.dia && e.dia <= ate)
        .sort((x, y) => x.dia.localeCompare(y.dia) || chave(x.id).localeCompare(chave(y.id)));
      if (conf.some((e) => aberto(e.dia))) entregues.push({ o, conf });
      continue;
    }
    const fim = dia(o.fim),
      d = dia(o.lancada) || fim;
    if (!fim || !aberto(d) || o.cancelada || o.cancelar) continue;
    const baixa = auto.has(o.id) || o.baixa === o.fim;
    if (baixa && (/cancel/i.test(o.statusERP) || (!o.lancada && fim >= '2026-09-15'))) continue;
    entregues.push({ o, d });
  }
  const numeros = [
    ...new Set(
      entregues
        .filter(({ o }) => !mudou.has(o.id))
        .map(({ o }) => chave(o.numero))
        .filter(Boolean)
    ),
  ];
  const porItem = entregues.filter((e) => e.conf).map(({ o }) => o.id);
  const [ordens, produtos] = await Promise.all([
    lotes(numeros, (lote) => sb.from('painel_ordens').select('numero,valor').in('numero', lote), 'numero'),
    lotes(porItem, (lote) => pcp('os', 'id,itens:registro->itens').in('id', lote)),
  ]);
  const erp = new Map(),
    itens = new Map(produtos.map((r) => [r.id, lista(r.itens)]));
  for (const r of ordens) {
    const k = chave(r.numero);
    erp.set(k, erp.has(k) ? false : centavos(r.valor));
  }
  for (const { o, d, conf } of entregues) {
    const externo = mudou.has(o.id) ? null : erp.get(chave(o.numero));
    const total = externo === false ? null : (externo ?? centavos(o.valor));
    if (!conf) acc.aberta(o, d, total, o, lista(o.equipe));
    else {
      const valores = parciais(itens.get(o.id) || [], conf, total);
      for (const e of conf)
        if (aberto(e.dia)) {
          if (!valores) acc.resultado.pendentes++;
          else acc.aberta(o, e.dia, valores.get(e.id), e.alocacao);
        }
    }
  }
  return acc.resultado;
}
