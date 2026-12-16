import { CRITERIOS, CRITERIOS_SERVICO, PESOS_PADRAO } from '../../../supabase/functions/_shared/consultoria-desenvolvimento.mjs';
import { diaBrasilia, horasUteis, prazoUtil } from '../../../supabase/functions/_shared/consultoria-tempo.mjs';
import { dataValida } from '../../../supabase/functions/_shared/reunioes.mjs';
import { painelEtapas } from './painelEtapas.js';
import { resumoProcesso } from './resumoProcesso.js';

const chaves = Object.keys(CRITERIOS);
const pesosServico = Object.fromEntries(Object.keys(CRITERIOS_SERVICO).map(k => [k, 1]));
const notaValida = x => Number.isFinite(x) && x >= 0 && x <= 100;
const arredondar = n => Math.round(n * 10) / 10;
const numeroBR = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const dataBR = dia => dia.split('-').reverse().join('/');
const porHora = (a, b) => Date.parse(a.em) - Date.parse(b.em);
const diasEntre = (inicio, fim) => (Date.parse(fim) - Date.parse(inicio)) / 86400000;

function media(valores, arredondarMedia = true) {
  const preenchidos = valores.filter(Number.isFinite);
  if (!preenchidos.length) return null;
  const n = preenchidos.reduce((total, v) => total + v, 0) / preenchidos.length;
  return arredondarMedia ? arredondar(n) : n;
}

function agrupar(itens, chave) {
  const grupos = new Map();
  for (const item of itens) {
    const id = chave(item);
    if (!grupos.has(id)) grupos.set(id, []);
    grupos.get(id).push(item);
  }
  return grupos;
}

export function classificar(nota) {
  if (!notaValida(nota)) return 'Sem avaliação';
  if (nota >= 90) return 'Excelência';
  if (nota >= 80) return 'Alto desempenho';
  if (nota >= 70) return 'Em desenvolvimento';
  if (nota >= 50) return 'Precisa de acompanhamento';
  return 'Necessita de plano de ação';
}

export function formatarHoras(horas) {
  if (!Number.isFinite(horas) || horas < 0) return '—';
  const minutos = Math.round(horas * 60);
  if (!minutos) return horas === 0 ? '0h' : '<1 min';
  if (minutos < 60) return minutos + ' min';
  return Math.floor(minutos / 60) + 'h' + (minutos % 60 ? String(minutos % 60).padStart(2, '0') : '');
}

// A cobertura é a parcela do peso que foi avaliada, não o número de respostas.
// A nota parcial usa só essa parcela. Nunca completar um campo ausente com zero.
function pontuar(notas, pesos, criterios) {
  let total = 0, coberto = 0, soma = 0;
  for (const k of criterios) {
    const peso = pesos[k];
    if (!notaValida(peso)) return { nota: null, cobertura: 0 };
    // O modelo admite centésimos tanto nos pesos como nas notas.
    const unidades = Math.round(peso * 100);
    total += unidades;
    if (notaValida(notas?.[k])) {
      coberto += unidades;
      soma += Math.round(notas[k] * 100) * unidades;
    }
  }
  return {
    nota: coberto ? Math.round(soma / (10 * coberto)) / 10 : null,
    cobertura: total ? Math.round(10000 * coberto / total) / 100 : 0,
  };
}

function avaliarPessoa(a) {
  // Conservar os pesos do dia do registro, mesmo após reconfiguração da ficha.
  const pesos = a.pesos || PESOS_PADRAO;
  const data = dataValida(a.data) ? a.data : diaBrasilia(a.em);
  return { ...a, data, pesos, ...pontuar(a.notas, pesos, chaves) };
}

function avaliarServico(servicos) {
  const historico = servicos.map(s => ({
    ...s, ...pontuar(s.notas, pesosServico, Object.keys(pesosServico)),
  })).sort(porHora);
  // Avaliar um consultor não substitui a avaliação do serviço inteiro.
  const ultima = historico.filter(s => !s.consultorId).at(-1);
  const porConsultor = Object.fromEntries(historico.filter(s => s.consultorId).map(s => [s.consultorId, s]));
  return { nota: ultima?.nota ?? null, cobertura: ultima?.cobertura ?? 0, historico, porConsultor };
}

