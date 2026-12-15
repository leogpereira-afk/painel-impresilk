import { cartao } from './mapa.mjs';

const { w, h, dx, dy } = cartao;
// A malha reserva ao menos seis pixels entre cartões. A metade deixa
// passagem até no encaixe mais estreito permitido pelo editor.
const margem = 3;

function desenhar(pontos) {
  const linha = [];
  for (const p of pontos) {
    const b = linha.at(-1),
      a = linha.at(-2);
    if (b && b[0] === p[0] && b[1] === p[1]) continue;
    if (a && ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) linha.pop();
    linha.push(p);
  }
  const xy = (p) => p.join(' ');
  let d = 'M' + xy(linha[0]);
  for (let i = 1; i < linha.length - 1; i++) {
    const a = linha[i - 1],
      b = linha[i],
      c = linha[i + 1];
    const dist = (p) => Math.abs(p[0] - b[0]) + Math.abs(p[1] - b[1]);
    const raio = Math.min(8, dist(a) / 2, dist(c) / 2);
    const perto = (p) => b.map((v, j) => v + Math.sign(p[j] - v) * raio);
    d += ' L' + xy(perto(a)) + ' Q' + xy(b) + ' ' + xy(perto(c));
  }
  return d + ' L' + xy(linha.at(-1));
}

// Só para trajetos obstruídos. O grafo usa centros e bordas das caixas
// com folga, independentemente dos pixels de largura ou altura do mapa.
function criarDesvio(caixas) {
  const eixo = (campo, medida) =>
    [
      ...new Set(
        caixas.flatMap((p) => [p[campo] - margem, p[campo] + medida / 2, p[campo] + medida + margem])
      ),
    ].sort((a, b) => a - b);
  const xs = eixo('x', w),
    ys = eixo('y', h);
  const col = xs.length,
    total = col * ys.length;
  const pos = ([x, y]) => ys.indexOf(y) * col + xs.indexOf(x);
  const bloqueio = new Uint8Array(total);
  for (const { x, y } of caixas) {
    const ini = xs.indexOf(x - margem) + 1,
      fim = xs.indexOf(x + w + margem);
    const baixo = ys.indexOf(y + h + margem);
    for (let i = ys.indexOf(y - margem) + 1; i < baixo; i++) bloqueio.fill(1, i * col + ini, i * col + fim);
  }
  const anterior = new Int32Array(total),
    fila = new Int32Array(total * 2);
  return (partida, chegada) => {
    const inicio = pos(partida),
      destino = pos(chegada);
    anterior.fill(-1);
    anterior[inicio] = inicio;
    // Prioriza os vizinhos na direção do destino. Recuos só são
    // explorados quando um corredor está bloqueado.
    let frente = total,
      fim = total;
    fila[fim++] = inicio;
    const visitar = (p, vizinho, avanca) => {
      if (!bloqueio[vizinho] && anterior[vizinho] === -1) {
        anterior[vizinho] = p;
        if (avanca) fila[--frente] = vizinho;
        else fila[fim++] = vizinho;
      }
    };
    const xFim = destino % col,
      yFim = Math.floor(destino / col);
    while (frente < fim && anterior[destino] === -1) {
      const p = fila[frente++],
        j = p % col,
        i = Math.floor(p / col);
      if (j && xs[j - 1] >= 0) visitar(p, p - 1, j > xFim);
      if (j < col - 1) visitar(p, p + 1, j < xFim);
      if (i && ys[i - 1] >= 0) visitar(p, p - col, i > yFim);
      if (p + col < total) visitar(p, p + col, i < yFim);
    }
    if (anterior[destino] === -1) return [];
    const caminho = [];
    for (let p = destino; p !== inicio; p = anterior[p]) caminho.push([xs[p % col], ys[Math.floor(p / col)]]);
    return [partida, ...caminho.reverse()];
  };
}

export function conexoes(setores, plano) {
  const ativos = setores.filter((s) => s.ativo !== false && Object.hasOwn(plano, s.id));
  const caixas = ativos.map((s) => plano[s.id]);
  const ids = new Set(ativos.map((s) => s.id));
  const tracados = {};
  let desvio;
  for (const s of ativos) {
    if (!ids.has(s.pai) || s.pai === s.id) continue;
    const pai = plano[s.pai],
      filho = plano[s.id];
    const vertical = Math.abs(pai.y - filho.y) >= h + 2 * margem;
    const eixo = vertical ? 'y' : 'x',
      outro = vertical ? 'x' : 'y';
    const lado = vertical ? h : w,
      largura = vertical ? w : h;
    const sinal = Math.sign(filho[eixo] - pai[eixo]);
    const ponto = (u, v) => (vertical ? [u, v] : [v, u]);
    const a = pai[outro] + largura / 2,
      b = filho[outro] + largura / 2;
    const p = pai[eixo] + (sinal > 0 ? lado : 0),
      q = filho[eixo] + (sinal > 0 ? 0 : lado);
    // A altura do barramento depende da fileira dos filhos. O mesmo
    // tronco pode prosseguir entre os cartões até a próxima fileira.
    const recuo = Math.min(Math.abs(q - p), (vertical ? dy : dx) - lado) / 2;
    const meio = q - sinal * recuo;
    const inicio = ponto(a, p),
      fim = ponto(b, q);
    const livre = (caminho) =>
      caminho.every(([x, y], i) => {
        if (!i) return true;
        const [u, v] = caminho[i - 1];
        const x0 = Math.min(x, u),
          x1 = Math.max(x, u),
          y0 = Math.min(y, v),
          y1 = Math.max(y, v);
        return !caixas.some(
          (r) =>
            r !== pai &&
            r !== filho &&
            x0 < r.x + w + margem &&
            x1 > r.x - margem &&
            y0 < r.y + h + margem &&
            y1 > r.y - margem
        );
      });
    let caminho = [inicio, ponto(a, meio), ponto(b, meio), fim];
    if (!livre(caminho)) {
      // Tenta primeiro os corredores laterais mais próximos da chefia.
      const passo = (vertical ? dx - w : dy - h) / 2;
      const saida = p + sinal * recuo;
      const via = (x) => [inicio, ponto(a, saida), ponto(x, saida), ponto(x, meio), ponto(b, meio), fim];
      const vias = [a - largura / 2 - passo, a + largura / 2 + passo, b];
      const rota = vias
        .filter((x) => x >= 0)
        .map(via)
        .find(livre);
      if (rota) caminho = rota;
      else {
        desvio ??= criarDesvio(caixas);
        const trecho = desvio(ponto(a, p + sinal * margem), ponto(b, q - sinal * margem));
        if (!trecho.length) continue;
        caminho = [inicio, ...trecho, fim];
      }
    }
    tracados[s.id] = desenhar(caminho);
  }
  return tracados;
}
