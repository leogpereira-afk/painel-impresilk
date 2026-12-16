// Cada raiz inicia outra árvore. A ordem dos irmãos vem da estrutura salva,
// não das posições dos cartões nem dos nomes sugeridos pelo RH.
export function ramosSetores(setores) {
  const filhos = new Map(setores.map((s) => [s.id, []]));
  const raizes = [];
  for (const s of setores) (filhos.get(s.pai) ?? raizes).push(s);
  return raizes.map((raiz) => {
    const niveis = [];
    for (let fila = [raiz]; fila.length; fila = fila.flatMap((s) => filhos.get(s.id))) niveis.push(fila);
    return niveis;
  });
}

// As caixas já incluem os cartões mais altos da fileira. Usar apenas os
// corredores livres entre fileiras e as margens quando o ramo quebra de linha.
export function rotasArvore(caixas, largura) {
  const porId = new Map(caixas.map((c) => [c.id, c]));
  const filas = [...new Set(caixas.map((c) => c.topo))].sort((a, b) => a - b);
  const indice = new Map(filas.map((y, i) => [y, i]));
  const trilhos = filas.map(() => new Set());
  const margens = [[], []];
  const lados = new Map();
  const elos = [];
  for (const filho of caixas) {
    const pai = porId.get(filho.pai);
    if (!pai) continue;
    const de = indice.get(pai.topo);
    const ate = indice.get(filho.topo) - 1;
    if (de > ate) continue;
    trilhos[de].add(pai.id);
    trilhos[ate].add(pai.id);
    elos.push({ pai, filho, de, ate });
    if (de === ate) continue;
    const lado = pai.x > largura / 2 ? 1 : 0;
    if (!lados.has(pai.id)) {
      const tramo = { lado, inicio: de, fim: ate };
      margens[lado].push(tramo);
      lados.set(pai.id, tramo);
    } else lados.get(pai.id).fim = ate;
  }
  // Reutilizar o corredor lateral só quando os dois trajetos não se tocam.
  for (const grupos of margens) {
    const ocupacao = [];
    for (const tramo of grupos) {
      const vaga = ocupacao.findIndex((fim) => fim < tramo.inicio);
      tramo.faixa = vaga === -1 ? ocupacao.length : vaga;
      ocupacao[tramo.faixa] = tramo.fim;
    }
    for (const t of grupos) t.recuo = (12 * (t.faixa + 1)) / (ocupacao.length + 1);
  }
  const alturas = new Map(caixas.map((c) => [c.topo, c.base]));
  const trilho = (i, id) => {
    const baixo = alturas.get(filas[i]);
    const alto = filas[i + 1] - 10;
    const ids = [...trilhos[i]];
    return baixo + ((alto - baixo) * (ids.indexOf(id) + 1)) / (ids.length + 1);
  };
  return elos.map(({ pai, filho, de, ate }) => {
    const origem = trilho(de, pai.id);
    const destino = trilho(ate, pai.id);
    let d = 'M' + pai.x + ' ' + pai.base + ' V' + origem;
    if (de !== ate) {
      const { lado, recuo } = lados.get(pai.id);
      d += ' H' + (lado ? largura - recuo : recuo) + ' V' + destino;
    }
    d += ' H' + filho.x + ' V' + filho.topo;
    return { id: filho.id, pai: pai.id, d, x: filho.x, y: filho.topo };
  });
}