function medirCiclo(ciclo, ferramenta, agoraMs, encerrado) {
  const { unidade, prazo, prazoRetorno } = ferramenta;
  // Uma pausa lançada durante a correção não altera horas já fechadas,
  // mesmo que a nova rodada comece no dia em que a anterior terminou.
  const pausas = (ferramenta.pausas || []).slice(0, ciclo.pausasAteAqui);
  const { disponivelEm, respostaEm, devolutivaEm } = ciclo;
  const prazoEm = prazoUtil(disponivelEm, prazo, unidade, pausas);
  const horasResposta = horasUteis(disponivelEm, respostaEm, pausas);
  const limiteRetorno = prazoUtil(respostaEm, prazoRetorno, unidade, pausas);
  const horasRetorno = horasUteis(respostaEm, devolutivaEm, pausas);
  // A resposta recebida no instante do vencimento está dentro do prazo.
  const noPrazo = prazoEm && horasResposta != null ? Date.parse(respostaEm) <= Date.parse(prazoEm) : null;
  const retornoNoPrazo = limiteRetorno && horasRetorno != null
    ? Date.parse(devolutivaEm) <= Date.parse(limiteRetorno) : null;
  const atrasada = !encerrado && !respostaEm && agoraMs > Date.parse(prazoEm);
  const retornoAtrasado = !encerrado && !devolutivaEm && agoraMs > Date.parse(limiteRetorno);
  return { ...ciclo, prazoEm, limiteRetorno, horasResposta, horasRetorno, noPrazo, retornoNoPrazo, atrasada, retornoAtrasado };
}

function medirFerramenta(f, nome, agoraMs, encerrado) {
  const atual = medirCiclo(f, f, agoraMs, encerrado);
  const historico = (f.historico || []).map(c => medirCiclo(c, f, agoraMs, true));
  const emCorrecao = !!historico.at(-1)?.correcao && !f.devolutivaEm;
  let status;
  if (f.devolutivaEm) status = 'Concluída';
  else if (encerrado) status = f.respostaEm ? 'Encerrada sem devolutiva' : 'Encerrada sem resposta';
  else if (f.respostaEm) status = atual.retornoAtrasado ? 'Devolutiva em atraso' : 'Aguardando devolutiva';
  else if (emCorrecao) status = atual.atrasada ? 'Correção em atraso' : 'Correção solicitada';
  else if (atual.atrasada) status = 'Resposta em atraso';
  else status = f.inicioEm ? 'Em resposta' : 'Aguardando início';
  return { ...atual, nome, historico, emCorrecao, status };
}

// Uma ferramenta conta uma vez, pelo ciclo atual. Reenvios ficam no histórico.
// Não misturar tempo de resposta do participante com tempo de devolutiva.
function resumoFerramentas(ferramentas) {
  const respondidas = ferramentas.filter(f => f.respostaEm);
  const noPrazo = respondidas.filter(f => f.noPrazo === true).length;
  const foraPrazo = respondidas.filter(f => f.noPrazo === false).length;
  const retornos = respondidas.filter(f => f.devolutivaEm);
  const notas = retornos.map(f => f.nota).filter(notaValida);
  return {
    respondidas: respondidas.length, pendentes: ferramentas.length - respondidas.length,
    noPrazo, foraPrazo,
    taxaNoPrazo: noPrazo + foraPrazo ? arredondar(100 * noPrazo / (noPrazo + foraPrazo)) : null,
    atrasadas: ferramentas.filter(f => f.atrasada).length,
    retornosAtrasados: respondidas.filter(f => f.retornoAtrasado).length,
    devolvidas: retornos.length, retornosPendentes: respondidas.length - retornos.length,
    noPrazoRetorno: retornos.filter(f => f.retornoNoPrazo === true).length,
    foraPrazoRetorno: retornos.filter(f => f.retornoNoPrazo === false).length,
    mediaResposta: media(respondidas.map(f => f.horasResposta), false),
    mediaRetorno: media(retornos.map(f => f.horasRetorno), false),
    qualidade: media(notas), qualidadeAvaliadas: notas.length,
  };
}

// Regra única para os traços do gráfico e o cálculo da evolução individual.
export function avaliacoesComparaveis(inicial, atual) {
  return inicial?.cobertura === 100 && atual?.cobertura === 100 &&
    notaValida(inicial.nota) && notaValida(atual.nota) &&
    chaves.every(k => notaValida(inicial.pesos?.[k]) && inicial.pesos[k] === atual.pesos?.[k]);
}

