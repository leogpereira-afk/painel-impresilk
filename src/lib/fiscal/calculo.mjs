export const Fiscal = (() => {
  'use strict';
  // LC 123/2006, anexos I a V. Cada linha contém teto em reais, % nominal e dedução.
  const rates = {
    I:   [[180000,4,0],   [360000,7.3,5940],  [720000,9.5,13860], [1800000,10.7,22500],[3600000,14.3,87300], [4800000,19,378000]],
    II:  [[180000,4.5,0], [360000,7.8,5940],  [720000,10,13860],  [1800000,11.2,22500],[3600000,14.7,85500], [4800000,30,720000]],
    III: [[180000,6,0],   [360000,11.2,9360], [720000,13.5,17640],[1800000,16,35640],  [3600000,21,125640],  [4800000,33,648000]],
    IV:  [[180000,4.5,0], [360000,9,8100],    [720000,10.2,12420],[1800000,14,39780],  [3600000,22,183780],  [4800000,33,828000]],
    V:   [[180000,15.5,0],[360000,18,4500],   [720000,19.5,9900], [1800000,20.5,17100],[3600000,23,62100],   [4800000,30.5,540000]]
  };
  const annexes = Object.keys(rates);
  for (const table of Object.values(rates)) {
    table.forEach(Object.freeze);
    Object.freeze(table);
  }
  Object.freeze(rates);

  // LC 214/2025, anexos XVIII a XXII, com as alterações da LC 227/2026.
  // Simples com IBS e CBS no DAS. Nas faixas 1 a 5 mudam as partilhas, mas
  // se mantêm as alíquotas nominais e deduções. A 6ª faixa fica fora da prévia.
  const rates2027 = {
    I:   [...rates.I.slice(0, 5),   [4800000,18.9,378000]],
    II:  [...rates.II.slice(0, 5),  [4800000,29.9,720000]],
    III: [...rates.III.slice(0, 5), [4800000,32.9,648000]],
    IV:  [...rates.IV.slice(0, 5),  [4800000,32.9,828000]],
    V:   [...rates.V.slice(0, 5),   [4800000,30.4,540000]]
  };
  const validPeriod = period => typeof period === 'string' && /^202[67]-(0[1-9]|1[0-2])$/.test(period);

  // Empresa fora das regras de início de atividade. Res. CGSN 140, arts. 21 e 22.
  function windowKeys(period) {
    if (!validPeriod(period)) return [];
    const [year, month] = period.split('-').map(Number);
    const start = year * 12 + month - 1 - (year === 2027 ? 13 : 12);
    return Array.from({length: 12}, (_, i) => {
      const index = start + i;
      return Math.floor(index / 12) + '-' + String(index % 12 + 1).padStart(2, '0');
    });
  }

  const invalid = reason => ({ok: false, reason});
  const nonnegative = value => Number.isFinite(value) && value >= 0;
  const cents = n => Math.round((n + Math.max(1, n) * Number.EPSILON) * 100);
  const limit = 360000000; // R$ 3.600.000,00 em centavos

  // Mercado interno comum. A interface valida RBA, RBAA, vínculos, regime,
  // período de atividade, classificação das receitas e tratamentos especiais.
  function calc(input) {
    const {period, rbt, amounts} = input || {};
    if (!validPeriod(period)) return invalid('Escolha uma competência de 2026 ou 2027.');
    if (!nonnegative(rbt)) return invalid('Informe a RBT12 completa em reais, sem valores negativos.');
    if (cents(rbt) > limit) return invalid('A RBT12 supera R$ 3,6 milhões. Confira a apuração especial com a contabilidade.');
    if (!amounts || typeof amounts !== 'object' || Array.isArray(amounts) ||
        Object.keys(amounts).length !== annexes.length ||
        annexes.some(key => !Object.prototype.hasOwnProperty.call(amounts, key) || !nonnegative(amounts[key]))) {
      return invalid('Preencha os cinco anexos com valores não negativos. Informe zero nos anexos sem receita.');
    }
    const tables = period.startsWith('2027-') ? rates2027 : rates;
    // Se a RBT12 confirmada for zero, só para determinar a alíquota adota-se R$ 1.
    const reference = cents(rbt) || 100;
    const denominator = reference * 10000;
    const rows = [];
    let totalCents = 0;
    let taxCents = 0;
    for (const annex of annexes) {
      const baseCents = cents(amounts[annex]);
      if (baseCents === 0) continue;
      totalCents += baseCents;
      if (totalCents > limit) return invalid('A receita do mês supera R$ 3,6 milhões. Confira a apuração especial com a contabilidade.');
      const table = tables[annex];
      const index = table.findIndex(([cap]) => reference <= cap * 100);
      const [, nominal, pd] = table[index];
      const numerator = reference * Math.round(nominal * 100) - pd * 100 * 10000;
      // Mantém a fração exata até o arredondamento do imposto por anexo.
      const due = Number((BigInt(baseCents) * BigInt(numerator) + BigInt(denominator / 2)) / BigInt(denominator));
      taxCents += due;
      rows.push({
        annex, base: baseCents / 100, band: index + 1, nominal, pd,
        effective: numerator / (reference * 100), tax: due / 100
      });
    }
    return {ok: true, total: totalCents / 100, tax: taxCents / 100,
      avg: totalCents ? taxCents * 100 / totalCents : null, rows};
  }
  return {calc, windowKeys, rates};
})();
