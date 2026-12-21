// Listas de origens diferentes só podem ser combinadas na mesma carteira.
export function mesmoEscopoCobranca(a,b) {
  if (!a || !b || a.tipo !== b.tipo) return false;
  if (a.tipo === 'geral') return true;
  return a.tipo === 'individual' && typeof a.vendedor === 'string' &&
    !!a.vendedor.trim() && a.vendedor === b.vendedor;
}
