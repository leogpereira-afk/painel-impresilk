// A lista de referências pertence ao pacote autenticado, nunca à rota ou à mensagem do quadro.
const codigo = /^[A-Z]{3}-\d{3}$/;
const identificador = /^[A-Za-z0-9_-]{1,95}$/;
export function referenciasDaFabrica(html) {
  const itens = new Map();
  const corpo = /<meta name="referencias-fabrica" content="([a-zA-Z0-9+/=]{1,18000})">/.exec(html)?.[1];
  if (!corpo) return itens;
  try {
    const refs = JSON.parse(atob(corpo));
    if (!Array.isArray(refs) || refs.length > 100) return itens;
    for (const r of refs) {
      if (!r || ![r.cod, r.id, r.ref].every(k => typeof k === 'string') ||
        !codigo.test(r.cod) || !identificador.test(r.id) || !identificador.test(r.ref) ||
        (r.foto != null && (typeof r.foto !== 'string' || !identificador.test(r.foto))) ||
        !['maquina','veiculo'].includes(r.tipo) || itens.has(r.cod)) return new Map();
      itens.set(r.cod,Object.freeze({id:r.id, cod:r.cod, ref:r.ref, tipo:r.tipo, foto:r.foto}));
    }
  } catch { return new Map(); }
  return itens;
}

export function referenciaPermitida(itens, msg) {
  const bem = itens.get(msg?.cod);
  return bem && bem.id === msg.bem ? bem : null;
}

export function selecionarFoto(bem,fotos,api) {
  if (!bem?.foto || !Array.isArray(fotos)) return '';
  const foto = fotos.find(f => f?.id === bem.foto);
  if (!foto || typeof foto.url !== 'string') return '';
  try {
    const destino = new URL(foto.url);
    const base = new URL(api);
    const pasta = '/storage/v1/object/sign/painel-arquivos/patrimonio/' + encodeURIComponent(bem.id) + '/';
    if (destino.origin !== base.origin || destino.protocol !== 'https:' ||
        destino.username || destino.password || !destino.pathname.startsWith(pasta) ||
        !destino.searchParams.has('token')) return '';
    return destino.href;
  } catch { return ''; }
}
