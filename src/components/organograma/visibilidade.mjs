import { camposLideranca, idsLideres } from './organograma-lideranca.mjs';

// Só uma marca por conta e ficha. Nunca salvar nome, usuário, identificador do RH ou foto.
export async function chavesLocais(usuario, pessoas) {
  if (!usuario || !globalThis.crypto?.subtle) return new Map();
  const codificar = new TextEncoder();
  const chaves = await Promise.all(
    pessoas.map(async ({ id }) => {
      const bytes = codificar.encode(JSON.stringify(['organograma', usuario, id]));
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const chave = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
      return [id, 'impresilk:ov:fora:' + chave];
    })
  );
  return new Map(chaves);
}

// O recorte afeta todas as projeções do quadro, inclusive mapa, impressão e cópia.
// O cadastro oficial permanece intacto para consulta e para recolocar a pessoa.
export function recortar(estado, fora) {
  if (!fora.size) return estado;
  const visivel = (id) => !fora.has(id);
  return {
    ...estado,
    pessoas: estado.pessoas.filter((p) => visivel(p.id)),
    setores: estado.setores.map((s) => ({
      ...s,
      ...camposLideranca(idsLideres(s).filter(visivel)),
      gerentes: s.gerentes?.filter(visivel),
      equipes: s.equipes?.map((g) => ({ ...g, membros: g.membros.filter(visivel) })),
    })),
    cobertura: estado.cobertura.filter((c) => visivel(c.titularId) && visivel(c.substitutoId)),
  };
}

// Uma edição posterior do quadro visível não deve apagar os vínculos que ficaram de fora.
export function preservarFora(anterior, novo, fora, edicaoEquipes) {
  if (!fora.size) return novo;
  function intercalar(origem, alterados, id = (v) => v) {
    const lista = [...alterados];
    origem.forEach((valor, pos) => {
      if (fora.has(id(valor))) lista.splice(pos, 0, valor);
    });
    return lista;
  }
  const pessoas = intercalar(anterior.pessoas, novo.pessoas, (p) => p.id);
  const setores = novo.setores.map((s) => {
    const antes = anterior.setores.find((a) => a.id === s.id);
    if (!antes) return s;
    if (!s.ativo && pessoas.some((p) => p.setorId === s.id && fora.has(p.id)))
      throw Error('Para encerrar o setor, recoloque e transfira quem está fora do organograma.');
    const unioes = s.id === edicaoEquipes?.setorId ? edicaoEquipes.unioes : [];
    const reunidos = new Map();
    for (const origem of antes.equipes || []) {
      const destino = unioes.reduce((id, op) => (op.id === id ? op.destino : id), origem.id);
      if (destino === origem.id) continue;
      const membros = origem.membros.filter((id) => fora.has(id));
      reunidos.set(destino, [...(reunidos.get(destino) || []), ...membros]);
    }
    return {
      ...s,
      ...camposLideranca(intercalar(idsLideres(antes), idsLideres(s))),
      gerentes: intercalar(antes.gerentes || [], s.gerentes || []),
      equipes: s.equipes?.map((g) => {
        const grupo = antes.equipes?.find((v) => v.id === g.id);
        const membros = intercalar(grupo?.membros || [], g.membros);
        return { ...g, membros: [...membros, ...(reunidos.get(g.id) || [])] };
      }),
    };
  });
  const origens = new Map(anterior.pessoas.map((p) => [p.id, p.setorId]));
  const movidos = new Set(pessoas.filter((p) => origens.get(p.id) !== p.setorId).map((p) => p.id));
  const cobertura = [
    ...novo.cobertura,
    ...anterior.cobertura.filter(
      ({ titularId, substitutoId }) =>
        (fora.has(titularId) || fora.has(substitutoId)) &&
        !movidos.has(titularId) &&
        !movidos.has(substitutoId)
    ),
  ];
  return { ...novo, pessoas, setores, cobertura };
}
