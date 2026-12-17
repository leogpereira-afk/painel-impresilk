import { aplicarMapa } from './mapa.mjs';
import { motivoMultivinculo } from './multivinculos.mjs';

export function caminhoSetor(setores, id) {
  const porId = new Map(setores.map((s) => [s.id, s]));
  const vistos = new Set();
  const caminho = [];
  for (let atual = id; atual; ) {
    const setor = porId.get(atual);
    if (!setor?.ativo || vistos.has(atual)) return [];
    vistos.add(atual);
    caminho.push(setor);
    atual = setor.pai;
  }
  return caminho.reverse();
}

export function motivoVinculo(setores, idFilho, idPai) {
  const filho = setores.find((s) => s.id === idFilho);
  if (!filho?.ativo) return 'Escolha um setor ativo para conectar.';
  if (idPai === '') return filho.pai ? '' : 'Este setor já está no topo.';
  if (idPai === idFilho) return 'Um setor não pode responder a si mesmo.';
  if (!setores.some((s) => s.id === idPai && s.ativo)) return 'Escolha um superior ativo.';
  const caminho = caminhoSetor(setores, idPai);
  if (!caminho.length) return 'A hierarquia deste setor tem um ciclo ou um superior inativo.';
  if (caminho.some((s) => s.id === idFilho))
    return 'Um setor subordinado não pode ser o superior deste setor.';
  if (filho.pai === idPai) return 'Este setor já é o superior atual.';
  const relacao = (destinoId) => ({ origemId: idFilho, destinoId, tipo: 'principal' });
  return motivoMultivinculo(setores, relacao(idPai), filho.pai ? relacao(filho.pai) : null);
}

export function salvarMapa(estado, mapa, pais, em) {
  if (mapa !== null && estado.setores.some((s) => s.ativo && !mapa?.[s.id]))
    throw Error('Confira a posição de todos os setores antes de salvar o mapa.');
  const porId = new Map(estado.setores.map((s) => [s.id, s]));
  const nome = (id) => (id ? porId.get(id).nome : 'Topo do organograma');
  const mudancas = [];
  for (const [id, pai] of Object.entries(pais)) {
    const setor = porId.get(id);
    if (!setor || typeof pai !== 'string') throw Error('Confira os setores da ligação.');
    if ((setor.pai || '') === pai) continue;
    if (!setor.ativo || (pai && !porId.get(pai)?.ativo)) throw Error('Escolha apenas setores ativos.');
    porId.set(id, { ...setor, pai });
    mudancas.push({ em, acao: 'Superior de ' + setor.nome + ' · ' + nome(setor.pai) + ' → ' + nome(pai) });
  }
  // aplicarMapa valida a árvore inteira após todas as trocas. Uma etapa intermediária
  // poderia formar um ciclo se outra ligação do mesmo lote ainda não tivesse sido removida.
  const novo = aplicarMapa({ ...estado, setores: [...porId.values()] }, structuredClone(mapa), em);
  novo.historico.unshift(...mudancas);
  return novo;
}
