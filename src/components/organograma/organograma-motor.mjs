// Domínio puro, compartilhado pelo navegador e pela função agendada.
import { idsLideres } from './organograma-lideranca.mjs';

const TZ = 'America/Sao_Paulo';
const listaDeNomes = new Intl.ListFormat('pt-BR');
const relogio = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'medium' });
export function brasilia(iso) {
  const [dia, hora] = relogio.format(new Date(iso)).split(' ');
  return { dia, hora: hora.slice(0, 5) };
}
export const moverDia = (dia, n) =>
  new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const util = (dia, feriados = []) =>
  ![0, 6].includes(new Date(dia + 'T12:00Z').getUTCDay()) && !feriados.includes(dia);
export const atrasada = (fonte, agora) => {
  const tempo = Date.parse(agora) - Date.parse(fonte?.em);
  return !fonte?.ok || !Number.isFinite(tempo) || tempo > 7200000 || tempo < -300000;
};
export const limitesBase = {
  espera: { amarelo: 2, vermelho: 8 },
  atrasadas: { amarelo: 5, vermelho: null },
  receberValor: { amarelo: 50000, vermelho: null },
  riscoHoje: { amarelo: null, vermelho: 0 },
  diasParada: { amarelo: 2, vermelho: 3 },
  retrabalho: { amarelo: null, vermelho: 5 },
};
export const cores = { cinza: 'Sem dado', verde: 'Normal', amarelo: 'Atenção', vermelho: 'Crítico' };
const numero = Number.isFinite;
const notas = Object.keys(cores);
const pior = (lista) => notas[Math.max(0, ...lista.map((c) => notas.indexOf(c)))];
export const formatar = (v, u = '') => {
  if (!numero(v)) return 'Sem dado';
  const n = v.toLocaleString('pt-BR', {
    maximumFractionDigits: 2,
    minimumFractionDigits: u === 'R$' ? 2 : 0,
  });
  return u === 'R$' ? 'R$ ' + n : u === '%' ? n + '%' : n + (!u || u === 'itens' ? '' : ' ' + u);
};
export function classificar(valor, limites) {
  if (!numero(valor) || !limites) return 'cinza';
  for (const cor of ['vermelho', 'amarelo']) if (numero(limites[cor]) && valor > limites[cor]) return cor;
  return numero(limites.amarelo) || numero(limites.vermelho) ? 'verde' : 'cinza';
}
function uteisAte(dia, n, feriados) {
  const dias = [];
  for (let i = 0; dias.length < n && i < 400; i++) {
    const d = moverDia(dia, -i);
    if (util(d, feriados)) dias.unshift(d);
  }
  return dias;
}
const razao = (s) =>
  s && numero(s.carga) && s.carga >= 0 && s.efetivo > 0 && !s.desatualizado ? s.carga / s.efetivo : null;
