// Registro manual. Este módulo não faz chamadas à Meta nem enfileira envios.
// O servidor fornece o autor, a hora e o retrato anterior sob controle de versão.
export const REDES = ['instagram', 'facebook'];
export const NOMES = { instagram: 'Instagram', facebook: 'Facebook' };
export const FORMATOS = ['Reel', 'Carrossel', 'Foto', 'Story'];
export const ESTADOS = ['Ideia', 'Produção', 'Aprovação', 'Aprovada', 'Programada', 'Publicada', 'Suspensa', 'Encerrada'];
export const SEGUIMENTO = ['Novo', 'Em atendimento', 'Aguardando informação', 'Encaminhado', 'Aceito pelo Comercial', 'Resolvido'];
export const COMERCIAIS = ['Pedido de orçamento', 'Dúvida', 'Pós-venda'];
export const INTENCOES = [...COMERCIAIS, 'Reclamação', 'Candidatura', 'Elogio', 'Spam'];
export const TIPOS = ['Comentário', 'Resposta', 'Mensagem privada', 'Reação'];
export const ROTAS = {
  instagram: ['Manual', 'Original existente'],
  facebook: ['Manual', 'Compartilhamento nativo', 'Publicação existente'],
};
export const PASSOS = {
  Ideia: ['Produção', 'Encerrada'],
  Produção: ['Aprovação', 'Suspensa', 'Encerrada'],
  Aprovação: ['Aprovada', 'Produção', 'Suspensa'],
  Aprovada: ['Programada', 'Suspensa'],
  Programada: ['Suspensa'],
  Publicada: ['Encerrada'],
  Suspensa: ['Produção', 'Encerrada'],
  Encerrada: [],
};
export const TAREFA = {
  Agendada: ['Processando', 'Confirmada', 'A conferir', 'Falhou'],
  Processando: ['Confirmada', 'A conferir', 'Falhou'],
  'A conferir': ['Confirmada', 'Falhou'],
  Falhou: ['Agendada', 'Confirmada', 'A conferir'],
};

