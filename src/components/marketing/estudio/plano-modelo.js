import { diaValido, diasEntreDias, semanaDe, somarDias } from '../../../lib/calc/marketing-canais.js';
import { MES_VALIDO, mesVizinho, rotinasDoCanal } from '../derivar.js';
import { projetarAgenda } from '../../../../supabase/functions/_shared/planejamento.mjs';

// Sugestões editoriais. Nenhum valor, capacidade ou compromisso vem do modelo.
export const ROTEIRO = [
  ['Fachadas e letras', 'Lojistas em reforma ou abertura', 'O que posso manter na fachada?', 'Comparar uma reforma e uma instalação nova.', 'Pedir foto de frente, lateral e cidade.', 'Antes e depois no mesmo ângulo', 'Pedidos com foto e cidade'],
  ['Vitrines e sinalização', 'Lojas de rua e galerias', 'Como destacar a vitrine sem tapar o interior?', 'Conferir amostras, custos e instalação. Preparar o Dia do Consumidor.', 'Avaliar área, medidas e tipo de vidro.', 'Recorte e cobertura vistos da rua', 'Vitrines com medidas'],
  ['Varejo e Expomontes', 'Lojistas e expositores', 'O que precisa estar pronto para receber o público?', 'Separar o Dia do Consumidor da prospecção para a feira.', 'Pedir fotos da loja ou setor e planta do estande em particular.', 'Vitrine e planta sem dados do cliente', 'Expositores com projeto'],
  ['Estandes por ponto', 'Expositores e montadoras', 'O que cada ponto de comunicação inclui?', 'Detalhar testeira, balcão, fundo e acessos.', 'Separar montagem e retirada no orçamento.', 'Vista da entrada e desenho do estande', 'Vistorias e propostas'],
  ['Preparação da feira', 'Responsáveis por estandes', 'Qual altura e iluminação fazem sentido?', 'Conferir datas, material e equipe com o PCP.', 'Revisar a lista de itens e os acessos.', 'Amostra de iluminação e checklist', 'Projetos validados'],
  ['Expomontes em produção', 'Expositores com projetos em andamento', 'Como saber se a arte foi aplicada corretamente?', 'Conferir arte aprovada, fabricação e expedição.', 'Consultar o próximo ciclo quando a agenda estiver cheia.', 'Comparação entre arte e peça pronta', 'Artes aprovadas no prazo'],
  ['Entrega e presença local', 'Empresas da região e expositores', 'Como o público encontra o estande?', 'Documentar a entrega e abrir a conversa sobre a FENICS.', 'Pedir plantas e horários de montagem.', 'Depoimento autorizado e imagens da cidade', 'Casos liberados e retornos'],
  ['FENICS e relacionamento', 'Expositores e clientes da base', 'Quem confirma as medidas antes da produção?', 'Checar medidas com a montadora. Preparar o Dia do Cliente em separado.', 'Solicitar a planta e agendar a revisão do projeto.', 'Desenho cotado e amostra', 'Propostas por expositor'],
  ['Feira e Dia do Cliente', 'Expositores e clientes ativos', 'O que dá para reaproveitar depois da feira?', 'Registrar entrega e retirada. Retomar clientes por necessidade de atualização.', 'Avaliar itens que cabem na loja.', 'Estande instalado e itens reutilizáveis', 'Recompras e entregas'],
  ['Pós-venda e vitrines', 'Varejistas e antigos expositores', 'Como transformar o estande em ponto de venda?', 'Revisitar clientes e preparar a Black Friday.', 'Avaliar vitrine e estrutura antes de imprimir.', 'Visita de retorno e montagem de teste', 'Novos pedidos da base'],
  ['Black Friday e brindes', 'Varejistas e equipes de compras', 'Quais quantidades e prazos são viáveis?', 'Planejar vitrines com antecedência e conferir os kits.', 'Pedir quantidade, cidade e data desejada.', 'Amostras de personalização e embalagem', 'Pedidos com prazo viável'],
  ['Projetos e retomada', 'Clientes e parceiros de projetos', 'O que precisa mudar no próximo ciclo?', 'Rever os resultados por produto e canal. Planejar janeiro com a fábrica.', 'Pedir autorização para mostrar os projetos.', 'Portfólio autorizado e resumo por produto', 'O.S. líquidas e carteira'],
];
export const SETORES = { criacao: 'Criação', producao: 'Produção', instalacao: 'Instalação' };
export const MARCOS = {
  objetivo: 'Objetivo e capacidade', captacao: 'Captação', edicao: 'Edição',
  aprovacao: 'Aprovação', conferencia: 'Conferência', distribuicao: 'Distribuição',
  revisao7: 'Revisão inicial', revisao30: 'Revisão mensal',
};