export function capacidade(historico, dia, feriados = []) {
  // Compara com uma janela anterior, sem contaminar a referência com os cinco picos.
  const cinco = uteisAte(dia, 5, feriados);
  if (cinco.length !== 5) return { sugerir: false, media: null, dias: 0 };
  const base = Array.from({ length: 90 }, (_, i) => moverDia(cinco[0], -i - 1)).filter((d) =>
    util(d, feriados)
  );
  const valores = base.map((d) => razao(historico.get(d))).filter(numero);
  const serie = cinco.map((d) => razao(historico.get(d)));
  const media =
    valores.length === base.length && valores.length
      ? valores.reduce((a, b) => a + b, 0) / valores.length
      : null;
  const sugerir = media > 0 && serie.every((v) => numero(v) && v > media * 1.3);
  return {
    sugerir,
    media,
    dias: valores.length,
    esperados: base.length,
    serie,
    cinco,
    motivo: sugerir
      ? 'Precisa de mais gente? Nos últimos 5 dias úteis foram ' +
        serie.map((v) => formatar(v)).join(' / ') +
        ' itens por pessoa. Média anterior de 90 dias: ' +
        formatar(media) +
        '. Os cinco dias superaram ' +
        formatar(media * 1.3) +
        '.'
      : null,
  };
}
export function serieMetrica(hist, id, dia, n) {
  return Array.from({ length: n }, (_, i) => {
    const d = moverDia(dia, i + 1 - n),
      r = hist.get(d);
    const valor = r?.metricas?.find((m) => m.id === id)?.valor;
    return { dia: d, valor: !r?.desatualizado && numero(valor) ? valor : null };
  });
}
export const normalizar = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
export function porPosto(pessoas, cobertura) {
  const ativas = pessoas.filter((p) => p.ativo);
  return ativas.map((p) => {
    const backups = cobertura
      .filter((c) => c.titularId === p.id)
      .map((c) => ativas.find((b) => b.id === c.substitutoId && b.id !== p.id))
      .filter(Boolean);
    const funcao = ativas.filter(
      (x) => x.setorId === p.setorId && normalizar(x.cargo) === normalizar(p.cargo)
    );
    return {
      ...p,
      backups,
      unico: funcao.length === 1,
      descoberto: funcao.length === 1 && !backups.some((b) => !b.ausente),
    };
  });
}
const recomendacoes = {
  espera: 'Priorizar a fila por tempo de espera e confirmar o primeiro retorno.',
  atrasadas: 'Conferir os prazos das ordens vencidas e definir a sequência com a equipe.',
  diasParada: 'Verificar o motivo da pausa e registrar a previsão de retomada.',
  riscoHoje: 'Revisar a programação de hoje e confirmar o prazo com a coordenação.',
  receberValor: 'Revisar os títulos vencidos e priorizar as cobranças de maior impacto.',
  retrabalho: 'Revisar as causas e definir uma conferência antes da próxima entrega.',
};
function analisar(setor, postos, estado, dados, dia, agora) {
  const pessoas = postos.filter((p) => p.setorId === setor.id);
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));
  const lideres = idsLideres(setor)
    .map((id) => nomes.get(id))
    .filter(Boolean);
  const ativos = pessoas.filter((p) => !p.ausente);
  const limites = { ...limitesBase, ...estado.parametros.limites };
  const metricas = dados.metricas
    .filter((m) => m.setorId === setor.id)
    .map((m) => {
      const velha = atrasada(
        dados.fontes.find((f) => f.id === m.fonte),
        agora
      );
      return {
        ...m,
        itens: m.itens || [],
        velha,
        acao:
          setor.id === 'instalacao' && m.id === 'atrasadas'
            ? 'Conferir se houve instalação e se falta encerrar a ficha.'
            : recomendacoes[m.id],
        limite: limites[setor.id + '.' + m.id] || limites[m.id],
        cor: velha ? 'cinza' : classificar(m.valor, limites[setor.id + '.' + m.id] || limites[m.id]),
      };
    });
  const cargaM = metricas.find((m) => m.carga);
  const carga = cargaM?.valor ?? null;
  const efetivo = pessoas.length;
  const unicaAusente = efetivo === 1 && pessoas[0].ausente;
  const equipe = pessoas.map((p) => {
    const individuais = metricas.map((m) => {
      const valor = m.porPessoa?.[p.id] ?? null;
      return {
        ...m,
        valor,
        cor: m.velha ? 'cinza' : classificar(valor, m.limite),
        itens: m.itens.filter((i) => i.pessoaId === p.id),
      };
    });
    return {
      ...p,
      metricas: individuais,
      cor: unicaAusente ? 'vermelho' : p.ausente ? 'cinza' : pior(individuais.map((m) => m.cor)),
      carga: cargaM?.porPessoa?.[p.id] ?? null,
    };
  });
  const cor = unicaAusente ? 'vermelho' : pior([...metricas, ...equipe].map((m) => m.cor));
  const principal = unicaAusente
    ? null
    : [
        ...metricas,
        ...equipe
          .filter((p) => !p.ausente)
          .flatMap((p) =>
            p.metricas
              .filter((m) => ['amarelo', 'vermelho'].includes(m.cor))
              .map((m) => ({ ...m, nome: p.nome + ' · ' + m.nome }))
          ),
      ]
        .filter((m) => numero(m.valor))
        .sort(
          (a, b) =>
            notas.indexOf(b.cor) - notas.indexOf(a.cor) ||
            Number(b.id === 'riscoHoje') - Number(a.id === 'riscoHoje')
        )[0];
  const legenda =
    principal?.id === 'receberValor'
      ? 'Atraso consolidado do Painel'
      : setor.id === 'instalacao' && principal?.id === 'atrasadas'
        ? 'Instalações vencidas sem baixa'
        : principal?.nome;
  const resumo = unicaAusente
    ? 'Única pessoa ausente'
    : principal
      ? formatar(principal.valor, principal.unidade) + ' · ' + legenda
      : 'Sem dado operacional';
  const acao = unicaAusente
    ? 'Confirmar uma substituição para o posto.'
    : principal?.acao || 'Conferir os itens em atenção e combinar o próximo passo com a pessoa responsável.';
  const atual = {
    id: setor.id,
    cor,
    carga,
    efetivo,
    desatualizado: !!cargaM?.velha,
    metricas: metricas.map((m) => ({ id: m.id, valor: m.velha ? null : m.valor })),
  };
  const historico = new Map(
    (dados.historico || [])
      .filter((h) => h.dia < dia)
      .map((h) => [h.dia, h.setores?.find((s) => s.id === setor.id)])
  );
  historico.set(dia, atual);
  const cap = capacidade(historico, dia, estado.parametros.feriados);
  const vagas = estado.vagas.filter((v) => v.aberta && v.setorId === setor.id);
  const necessarias = setor.skills.filter(
    (s) => !ativos.some((p) => p.skills.some((k) => normalizar(s) === normalizar(k)))
  );
  return {
    ...setor,
    ...atual,
    metricas,
    principal,
    resumo,
    acao,
    equipe,
    historico,
    cap,
    vagas,
    media: razao(atual),
    necessarias,
    descobertos: equipe.filter((p) => p.descoberto),
    faltam: Math.max(0, setor.alvo - efetivo),
    responsavel: listaDeNomes.format(lideres) || 'A definir',
  };
}
function mensagem(s) {
  const itens = s.principal?.itens
    ?.slice(0, 5)
    .map((item, i) => i + 1 + '. ' + item.titulo + (item.detalhe ? ' · ' + item.detalhe : ''));
  return [
    '*' + s.nome + ' | ' + cores[s.cor] + '*',
    s.resumo,
    ...(itens?.length
      ? itens
      : [
          '1. ' +
            (s.efetivo === 1 && s.equipe[0].ausente
              ? 'Única pessoa ausente.'
              : 'Conferir o detalhe no painel.'),
        ]),
    (idsLideres(s).length > 1 ? '*Responsáveis* ' : '*Responsável* ') + s.responsavel,
    '*Ação* ' + s.acao,
  ].join('\n');
}
function alertasPara(setores, estado, agora, anteriores, fontes, previa = {}) {
  const { dia, hora } = brasilia(agora),
    feriados = estado.parametros.feriados || [];
  if (!util(dia, feriados)) return [];
  const anterior = uteisAte(moverDia(dia, -1), 1, feriados)[0];
  const novos = [];
  const destinatarios = setores.filter(
    (s) => s.cor === 'vermelho' || (s.cor === 'amarelo' && s.historico.get(anterior)?.cor === 'amarelo')
  );
  for (const s of destinatarios) {
    if (s.cor === 'vermelho' && (hora < '08:00' || hora > '18:30')) continue;
    if (s.cor === 'amarelo' && hora < '07:30') continue;
    const texto = mensagem(s);
    // Uma transição pode ter gerado outro alerta no instante da leitura anterior.
    // Para rearmar a cor atual, a referência é o último alerta dessa mesma cor.
    const ultimo = anteriores
      .filter((a) => a.setorId === s.id && a.tipo === s.cor)
      .sort((a, b) => Date.parse(b.em) - Date.parse(a.em))[0];
    const previaSetor = previa[s.id];
    const reentrada =
      ultimo &&
      previaSetor &&
      ['verde', 'amarelo', 'vermelho'].includes(previaSetor.cor) &&
      previaSetor.cor !== s.cor &&
      Date.parse(previaSetor.em) > Date.parse(ultimo.em) &&
      Date.parse(previaSetor.em) < Date.parse(agora) &&
      util(brasilia(previaSetor.em).dia, feriados);
    const mudou =
      reentrada ||
      (ultimo &&
        [...s.historico].some(
          ([d, h]) =>
            d > brasilia(ultimo.em).dia &&
            d < dia &&
            util(d, feriados) &&
            h &&
            !h.desatualizado &&
            h.cor !== 'cinza' &&
            h.cor !== s.cor
        ));
    if (ultimo && !mudou && (s.cor === 'vermelho' || ultimo.texto === texto)) continue;
    novos.push({
      id: s.cor + '-' + s.id + '-' + dia + (reentrada ? '-' + Date.parse(previaSetor.em) : ''),
      tipo: s.cor,
      setorId: s.id,
      em: agora,
      texto,
    });
  }
  if (hora >= '07:30' && hora < '08:00') {
    const ruins = fontes.filter((f) => atrasada(f, agora)).map((f) => f.nome);
    const linhas = destinatarios.map(
      (s, i) => i + 1 + '. *' + s.nome + '* · ' + s.resumo + ' · ' + s.responsavel + '\n' + s.acao
    );
    const texto = [
      '*Organograma Vivo | Resumo da direção*',
      dia.split('-').reverse().join('/'),
      ...(linhas.length ? linhas : ['Nenhum alerta confirmado nas fontes disponíveis.']),
      'Sem farol calculado em ' + setores.filter((s) => s.cor === 'cinza').length + ' setores.',
      ...(ruins.length ? ['*Dados desatualizados* ' + ruins.join(', ')] : []),
    ].join('\n');
    novos.push({ id: 'resumo-' + dia, tipo: 'resumo', setorId: null, em: agora, texto });
  }
  return novos.filter((n) => !anteriores.some((a) => a.id === n.id));
}
export function avaliar(estado, dados, agoraISO, alertasAnteriores = []) {
  const { dia } = brasilia(agoraISO);
  const postos = porPosto(estado.pessoas, estado.cobertura);
  const setores = estado.setores
    .filter((s) => s.ativo)
    .map((s) => analisar(s, postos, estado, dados, dia, agoraISO));
  return {
    setores,
    alertas: alertasPara(setores, estado, agoraISO, alertasAnteriores, dados.fontes, dados.anterior),
  };
}
