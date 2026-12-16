// Foto e identidade ficam no arquivo aberto. As referências entre pessoas são
// índices na fotografia do RH, nunca posições na lista editável do organograma.
const textos = ['nome', 'cargo', 'area', 'empresa', 'subarea', 'setor', 'tecnicas', 'comportamentais'];
export function cadastroDoQuadro(cadastro, estado) {
  if (cadastro == null) return undefined;
  const exigir = (ok) => {
    if (!ok) throw Error('Confira as fichas e os gestores no cadastro do RH.');
  };
  const { pessoas, areas, data } = cadastro;
  exigir(Array.isArray(pessoas) && Array.isArray(areas) && typeof data === 'string');
  exigir(areas.every((a) => typeof a === 'string' && a.trim()) && new Set(areas).size === areas.length);
  const ids = new Set();
  for (const [i, p] of pessoas.entries()) {
    exigir(p && typeof p.id === 'string' && p.id && !ids.has(p.id) && p.uid === i);
    ids.add(p.id);
    exigir(
      textos.every((k) => p[k] == null || typeof p[k] === 'string') &&
        p.nome?.trim() &&
        p.cargo?.trim() &&
        areas.includes(p.area)
    );
    exigir(
      p.gestor === null ||
        (Number.isInteger(p.gestor) && p.gestor >= 0 && p.gestor < pessoas.length && p.gestor !== i)
    );
  }
  const ativos = new Set(estado.pessoas.filter((p) => p.ativo && p.rhId).map((p) => p.rhId));
  const ligadas = pessoas.filter((p) => ativos.has(p.id));
  const indice = new Map(ligadas.map((p, i) => [p.uid, i]));
  return {
    data,
    areas: [...areas],
    pessoas: ligadas.map((p, uid) => ({
      id: p.id,
      uid,
      gestor: indice.get(p.gestor) ?? null,
      ...Object.fromEntries(textos.map((k) => [k, p[k] ?? null])),
    })),
  };
}
export function origem(p) {
  if (!p.rhId || !p.origemRH || p.setorBase !== p.setorId) return 'Edição local';
  return ['Setor', 'Subárea'].includes(p.origemRH)
    ? p.origemRH + ' do RH'
    : 'Proposta por ' + p.origemRH.toLowerCase();
}
export const sugerida = (p) => p.setorBase === p.setorId && ['Cargo', 'Área'].includes(p.origemRH);

// A posição da ficha (uid) pode mudar em uma atualização. A visibilidade segue o ID estável.
export function situacaoNoOrganograma(pessoas, fora, filtro) {
  const inativas = new Set(fora.map((p) => p.id));
  const ativas = pessoas.filter((p) => !inativas.has(p.id));
  const retiradas = pessoas.filter((p) => inativas.has(p.id));
  const grupos = { ativas, inativas: retiradas, todas: pessoas };
  return {
    lista: grupos[filtro],
    inativas,
    contagens: { ativas: ativas.length, inativas: retiradas.length, todas: pessoas.length },
  };
}

// A busca e os filtros da tela não podem esconder um elo da cadeia de chefia.
export function gestoresDisponiveis(pessoas, pessoaId, inativas) {
  const porUid = new Map(pessoas.map((p) => [p.uid, p]));
  return pessoas.filter((p) => {
    if (inativas.has(p.id)) return false;
    const visitados = new Set([pessoaId]);
    let atual = p;
    while (atual) {
      if (visitados.has(atual.id)) return false;
      visitados.add(atual.id);
      atual = porUid.get(atual.gestor);
    }
    return true;
  });
}
