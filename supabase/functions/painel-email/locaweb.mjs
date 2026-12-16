// Exclusivo do servidor. A conta e o modo de consulta vêm do vínculo autorizado.
// Cada operação usa uma conexão própria e nunca aceita host ou remetente do navegador.
import { Buffer } from 'node:buffer';
import { parseDocument } from 'htmlparser2';
import { enderecoUnico, LIMITE_ANEXOS, MAX_ANEXOS, validarPedidoEmail, nomeAnexoValido, separarDestinatarios, validarDestinatarios, MAX_HTML_EMAIL } from '../_shared/pedido-email.mjs';
import { createTransport } from 'nodemailer';
import PostalMime from 'postal-mime';
import { convert } from 'html-to-text';

const HOST = 'email-ssl.com.br';
const PAGINA = 20;
const MAX_MIME = 7 * 1024 * 1024;
const semRecursosExternos = { disableFileAccess: true, disableUrlAccess: true };
const servicos = {
  async imap(opcoes) {
    const { ImapFlow } = await import('imapflow');
    return new ImapFlow(opcoes);
  },
  smtp: opcoes => createTransport(opcoes),
  diagnostico: evento => console.warn(JSON.stringify(evento)),
};

class ErroCaixa extends Error {
  constructor(codigo) {
    super(codigo);
    this.codigo = codigo;
  }
}
function conexao(conta, port) {
  return {
    host: HOST, port, secure: true, logger: false, debug: false,
    tls: { servername: HOST, minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user: conta.email, pass: conta.senha },
    connectionTimeout: 10000, greetingTimeout: 8000, socketTimeout: 20000,
  };
}

async function comImap(conta, deps, tarefa) {
  const imap = await deps.imap({
    ...conexao(conta, 993), disableAutoIdle: true, disableCompression: true,
    maxLiteralSize: MAX_MIME + 1,
  });
  // O evento de erro do socket não pode vazar o diagnóstico do provedor.
  let falhaSocket;
  imap.on('error', erro => {
    falhaSocket ??= erro;
    imap.close();
  });
  try {
    await imap.connect();
    return await tarefa(imap);
  } catch (erro) {
    // O fechamento também pode rejeitar a operação com NoConnection. Não
    // confundir o efeito desse fechamento com a recusa original do servidor.
    if (falhaSocket && classificar(erro) === 'rede') throw falhaSocket;
    throw erro;
  } finally {
    imap.close();
  }
}

const padrao = [
  ['entrada', 'Entrada', '\\Inbox', /^(INBOX|Caixa de entrada)$/i],
  ['enviados', 'Enviados', '\\Sent', /^(Sent|Sent Items|Sent Messages|Enviad[oa]s|Itens enviados|Mensagens enviadas)$/i],
  ['rascunhos', 'Rascunhos', '\\Drafts', /^(Drafts?|Rascunhos?)$/i],
  ['spam', 'Spam', '\\Junk', /^(Junk|Junk E-?mail|Lixo eletrônico|Spam)$/i],
  ['lixeira', 'Lixeira', '\\Trash', /^(Trash|Deleted Items|Deleted Messages|Itens excluídos|Lixeira)$/i],
  ['arquivados', 'Arquivados', '\\Archive', /^(Archived?|Arquivados|Arquivo)$/i],
  ['promocoes', 'Propagandas', '', /^(Promoções|Promocoes|Propagandas|Promotions)$/i],
  ['notificacoes', 'Notificações', '', /^(Notificações|Notificacoes|Notifications)$/i],
];

function pessoal(imap, pasta) {
  const path = pasta.path;
  if (!path || pasta.disabled || pasta.flags?.has('\\Noselect') || pasta.specialUse === '\\All') return false;
  if (/^INBOX$/i.test(path)) return true;
  const prefixo = imap.namespace?.prefix;
  if (prefixo && !path.startsWith(prefixo)) return false;
  // Nunca usar as caixas de namespaces compartilhados ou de outros usuários para essa interface.
  const externos = [...(imap.namespaces?.shared || []), ...(imap.namespaces?.other || [])];
  return !externos.some(n => n.prefix && path.startsWith(n.prefix));
}

