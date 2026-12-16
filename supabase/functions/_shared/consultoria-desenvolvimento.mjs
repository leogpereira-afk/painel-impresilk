// Modelo de Consultorias. A porta autentica e confere a versão antes desta
// função. Só ela pode gravar, carimbar o histórico geral e projetar a resposta.
import { dataValida, idValido, ErroReuniao } from './reunioes.mjs';
import { diaBrasilia, prazoUtil } from './consultoria-tempo.mjs';
import { consultorAutorizado, LIMITE_FICHA, pessoasPublicas } from './consultoria-acesso.mjs';

export const CRITERIOS = Object.freeze({
  comprometimento: 'Comprometimento',
  qualidade: 'Qualidade das entregas',
  aplicacao: 'Aplicação prática',
  prazos: 'Cumprimento dos prazos',
  participacao: 'Participação nas atividades',
  resposta: 'Tempo de resposta',
  evolucao: 'Evolução individual',
});

export const PESOS_PADRAO = Object.freeze({
  comprometimento: 20,
  qualidade: 20,
  aplicacao: 20,
  prazos: 15,
  participacao: 10,
  resposta: 10,
  evolucao: 5,
});

export const CRITERIOS_SERVICO = Object.freeze({
  escopo: 'Cumprimento do escopo',
  pontualidade: 'Pontualidade das entregas',
  resposta: 'Tempo de resposta',
  qualidade: 'Qualidade das ferramentas',
  clareza: 'Clareza das orientações',
  disponibilidade: 'Disponibilidade',
  aplicabilidade: 'Aplicabilidade do conteúdo',
  evolucao: 'Evolução dos participantes',
  satisfacao: 'Satisfação da equipe',
  resultados: 'Resultados alcançados',
});

function exigir(ok, mensagem, status = 422) {
  if (!ok) throw new ErroReuniao(mensagem, status);
}
const permitir = (ok) => exigir(ok, 'Seu acesso não permite esta alteração na consultoria.', 403);
const objeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function texto(valor, limite, rotulo, obrigatorio = false) {
  if (valor == null && !obrigatorio) return '';
  exigir(typeof valor === 'string' && valor.length <= limite, 'Confira ' + rotulo + ' (até ' + limite + ' caracteres).');
  const v = valor.trim();
  exigir(!obrigatorio || v, 'Preencha ' + rotulo + '.');
  return v;
}

function numero(v, min, max, mensagem) {
  exigir(Number.isFinite(v) && v >= min && v <= max && Math.round(v * 100) / 100 === v, mensagem);
  return v;
}

function pontuacoes(valores, criterios, pesos = false) {
  exigir(objeto(valores) && Object.keys(valores).every(k => Object.hasOwn(criterios, k)),
    'Confira os critérios desta avaliação.');
  const resultado = {};
  let soma = 0, preenchidos = 0;
  for (const k of Object.keys(criterios)) {
    const v = valores[k];
    if (!pesos && v == null) resultado[k] = null;
    else {
      resultado[k] = numero(v, 0, 100, 'Informe valores de 0 a 100, com até duas casas decimais.');
      soma += Math.round(v * 100);
      preenchidos++;
    }
  }
  exigir(preenchidos, 'Informe ao menos uma nota.');
  exigir(!pesos || soma === 10000, 'A soma dos pesos precisa ser 100.');
  return resultado;
}

