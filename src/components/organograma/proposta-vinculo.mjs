import { motivoMultivinculo } from './multivinculos.mjs';

export function proposta(modo, destinoId = modo.pai) {
  if (!destinoId) return null;
  const { id: origemId, relacao: tipo, descricao } = modo;
  return {
    origemId,
    destinoId,
    tipo,
    ...(tipo !== 'principal' && descricao?.trim() ? { descricao: descricao.trim() } : {}),
  };
}

export function motivoEscolha(setores, modo, destinoId = modo.pai) {
  const novo = proposta(modo, destinoId);
  const { anterior } = modo;
  if (
    novo &&
    anterior &&
    novo.tipo === anterior.tipo &&
    novo.destinoId === anterior.destinoId &&
    novo.descricao === anterior.descricao
  )
    return 'Essa ligação já está configurada assim.';
  return motivoMultivinculo(setores, novo, anterior);
}

export function iniciarVinculo(setor) {
  return { tipo: 'destino', id: setor.id, relacao: setor.pai ? 'funcional' : 'principal' };
}

// O arraste propõe o primeiro tipo possível, nunca troca o superior por conta própria.
export function porArraste(setores, id, destinoId) {
  const modo = iniciarVinculo(setores.find((s) => s.id === id));
  const tipos =
    modo.relacao === 'principal' ? ['principal', 'funcional', 'lateral'] : ['funcional', 'lateral'];
  const relacao = tipos.find((tipo) => !motivoEscolha(setores, { ...modo, relacao: tipo }, destinoId));
  return { ...modo, relacao: relacao || modo.relacao };
}