function perfil(pessoa, registros, ferramentas, planos) {
  const avaliacoes = registros.map(avaliarPessoa)
    .sort((a, b) => (a.data || '').localeCompare(b.data || '') || porHora(a, b));
  const primeira = avaliacoes[0], atual = avaliacoes.at(-1);
  const inicial = primeira?.nota ?? null, nota = atual?.nota ?? null;
  const comparavel = avaliacoes.length > 1 && avaliacoesComparaveis(primeira, atual);
  const evolucao = comparavel ? arredondar(nota - inicial) : null;
  const meses = new Map();
  for (const a of avaliacoes) {
    if (!a.data) continue;
    const mes = a.data.slice(0, 7);
    meses.set(mes, { mes, nota: a.nota, cobertura: a.cobertura, pesos: a.pesos });
  }
  const pdis = Array.from(agrupar(planos, p => p.pdiId || p.id).values(), revisoes => {
    revisoes.sort(porHora);
    return { ...revisoes.at(-1), revisoes };
  });
  const notas = atual?.notas || {};
  return {
    ...pessoa, nota, inicial, evolucao, cobertura: atual?.cobertura ?? 0, classificacao: classificar(nota),
    comprometimento: notaValida(notas.comprometimento) ? notas.comprometimento : null,
    notas, avaliacoes, pdis, ferramentas, ...resumoFerramentas(ferramentas), mensal: [...meses.values()],
  };
}

function mediasDeNotas(pessoas) {
  const completas = pessoas.filter(p => p.cobertura === 100 && p.nota != null);
  const parciais = pessoas.filter(p => p.cobertura < 100 && p.nota != null);
  return {
    avaliados: completas.length + parciais.length, completos: completas.length, parciais: parciais.length,
    media: media(completas.map(p => p.nota)), mediaParcial: media(parciais.map(p => p.nota)),
  };
}

// Cada pessoa contribui com a última avaliação de cada mês observado.
// A média mensal é um retrato da amostra. O delta da equipe vem de pares comparáveis.
function serieEquipe(pessoas) {
  const porMes = agrupar(pessoas.flatMap(p => p.mensal), m => m.mes);
  return Array.from(porMes, ([mes, itens]) => {
    const { media: nota, ...resto } = mediasDeNotas(itens);
    return { mes, nota, ...resto };
  }).sort((a, b) => a.mes.localeCompare(b.mes));
}

function retornoFinanceiro(financeiro, total) {
  const valor = n => Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  const custo = valor(financeiro?.investimento);
  const evidencia = financeiro?.evidencia?.trim() || '';
  const ganho = evidencia ? valor(financeiro.beneficio) : null;
  return {
    investimento: custo == null ? null : custo / 100,
    beneficio: ganho == null ? null : ganho / 100, evidencia,
    porPessoa: total && custo != null ? Math.round(custo / total) / 100 : null,
    roi: custo > 0 && ganho != null ? arredondar(100 * (ganho - custo) / custo) : null,
  };
}

const horaBR = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});

function pontosDeAtencao(pessoas, ferramentas, etapas, hoje) {
  const avisos = [];
  for (const f of ferramentas) {
    const limite = f.respostaEm ? f.limiteRetorno : f.prazoEm;
    const texto = f.nome + ' · ' + f.titulo + (limite ? ' · Prazo ' + horaBR.format(new Date(limite)) : '');
    const avisar = (tipo, titulo, acao) => avisos.push({
      tipo, titulo, texto, acao, aba: 'ferramentas', rhId: f.rhId, ferramentaId: f.id,
    });
    if (f.atrasada) avisar('atraso', f.emCorrecao ? 'Correção em atraso' : 'Resposta em atraso', 'Acompanhar resposta');
    else if (f.retornoAtrasado) avisar('retorno', 'Devolutiva em atraso', 'Ver devolutiva');
    else if (f.emCorrecao && !f.respostaEm) avisar('correcao', 'Correção solicitada', 'Ver ajuste pedido');
    else if (f.respostaEm && !f.devolutivaEm) avisar('pendente', 'Aguardando devolutiva', 'Acompanhar retorno');
  }
  for (const etapa of etapas.linhas) {
    const nota = etapa.avaliacoes?.at(-1)?.pontuacao;
    if (notaValida(nota) && nota < 6)
      avisos.push({ tipo: 'qualidade', titulo: 'Revisar qualidade da etapa', texto: etapa.titulo, acao: 'Ver etapa', aba: 'etapas', etapaId: etapa.id });
  }
  const maior = Math.max(0, ...pessoas.map(p => p.evolucao ?? 0));
  for (const p of pessoas) {
    const avisar = (tipo, titulo, texto, acao, vencida = false) => avisos.push({
      tipo, titulo, texto: p.nome + ' · ' + texto, acao, aba: 'desenvolvimento', rhId: p.rhId, vencida,
    });
    if (p.evolucao < 0) avisar('queda', 'Queda na avaliação', numeroBR(p.evolucao) + ' pontos', 'Revisar evolução');
    if (maior > 0 && p.evolucao === maior)
      avisar('destaque', 'Maior evolução', '+' + numeroBR(maior) + ' pontos', 'Ver progresso');
    const feedback = p.avaliacoes.filter(a => a.feedback?.trim() && a.data).at(-1);
    if (!feedback || diasEntre(feedback.data, hoje) >= 30)
      avisar('feedback', 'Feedback pendente', feedback ? 'Último em ' + dataBR(feedback.data) : 'Sem feedback registrado', 'Preparar conversa');
    for (const plano of p.pdis) {
      if (plano.situacao === 'concluido') continue;
      const data = diaBrasilia(plano.em);
      if (dataValida(plano.prazo) && plano.prazo < hoje)
        avisar('meta', 'Prazo da meta vencido', plano.meta + ' · ' + dataBR(plano.prazo), 'Revisar meta', true);
      else if (data && diasEntre(data, hoje) >= 30)
        avisar('meta', 'Meta sem atualização há 30 dias ou mais', plano.meta, 'Registrar acompanhamento');
    }
    const reforcar = chaves.filter(k => notaValida(p.notas[k]) && p.notas[k] < 70);
    if (reforcar.length)
      avisar('competencia', 'Competências a desenvolver', reforcar.map(k => CRITERIOS[k]).join(', '), 'Definir próximo passo');
  }
  // Quando o painel mostra só as primeiras linhas, prazos vencidos
  // devem aparecer antes das ações que ainda estão no prazo.
  const urgente = a => a.tipo === 'atraso' || a.tipo === 'retorno' || a.vencida === true;
  return avisos.sort((a, b) => Number(urgente(b)) - Number(urgente(a)));
}