function linkSeguro(valor, pasta = false) {
  const link = texto(valor, 2000, 'o link');
  if (!link) return '';
  const mensagem = pasta ? 'Informe o link HTTPS de uma pasta do Google Drive.' : 'Informe um link HTTPS válido, sem credenciais.';
  exigir(/^https:\/\/[^\s/?#\\@]+(?:[/?#][^\s\\]*)?$/i.test(link) && !/[\x00-\x1f\x7f]/.test(link), mensagem);
  let url;
  try {
    url = new URL(link);
  } catch {
    throw new ErroReuniao(mensagem);
  }
  exigir(url.protocol === 'https:' && url.hostname && !url.username && !url.password, mensagem);
  if (pasta) {
    exigir(url.origin === 'https://drive.google.com' &&
      /^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+\/?$/.test(url.pathname), mensagem);
  }
  return url.href;
}

function etapa(r, id) {
  if (id == null || id === '') return '';
  exigir(idValido(id) && r.etapas?.some(e => e.id === id), 'Selecione uma etapa desta consultoria.');
  return id;
}

function participante(r, id) {
  exigir(idValido(id) && r.envolvidos?.some(p => p.rhId === id), 'Selecione uma pessoa desta consultoria.');
  return id;
}

function registrarAjuste(d, operacao, antes, marca, alteracao) {
  return {
    ...d,
    ...alteracao,
    alteracoes: [...(d.alteracoes || []), { id: crypto.randomUUID(), operacao, antes, ...marca }],
  };
}

function configurar(r, d, dados, marca) {
  const pesos = pontuacoes(dados.pesos, CRITERIOS, true);
  const ids = dados.compartilhados;
  exigir(Array.isArray(ids) && ids.length <= 150 && new Set(ids).size === ids.length,
    'Confira as pessoas selecionadas para o portal.');
  const compartilhados = ids.map(id => participante(r, id));
  const anteriores = new Map(Array.from(pessoasPublicas(r), ([id, rhId]) => [rhId, id]));
  // Retirar uma liberação invalida o identificador entregue ao portal. Uma
  // nova liberação não torna válidos os endereços de uma sessão antiga.
  const aliases = compartilhados.map(rhId => ({ rhId, id: anteriores.get(rhId) || crypto.randomUUID() }));
  const antes = { pesos: d.pesos, compartilhados: d.compartilhados };
  if (r.desenvolvimento?.pesos && compartilhados.length === antes.compartilhados.length &&
      compartilhados.every(id => anteriores.has(id)) &&
      Object.keys(pesos).every(k => pesos[k] === antes.pesos[k])) return d;
  return registrarAjuste(d, 'configurar', antes, marca, { pesos, compartilhados, aliases });
}

function pastaDaFicha(r, d, dados, marca) {
  const { tipo, refId = '' } = dados;
  if (tipo === 'etapa') exigir(etapa(r, refId), 'Selecione a etapa desta pasta.');
  else if (tipo === 'pessoa') participante(r, refId);
  else exigir(['consultoria', 'materiais', 'relatorios'].includes(tipo) && refId === '', 'Confira o destino da pasta.');
  exigir(typeof dados.url === 'string' && (dados.url === '' || dados.url.trim()), 'Informe o link da pasta ou remova-o explicitamente.');
  const url = linkSeguro(dados.url, true);
  const mesma = p => p.tipo === tipo && p.refId === refId;
  const anterior = d.pastas.find(mesma);
  if ((anterior?.url || '') === url) return d;
  const pastas = d.pastas.filter(p => !mesma(p));
  if (url) pastas.push({ tipo, refId, url, ...marca });
  return registrarAjuste(d, 'pasta', anterior || { tipo, refId, url: '' }, marca, { pastas });
}

function financeiro(d, dados, marca) {
  const moeda = v => v === null ? null : numero(v, 0, 999999999.99, 'Confira o valor em reais, com até duas casas decimais.');
  const investimento = moeda(dados.investimento);
  const beneficio = moeda(dados.beneficio);
  const evidencia = texto(dados.evidencia, 2000, 'a evidência do benefício', beneficio !== null);
  const anterior = d.financeiro;
  if (anterior.investimento === investimento && anterior.beneficio === beneficio && anterior.evidencia === evidencia) return d;
  return registrarAjuste(d, 'financeiro', anterior, marca, { financeiro: { investimento, beneficio, evidencia, ...marca } });
}

function avaliarServico(r, d, dados, marca) {
  const consultorId = dados.consultorId ?? '';
  exigir(consultorId === '' || (idValido(consultorId) && r.consultores?.some(c => c.id === consultorId)),
    'Escolha um consultor desta ficha.');
  const entrada = {
    id: crypto.randomUUID(), ...marca, consultorId,
    notas: pontuacoes(dados.notas, CRITERIOS_SERVICO),
    comentario: texto(dados.comentario, 2000, 'o comentário da avaliação', true),
    evidencia: texto(dados.evidencia, 2000, 'a evidência da avaliação'),
  };
  return { ...d, servicos: [...d.servicos, entrada] };
}

function avaliarPessoa(r, d, dados, rhId, marca) {
  const hoje = diaBrasilia(marca.em);
  const data = dados.data == null || dados.data === '' ? hoje : dados.data;
  exigir(dataValida(data) && data <= hoje, 'A data da avaliação precisa ser válida e não pode estar no futuro.');
  const entrada = {
    id: crypto.randomUUID(), ...marca, rhId, data, etapaId: etapa(r, dados.etapaId),
    notas: pontuacoes(dados.notas, CRITERIOS),
    pesos: { ...d.pesos },
    evidencia: texto(dados.evidencia, 2000, 'a evidência da avaliação', true),
    feedback: texto(dados.feedback, 2000, 'o feedback'),
    fortes: texto(dados.fortes, 1000, 'os pontos fortes'),
    melhorar: texto(dados.melhorar, 1000, 'os pontos a desenvolver'),
  };
  return { ...d, avaliacoes: [...d.avaliacoes, entrada] };
}

function plano(r, d, dados, marca) {
  const rhId = participante(r, dados.rhId);
  const id = crypto.randomUUID(), pdiId = dados.pdiId ?? '';
  exigir(pdiId === '' || (idValido(pdiId) && d.pdis.some(p => p.rhId === rhId && p.pdiId === pdiId)),
    'Selecione um plano desta pessoa.');
  exigir(['planejado', 'andamento', 'concluido'].includes(dados.situacao), 'Confira a situação do plano.');
  exigir(dataValida(dados.prazo), 'Informe o prazo do plano.');
  const entrada = {
    id, ...marca, rhId, pdiId: pdiId || id, prazo: dados.prazo, situacao: dados.situacao,
    meta: texto(dados.meta, 500, 'a meta', true),
    acao: texto(dados.acao, 1000, 'a ação', true),
    responsavel: texto(dados.responsavel, 180, 'o responsável', true),
    evidencia: texto(dados.evidencia, 2000, 'a evidência da conclusão', dados.situacao === 'concluido'),
  };
  return { ...d, pdis: [...d.pdis, entrada] };
}

function ciclo(disponivelEm) {
  return {
    disponivelEm, inicioEm: null, respostaEm: null, resposta: '', evidencia: '',
    devolutivaEm: null, devolutiva: '', nota: null, correcao: false,
    iniciadoPor: null, respondidoPor: null, devolvidoPor: null,
  };
}

function lancarFerramenta(r, d, dados, rhId, marca) {
  const { unidade } = dados;
  exigir(unidade === 'horas' || unidade === 'dias', 'Selecione horas ou dias úteis.');
  const limite = unidade === 'dias' ? 365 : 2920;
  const prazo = v => numero(v, 0.01, limite, 'Informe um prazo positivo de até ' + limite + ' ' + unidade + ' úteis.');
  const entrada = {
    id: crypto.randomUUID(), ...marca, rhId, etapaId: etapa(r, dados.etapaId),
    titulo: texto(dados.titulo, 180, 'o título', true),
    descricao: texto(dados.descricao, 2000, 'as instruções da ferramenta', true),
    link: linkSeguro(dados.link),
    unidade, prazo: prazo(dados.prazo), prazoRetorno: prazo(dados.prazoRetorno),
    ...ciclo(marca.em), pausas: [], historico: [],
  };
  return { ...d, ferramentas: [...d.ferramentas, entrada] };
}

function avancar(f, operacao, dados, marca) {
  exigir(!f.devolutivaEm, 'Esta ferramenta já foi encerrada.');
  if (operacao === 'pausa') {
    const { inicio, fim } = dados;
    exigir(dataValida(inicio) && dataValida(fim) && inicio <= fim &&
      inicio >= diaBrasilia(f.disponivelEm),
      'Confira as datas da pausa a partir da disponibilização da ferramenta.');
    exigir(!f.pausas.some(p => inicio <= p.fim && fim >= p.inicio),
      'Já existe uma pausa em pelo menos um desses dias.');
    const motivo = texto(dados.motivo, 500, 'o motivo da pausa', true);
    const pausas = [...f.pausas, { inicio, fim, motivo, ...marca }];
    exigir(prazoUtil(f.disponivelEm, f.prazo, f.unidade, pausas) &&
      (!f.respostaEm || prazoUtil(f.respostaEm, f.prazoRetorno, f.unidade, pausas)),
      'O prazo ultrapassa o calendário. Confira a data final da pausa.');
    return { ...f, pausas };
  }
  if (operacao === 'iniciar') {
    exigir(!f.inicioEm && !f.respostaEm, 'Esta ferramenta já foi iniciada.');
    return { ...f, inicioEm: marca.em, iniciadoPor: marca };
  }
  if (operacao === 'responder') {
    exigir(f.inicioEm && !f.respostaEm, f.respostaEm ? 'A resposta já foi registrada.' : 'Inicie a ferramenta antes de responder.');
    return {
      ...f, respostaEm: marca.em, respondidoPor: marca,
      resposta: texto(dados.resposta, 3000, 'a resposta', true),
      evidencia: texto(dados.evidencia, 2000, 'a evidência'),
    };
  }
  exigir(operacao === 'devolver' && f.respostaEm, 'Aguarde a resposta antes de registrar a devolutiva.');
  exigir(typeof dados.correcao === 'boolean', 'Informe se deseja solicitar correção.');
  const retorno = {
    ...f, devolutivaEm: marca.em, devolvidoPor: marca,
    devolutiva: texto(dados.devolutiva, 2000, 'a devolutiva', true),
    nota: numero(dados.nota, 0, 100, 'Informe uma nota de 0 a 100 para a entrega.'),
    correcao: dados.correcao,
  };
  if (!retorno.correcao) return retorno;
  // Somente os campos do ciclo anterior entram no histórico. Não duplicar o
  // histórico inteiro nem substituir a resposta que motivou uma correção.
  const proximo = ciclo(marca.em);
  const encerrado = Object.fromEntries(Object.keys(proximo).map(k => [k, retorno[k]]));
  // As pausas são cumulativas. Uma pausa incluída no mesmo dia da correção
  // não pode mudar o prazo do ciclo já encerrado.
  encerrado.pausasAteAqui = f.pausas.length;
  return { ...f, ...proximo, historico: [...f.historico, encerrado] };
}

function alterarFerramenta(r, d, operacao, dados, marca, gerir, autorizada) {
  const f = d.ferramentas.find(f => f.id === dados.ferramentaId);
  if (!f || !r.envolvidos.some(p => p.rhId === f.rhId) || !autorizada(f)) {
    throw new ErroReuniao('Ferramenta não encontrada para este acesso.', 404);
  }
  permitir(gerir || (marca.origem === 'consultor' ? operacao === 'devolver' :
    operacao === 'iniciar' || operacao === 'responder'));
  const nova = avancar(f, operacao, dados, marca);
  return { ...d, ferramentas: d.ferramentas.map(x => x === f ? nova : x) };
}

function atualizar(r, d, b, s, agora, gerir) {
  const { operacao, dados } = b;
  const consultor = consultorAutorizado(r, s);
  const participanteInterno = !s.externo && r.envolvidos.some(p => p.rhId === s.rhId);
  permitir(gerir || consultor || participanteInterno);
  const marca = {
    em: agora, autor: s.nome || (s.externo ? 'Consultor' : s.sub), por: s.sub,
    origem: gerir ? 'gestor' : consultor ? 'consultor' : 'participante',
    consultorId: consultor ? s.consultorId : null,
  };
  const mapa = consultor ? pessoasPublicas(r) : null;
  if (['ferramenta', 'iniciar', 'responder', 'pausa', 'devolver'].includes(operacao)) {
    exigir(r.situacao !== 'concluida', 'Reabra a consultoria antes de alterar as ferramentas.');
  }
  switch (operacao) {
    case 'avaliacao':
    case 'ferramenta': {
      permitir(gerir || consultor);
      const rhId = consultor ? mapa.get(dados.rhId) : participante(r, dados.rhId);
      permitir(rhId);
      return operacao === 'avaliacao'
        ? avaliarPessoa(r, d, dados, rhId, marca)
        : lancarFerramenta(r, d, dados, rhId, marca);
    }
    case 'iniciar':
    case 'responder':
    case 'devolver':
    case 'pausa': {
      const autorizada = f => gerir || (consultor
        ? f.origem === 'consultor' && f.consultorId === s.consultorId && Array.from(mapa.values()).includes(f.rhId)
        : f.rhId === s.rhId);
      return alterarFerramenta(r, d, operacao, dados, marca, gerir, autorizada);
    }
    case 'configurar': permitir(gerir); return configurar(r, d, dados, marca);
    case 'pasta': permitir(gerir); return pastaDaFicha(r, d, dados, marca);
    case 'financeiro': permitir(gerir); return financeiro(d, dados, marca);
    case 'servico': permitir(gerir); return avaliarServico(r, d, dados, marca);
    case 'pdi': permitir(gerir); return plano(r, d, dados, marca);
    default: throw new ErroReuniao('Escolha uma operação válida de desenvolvimento.');
  }
}

export function aplicarDesenvolvimento(r, b, s, agora = new Date().toISOString(), gerir = false) {
  permitir(typeof s?.sub === 'string' && s.sub && r?.tipo === 'consultoria' && r.situacao !== 'cancelada');
  exigir(objeto(b) && objeto(b.dados), 'Confira os campos do desenvolvimento.');
  if (b.id != null) permitir(b.id === r.id);
  if (b.versao != null) exigir(b.versao === r.versao, 'A ficha mudou. Atualize antes de continuar.', 409);
  // A autorização de gestão vem somente do servidor. Um link externo jamais
  // herda o poder de aprovação de quem o emitiu.
  const d = {
    pesos: PESOS_PADRAO, compartilhados: [], aliases: [], pastas: [], avaliacoes: [],
    pdis: [], ferramentas: [], servicos: [], alteracoes: [],
    financeiro: { investimento: null, beneficio: null, evidencia: '' },
    ...r.desenvolvimento,
  };
  const resultado = atualizar(r, d, b, s, agora, gerir === true && !s.externo);
  if (resultado === d) return r;
  const novo = { ...r, desenvolvimento: resultado };
  exigir(JSON.stringify(novo).length <= LIMITE_FICHA,
    'A ficha atingiu o limite de tamanho. Preserve o histórico e abra uma nova consultoria.');
  return novo;
}