export const dataTexto = d => diaValido(d) ? d.split('-').reverse().join('/') : 'Data a confirmar';

export function novaTrilha(id, titulo, feira = false) {
  const prazos = feira ? [-120, -90, -45, -21, -7, 0, 7, 30] : [-30, -21, -14, -7, -1, 0, 7, 30];
  return {
    id, titulo, origem: 'editorial', origemId: '', data: '', preparacao: '',
    marcos: Object.keys(MARCOS).map((id, i) => ({
      id, deslocamento: prazos[i], data: '', manual: false, concluido: false, aprovado: false,
    })),
  };
}

export function propostaMensal(mes) {
  if (!MES_VALIDO(mes)) throw new Error('Mês inválido.');
  const n = Number(mes.slice(-2));
  const [produto, publico, problema, objetivo, oferta, provas, indicador] = ROTEIRO[n - 1];
  const titulos = {
    3: ['Dia do Consumidor', 'Expomontes'], 7: ['Presença local', 'FENICS'],
    8: ['FENICS', 'Dia do Cliente'], 9: ['FENICS', 'Dia do Cliente'],
  };
  const trilhas = (titulos[n] || [produto]).map((titulo, i) =>
    novaTrilha(mes + '-' + (i + 1), titulo, /expomontes|fenics|feira|estandes/i.test(titulo)));
  return {
    id: 'plano-' + mes, mes, produto, publico, problema, objetivo, oferta, provas, indicador,
    destino: 'WhatsApp comercial', meta: null, verba: null, pcp: false, responsavel: '',
    revisao: 'No fim do mês, reunir Marketing, Comercial e PCP. Registrar o que repetir, ajustar e interromper.',
    fontes: 'Roteiro editorial sugerido · conferir catálogo, agenda e autorização das imagens.',
    cargas: Object.fromEntries(Object.keys(SETORES).map(k => [k, { demanda: null, disponivel: null }])),
    folgas: [], trilhas,
  };
}

export function resumoCarga({ demanda, disponivel }) {
  if (disponivel === 0) return 'Sem vagas';
  if (demanda == null || disponivel == null) return 'A confirmar';
  if (demanda === disponivel) return 'Lotada';
  const saldo = Math.abs(disponivel - demanda).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return demanda > disponivel ? 'Excedeu ' + saldo + ' h' : saldo + ' h livres';
}

export function cargaCompleta(plano) {
  return Object.keys(SETORES).every(k => {
    const { demanda, disponivel } = plano.cargas[k];
    return Number.isFinite(demanda) && Number.isFinite(disponivel) && demanda >= 0 && disponivel >= 0;
  });
}

export function janelaEdicao(dia, edicao) {
  if (!diaValido(dia) || !edicao) return '';
  if (diaValido(edicao.desde) && dia < edicao.desde) return 'Prospecção antes da janela de vendas';
  if (diaValido(edicao.ate) && dia > edicao.ate) return 'Depois da janela de vendas. Revisar a edição.';
  if (!diaValido(edicao.desde) || !diaValido(edicao.ate)) return 'Janela de vendas a confirmar';
  return 'Dentro da janela de vendas';
}

export function expediente(dia, folgas) {
  const semana = new Date(dia + 'T12:00:00Z').getUTCDay();
  return semana !== 0 && semana !== 6 && !folgas.includes(dia);
}

// O dia da publicação e os prazos informados continuam explícitos. Só as
// sugestões relativas recuam (preparo) ou avançam (revisões) no expediente.
export function recalcularTrilha(trilha, folgas = []) {
  const { data, preparacao } = trilha;
  const marcos = trilha.marcos.map(m => {
    if (m.manual || m.concluido) return m;
    let nova = '';
    if (m.id === 'objetivo' && diaValido(preparacao)) nova = preparacao;
    else if (diaValido(data) && Number.isInteger(m.deslocamento) && Math.abs(m.deslocamento) <= 365) {
      nova = somarDias(data, m.deslocamento);
      if (m.deslocamento !== 0) {
        const sentido = Math.sign(m.deslocamento);
        while (diaValido(nova) && !expediente(nova, folgas)) nova = somarDias(nova, sentido);
      }
    }
    if (!diaValido(nova)) nova = '';
    return nova === m.data ? m : { ...m, data: nova, aprovado: false };
  });
  return { ...trilha, marcos };
}

