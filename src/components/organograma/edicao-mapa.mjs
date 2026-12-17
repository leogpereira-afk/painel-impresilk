import { validar } from './estrutura.mjs';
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

// A referência para desfazer é o desenho anterior, mesmo que o servidor
// tenha confirmado uma ou mais mudanças desde o último gesto.
export function fotoMapa(setores) {
  return setores
    .filter((s) => s.ativo)
    .map(({ id, pai, posicao, vinculos }) => ({
      id,
      pai,
      vinculos: structuredClone(vinculos || []),
      posicao: posicao ? { x: posicao.x, y: posicao.y } : null,
    }));
}

export function historicoDoMapa(historico, setores) {
  const atual = fotoMapa(setores);
  const salvo = historico.passos[historico.indice];
  // Se uma outra aba ou a ficha do setor mudou o desenho, não permitir
  // restaurar um vínculo antigo a partir de uma pilha desatualizada.
  return JSON.stringify(atual) === JSON.stringify(salvo)
    ? historico
    : { passos: [atual], indice: 0, minimo: 0 };
}

export function restaurarPasso(estado, foto, direcao, em) {
  const porId = new Map(foto.map((v) => [v.id, v]));
  const setores = estado.setores.map((s) => (s.ativo ? { ...s, ...porId.get(s.id) } : s));
  const acao = direcao < 0 ? 'Movimento ou ligação desfeita' : 'Movimento ou ligação refeita';
  return validar({ ...estado, setores, historico: [{ em, acao }, ...estado.historico] });
}
