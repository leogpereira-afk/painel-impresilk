import { API } from '../src/lib/api.js';
import { aoMudarSessao, comCracha, ehDirecao, getSessao, getToken } from '../src/lib/sessao.js';

// O aplicativo aprovado é autocontido. Conferir a integridade antes de abrir o HTML
// no mesmo domínio do Painel. Nenhum link temporário é salvo no navegador.
const versao = 'v2-20261217-735f1d7094d7';
const arquivos = {
  "app": {
    "arquivo": "Impresilk-Ecommerce.html",
    "bytes": 19043982,
    "sha256": "f834976dbe2a8a8b64542689c6885f10cf2f4feef625df2a4274f9097bb91a99"
  },
  "caderno": {
    "arquivo": "Caderno-dos-pilotos.pdf",
    "bytes": 11472377,
    "sha256": "65aed5f0424cba870d62867c550636c65c4dc46028c945268753fe1d24d5fc4b"
  },
  "pacote": {
    "arquivo": "Impresilk-Ecommerce-v2.zip",
    "bytes": 40609950,
    "sha256": "735f1d7094d7ab4c579fada424fce24395185febf55e056b570fd8bb728504c7"
  }
};
const porId = id => document.getElementById(id);
const entrada = porId('entrada');
const arquivosUI = porId('arquivos');
const progresso = porId('progresso');
const mensagem = porId('mensagem');
let tela, sessaoAtual, timer, limite, avisoTimer, emConsulta = false;
let geracao = 0;
const expirou = 'Entre com sua conta da Direção para abrir o e-commerce.';
const negado = 'Acesso restrito à Direção da Impresilk.';
const erro = 'Não foi possível abrir o aplicativo. Confira a conexão e tente de novo.';

function avisar(texto) {
  const aviso = porId('aviso');
  clearTimeout(avisoTimer);
  aviso.textContent = texto;
  aviso.hidden = !texto;
  avisoTimer = setTimeout(() => { aviso.hidden = true; }, 6500);
}

function fechar(texto, opcoes = {}) {
  geracao++;
  clearTimeout(timer);
  clearInterval(limite);
  tela?.remove();
  tela = sessaoAtual = null;
  avisar('');
  arquivosUI.hidden = true;
  entrada.hidden = false;
  mensagem.textContent = texto;
  progresso.hidden = !opcoes.carregando;
  porId('entrar').hidden = !opcoes.login;
  porId('tentar').hidden = !opcoes.repetir;
}

async function consultar(item, vez) {
  const r = await comCracha(API + '/painel-ecommerce?item=' + item, {
    method:'POST', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(20000)
  });
  if (vez !== geracao || !sessaoAtual || getToken() !== sessaoAtual) throw Error();
  if (r.status === 401) fechar(expirou, {login:true});
  if (r.status === 403) fechar(negado);
  if (!r.ok) throw Error();
  const dados = await r.json();
  if (vez !== geracao || !Number.isFinite(dados.exp) || dados.exp * 1000 <= Date.now()) throw Error();
  clearTimeout(timer);
  timer = setTimeout(() => fechar(expirou, {login:true}), dados.exp * 1000 - Date.now());
  return dados;
}

async function arquivo(item, vez) {
  const meta = arquivos[item];
  const dados = await consultar(item, vez);
  const url = new URL(dados.url);
  if (url.origin !== new URL(API).origin || dados.versao !== versao ||
      dados.nome !== meta.arquivo || url.pathname !== '/storage/v1/object/sign/painel-ecommerce/' + versao + '/' + meta.arquivo) throw Error();
  const r = await fetch(url, {credentials:'omit', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(180000)});
  if (!r.ok) throw Error();
  const bytes = await r.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (bytes.byteLength !== meta.bytes || Array.from(hash, n => n.toString(16).padStart(2,'0')).join('') !== meta.sha256 ||
      vez !== geracao || !sessaoAtual || sessaoAtual !== getToken()) throw Error();
  return bytes;
}

async function conferir() {
  if (!tela || emConsulta || document.hidden) return;
  const vez = geracao;
  emConsulta = true;
  try {
    if (getToken() !== sessaoAtual) return abrir();
    await consultar('sessao', vez);
  } catch {
    if (vez === geracao) avisar('Sem conexão com o Painel. Suas edições continuam neste navegador.');
  } finally {
    emConsulta = false;
  }
}

async function abrir() {
  fechar('Conferindo seu acesso…', {carregando:true});
  const sessao = getSessao();
  const vez = geracao;
  if (!sessao || !getToken()) return fechar(expirou, {login:true});
  if (sessao.trocarSenha) return fechar('Atualize sua senha no Painel para continuar.', {login:true});
  if (!ehDirecao(sessao)) return fechar(negado);
  sessaoAtual = getToken();
  try {
    mensagem.textContent = 'Abrindo produtos e ferramentas…';
    const bytes = await arquivo('app', vez);
    if (geracao !== vez) return;
    tela = document.createElement('iframe');
    tela.title = 'Impresilk E-commerce';
    tela.referrerPolicy = 'no-referrer';
    tela.srcdoc = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
    tela.addEventListener('load', () => {
      if (vez !== geracao) return;
      if (!tela.contentDocument?.querySelector('#main > *')) return fechar(erro, {repetir:true});
      entrada.hidden = true;
      arquivosUI.hidden = false;
      limite = setInterval(conferir, 5 * 60 * 1000);
    }, {once:true});
    document.querySelector('main').append(tela);
  } catch {
    if (geracao === vez) fechar(erro, {repetir:true});
  }
}

async function baixar(botao) {
  const vez = geracao;
  const item = botao.dataset.item;
  botao.disabled = true;
  avisar('Preparando o download…');
  try {
    const bytes = await arquivo(item, vez);
    if (vez !== geracao) return;
    const tipo = item === 'pacote' ? 'application/zip' : 'application/pdf';
    const link = document.createElement('a');
    link.download = arquivos[item].arquivo;
    link.href = URL.createObjectURL(new Blob([bytes], {type:tipo}));
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    avisar('Download iniciado.');
  } catch {
    if (vez === geracao) avisar('Falha ao baixar o arquivo. Tente de novo.');
  } finally {
    botao.disabled = false;
  }
}

for (const botao of arquivosUI.querySelectorAll('button')) botao.onclick = () => baixar(botao);
porId('tentar').onclick = abrir;
aoMudarSessao(abrir);
document.addEventListener('visibilitychange', conferir);
window.addEventListener('pageshow', e => { if (e.persisted) abrir(); });
window.addEventListener('pagehide', () => fechar('Conferindo seu acesso…', {carregando:true}));
abrir();