async function catalogo(imap, contadores = false) {
  const lista = (await imap.list(contadores ? { statusQuery: { messages: true, unseen: true } } : {}))
    .filter(p => pessoal(imap, p));
  const pastas = [];
  const usados = new Set();
  const adicionar = (p, id, nome) => {
    usados.add(p.path);
    pastas.push({ id, nome, path: p.path, total: p.status?.messages, naoLidas: p.status?.unseen });
  };
  for (const [id, nome, uso, apelido] of padrao) {
    const p = (uso && lista.find(p => !usados.has(p.path) && p.specialUse === uso)) ||
      lista.find(p => !usados.has(p.path) && !p.specialUse && apelido.test(p.path.replace(/^INBOX[./]/i, '')));
    if (p) adicionar(p, id, nome);
  }
  if (!pastas.some(p => p.id === 'entrada')) adicionar({ path: 'INBOX' }, 'entrada', 'Entrada');
  for (const p of lista) {
    if (usados.has(p.path)) continue;
    const id = 'p-' + Buffer.from(p.path).toString('base64url');
    if (id.length <= 514) adicionar(p, id, umaLinha(p.path.replace(/^INBOX[./]/i, ''), 180));
  }
  return pastas;
}

async function localizar(imap, id, criar = false) {
  if (id === 'entrada') return 'INBOX';
  const pasta = (await catalogo(imap)).find(p => p.id === id);
  if (pasta) return pasta.path;
  const especial = padrao.find(p => p[0] === id);
  if (!criar || !especial || id === 'enviados') throw new ErroCaixa('pasta');
  const criada = await imap.mailboxCreate(especial[1]);
  if (!criada?.path) throw new ErroCaixa('pasta');
  return criada.path;
}

async function criarPasta(imap, nome) {
  const pastas = await catalogo(imap);
  if (padrao.some(p => p[3].test(nome)) || pastas.some(p => p.nome.toLowerCase() === nome.toLowerCase()))
    throw new ErroCaixa('nome_pasta');
  const p = await imap.mailboxCreate(nome);
  if (!p?.created || !p.path) throw new ErroCaixa('nome_pasta');
  const pasta = (await catalogo(imap)).find(item => item.path === p.path);
  if (!pasta) throw new ErroCaixa('pasta');
  return { pasta: { id: pasta.id, nome: pasta.nome } };
}

function umaLinha(valor, limite = 300) {
  return String(valor || '').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim().slice(0, limite);
}

function contato(lista) {
  const primeiro = lista?.[0];
  const nome = umaLinha(primeiro?.name, 100);
  const email = umaLinha(primeiro?.address, 254);
  return nome && email ? nome + ' <' + email + '>' : email || nome;
}

function temAnexo(no) {
  return !!no && (no.disposition === 'attachment' || !!no.dispositionParameters?.filename ||
    !!no.parameters?.name || !!no.childNodes?.some(temAnexo));
}

function enderecos(lista) {
  return (lista || []).slice(0, 100).map(p => p.address).filter(enderecoUnico).join(', ');
}

function resumo(m, caixa, pasta) {
  const carimbo = new Date(m.envelope?.date || m.internalDate);
  return {
    id: String(caixa.uidValidity) + ':' + m.uid,
    pasta, de: contato(m.envelope?.from), para: enderecos(m.envelope?.to), cc: enderecos(m.envelope?.cc),
    estrela: !!m.flags?.has('\\Flagged'), respondida: !!m.flags?.has('\\Answered'),
    assunto: umaLinha(m.envelope?.subject, 500) || '(Sem assunto)',
    data: Number.isFinite(carimbo.getTime()) ? carimbo.toISOString() : '',
    lida: !!m.flags?.has('\\Seen'), anexos: temAnexo(m.bodyStructure),
  };
}

const metadados = { uid: true, envelope: true, flags: true, internalDate: true };
async function listar(imap, caixa, pagina = 1, pasta) {
  if (!Number.isSafeInteger(pagina) || pagina < 1) throw new ErroCaixa('invalido');
  const fim = caixa.exists - (pagina - 1) * PAGINA;
  if (fim < 1) return { mensagens: [], mais: false };
  const inicio = Math.max(1, fim - PAGINA + 1);
  const itens = await imap.fetchAll(inicio + ':' + fim, { ...metadados, bodyStructure: true });
  return {
    mensagens: itens.sort((a, b) => b.uid - a.uid).map(m => resumo(m, caixa, pasta)),
    mais: inicio > 1,
  };
}

function uidDaCaixa(caixa, id) {
  const partes = /^([1-9]\d{0,9}):([1-9]\d{0,9})$/.exec(id);
  if (!partes || partes[1] !== String(caixa.uidValidity) || Number(partes[2]) > 0xffffffff)
    throw new ErroCaixa('ausente');
  return partes[2];
}

async function buscar(imap, uid, campos) {
  const m = await imap.fetchOne(uid, { ...campos, uid: true }, { uid: true });
  if (!m || String(m.uid) !== uid) throw new ErroCaixa('ausente');
  return m;
}

function nomeArquivo(nome) {
  return umaLinha(nome, 150).replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '') || 'anexo';
}