// Somente registros já autorizados pelo servidor. O perfil interno de participante
// usa o próprio ID, mesmo quando o cadastro básico contém os demais envolvidos.
export function indicadoresConsultoria(item, agora = new Date()) {
  const hoje = diaBrasilia(agora) || (dataValida(agora) ? agora : diaBrasilia(new Date()));
  const agoraMs = dataValida(agora) ? Date.parse(agora + 'T23:59:59.999-03:00') : new Date(agora).getTime();
  const permissoes = item.tipo === 'consultoria' && item.permissoesDesenvolvimento || {};
  const gerir = permissoes.gerir === true;
  const portal = !gerir && permissoes.avaliar === true;
  const d = item.desenvolvimento || {};
  const equipe = new Map();
  for (const p of item.envolvidos || []) {
    if (!p.rhId || equipe.has(p.rhId)) continue;
    if (gerir) equipe.set(p.rhId, p);
    else if (portal || (permissoes.responder === true && p.rhId === permissoes.meuRhId)) {
      const { rhId, nome, area, cargo } = p;
      equipe.set(rhId, { rhId, nome, area, cargo });
    }
  }
  const processo = resumoProcesso(item, hoje);
  const etapas = painelEtapas(item.etapas || [], hoje);
  const visivel = x => equipe.has(x.rhId) && (!portal || x.origem === 'consultor');
  const ferramentas = (d.ferramentas || []).filter(visivel)
    .map(f => medirFerramenta(f, equipe.get(f.rhId).nome, agoraMs, processo.encerrado));
  const porPessoa = agrupar(ferramentas, f => f.rhId);
  const avaliacoes = agrupar((d.avaliacoes || []).filter(visivel), a => a.rhId);
  const planos = agrupar(portal ? [] : d.pdis || [], p => p.rhId);
  const pessoas = Array.from(equipe, ([id, p]) =>
    perfil(p, avaliacoes.get(id) || [], porPessoa.get(id) || [], planos.get(id) || []));
  const comparaveis = pessoas.filter(p => p.evolucao != null);
  const resumo = {
    total: pessoas.length, ...mediasDeNotas(pessoas), ...resumoFerramentas(ferramentas),
    comprometimento: media(pessoas.map(p => p.comprometimento)),
    comprometimentoAvaliados: pessoas.filter(p => p.comprometimento != null).length,
    comparaveis: comparaveis.length, evolucao: media(comparaveis.map(p => p.evolucao)),
    inicialComparavel: media(comparaveis.map(p => p.inicial)), atualComparavel: media(comparaveis.map(p => p.nota)),
    acoes: processo.acoes, implantadas: processo.implantadas, encerrado: processo.encerrado,
  };
  return {
    pessoas, ferramentas, etapas, resumo,
    alertas: gerir && !processo.encerrado ? pontosDeAtencao(pessoas, ferramentas, etapas, hoje) : [],
    servico: avaliarServico(gerir ? d.servicos || [] : []),
    retorno: retornoFinanceiro(gerir ? d.financeiro : null, pessoas.length),
    mensal: serieEquipe(pessoas),
  };
}
