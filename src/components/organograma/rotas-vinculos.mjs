// Organograma, mapa livre e exportação usam as mesmas coordenadas de cartões.
// Os canais ficam entre as caixas reais, inclusive quando a equipe expande.
function portas(c, fracao, margem) {
  const x = c.x + c.w * fracao,
    y = c.y + c.h * fracao;
  return [
    { x: c.x - margem, y, borda: [c.x, y], eixo: 0 },
    { x: c.x + c.w + margem, y, borda: [c.x + c.w, y], eixo: 0 },
    { x, y: c.y - margem, borda: [x, c.y], eixo: 1 },
    { x, y: c.y + c.h + margem, borda: [x, c.y + c.h], eixo: 1 },
  ];
}

function caminho(pontos) {
  const limpos = [];
  for (const pt of pontos) {
    const b = limpos.at(-1),
      a = limpos.at(-2);
    if (b && pt[0] === b[0] && pt[1] === b[1]) continue;
    if (a && [0, 1].some((i) => a[i] === b[i] && b[i] === pt[i])) limpos.pop();
    limpos.push(pt);
  }
  return 'M' + limpos.map((p) => p.join(' ')).join(' L');
}

function corredores(caixas, fracao, margem) {
  const pontos = caixas.flatMap((c) => portas(c, fracao, margem));
  const eixo = (k) => [...new Set(pontos.map((p) => p[k]))].sort((a, b) => a - b);
  const xs = eixo('x'),
    ys = eixo('y');
  const col = xs.length,
    total = col * ys.length;
  const indice = (p) => ys.indexOf(p.y) * col + xs.indexOf(p.x);
  const pos = (p) => [xs[p % col], ys[Math.floor(p / col)]];
  const bloqueado = new Uint8Array(total),
    usado = new Uint8Array(total);
  for (const c of caixas) {
    const inicio = xs.indexOf(c.x - margem) + 1,
      fim = xs.indexOf(c.x + c.w + margem);
    const baixo = ys.indexOf(c.y + c.h + margem);
    for (let i = ys.indexOf(c.y - margem) + 1; i < baixo; i++)
      bloqueado.fill(1, i * col + inicio, i * col + fim);
  }
  function livres(c) {
    return portas(c, fracao, margem).filter((p) => p.x >= 0 && p.y >= 0 && !bloqueado[indice(p)]);
  }
  // Busca pelo menor percurso com penalização para cada cotovelo e para
  // trechos já ocupados. Pode mudar a face do cartão se houver obstáculo.
  return function rotear(origem, destino, lateral) {
    const fins = livres(destino);
    if (!fins.length) return '';
    const alvos = new Map(fins.map((p) => [indice(p), p]));
    const custos = new Float64Array(total).fill(Infinity),
      pais = new Int32Array(total).fill(-1);
    const direcoes = new Uint8Array(total);
    const fila = [],
      saidas = new Map();
    const dist = (id) => {
      const [x, y] = pos(id);
      return Math.min(...fins.map((p) => Math.abs(x - p.x) + Math.abs(y - p.y)));
    };
    const colocar = (id, eixo, custo, pai) => {
      if (bloqueado[id] || custos[id] <= custo) return;
      custos[id] = custo;
      direcoes[id] = eixo;
      pais[id] = pai;
      const prioridade = custo + dist(id);
      let ini = 0,
        fim = fila.length;
      while (ini < fim) {
        const meio = (ini + fim) >> 1;
        if (fila[meio].prioridade > prioridade) ini = meio + 1;
        else fim = meio;
      }
      fila.splice(ini, 0, { id, prioridade, custo });
    };
    const pena = (p) => (p.eixo === Number(!lateral) ? 0 : 18);
    for (const porta of livres(origem)) {
      const id = indice(porta);
      saidas.set(id, porta);
      colocar(id, porta.eixo, pena(porta) + usado[id] * 48, -1);
    }
    let final = -1,
      custoFinal = Infinity;
    while (fila.length) {
      const { id, prioridade, custo } = fila.pop();
      if (prioridade >= custoFinal) break;
      if (custos[id] < custo) continue;
      const alvo = alvos.get(id);
      if (alvo && custo + pena(alvo) < custoFinal) {
        final = id;
        custoFinal = custo + pena(alvo);
      }
      const i = Math.floor(id / col),
        j = id % col;
      function tentar(v, eixo, tamanho) {
        const curva = direcoes[id] === eixo ? 0 : 24;
        colocar(v, eixo, custo + tamanho + curva + usado[v] * 12, id);
      }
      if (j && xs[j - 1] >= 0) tentar(id - 1, 0, xs[j] - xs[j - 1]);
      if (j + 1 < col) tentar(id + 1, 0, xs[j + 1] - xs[j]);
      if (i && ys[i - 1] >= 0) tentar(id - col, 1, ys[i] - ys[i - 1]);
      if (id + col < total) tentar(id + col, 1, ys[i + 1] - ys[i]);
    }
    if (final < 0) return '';
    const lista = [alvos.get(final).borda];
    let p = final;
    for (; p !== -1; p = pais[p]) {
      lista.push(pos(p));
      usado[p]++;
      if (pais[p] === -1) lista.push(saidas.get(p).borda);
    }
    return caminho(lista.reverse());
  };
}

export function rotasVinculos(caixas, vinculos) {
  const itens = caixas.filter((c) => c.w > 0 && c.h > 0);
  const porId = new Map(itens.map((c) => [c.id, c]));
  const canais = new Map();
  const rotas = [];
  for (const vinculo of vinculos) {
    const { origemId, destinoId, tipo } = vinculo;
    const de = porId.get(origemId),
      para = porId.get(destinoId);
    if (!de || !para || de === para) continue;
    const fracao = { principal: 0.5, lateral: 0.66, funcional: 0.34 }[tipo];
    let d = '';
    // Afastar a seta da curva e do cartão. Posições antigas podem deixar só 6px.
    for (const margem of [9, 3]) {
      const chave = tipo + margem;
      if (!canais.has(chave)) canais.set(chave, corredores(itens, fracao, margem));
      d = canais.get(chave)(de, para, tipo === 'lateral');
      if (d) break;
    }
    if (d) rotas.push({ ...vinculo, d });
  }
  return rotas;
}