function arquivos(lista, envio) {
  if (!Array.isArray(lista)) throw new ErroCaixa('invalido');
  if (lista.length > MAX_ANEXOS) throw new ErroCaixa('grande');
  let bytes = 0;
  return lista.map(item => {
    const nome = nomeArquivo(envio ? item.nome : item.filename);
    if (envio && (!nomeAnexoValido(item.nome) || typeof item.base64 !== 'string')) throw new ErroCaixa('invalido');
    if (envio && item.base64.length > 4 * Math.ceil(LIMITE_ANEXOS / 3)) throw new ErroCaixa('grande');
    const dados = envio ? Buffer.from(item.base64, 'base64') : Buffer.from(item.content);
    bytes += dados.length;
    if (bytes > LIMITE_ANEXOS) throw new ErroCaixa('grande');
    if (!envio && !nomeAnexoValido(item.filename)) return { nome, base64: '' };
    const base64 = dados.toString('base64');
    if (envio && base64 !== item.base64) throw new ErroCaixa('invalido');
    return envio ? { filename: nome, content: dados } : { nome, base64 };
  });
}

async function ler(imap, caixa, pedido, conta) {
  const uid = uidDaCaixa(caixa, pedido.id);
  const m = await buscar(imap, uid, { ...metadados, size: true });
  if (m.size > MAX_MIME) throw new ErroCaixa('grande');
  const { source } = await buscar(imap, uid, { source: { start: 0, maxLength: MAX_MIME + 1 } });
  if (!source) throw new ErroCaixa('ausente');
  if (source.byteLength > MAX_MIME) throw new ErroCaixa('grande');
  const email = await PostalMime.parse(source, {
    maxHeadersSize: 128 * 1024, maxNestingDepth: 20, maxPartCount: 100,
    maxRfc822NestingDepth: 3, rfc822Attachments: true,
  });
  const anexos = arquivos((email.attachments || []).filter(a =>
    !a.related || a.disposition === 'attachment'
  ), false);
  const texto = email.text || (email.html ? convert(email.html, {
    wordwrap: false, limits: { maxInputLength: MAX_MIME, maxDepth: 40 },
    selectors: [{ selector: 'img', format: 'skip' }, { selector: 'a', options: { ignoreHref: true } }],
  }) : '');
  const responderPara = [email.replyTo?.[0]?.address, email.from?.address].find(enderecoUnico) || '';
  const mensagem = { ...resumo(m, caixa, pedido.pasta), texto, anexos, responderPara };
  if (pedido.pasta === 'enviados') mensagem.cco = enderecos(email.bcc);
  if (pedido.pasta === 'rascunhos') {
    mensagem.assunto = umaLinha(email.subject, 200);
    mensagem.cco = enderecos(email.bcc);
    mensagem.html = email.html && email.html.length <= MAX_HTML_EMAIL ? higienizar(email.html) : '';
    if (m.flags?.has('\\Draft') && email.from?.address?.toLowerCase() === conta.email.toLowerCase()) {
      restaurarEdicao(mensagem, email);
    }
  }
  if (conta.somenteLeitura !== true && pedido.pasta === 'entrada' && !mensagem.lida) {
    mensagem.lida = !!(await imap.messageFlagsAdd(uid, ['\\Seen'], { uid: true }));
  }
  return { mensagem };
}

function permiteMover(imap) {
  // Sem MOVE, a biblioteca usa COPY + EXPUNGE. Sem UIDPLUS, esse EXPUNGE
  // também removeria todas as demais mensagens já marcadas para exclusão.
  return imap.capabilities?.has('MOVE') || imap.capabilities?.has('UIDPLUS');
}

async function mover(imap, caixa, pedido) {
  if (!permiteMover(imap)) throw new ErroCaixa('sem_suporte');
  const uid = uidDaCaixa(caixa, pedido.id);
  await buscar(imap, uid, {});
  const destino = await localizar(imap, pedido.destino, true);
  if (destino === caixa.path) throw new ErroCaixa('invalido');
  const resultado = await imap.messageMove(uid, destino, { uid: true });
  if (!resultado) throw new ErroCaixa('indisponivel');
  const novo = resultado.uidMap?.get(Number(uid));
  const id = resultado.uidValidity && novo ? resultado.uidValidity + ':' + novo : undefined;
  return { movido: true, id, pasta: pedido.destino };
}