// Compara IDs estáveis, incluindo a mudança do vínculo sem troca de dia.
// Não altera as fontes, as peças, as edições ou seus pedidos.
export function replanejar(antes, rascunho) {
  const mudancas = [];
  const trilhas = rascunho.trilhas.map(t => {
    const antiga = antes.trilhas.find(a => a.id === t.id);
    const nova = recalcularTrilha(t, rascunho.folgas);
    const mudouOrigem = antiga && (antiga.origem !== t.origem || antiga.origemId !== t.origemId);
    const mudouBase = antiga && (antiga.data !== t.data || antiga.preparacao !== t.preparacao || mudouOrigem);
    if (mudouOrigem) mudancas.push({ id: t.id, titulo: t.titulo + ' · vínculo', de: antiga.origem, para: t.origem });
    const marcos = nova.marcos.map(m => {
      const previo = antiga?.marcos.find(a => a.id === m.id);
      if ((previo?.data || '') !== m.data) mudancas.push({
        id: t.id + ':' + m.id, titulo: t.titulo + ' · ' + MARCOS[m.id],
        de: dataTexto(previo?.data), para: dataTexto(m.data),
      });
      if (previo?.aprovado && (previo.data !== m.data || (mudouBase && !m.concluido && !m.manual))) {
        return { ...m, aprovado: false };
      }
      return m;
    });
    return { ...nova, marcos };
  });
  const revalidar = mudancas.length > 0 || Object.keys(SETORES).some(k =>
    ['disponivel', 'demanda'].some(c => antes.cargas[k][c] !== rascunho.cargas[k][c]));
  return { plano: { ...rascunho, trilhas, pcp: revalidar && antes.pcp ? false : rascunho.pcp }, mudancas };
}

// Projeção estrita. Sem descrições, valores, pessoas, arquivos ou comentários.
export function resumirAno(itens, ano) {
  if (!Array.isArray(itens)) throw new Error('Calendário incompleto.');
  const unicos = new Map();
  for (const a of itens) {
    if (!a?.id || Number(a.ano) !== Number(ano) || a.situacao === 'cancelada') continue;
    unicos.set(a.id, {
      id: a.id, titulo: a.titulo, periodo: a.periodo, ano: a.ano, mes: a.mes,
      dataInicio: a.dataInicio, dataFim: a.dataFim, preparacaoInicio: a.preparacaoInicio,
      implantarAte: a.implantarAte, situacao: a.situacao,
      grupo: ({ comercial: 'Comercial', saude: 'Institucional' })[a.categoria] || 'Interno',
      etapas: (a.etapas || []).map(({ id, prazo, situacao, titulo }) => ({ id, prazo, situacao, titulo })),
    });
  }
  return [...unicos.values()].sort((a, b) => a.mes - b.mes);
}

export function agendaDoMes(anuais, campanhas, mes) {
  const porId = new Map(anuais.map(a => [a.id, a]));
  const eventos = projetarAgenda(anuais, mes).map(e => ({
    id: e.id, href: e.href + '&mes=' + mes, titulo: e.titulo, data: e.periodo === 'mes' ? '' : e.data,
    tipo: 'empresa', detalhe: porId.get(e.acaoId).grupo + (e.periodo === 'mes' ? ' · mês inteiro' : ''),
  }));
  for (const a of anuais) {
    if (a.periodo === 'a_definir' && Number(mes.slice(-2)) === Number(a.mes)) eventos.push({
      id: 'planejamento:' + a.id + ':evento', data: '', tipo: 'empresa', titulo: a.titulo,
      detalhe: a.grupo + ' · data a confirmar',
      href: '/calendario-empresa?planejamento=1&ano=' + a.ano + '&acao=' + encodeURIComponent(a.id),
    });
  }
  for (const e of campanhas) {
    if (e.origem !== 'campanhas' || !e.id?.startsWith('campanha:') || !e.data?.startsWith(mes + '-')) continue;
    eventos.push({ id: e.id, tipo: 'edicao', detalhe: 'Ação comercial', titulo: e.titulo, data: e.data,
      href: e.href?.startsWith('/campanhas?campanha=') ? e.href : '/campanhas' });
  }
  return [...new Map(eventos.map(e => [e.id, e])).values()];
}

