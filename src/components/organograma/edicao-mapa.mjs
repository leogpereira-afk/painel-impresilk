// O histórico contém só posições e vínculos. Os dados de pessoas sempre vêm do quadro.
export const inicioMapa = { passos: [], indice: -1, minimo: -1 };

export function avancarMapa(historico, quadro) {
  const passos = [...historico.passos.slice(0, historico.indice + 1), quadro];
  const minimo = passos.length > 40 ? 0 : historico.minimo;
  if (passos.length > 40) passos.shift();
  return { passos, minimo, indice: passos.length - 1 };
}

export function voltarMapa(historico, direcao) {
  const indice = historico.indice + direcao;
  return indice < historico.minimo || indice >= historico.passos.length
    ? historico
    : { ...historico, indice };
}

export function projetarPais(setores, pais) {
  return setores.map((s) => (Object.hasOwn(pais, s.id) ? { ...s, pai: pais[s.id] } : s));
}

export function pendenciasMapa(setores, base, mapa, pais, automatico) {
  const posicoes = [];
  const vinculos = [];
  const nomes = new Map(setores.map((s) => [s.id, s.nome]));
  for (const s of setores) {
    if (!base[s.id]) continue;
    const { x, y } = mapa[s.id];
    if (base[s.id].x !== x || base[s.id].y !== y || (automatico && s.posicao)) posicoes.push(s.nome);
    if (Object.hasOwn(pais, s.id) && pais[s.id] !== (s.pai || '')) {
      const antes = nomes.get(s.pai) || 'Sem superior';
      const depois = nomes.get(pais[s.id]) || 'Sem superior';
      vinculos.push({ nome: s.nome, antes, depois });
    }
  }
  return { posicoes, vinculos, total: posicoes.length + vinculos.length };
}
