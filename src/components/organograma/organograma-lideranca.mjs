export { idsLideres } from '../../../supabase/functions/painel-organograma/modelo.mjs';

export function camposLideranca(ids) {
  const [dono = '', ...coLideres] = ids;
  return { dono, coLideres };
}
