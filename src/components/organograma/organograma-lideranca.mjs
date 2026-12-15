// O primeiro identificador mantém a compatibilidade com as estruturas antigas.
// A ordem serve apenas para apresentação. As lideranças têm o mesmo destaque.
export function idsLideres(setor) {
  return setor.dono ? [setor.dono, ...(setor.coLideres || [])] : [];
}

export function camposLideranca(ids) {
  const [dono = '', ...coLideres] = ids;
  return { dono, coLideres };
}
