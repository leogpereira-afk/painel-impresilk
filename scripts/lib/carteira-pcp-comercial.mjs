import { setTimeout as pausa } from 'node:timers/promises';
import { mubiGet } from './mubi.js';

const situacoes = ['PRODUCAO', 'PENDENTE', 'PAUSADO', 'CONCLUIDO'];
const diaLocal = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });
const urlCache = 'https://heveemylixartyijxewh.supabase.co/functions/v1/painel-cache';

export async function carregarCarteiraPcp({
  token, url = urlCache, inicio = new Date(), obter = mubiGet, enviar = fetch, esperar = pausa,
}) {
  if (!token) throw Error('Autorização de carga ausente.');
  const ordens = {};
  const datafinal = diaLocal.format(inicio.getTime() + 86400000); // fim exclusivo
  let primeira = true;
  for (const status of situacoes) {
    const vistos = new Set();
    let total, ultima, recebidas = 0;
    for (let page = 1; ; page++) {
      if (!primeira) await esperar(2100);
      primeira = false;
      const r = await obter('ordem-servico', {
        status, filtrodata: 'CADASTRO', datainicial: '2020-01-01', datafinal, per_page: 500, page,
      });
      const p = r?.pagination ?? r?.meta;
      if (!Array.isArray(r?.data)) throw Error('Resposta inesperada do Mubisys.');
      // O cliente compartilhado retorna {data:[]} após confirmar o 404.
      if (page === 1 && !r.data.length && !p) break;
      if (page === 1) {
        total = Number(p?.total);
        ultima = Number(p?.last_page);
      }
      if (!Number.isSafeInteger(ultima) || ultima < 1 || ultima > 100 ||
          !Number.isSafeInteger(total) || total < 0 || p?.total == null ||
          Number(p.current_page) !== page || Number(p.last_page) !== ultima || Number(p.total) !== total ||
          (!r.data.length && (total || ultima > 1))) throw Error('Paginação inconsistente do Mubisys.');
      const antes = vistos.size;
      recebidas += r.data.length;
      for (const o of r.data) {
        const valor = o?.sequencial_ordem || o?.numero || o?.numeroOS || o?.codigo;
        const numero = String(valor ?? '').trim();
        if (!['number','string'].includes(typeof valor) || !/^\d+$/.test(numero)) throw Error('O.S. sem número válido.');
        vistos.add(numero);
        // A mesma O.S. pode mudar de etapa entre duas consultas.
        ordens[numero] ??= status;
      }
      if (page > 1 && vistos.size === antes) throw Error('Página repetida do Mubisys.');
      if (page === ultima) break;
    }
    // O total do ERP mede linhas. Duas linhas podem ter o mesmo número.
    if (total !== undefined && recebidas !== total) throw Error('Carteira incompleta do Mubisys.');
  }
  if (!Object.keys(ordens).length) throw Error('Carteira vazia aguarda conferência.');
  const resposta = await enviar(url, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-token': token },
    redirect: 'error', signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ chave: 'pcp_comercial_carteira', valor: { completa: true, em: inicio.toISOString(), ordens } }),
  });
  const retorno = await resposta.json().catch(() => null);
  if (!resposta.ok || retorno?.ok !== true || retorno.pulou || retorno.itens !== Object.keys(ordens).length) throw Error('Gravação da carteira não confirmada.');
}