const exigir = (ok, erro) => { if (!ok) throw new Error(erro); };
const texto = (v, n = 250) => {
  exigir(typeof (v ?? '') === 'string' && (v?.length || 0) <= n, 'Revise os textos e seus limites de tamanho.');
  return (v || '').trim();
};
function id(v, nome = 'registro') {
  exigir(typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(v)
    && !['constructor','prototype','__proto__'].includes(v), 'Confira o ID de ' + nome + '.');
  return v;
}
function opcao(v, lista, nome) {
  exigir(lista.includes(v), 'Confira ' + nome + '.');
  return v;
}
function data(v, comHora = false) {
  const padrao = comHora ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
  const d = new Date(v + (comHora ? ':00Z' : 'T00:00Z'));
  exigir(typeof v === 'string' && padrao.test(v) && Number.isFinite(+d) && d.toISOString().startsWith(v), comHora ? 'Confira a data e o horário.' : 'Confira a data.');
  return v;
}
const dataOpcional = (v, hora = false) => v ? data(v, hora) : '';
const campos = (o, lista, n) => Object.fromEntries(lista.split(' ').map(k => [k, texto(o[k], n)]));
const semOrdem = (_, v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
const igual = (a, b) => JSON.stringify(a, semOrdem) === JSON.stringify(b, semOrdem);

export function linkPublico(valor, canal) {
  try {
    const u = new URL(valor);
    const dominio = canal === 'instagram' ? 'instagram.com' : 'facebook.com';
    if (u.protocol !== 'https:' || u.username || u.password || u.port || ![dominio, 'www.' + dominio, 'm.' + dominio].includes(u.hostname)) return '';
    if (!u.pathname.replaceAll('/', '') || /^(?:\/)(?:l\.php|login|dialog|share\.php|messages|direct)(?:\/|$)/i.test(u.pathname)) return '';
    const limpo = new URL('https://www.' + dominio + u.pathname.replace(/\/+$/, ''));
    for (const k of ['story_fbid', 'fbid', 'v', 'id']) if (/^[\d]+$/.test(u.searchParams.get(k) || '')) limpo.searchParams.set(k, u.searchParams.get(k));
    return limpo.href;
  } catch { return ''; }
}

// A foto aprovada contém só campos editoriais. Estado de operação, resultado,
// identificadores e horário real ficam fora e não invalidam a versão.
export function ficha(p) {
  const r = {
    ...campos(p, 'titulo produto segmento cidade etapa pergunta objetivo objecao hipotese edicao responsavel amostra capa duracao arquivo revisaoArquivo autorizacao audio privado equipe'),
    edicaoId: p.edicaoId ? id(p.edicaoId,'edição comercial') : '',
    mes: p.data ? data(p.data).slice(0, 7) : (p.mes ? data(p.mes + '-01').slice(0, 7) : ''),
    ...campos(p, 'acessibilidade alternativa sugestao', 1200),
    roteiro: texto(p.roteiro, 5500), data: dataOpcional(p.data),
    formato: opcao(p.formato, FORMATOS, 'o formato'),
  };
  exigir(r.titulo, 'Dê um título à pauta.');
  for (const canal of REDES) {
    const c = p[canal] || {};
    r[canal] = {
      ...campos(c, 'chamada origem destino recorte'),
      legenda: texto(c.legenda, 3500),
      conta: c.conta ? id(c.conta, 'conta') : '',
      formato: opcao(c.formato, FORMATOS, 'o formato da rede'),
      rota: opcao(c.rota, ROTAS[canal], 'a forma de distribuição'),
      horario: dataOpcional(c.horario, true),
    };
  }
  return r;
}
export function pendencias(p) {
  const faltam = {
    titulo: 'título', produto: 'produto', data: 'data', responsavel: 'responsável', segmento: 'público', objetivo: 'objetivo',
    roteiro: 'roteiro', arquivo: 'ID do arquivo', revisaoArquivo: 'revisão da mídia', autorizacao: 'liberação de imagem e marca', audio: 'direito do áudio',
  };
  const erros = Object.keys(faltam).filter(k => !p[k]?.trim()).map(k => faltam[k]);
  for (const c of REDES) {
    const d = p[c] || {};
    if (!/^\d{3,40}$/.test(d.conta || '')) erros.push('ID confirmado de ' + NOMES[c]);
    if (!d.legenda?.trim() || !d.chamada?.trim() || !d.destino?.trim() || !d.origem?.trim()) erros.push('texto, chamada, referência e destino de ' + NOMES[c]);
    if (!d.horario) erros.push('horário de ' + NOMES[c]);
  }
  if (p.instagram?.horario?.slice(0,10) !== p.data) erros.push('data da pauta igual à do Instagram');
  if (p.formato !== p.instagram?.formato) erros.push('formato da pauta igual ao do Instagram');
  if (p.facebook?.horario < p.instagram?.horario) erros.push('Facebook após o original');
  if (p.instagram?.origem && p.instagram.origem === p.facebook?.origem) erros.push('uma referência por destino');
  if (p.instagram?.conta && p.instagram.conta === p.facebook?.conta) erros.push('contas distintas de cada rede');
  return erros;
}
const confirmar = (d, rede, out) => {
  const url = linkPublico(d.url, rede);
  exigir(url && url.length <= 600, 'Cole o link público da publicação em ' + NOMES[rede] + '.');
  return { ...out, remoto: id(d.remoto, 'publicação'), url, publicadoEm: data(d.publicadoEm, true) };
};
function registrarEntrega(antes, novo, canal, p) {
  const atual = antes[canal], pedido = novo[canal], status = pedido.status;
  exigir(antes.status === 'Programada' && TAREFA[atual.status]?.includes(status), 'Transição de entrega inválida. Confira o registro no canal.');
  exigir(canal === 'instagram' || antes.instagram.status === 'Confirmada', 'Confirme primeiro a publicação no Instagram.');
  exigir(status !== 'Processando' || atual.rota === 'Manual', 'Confira a publicação existente. Não faça outro envio.');
  const motivo = ['A conferir', 'Falhou'].includes(status) ? texto(pedido.motivo, 300) : '';
  if (['A conferir', 'Falhou'].includes(status)) exigir(motivo, 'Informe o motivo e o que conferiu no canal.');
  const out = { ...atual, status, motivo };
  p[canal] = status === 'Confirmada' ? confirmar(pedido, canal, out) : out;
  if (REDES.every(c => p[c].status === 'Confirmada')) p.status = 'Publicada';
  return NOMES[canal] + ' · ' + status + (motivo ? ' · ' + motivo : '');
}

function auditar(r, anterior, contexto, acao) {
  const { quem, agora } = contexto;
  r.historico = [...(anterior?.historico || []), { acao, quem, em: agora, versao: r.versao || 1 }];
  return r;
}

function peca(p, a, ctx) {
  const f = ficha(p);
  const anterior = a && ficha(a);
  const mudou = !igual(f, anterior);
  const status = opcao(p.status, ESTADOS, 'a etapa');
  const versao = (a?.versao || 0) + (mudou ? 1 : 0);
  const r = {
    id: id(p.id), ...f, status, versao,
    projeto: a?.projeto || (p.projeto ? id(p.projeto, 'projeto') : p.id),
    revisoes: a?.revisoes || [], motivo: a?.motivo || '',
    ...campos(p, 'aprendizado proximaAcao resultado', 600), revisarEm: dataOpcional(p.revisarEm),
  };
  for (const c of REDES) r[c] = { ...(a?.[c] || {status: 'A preparar'}), ...f[c] };
  if (!a) {
    exigir(status === 'Ideia', 'Crie a pauta como ideia antes de avançar.');
    return auditar(r, a, ctx, 'Ideia criada');
  }
  exigir(p.versao === a.versao, 'A versão mudou. Reabra a pauta.');
  exigir(a.status !== 'Encerrada', 'Pauta encerrada. Faça uma cópia para editar.');
  const emCurso = REDES.some(c => ['Processando', 'A conferir'].includes(a[c].status));
  const estadosNovos = REDES.filter(c => p[c].status !== a[c].status);
  const nota = texto(p.motivo, 300);
  let acao = 'Avaliação atualizada';
  if (mudou) {
    exigir(!emCurso && a.status !== 'Publicada' && !estadosNovos.length && a.status === status, 'Conclua a conferência das entregas antes de editar a peça.');
    for (const c of REDES) {
      if (a[c].status === 'Confirmada') {
        exigir(igual(anterior[c], f[c]), 'Uma entrega confirmada não pode ser alterada.');
      } else r[c] = { ...f[c], status: 'A preparar' };
    }
    r.status = a.status === 'Ideia' ? 'Ideia' : 'Produção';
    acao = ['Aprovação','Aprovada','Programada'].includes(a.status) ? 'Nova versão · autorização anterior invalidada e pendências canceladas' : 'Nova versão';
  } else if (status !== a.status) {
    exigir(!estadosNovos.length && !emCurso && PASSOS[a.status].includes(status), 'Mudança de etapa não permitida.');
    if (['Aprovação','Aprovada','Programada'].includes(status)) {
      const erros = pendencias(f);
      exigir(!erros.length, 'Complete ' + erros.join(', ') + '.');
    }
    const devolucao = a.status === 'Aprovação' && status === 'Produção';
    if (status === 'Aprovada' || devolucao) exigir(ctx.gestao === true, 'A revisão exige o perfil de gestão.');
    if (devolucao || status === 'Suspensa') exigir(nota, 'Justifique a decisão.');
    r.motivo = nota;
    acao = (devolucao ? 'Devolvida' : status) + (nota ? ' · ' + nota : '');
    if (status === 'Aprovada') {
      r.revisoes = [...r.revisoes, { versao, em: ctx.agora, quem: ctx.quem, ficha: f }];
    }
    for (const c of REDES) if (a[c].status !== 'Confirmada') {
      if (status === 'Aprovação') r[c].status = 'Aguardando aprovação';
      if (status === 'Aprovada') r[c].status = 'A preparar';
      if (status === 'Produção') r[c] = { ...f[c], status: 'A preparar' };
      if (['Suspensa','Encerrada'].includes(status)) r[c].status = 'Cancelada';
      if (status === 'Programada') {
        exigir(igual(r.revisoes.at(-1)?.ficha, f) && r.revisoes.at(-1)?.versao === versao, 'A aprovação deve corresponder à versão agendada.');
        r[c] = { ...f[c], status: 'Agendada', versao, chave: [r.id,versao,c,f[c].horario].join('|') };
      }
    }
  } else if (estadosNovos.length) {
    exigir(estadosNovos.length === 1, 'Atualize uma entrega de cada vez.');
    acao = registrarEntrega(a, p, estadosNovos[0], r);
  }
  return auditar(r, a, ctx, acao);
}

const ATENDIMENTO = {
  Novo: ['Em atendimento', 'Encaminhado', 'Resolvido'],
  'Em atendimento': ['Aguardando informação', 'Encaminhado', 'Resolvido'],
  'Aguardando informação': ['Em atendimento', 'Encaminhado', 'Resolvido'],
  Encaminhado: ['Aceito pelo Comercial', 'Em atendimento', 'Resolvido'],
  'Aceito pelo Comercial': ['Em atendimento', 'Resolvido'],
  Resolvido: [],
};
export function passosResposta(r) {
  return (ATENDIMENTO[r.status] || []).filter(s => s !== 'Aceito pelo Comercial' || COMERCIAIS.includes(r.intencao));
}
export function prazoResposta(r) {
  if (r.status === 'Resolvido') return null;
  const inicio = Date.parse(r.entrada + ':00-03:00');
  const retorno = r.retorno ? Date.parse(r.retorno + ':00-03:00') : Infinity;
  const limite = !r.respondidaEm && r.canal === 'facebook' ? inicio + 86400000 : Infinity;
  const proximo = Math.min(retorno, limite);
  return Number.isFinite(proximo) ? proximo : null;
}
function validarResposta(v, a, ctx) {
  const canal = opcao(v.canal, REDES, 'a rede');
  const p = ctx.pecas.find(x => x.id === v.pecaId);
  exigir(p?.[canal]?.status === 'Confirmada', 'Associe a uma publicação confirmada nessa rede.');
  const conta = p[canal].conta;
  exigir(!v.conta || conta === v.conta, 'Confira a conta da publicação.');
  const remoto = id(v.remoto, 'conversa ou comentário');
  const tipo = opcao(v.tipo, TIPOS, 'o tipo do contato');
  exigir(tipo !== 'Mensagem privada' || ctx.gestao === true, 'Registro privado restrito à gestão.');
  const intencao = opcao(v.intencao, INTENCOES, 'a intenção');
  const status = opcao(v.status, SEGUIMENTO, 'a etapa do atendimento');
  const entrada = data(v.entrada, true);
  const evento = id(v.evento || remoto, 'manifestação');
  const reabriu = a && evento !== a.evento;
  const respondidaEm = dataOpcional(v.respondidaEm, true);
  const retorno = dataOpcional(v.retorno, true);
  if (!a) exigir(status === 'Novo', 'Inicie o atendimento em Novo.');
  else {
    exigir(a.canal === canal && a.conta === conta && a.remoto === remoto && a.pecaId === p.id && a.tipo === tipo, 'A publicação e a conversa são fixas.');
    if (reabriu) {
      exigir(!a.eventos.includes(evento) && entrada >= a.entrada && status === 'Novo' && !respondidaEm, 'Use um novo ID e uma data posterior para reabrir o atendimento.');
    } else {
      exigir(entrada === a.entrada && (!a.respondidaEm || a.respondidaEm === respondidaEm), 'Preserve a hora da manifestação e a resposta humana registrada.');
      exigir(a.status === status || passosResposta(a).includes(status), 'Etapa de atendimento inválida.');
    }
  }
  exigir(!respondidaEm || respondidaEm >= entrada, 'A hora da resposta deve ser posterior ao contato.');
  exigir(!retorno || retorno >= (respondidaEm || entrada), 'Programe o retorno após o contato.');
  if (status === 'Aceito pelo Comercial') {
    exigir(COMERCIAIS.includes(intencao), 'Este assunto não gera uma oportunidade comercial.');
    if (a?.status !== status) exigir(ctx.comercial === true, 'Registre a aceitação no Comercial.');
  }
  const responsavel = texto(v.responsavel, 100);
  exigir(responsavel || status === 'Novo', 'Indique quem acompanha o atendimento.');
  const r = {
    id: id(v.id), pecaId: p.id, canal, conta, remoto, tipo, intencao, assunto: intencao + ' · ' + (p.produto || p.titulo),
    status, responsavel, entrada, data: entrada.slice(0,10), retorno, primeiraResposta: a?.primeiraResposta || respondidaEm, respondidaEm,
    evento, eventos: a && !reabriu ? a.eventos : [...(a?.eventos || []), evento],
  };
  return auditar(r, a, ctx, reabriu ? 'Nova manifestação' : respondidaEm && !a?.respondidaEm ? 'Resposta humana registrada · ' + status : status);
}

// A lista recebida é um retrato completo. Não aceitar remoções silenciosas,
// adulteração de trilha/versão, contas trocadas ou o mesmo comprovante duas vezes.
export function validarEditorial(chave, novos, antigos = [], contexto = {}) {
  opcao(chave, ['pecas', 'respostas'], 'o tipo do registro');
  exigir(Array.isArray(novos) && Array.isArray(antigos), 'Lista editorial inválida.');
  const ctx = { ...contexto, pecas: contexto.pecas || [], quem: contexto.quem || 'Equipe', agora: contexto.agora || new Date().toISOString() };
  const mapa = new Map(antigos.map(r => [r.id, r]));
  const ids = new Set(), remotos = new Set();
  const reservar = k => {
    exigir(!remotos.has(k), 'Esse ID ou link já está registrado. Abra o registro anterior.');
    remotos.add(k);
  };
  const lista = novos.map(v => {
    const chaveId = id(v?.id);
    exigir(!ids.has(chaveId), 'Registro duplicado.');
    ids.add(chaveId);
    const a = mapa.get(chaveId);
    const r = a && igual(v, a) ? a : chave === 'pecas' ? peca(v, a, ctx) : validarResposta(v, a, ctx);
    if (chave === 'pecas') {
      for (const c of REDES) if (r[c].status === 'Confirmada') {
        reservar([c,r[c].conta,r[c].remoto].join('|'));
        reservar('url|' + r[c].url);
      }
    } else {
      reservar([r.canal,r.conta,r.remoto].join('|'));
      for (const ev of r.eventos) reservar(['evento',r.canal,r.conta,ev].join('|'));
    }
    return r;
  });
  exigir(antigos.every(a => ids.has(a.id)), 'O histórico precisa ser preservado. Encerre o registro em vez de excluí-lo.');
  return lista;
}
