// Carga exclusiva do Fiscal. O cliente comum de cache admite 404 como vazio
// e concorrência entre páginas. Aqui só uma leitura completa autoriza o POST.
import { setTimeout as esperar } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { agregar } from './lib/fiscal-mubi.mjs';

const MUBI = 'https://api.mubisys.com/api';
const PAINEL = 'https://heveemylixartyijxewh.supabase.co/functions/v1/painel-fiscal';
const POR_PAGINA = 200;
const INTERVALO = 2100;
const MAX_TENTATIVAS = 4;

function iso(dia) {
  return dia.toISOString().slice(0, 10);
}

export function janelaFiscal(modo, agora) {
  const ate = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(agora);
  const ano = Number(ate.slice(0, 4));
  const mes = Number(ate.slice(5, 7));
  const opcoes = {
    recente: iso(new Date(Date.UTC(ano, mes - 3, 1))),
    anual: (ano - 1) + '-01-01',
    historico: '2025-01-01',
  };
  if (!Object.hasOwn(opcoes, modo) || opcoes[modo] > ate) throw new Error('Janela fiscal inválida.');
  return { desde: opcoes[modo], ate };
}

function retryAfter(cabecalho, agora) {
  const valor = cabecalho?.trim();
  if (!valor) return 60000;
  if (/^\d+$/.test(valor)) return Number(valor) * 1000;
  const instante = Date.parse(valor);
  return Number.isFinite(instante) ? instante - agora.getTime() : 60000;
}

// O ritmo é único para as duas rotas, para as páginas e para cada repetição.
// A espera começa após o término da resposta anterior.
function leitor({ env, fetchFn, aguardar, agora }) {
  let pausa = 0;
  return async function ler(url) {
    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      if (pausa) await aguardar(pausa);
      pausa = INTERVALO;
      let resposta;
      try {
        resposta = await fetchFn(url, {
          method: 'GET', redirect: 'error', signal: AbortSignal.timeout(280000),
          headers: { Accept: 'application/json', 'Access-Token': env.MUBI_TOKEN },
        });
        if (resposta.ok) return await resposta.json();
      } catch {
        pausa = INTERVALO * tentativa;
        continue;
      }
      await resposta.body?.cancel();
      const status = resposta.status;
      if (status === 429) {
        const espera = retryAfter(resposta.headers.get('retry-after'), agora());
        // Aborta em vez de antecipar uma repetição que excede o teto da rotina.
        if (espera > 900000) throw new Error('Aguarde a liberação da API.');
        pausa = Math.max(INTERVALO, espera);
      } else if (status === 404 || status === 408 || status >= 500) {
        pausa = INTERVALO * tentativa;
      } else {
        throw new Error('O ERP recusou a consulta.');
      }
    }
    throw new Error('O ERP não confirmou a consulta.');
  };
}

function inteiro(valor) {
  if (typeof valor === 'string' && /^\d+$/.test(valor)) valor = Number(valor);
  return Number.isSafeInteger(valor) && valor > 0 ? valor : null;
}

async function coletar(ler, chave, rota, { desde, ate }) {
  const url = new URL(MUBI + '/' + encodeURIComponent(chave) + '/' + rota);
  const datafinal = iso(new Date(Date.parse(ate + 'T00:00:00Z') + 86400000));
  url.search = new URLSearchParams({
    status: 'TODOS', filtrodata: 'EMISSAO', datainicial: desde, datafinal, per_page: String(POR_PAGINA),
  }).toString();
  const notas = [];
  const ids = new Set();
  let total;
  for (let pagina = 1; pagina <= 500; pagina++) {
    url.searchParams.set('page', String(pagina));
    const resposta = await ler(url.href);
    const p = resposta?.pagination;
    const atual = inteiro(p?.current_page);
    const ultima = inteiro(p?.last_page);
    const tamanho = inteiro(p?.per_page);
    const quantidade = inteiro(p?.total);
    if (pagina === 1) total = quantidade;
    // Inclusive uma lista vazia não pode apagar uma das fontes já importadas.
    if (!total || quantidade !== total || atual !== pagina || tamanho !== POR_PAGINA ||
        ultima !== Math.ceil(total / POR_PAGINA) || ultima > 500 || !Array.isArray(resposta.data) ||
        resposta.data.length !== Math.min(POR_PAGINA, total - notas.length)) {
      throw new Error('Paginação fiscal incompleta.');
    }
    for (const nota of resposta.data) {
      const id = inteiro(nota?.id);
      if (!id || ids.has(id)) throw new Error('Registro fiscal ausente ou repetido.');
      ids.add(id);
      notas.push(nota);
    }
    if (pagina === ultima && notas.length === total) return notas;
  }
  throw new Error('Consulta fiscal incompleta.');
}

export async function executarCargaFiscal({
  env = process.env, fetchFn = globalThis.fetch, aguardar = esperar,
  agora = () => new Date(), agregarFn = agregar,
} = {}) {
  let etapa = 'configuração';
  try {
    const base = (env.MUBI_BASE_URL || MUBI).replace(/\/+$/, '');
    if (base !== MUBI || !env.MUBI_TOKEN?.trim() || !env.PAINEL_TOKEN?.trim() ||
        !env.MUBI_PUBLIC_KEY?.trim() || /^\.{1,2}$/.test(env.MUBI_PUBLIC_KEY)) {
      throw new Error('Configuração fiscal inválida.');
    }
    const instante = agora();
    const janela = janelaFiscal(env.FISCAL_JANELA || 'recente', instante);
    const ler = leitor({ env, fetchFn, aguardar, agora });
    etapa = 'leitura do ERP';
    const produtos = await coletar(ler, env.MUBI_PUBLIC_KEY, 'nota-fiscal-produto', janela);
    // A rota de serviços pode devolver 404 em meses sem emissões. Buscamos
    // pelo menos desde o ano anterior e só então recortamos o período pedido.
    const anual = janelaFiscal('anual', instante);
    const cobertura = anual.desde < janela.desde ? anual : janela;
    const historico = await coletar(ler, env.MUBI_PUBLIC_KEY, 'nota-fiscal-servico', cobertura);
    const servicos = historico.filter(nota => {
      const dia = nota.data_emissao?.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || iso(new Date(dia)) !== dia ||
          dia < cobertura.desde || dia > cobertura.ate) throw new Error('Emissão não confirmada.');
      return dia >= janela.desde && dia <= janela.ate;
    });
    etapa = 'conferência das fontes';
    const carga = await agregarFn({ produtos, servicos, ...janela });
    if (!carga || typeof carga !== 'object' || Array.isArray(carga) || !Object.keys(carga).length) {
      throw new Error('Carga fiscal ausente.');
    }
    etapa = 'confirmação pelo painel';
    const resposta = await fetchFn(PAINEL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
      headers: { 'Content-Type': 'application/json', 'x-token': env.PAINEL_TOKEN },
      body: JSON.stringify(carga),
    });
    if (!resposta.ok || (await resposta.json())?.ok !== true) throw new Error('Sem confirmação.');
    return { ok: true };
  } catch {
    // Mensagem fixa por etapa. A exceção original pode conter a URL privada,
    // uma amostra de documento, os filtros ou parte de uma resposta inválida.
    throw new Error('Carga fiscal interrompida na etapa de ' + etapa + '.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  executarCargaFiscal().then(
    () => console.log('Carga fiscal confirmada pelo painel.'),
    (erro) => { console.error(erro.message); process.exitCode = 1; },
  );
}
