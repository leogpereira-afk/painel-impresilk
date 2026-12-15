import { idsLideres } from './organograma-lideranca.mjs';

// A função no organograma não altera o cargo registrado no RH.
export function funcaoChefia(s, pessoa) {
  const id = typeof pessoa === 'string' ? pessoa : pessoa?.id;
  if (!idsLideres(s).includes(id)) return '';
  const p = typeof pessoa === 'string' ? s.equipe?.find((v) => v.id === id) : pessoa;
  if (s.gerentes?.includes(id)) return 'Gerente';
  if (s.id === 'diretoria' && p?.cargo?.trim().toUpperCase() === 'CEO') return 'CEO';
  return 'Líder';
}

const ordem = { CEO: 0, Gerente: 1, Líder: 2 };
export function chefias(s) {
  const pessoas = new Map(s.equipe.map((p) => [p.id, p]));
  return idsLideres(s)
    .map((id) => pessoas.get(id))
    .filter(Boolean)
    .sort((a, b) => ordem[funcaoChefia(s, a)] - ordem[funcaoChefia(s, b)]);
}
export function equipePorChefia(s) {
  const gestores = chefias(s);
  const ids = new Set(gestores.map((p) => p.id));
  return [...gestores, ...s.equipe.filter((p) => !ids.has(p.id))];
}
export function tituloChefias(s) {
  const cargos = new Set(chefias(s).map((p) => funcaoChefia(s, p)));
  if (!cargos.size) return 'Sem liderança';
  if (cargos.has('CEO') && cargos.size === 1) return 'CEO';
  if (cargos.has('Gerente')) return cargos.size === 1 ? 'Gerência' : 'Gerência e liderança';
  return 'Liderança';
}
export const listaChefia = (s) =>
  chefias(s)
    .map((p) => funcaoChefia(s, p) + ' · ' + p.nome)
    .join(' / ');
