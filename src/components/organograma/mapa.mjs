import { validar, registrar } from './estrutura.mjs';
export const cartao = { w: 240, h: 156, dx: 264, dy: 200, pad: 24 };
const { w, h, dx, dy, pad } = cartao;
export function enquadrar(n) {
  return Math.max(0, Math.min(10000, Math.round(n / 8) * 8));
}
const invadiu = (a, b) => Math.abs(a.x - b.x) < w + 6 && Math.abs(a.y - b.y) < h + 6;
export function malha(setores, automatico = false) {
  const ativos = setores.filter((s) => s.ativo);
  const mapa = {};
  const filas = [];
  const porId = new Map(ativos.map((s) => [s.id, s]));
  for (const s of ativos) {
    let p = s,
      n = 0;
    while (p.pai && n < ativos.length) {
      p = porId.get(p.pai);
      if (!p) break;
      n++;
    }
    (filas[n] ??= []).push(s);
  }
  const cols = Math.max(1, ...filas.map((g) => Math.min(5, g?.length || 0)));
  let andar = 0;
  for (const grupo of filas) {
    if (!grupo) continue;
    for (let i = 0; i < grupo.length; i++) {
      const s = grupo[i];
      let x = pad + dx * ((i % cols) + (cols - Math.min(grupo.length, cols)) / 2),
        y = pad + dy * (andar + Math.floor(i / cols));
      if (grupo.length === 9 && cols === 5 && i >= 5) x += dx;
      mapa[s.id] = { x: enquadrar(x), y: enquadrar(y) };
    }
    andar += Math.ceil(grupo.length / cols);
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
