const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (centavos) =>
  Number.isSafeInteger(centavos) ? moeda.format(centavos / 100) : 'Sem valor';

// O custo já vem agregado no servidor. Somar os resultados só das pessoas
// vinculadas àquele cartão, mesmo que a tela esteja filtrada pela busca.
function somar(equipe, chave, indisponivel) {
  if (indisponivel) return 'Indisponível';
  const itens = equipe.map((p) => p?.[chave]).filter(Boolean);
  if (!itens.length) return '—';
  if (itens.some((v) => !Number.isSafeInteger(v.centavos))) return 'A conferir';
  return reais(itens.reduce((soma, v) => soma + v.centavos, 0));
}

export function indexarResultados(setores, dados) {
  const pessoas = new Map(),
    totais = new Map();
  if (!dados) return { pessoas, totais };
  for (const { id, vendas, entregas } of dados.pessoas) pessoas.set(id, { vendas, entregas });
  const custos = new Map(dados.setores.map((s) => [s.setorId, s]));
  for (const setor of setores) {
    const custo = custos.get(setor.id);
    if (!custo) continue;
    const equipe = setor.equipe.map((p) => pessoas.get(p.rhId));
    totais.set(setor.id, {
      ...custo,
      salarios: custo.informados ? reais(custo.centavos) : 'Sem valor',
      parcial: custo.informados < custo.total,
      vendas: somar(equipe, 'vendas', dados.vendasPendentes == null),
      entregas: somar(equipe, 'entregas', dados.entregasPendentes == null),
    });
  }
  return { pessoas, totais };
}

export function valorPessoa(valor, venda, indisponivel) {
  if (indisponivel) return 'Indisponível';
  if (!valor) return venda ? 'Sem vínculo' : 'Sem registro';
  return Number.isSafeInteger(valor.centavos) ? reais(valor.centavos) : 'A conferir';
}