export function datasDoMes(mes) {
  const inicio = mes + '-01';
  const dias = diasEntreDias(inicio, mesVizinho(mes, 1) + '-01');
  return Array.from({ length: dias }, (_, i) => somarDias(inicio, i));
}

export function eventosDoPlano({ mes, pecas, planos, agenda, painel, folgas }) {
  const eventos = new Map();
  const add = e => {
    if (!e.data || (diaValido(e.data) && e.data.startsWith(mes + '-'))) eventos.set(e.id, e);
  };
  for (const p of pecas) if (p.id && diaValido(p.data)) add({
    id: 'peca:' + p.id, pecaId: p.id, tipo: 'peca', titulo: p.titulo, data: p.data,
    detalhe: [p.formato, p.status].filter(Boolean).join(' · '),
  });
  for (const e of agenda) add(e);
  for (const a of painel.acoes || []) if (a.id && diaValido(a.prazo)) add({
    id: 'acao:' + a.id, acaoId: a.id, tipo: 'rotina', titulo: a.nome, data: a.prazo, detalhe: a.status,
  });
  for (const plano of Object.values(planos)) {
    for (const t of plano.trilhas || []) {
      for (const m of t.marcos) if (diaValido(m.data)) add({
        id: [plano.id, t.id, m.id].join(':'), tipo: 'marco', titulo: MARCOS[m.id] + ' · ' + t.titulo,
        data: m.data, detalhe: m.concluido ? 'Concluído' : m.manual ? 'Ajuste manual' : 'Planejado',
        mesPlano: plano.mes, trilhaId: t.id,
      });
    }
  }
  const rotinas = (painel.canais || []).flatMap(c => rotinasDoCanal(painel.playbook, c.id).rotinas);
  const dias = datasDoMes(mes);
  for (const dia of dias) {
    if (!expediente(dia, folgas)) continue;
    for (const [frequencia, rotulo] of [['semanal', 'Revisão semanal'], ['diaria', 'Conferência diária']]) {
      const id = 'rotina:' + frequencia + ':' + (frequencia === 'semanal' ? semanaDe(dia) : dia);
      if (eventos.has(id)) continue;
      if (frequencia === 'semanal' && semanaDe(dia) < mes + '-01') continue;
      const itens = rotinas.filter(r => r.recorrencia === frequencia);
      if (itens.length) add({ id, tipo: 'rotina', data: dia, titulo: rotulo,
        detalhe: itens.length + (itens.length === 1 ? ' rotina' : ' rotinas'), itens });
    }
  }
  return [...eventos.values()].sort((a, b) => a.data.localeCompare(b.data));
}

// Referências públicas do varejo em 2027. Não geram eventos ou prazos na agenda.
// Um item cadastrado sem dia definido permanece sem dia, ainda que exista uma
// data convencional. Se houver homônimos, a equipe escolhe a origem no editor.
const VAREJO = [
  ['Dia do Consumidor', '03-15', 21],
  ['Dia do Cliente', '09-15', 23],
  ['Black Friday', '11-26', 32],
];
export function lembretesComerciais(mes, anuais) {
  const ano = mes.slice(0, 4);
  return VAREJO.flatMap(([nome, referencia, dias]) => {
    const fontes = anuais.filter(a => String(a.ano) === ano && a.grupo === 'Comercial'
      && a.titulo.toLowerCase().includes(nome.toLowerCase()));
    if (!fontes.length && ano !== '2027') return [];
    const a = fontes[0];
    const publicada = ano + '-' + referencia;
    const data = a ? (a.periodo === 'data' ? a.dataInicio : '') : publicada;
    const preparacao = a?.preparacaoInicio || (diaValido(data) ? somarDias(data, -dias) : '');
    if (![data, preparacao].some(d => d?.startsWith(mes + '-')) && !(a && Number(a.mes) === Number(mes.slice(-2)))) return [];
    if (fontes.length > 1) return [{ nome, detalhe: 'Mais de uma ação. Selecione a origem ao editar o plano.' }];
    const origem = !a ? 'Sugestão de varejo para revisar' : a.preparacaoInicio ? 'Calendário da empresa' : 'Preparo sugerido';
    return [{ nome, detalhe: origem + ' · preparo em ' + dataTexto(preparacao) + ' · evento em ' + dataTexto(data) }];
  });
}
