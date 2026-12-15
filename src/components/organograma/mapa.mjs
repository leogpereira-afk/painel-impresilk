import { validar, registrar } from './estrutura.mjs';
export const cartao = { w: 240, h: 156, dx: 264, dy: 200, pad: 24 };
const { w, h, dx, dy, pad } = cartao;
export function enquadrar(n) {
  return Math.max(0, Math.min(10000, Math.round(n / 8) * 8));
}
const invadiu = (a, b) => Math.abs(a.x - b.x) < w + 6 && Math.abs(a.y - b.y) < h + 6;

// Cada chefia recebe uma faixa na mesma ordem em que aparece no mapa.
// A altura é sempre a mínima para os cartões do nível, inclusive com várias raízes.
function alinharNivel(mapa, nivel, andar, colunas) {
  const linhas = Math.ceil(nivel.length / colunas);
  const posicionar = (s, x, linha) => {
    mapa[s.id] = { x: enquadrar(x), y: enquadrar(pad + dy * (andar + linha)) };
  };
  const porChefia = new Map();
  for (const s of nivel) {
    const pai = mapa[s.pai];
    if (!porChefia.has(pai)) porChefia.set(pai, []);
    porChefia.get(pai).push(s);
  }
  const grupos = [...porChefia].sort(([a], [b]) => a.x - b.x || a.y - b.y);
  const minimo = (grupo) => Math.ceil(grupo.length / linhas);
  let reservadas = grupos.reduce((total, [, grupo]) => total + minimo(grupo), 0);
  if (reservadas > colunas) {
    // Se as faixas não couberem lado a lado, só as colunas de fronteira
    // podem ser compartilhadas. Preencha essas colunas de cima para baixo.
    let i = 0;
    for (const [, grupo] of grupos) {
      for (const s of grupo) {
        posicionar(s, pad + dx * Math.floor(i / linhas), i % linhas);
        i++;
      }
    }
    return linhas;
  }
  let inicio = pad;
  for (const [pai, grupo] of grupos) {
    reservadas -= minimo(grupo);
    const limite = pad + dx * (colunas - reservadas);
    const largura = Math.min(grupo.length, Math.floor((limite - inicio) / dx));
    const centro = pai?.x ?? pad + (dx * (colunas - 1)) / 2;
    const centralizar = (n, esquerda, direita) =>
      Math.max(esquerda, Math.min(centro - (dx * (n - 1)) / 2, direita - dx * n));
    const x = centralizar(largura, inicio, limite);
    inicio = x + dx * largura;
    for (let i = 0; i < grupo.length; i += largura) {
      const fila = grupo.slice(i, i + largura);
      const esquerda = centralizar(fila.length, x, inicio);
      fila.forEach((s, j) => posicionar(s, esquerda + dx * j, i / largura));
    }
  }
  return linhas;
}

export function malha(setores, automatico = false) {
  const ativos = setores.filter((s) => s.ativo);
  const mapa = {};
  if (automatico || ativos.some((s) => !s.posicao)) {
    const filhos = new Map(ativos.map((s) => [s.id, []]));
    const raizes = [];
    for (const s of ativos) (filhos.get(s.pai) ?? raizes).push(s);
    const niveis = [];
    let colunas = 1;
    for (let nivel = raizes; nivel.length; nivel = nivel.flatMap((s) => filhos.get(s.id))) {
      niveis.push(nivel);
      colunas = Math.min(5, Math.max(colunas, nivel.length));
    }
    let andar = 0;
    for (const nivel of niveis) andar += alinharNivel(mapa, nivel, andar, colunas);
  }
  const livres = {};
  // Busca primeiro nas cinco colunas visíveis. Para árvores profundas
  // continua à direita, sempre dentro dos limites de armazenamento.
  const linhas = Math.floor((10000 - pad) / dy) + 1;
  const colunas = Math.floor((10000 - pad) / dx) + 1;
  let i = 0;
  for (const s of automatico
    ? ativos
    : [...ativos].sort((a, b) => Number(!!b.posicao) - Number(!!a.posicao))) {
    let pt = (!automatico && s.posicao) || mapa[s.id];
    const usados = Object.values(livres);
    while (usados.some((a) => invadiu(pt, a))) {
      if (i >= linhas * colunas) throw Error('O mapa ficou sem espaço para novos cartões.');
      const primeira = i < linhas * 5;
      const col = primeira ? i % 5 : Math.floor(i / linhas),
        lin = primeira ? Math.floor(i / 5) : i % linhas;
      pt = { x: pad + dx * col, y: pad + dy * lin };
      i++;
    }
    livres[s.id] = { x: pt.x, y: pt.y };
  }
  return livres;
}
export function reconciliar(setores, rascunho) {
  return malha(setores.map((s) => ({ ...s, posicao: rascunho[s.id] ?? s.posicao })));
}
export function mover(mapa, id, x, y) {
  if (!Object.hasOwn(mapa, id) || ![x, y].every(Number.isFinite)) return mapa;
  const pt = { x: enquadrar(x), y: enquadrar(y) };
  if (pt.x === mapa[id].x && pt.y === mapa[id].y) return mapa;
  const vizinhos = Object.entries(mapa).filter(([k, p]) => k !== id && invadiu(pt, p));
  if (!vizinhos.length) return { ...mapa, [id]: pt };
  const perto = vizinhos.sort(
    (a, b) => Math.hypot(pt.x - a[1].x, pt.y - a[1].y) - Math.hypot(pt.x - b[1].x, pt.y - b[1].y)
  )[0];
  if (Math.abs(pt.x - perto[1].x) > w * 0.65 || Math.abs(pt.y - perto[1].y) > h * 0.65) return mapa;
  return { ...mapa, [id]: perto[1], [perto[0]]: mapa[id] };
}
export function dimensoes(mapa) {
  const pts = Object.values(mapa);
  return {
    width: Math.max(0, ...pts.map((p) => p.x)) + w + pad,
    height: Math.max(0, ...pts.map((p) => p.y)) + h + pad,
  };
}
export function aplicarMapa(estado, mapa, em) {
  const e = structuredClone(estado);
  for (const s of e.setores) if (s.ativo) s.posicao = mapa ? mapa[s.id] : null;
  e.historico.unshift({
    em,
    acao: mapa ? 'Posições do mapa de setores atualizadas' : 'Posições automáticas restauradas',
  });
  return validar(e);
}
export function realocar(estado, id, setorId, antes, em) {
  const p = estado.pessoas.find((p) => p.id === id && p.ativo);
  if (!p || !estado.setores.some((s) => s.id === setorId && s.ativo))
    throw Error('Confira a pessoa e o setor de destino.');
  if (id === antes) return estado;
  const transferir = p.setorId !== setorId;
  const e = transferir
    ? registrar(estado, 'pessoas', { ...p, setorId, vinculo: '' }, em)
    : structuredClone(estado);
  const [alvo] = e.pessoas.splice(
    e.pessoas.findIndex((x) => x.id === id),
    1
  );
  const pos = e.pessoas.findIndex((x) => x.id === antes && x.ativo && x.setorId === setorId);
  e.pessoas.splice(pos === -1 ? e.pessoas.length : pos, 0, alvo);
  if (!transferir) e.historico.unshift({ em, acao: 'Ordem da equipe atualizada · ' + p.nome });
  return validar(e);
}