async function marcar(imap, caixa, pedido) {
  const uid = uidDaCaixa(caixa, pedido.id);
  await buscar(imap, uid, {});
  for (const [campo, marca] of [['lida', '\\Seen'], ['estrela', '\\Flagged']]) {
    if (typeof pedido[campo] !== 'boolean') continue;
    const alterar = pedido[campo] ? 'messageFlagsAdd' : 'messageFlagsRemove';
    if (!await imap[alterar](uid, [marca], { uid: true })) throw new ErroCaixa('indisponivel');
  }
  return { ok: true };
}

async function pesquisar(imap, pedido) {
  const lista = await catalogo(imap);
  const alvos = pedido.pasta ? lista.filter(p => p.id === pedido.pasta) : lista;
  if (!alvos.length) throw new ErroCaixa('pasta');
  const termo = pedido.busca?.trim();
  const consulta = { deleted: false };
  if (termo) consulta.or = ['from', 'to', 'cc', 'subject'].map(k => ({ [k]: termo }));
  if (pedido.estrela) consulta.flagged = true;
  if (pedido.naoLidas) consulta.seen = false;
  if (pedido.de) consulta.since = new Date(pedido.de);
  if (pedido.ate) consulta.before = new Date(Date.parse(pedido.ate) + 86400000);
  const todas = [];
  let parcial = alvos.length > 24;
  const limite = Date.now() + 25000;
  let consultadas = 0;
  for (const pasta of alvos.slice(0, 24)) {
    if (Date.now() > limite) { parcial = true; break; }
    try {
      const caixa = await imap.mailboxOpen(pasta.path, { readOnly: true });
      const uids = await imap.search(consulta, { uid: true });
      if (!Array.isArray(uids)) throw new ErroCaixa('indisponivel');
      consultadas++;
      // Limitar o custo de uma busca em caixas antigas. A interface informa resultados parciais.
      const quantidade = Math.min(uids.length, 400, pedido.comAnexo ? 400 : (pedido.pagina + 1) * PAGINA);
      if (uids.length > quantidade && (quantidade === 400 || pedido.comAnexo)) parcial = true;
      const candidatos = uids.slice(-quantidade).reverse();
      for (let i = 0; i < candidatos.length; i += PAGINA) {
        if (Date.now() > limite) { parcial = true; break; }
        const itens = await imap.fetchAll(candidatos.slice(i, i + PAGINA), { ...metadados, bodyStructure: true }, { uid: true });
        for (const m of itens) {
          if (!pedido.comAnexo || temAnexo(m.bodyStructure)) todas.push(resumo(m, caixa, pasta.id));
        }
      }
    } catch { parcial = true; }
  }
  if (!consultadas) throw new ErroCaixa('indisponivel');
  const inicio = (pedido.pagina - 1) * PAGINA;
  todas.sort((a, b) => b.data.localeCompare(a.data) || a.pasta.localeCompare(b.pasta) || b.id.localeCompare(a.id));
  return { mensagens: todas.slice(inicio, inicio + PAGINA), mais: todas.length > inicio + PAGINA, parcial };
}

async function aviso(imap) {
  const caixa = await imap.mailboxOpen('INBOX', { readOnly: true });
  // ESEARCH devolve só os agregados. Sem ESEARCH, o ImapFlow calcula os
  // mesmos dois campos a partir dos UIDs sem buscar os cabeçalhos.
  const resultado = await imap.search({ seen: false, deleted: false }, {
    uid: true, returnOptions: ['COUNT', 'MAX'],
  });
  const naoLidas = resultado?.count;
  if (!Number.isSafeInteger(naoLidas) || naoLidas < 0) throw new ErroCaixa('indisponivel');
  if (!naoLidas) return { naoLidas, ultimaNaoLida: null };
  const uid = resultado.max;
  if (!Number.isSafeInteger(uid) || uid < naoLidas || uid > 0xffffffff ||
      !/^[1-9]\d{0,9}$/.test(String(caixa.uidValidity)) || Number(caixa.uidValidity) > 0xffffffff) {
    throw new ErroCaixa('indisponivel');
  }
  return { naoLidas, ultimaNaoLida: caixa.uidValidity + ':' + uid };
}

