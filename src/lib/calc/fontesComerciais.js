// Mesmos limites de frescor-painel e relacionamento-comercial.
export function fontesComerciais(fontes, agora = Date.now()) {
  const obrigatorias = [['orcamentos', 'Orçamentos', 25], ['ordens', 'Pedidos', 25]];
  const chaves = fontes?.crm_clientes
    ? [...obrigatorias, ['crm_clientes', 'Clientes', 26 * 60]]
    : obrigatorias;
  return chaves.map(([chave, nome, limite]) => {
    const data = Date.parse(fontes?.[chave]?.atualizadoEm);
    const valida = Number.isFinite(data) && data <= agora + 60000;
    return {chave, nome, data: valida ? data : null, atrasada: valida && agora - data > limite * 60000};
  });
}
