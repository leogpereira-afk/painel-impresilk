const marcador = '__IMPRESILK_ESTADO_INICIAL__';
const locais = new Set(['impresilk.frente.observacoes.v1', 'imp.comercial.mesas.1',
  'escola.impresilk.v2','imp.comercial.revisao.1','impresilk:pcp:conferencia:v1']);

export function chavePermitida(escopo, chave) {
  if (typeof chave !== 'string' || chave.length > 220) return false;
  if (escopo === 'local') return locais.has(chave) || chave.startsWith('impresilk:letras:revisao:v1:');
  return escopo === 'sessao' && (chave.startsWith('impresilk:nav:v1:') || chave === 'impresilk:cena:v1');
}

// Só um caminho interno sem barra dupla, nunca outra origem ou a própria fábrica.
export function destinoPainel(rota) {
  return typeof rota === 'string' && /^\/(?![\\/])/.test(rota) && !/[\\\u0000-\u001f]/.test(rota)
    && !/^\/fabrica-3d(?:[/?#]|$)/.test(rota) ? rota : '/';
}

export function estadoFabrica(usuario, chaveRota) {
  const prefixo = 'painel:fabrica-3d:v1:' + encodeURIComponent(usuario) + ':';
  const base = (escopo, chave) => prefixo + (chave === 'impresilk:cena:v1' ? chaveRota + ':' : '') + chave;
  const armazenamento = escopo => escopo === 'sessao' ? window.sessionStorage : window.localStorage;
  return {
    preparar(html) {
      if (!html.includes(marcador)) throw Error('Versão incompatível.');
      const estado = {local:{},sessao:{}};
      for (const escopo of ['local','sessao']) {
        try {
          const itens = armazenamento(escopo);
          for (let i = 0; i < itens.length; i++) {
            const k = itens.key(i);
            if (!k?.startsWith(prefixo)) continue;
            const chave = k === base(escopo, 'impresilk:cena:v1') ? 'impresilk:cena:v1' : k.slice(prefixo.length);
            if (chavePermitida(escopo,chave)) estado[escopo][chave] = itens.getItem(k);
          }
        } catch { /* O navegador pode bloquear o armazenamento local. */ }
      }
      return html.replace(marcador, () => JSON.stringify(estado).replace(/</g,'\\u003c'));
    },
    gravar({escopo,chave,valor}) {
      if (!chavePermitida(escopo,chave) || typeof valor !== 'string') return;
      armazenamento(escopo).setItem(base(escopo,chave),valor);
    },
    encerrar() {
      try { window.sessionStorage.removeItem(base('sessao','impresilk:cena:v1')); } catch { /* Opcional */ }
    },
  };
}

export async function abrirPacote(resposta, progresso) {
  if (!resposta.ok || !resposta.body) throw Error(resposta.status === 403
    ? 'Esta conta não tem acesso à Fábrica 3D.' : 'Não foi possível abrir a fábrica. Tente novamente.');
  const total = Number(resposta.headers.get('Content-Length'));
  let recebido = 0;
  const leitura = resposta.body.pipeThrough(new TransformStream({
    transform(parte, saida) {
      recebido += parte.byteLength;
      if (recebido > 32000000) throw Error('Versão inválida.');
      progresso(total > 0 ? Math.min(100, Math.floor(100 * recebido / total)) : null);
      saida.enqueue(parte);
    },
  }));
  if (typeof DecompressionStream === 'function') {
    return new Response(leitura.pipeThrough(new DecompressionStream('gzip'))).text();
  }
  const {gunzipSync, strFromU8} = await import('fflate');
  return strFromU8(gunzipSync(new Uint8Array(await new Response(leitura).arrayBuffer())));
}