async function pendencias(imap, pedido) {
  const inicio = (pedido.pagina - 1) * PAGINA;
  const pagina = pedido.chaves.slice(inicio, inicio + PAGINA);
  if (!pagina.length) return { mensagens: [], mais: false, parcial: false };
  // A ordem é a das marcações do vendedor, mesmo com mensagens de pastas intercaladas.
  const grupos = new Map();
  for (const chave of pagina) {
    const [pasta, id] = chave.split('/');
    if (!grupos.has(pasta)) grupos.set(pasta, new Set());
    grupos.get(pasta).add(id);
  }
  const caminhos = new Map((await catalogo(imap)).map(p => [p.id, p.path]));
  const encontradas = new Map();
  const limite = Date.now() + 25000;
  for (const [pasta, ids] of grupos) {
    if (Date.now() > limite) break;
    const caminho = caminhos.get(pasta);
    if (!caminho) continue;
    try {
      const caixa = await imap.mailboxOpen(caminho, { readOnly: true });
      const uids = [];
      for (const id of ids) {
        if (id.startsWith(caixa.uidValidity + ':')) uids.push(Number(uidDaCaixa(caixa, id)));
      }
      if (!uids.length) continue;
      const itens = await imap.fetchAll(uids, { ...metadados, bodyStructure: true }, { uid: true });
      for (const m of itens) {
        if (m.flags?.has('\\Deleted')) continue;
        const item = resumo(m, caixa, pasta);
        if (ids.has(item.id)) encontradas.set(pasta + '/' + item.id, item);
      }
    } catch { /* As demais pastas continuam disponíveis. Indicar a lacuna com parcial. */ }
  }
  const mensagens = pagina.map(chave => encontradas.get(chave)).filter(Boolean);
  return { mensagens, mais: pedido.chaves.length > inicio + PAGINA, parcial: mensagens.length !== pagina.length };
}

async function consultar(imap, pedido, conta) {
  if (pedido.action === 'pastas') {
    const pastas = (await catalogo(imap, true)).map(({ id, nome, total, naoLidas }) => ({ id, nome, total, naoLidas }));
    return { pastas };
  }
  if (pedido.action === 'criarPasta') return criarPasta(imap, pedido.nome);
  if (pedido.action === 'buscar') return pesquisar(imap, pedido);
  if (pedido.action === 'pendencias') return pendencias(imap, pedido);
  let caminho;
  try { caminho = await localizar(imap, pedido.pasta); }
  catch (erro) {
    // A pasta virtual permanece vazia até o primeiro salvamento ou movimento.
    if (pedido.action === 'listar' && erro.codigo === 'pasta' && pedido.pasta !== 'enviados' &&
        padrao.some(p => p[0] === pedido.pasta)) return { mensagens: [], mais: false };
    throw erro;
  }
  const readOnly = conta.somenteLeitura === true || pedido.action === 'listar' ||
    (pedido.action === 'ler' && pedido.pasta !== 'entrada');
  const caixa = await imap.mailboxOpen(caminho, { readOnly });
  switch (pedido.action) {
    case 'listar': return listar(imap, caixa, pedido.pagina, pedido.pasta);
    case 'ler': return ler(imap, caixa, pedido, conta);
    case 'mover': return mover(imap, caixa, pedido);
    case 'marcar': return marcar(imap, caixa, pedido);
    default: throw new ErroCaixa('invalido');
  }
}

// A conversa se refere somente a uma mensagem da própria conta.
// Nunca reutilizar cabeçalhos crus ou identificadores de conversa do navegador.
async function encadeamento(imap, id, pasta = 'entrada') {
  const caixa = await imap.mailboxOpen(await localizar(imap, pasta), { readOnly: true });
  const m = await buscar(imap, uidDaCaixa(caixa, id), { envelope: true, headers: ['references'] });
  const valido = /^<[a-z0-9._+'=-]{1,170}@[a-z0-9.-]{1,100}>$/i;
  const inReplyTo = m.envelope?.messageId;
  if (!valido.test(inReplyTo)) return {};
  const { references } = m.headers ? await PostalMime.parse(m.headers, { maxHeadersSize: 65536 }) : {};
  const antes = String(references || '').split(/\s+/).filter(r => valido.test(r)).slice(-8);
  return { inReplyTo, references: [...new Set([...antes, inReplyTo])] };
}

// Serializar uma árvore nova com atributos explícitos. Nunca transportar HTML bruto,
// nem permitir que um endereço de imagem instrua o servidor a ler arquivo ou URL.
function escapar(valor) {
  return String(valor).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
function linkSeguro(valor) {
  if (!valor || valor.length > 2048 || /[\p{Cc}\s\\]/u.test(valor)) return '';
  if (/^mailto:/i.test(valor)) return enderecoUnico(valor.slice(7)) ? valor : '';
  if (/^tel:\+?\d{7,16}$/i.test(valor)) return valor;
  try {
    const u = new URL(valor);
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function corSegura(cor) {
  const valor = String(cor || '').trim();
  return /^(?:#[\da-f]{3}(?:[\da-f]{3})?|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|black|white|red|blue|green|gray|orange|purple)$/i.test(valor) ? valor : '';
}
function imagemIncorporada(a, imagens) {
  const resultado = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(a.src || '');
  if (!resultado) return '';
  const [, formato, base64] = resultado;
  const dados = Buffer.from(base64, 'base64');
  if (dados.toString('base64') !== base64 || dados.length < 12) return '';
  if (formato === 'png' && dados.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return '';
  if (formato === 'jpeg' && dados.subarray(0, 3).toString('hex') !== 'ffd8ff') return '';
  if (formato === 'webp' && !(dados.subarray(0, 4).toString() === 'RIFF' && dados.subarray(8, 12).toString() === 'WEBP')) return '';
  let src = a.src;
  if (imagens) {
    if (imagens.length >= 20) throw new ErroCaixa('grande');
    const cid = crypto.randomUUID() + '@inline.invalid';
    imagens.push({ cid, content: dados, contentType: 'image/' + formato, contentDisposition: 'inline' });
    src = 'cid:' + cid;
  }
  const tamanho = ['width', 'height'].map(k => /^[1-9]\d{0,3}$/.test(a[k]) ? ' ' + k + '="' + a[k] + '"' : '').join('');
  return '<img src="' + src + '" alt="' + escapar(umaLinha(a.alt, 150)) + '"' + tamanho + '>';
}
function higienizar(html, imagens = null) {
  if (!html) return '';
  if (typeof html !== 'string' || html.length > MAX_HTML_EMAIL) throw new ErroCaixa('grande');
  const permitidas = new Set(['div','p','br','span','b','i','u','strong','em','ul','ol','li','a','s','blockquote','hr','font','table','tbody','tr','td']);
  const proibidas = new Set(['svg','math','iframe','script','style','object','form','audio','video','template','noscript','head']);
  let elementos = 0;
  function converter(no, profundidade) {
    if (profundidade > 40 || ++elementos > 15000) throw new ErroCaixa('grande');
    if (no.type === 'text') return escapar(no.data);
    if (no.type !== 'tag' || proibidas.has(no.name)) return '';
    const a = no.attribs || {};
    if (no.name === 'img') return imagemIncorporada(a, imagens);
    if (no.name === 'br' || no.name === 'hr') return '<' + no.name + '>';
    const conteudo = no.children.map(c => converter(c, profundidade + 1)).join('');
    if (!permitidas.has(no.name)) return conteudo;
    const tag = no.name === 'font' ? 'span' : no.name;
    let atributos = '';
    if (tag === 'a') {
      const href = linkSeguro(a.href);
      if (!href) return conteudo;
      atributos = ' href="' + escapar(href) + '" rel="noopener noreferrer"';
    }
    const cor = corSegura(a.color || a.style?.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)?.[1]);
    if (cor) atributos += ' style="color:' + cor + '"';
    return '<' + tag + atributos + '>' + conteudo + '</' + tag + '>';
  }
  const saida = parseDocument(html).children.map(no => converter(no, 0)).join('');
  if (saida.length > MAX_HTML_EMAIL) throw new ErroCaixa('grande');
  return saida;
}

// Os cabeçalhos de edição existem somente em rascunhos. Guardam o texto
// ainda incompleto de destinatários sem produzir cabeçalhos inválidos.
function dadosEdicao(pedido) {
  const dados = {};
  for (const campo of ['para', 'cc', 'cco']) {
    if (pedido[campo] && !separarDestinatarios(pedido[campo])) dados[campo] = pedido[campo];
  }
  if (pedido.respostaId) {
    dados.respostaId = pedido.respostaId;
    dados.respostaPasta = pedido.respostaPasta || 'entrada';
  }
  const codificado = Buffer.from(JSON.stringify(dados)).toString('base64');
  return { 'X-Impresilk-Edicao': codificado.match(/.{1,60}/g).join(' ') };
}
function restaurarEdicao(mensagem, email) {
  const valor = email.headers?.find(c => c.key === 'x-impresilk-edicao')?.value;
  if (!valor || valor.length > 48000) return;
  try {
    const dados = JSON.parse(Buffer.from(valor, 'base64').toString('utf8'));
    const campos = validarPedidoEmail({ ...dados, action: 'rascunho' });
    for (const k of ['para','cc','cco']) {
      // Um destinatário completo deve vir dos campos MIME visíveis no editor.
      if (campos[k] && !mensagem[k] && !separarDestinatarios(campos[k])) mensagem[k] = campos[k];
    }
    if (campos.respostaId) {
      mensagem.respostaId = campos.respostaId;
      mensagem.respostaPasta = campos.respostaPasta || 'entrada';
    }
  } catch { /* Ignorar metadados não reconhecidos de outros editores. */ }
}

async function montarMensagem(conta, pedido, listas, fio, rascunho = false) {
  const attachments = arquivos(pedido.anexos || [], true);
  const html = higienizar(pedido.html, rascunho ? null : attachments);
  const montar = createTransport({ streamTransport: true, buffer: true, newline: 'windows', ...semRecursosExternos });
  // streamTransport preserva Bcc por padrão. No envio, as cópias ocultas
  // existem apenas no envelope SMTP e na cópia particular em Enviados.
  const edicao = rascunho ? { bcc: listas.cco, headers: dadosEdicao(pedido) } : {};
  const { message } = await montar.sendMail({
    from: conta.email, to: listas.para, cc: listas.cc, subject: pedido.assunto,
    text: pedido.texto, html: html || undefined, attachments, ...edicao, ...fio, ...semRecursosExternos,
  });
  if (message.length > MAX_MIME) throw new ErroCaixa('grande');
  return message;
}

async function abrirRascunho(imap, id, conta, criar) {
  if (!imap.capabilities?.has('UIDPLUS')) throw new ErroCaixa('sem_suporte');
  const caminho = await localizar(imap, 'rascunhos', criar);
  const caixa = await imap.mailboxOpen(caminho, { readOnly: false });
  if (!id) return { caminho, caixa };
  const uid = uidDaCaixa(caixa, id);
  const m = await buscar(imap, uid, { flags: true, envelope: true, headers:['x-impresilk-edicao'] });
  const autor = m.envelope?.from?.[0]?.address;
  const proprio = !!(m.flags?.has('\\Draft') && autor?.toLowerCase() === conta.email.toLowerCase()
    && /^X-Impresilk-Edicao:/mi.test(String(m.headers)));
  return { caminho, caixa, uid, proprio };
}
async function salvarRascunho(imap, conta, pedido) {
  const listas = {};
  for (const k of ['para','cc','cco']) listas[k] = separarDestinatarios(pedido[k] || '') || [];
  const mensagem = await montarMensagem(conta, pedido, listas, {}, true);
  const { caminho, caixa, uid, proprio } = await abrirRascunho(imap, pedido.id, conta, true);
  // Só substituir uma revisão nossa após o servidor confirmar o novo APPENDUID.
  const novo = await imap.append(caminho, mensagem, ['\\Draft', '\\Seen']);
  if (!novo?.uid || String(novo.uidValidity) !== String(caixa.uidValidity)) throw new ErroCaixa('conflito');
  const id = novo.uidValidity + ':' + novo.uid;
  if (uid && uid !== String(novo.uid)) {
    const retirado = proprio && await imap.messageDelete(uid, { uid: true }).catch(() => false);
    if (!retirado) return { id, anteriorPreservado: true };
  }
  return { id };
}

async function enviar(conta, pedido, deps) {
  let listas;
  try { listas = validarDestinatarios(pedido); }
  catch { throw new ErroCaixa('invalido'); }
  if (!enderecoUnico(conta.email) || typeof pedido.assunto !== 'string' ||
      /\p{Cc}/u.test(pedido.assunto) || typeof pedido.texto !== 'string') throw new ErroCaixa('invalido');
  const origem = pedido.respostaPasta || 'entrada';
  const fio = pedido.respostaId || pedido.rascunhoId ? await comImap(conta, deps, async imap => {
    if (pedido.rascunhoId) await abrirRascunho(imap, pedido.rascunhoId, conta, false);
    return pedido.respostaId ? encadeamento(imap, pedido.respostaId, origem) : {};
  }) : {};
  const envelope = { from: conta.email, to: listas.todos };
  const message = await montarMensagem(conta, pedido, listas, fio);
  const smtp = deps.smtp({ ...conexao(conta, 465), ...semRecursosExternos });
  let aceitos;
  try {
    const resp = await smtp.sendMail({ envelope, raw: message, ...semRecursosExternos });
    if (!resp.accepted?.length) throw new ErroCaixa('indisponivel');
    aceitos = new Set(resp.accepted.map(x => String(x).toLowerCase()));
  } catch (erro) {
    if (erro instanceof ErroCaixa) throw erro;
    if (erro.responseCode >= 400 || ['EAUTH', 'EENVELOPE', 'EDNS', 'ECONNECTION'].includes(erro.code))
      throw new ErroCaixa('indisponivel');
    throw new ErroCaixa('envio_incerto');
  } finally {
    try { smtp.close(); } catch { /* sem reutilização do transporte */ }
  }
  const recusados = listas.todos.filter(e => !aceitos.has(e.toLowerCase()));
  const resultado = { enviado: true, copiaSalva: false,
    ...(recusados.length ? { parcial: true, recusados } : {}),
    ...(pedido.rascunhoId ? { rascunhoPreservado: true } : {}) };
  // Daqui em diante o SMTP já aceitou a mensagem. Nenhum erro de IMAP
  // pode disparar outro envio ou transformar o resultado em falha do SMTP.
  await comImap(conta, deps, async imap => {
    const copia = listas.cco.length ? Buffer.concat([
      Buffer.from('Bcc: ' + listas.cco.join(',\r\n ') + '\r\n'), message,
    ]) : message;
    try { resultado.copiaSalva = !!(await imap.append(await localizar(imap, 'enviados'), copia, ['\\Seen'])); }
    catch { /* a cópia é independente da confirmação */ }
    if (pedido.respostaId && !recusados.length) {
      try {
        const path = await localizar(imap, origem);
        const caixa = await imap.mailboxOpen(path, { readOnly: false });
        const uid = uidDaCaixa(caixa, pedido.respostaId);
        await imap.messageFlagsAdd(uid, ['\\Answered'], { uid: true });
      } catch { /* O original pode ter mudado de pasta após o envio. */ }
    }
    if (pedido.rascunhoId && resultado.copiaSalva && !recusados.length) {
      const anterior = await abrirRascunho(imap, pedido.rascunhoId, conta, false);
      if (anterior.proprio && await imap.messageDelete(anterior.uid, { uid: true })) delete resultado.rascunhoPreservado;
    }
  }).catch(() => { /* Exibir resultado do SMTP mesmo sem acesso ao IMAP. */ });
  return resultado;
}

// Só operações sem efeito colateral e de curta duração. Abrir uma mensagem
// pode marcá-la como lida. Buscar e consultar pendências já têm prazo próprio.
const reconectaveis = new Set(['aviso', 'pastas', 'listar']);
const rede = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'EAI_AGAIN',
  'EHOSTUNREACH', 'ENETUNREACH', 'EConnectionClosed', 'NoConnection']);
function classificar(erro) {
  if (erro?.authenticationFailed || erro?.code === 'EAUTH') return 'autenticacao';
  if (erro?.code === 'ETHROTTLE') return 'limite';
  if (erro?.reason || erro?.responseStatus || erro?.serverResponseCode) return 'recusa';
  if (rede.has(erro?.code)) return 'rede';
  if (['ETIMEDOUT', 'ETIMEOUT', 'CONNECT_TIMEOUT', 'GREETING_TIMEOUT'].includes(erro?.code)) return 'tempo';
  if (erro?.codigo === 'envio_incerto') return 'confirmacao';
  return 'resposta';
}

export async function executarLocaweb(conta, pedido, deps = servicos) {
  const acao = pedido.action;
  // A consulta delegada é restrita antes de abrir qualquer transporte.
  if (conta.somenteLeitura === true && !['pastas', 'listar', 'buscar', 'ler'].includes(acao))
    throw new ErroCaixa('invalido');
  async function executar() {
    if (acao === 'aviso') return comImap(conta, deps, aviso);
    if (acao === 'enviar') return enviar(conta, pedido, deps);
    if (acao === 'rascunho') return comImap(conta, deps, i => salvarRascunho(i, conta, pedido));
    if (['pastas','criarPasta','buscar','pendencias','listar','ler','mover','marcar'].includes(acao))
      return comImap(conta, deps, i => consultar(i, pedido, conta));
    throw new ErroCaixa('invalido');
  }

  // Os rótulos vêm de listas fixas. Nunca registrar conta, texto, pasta,
  // identificadores, código bruto, erro ou diálogo retornado pelo provedor.
  let tentativas = 1;
  function registrar(causa, resultado) {
    const evento = acao === 'enviar' ? 'email_envio' : 'email_imap';
    try { deps.diagnostico?.({ evento, acao, causa, tentativas, resultado }); }
    catch { /* Um erro no registro não altera o resultado da operação. */ }
  }

  const inicio = Date.now();
  try {
    try { return await executar(); }
    catch (erro) {
      const causa = classificar(erro);
      if (!reconectaveis.has(acao) || causa !== 'rede' || Date.now() - inicio > 5000) throw erro;
      // A primeira conexão foi fechada pelo finally de comImap. Um breve
      // intervalo evita reconectar todas as abas no mesmo instante.
      await new Promise(resolve => setTimeout(resolve, 250 + Math.random() * 250));
      tentativas++;
      const resposta = await executar();
      registrar(causa, 'recuperado');
      return resposta;
    }
  } catch (erro) {
    const falha = erro instanceof ErroCaixa ? erro :
      new ErroCaixa(/^EMAX/.test(erro?.code) ? 'grande' : 'indisponivel');
    if (['indisponivel', 'envio_incerto'].includes(falha.codigo)) registrar(classificar(erro), 'falha');
    throw falha;
  }
}
