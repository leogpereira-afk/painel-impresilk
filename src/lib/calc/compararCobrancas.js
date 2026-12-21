const SECOES = [
  ["vencidos", "Vencidos"],
  ["os", "O.S. não faturadas"],
  ["hojeTitulos", "Vencendo hoje"],
  ["proximos", "Próximos 7 dias"],
];

// O número da O.S. e o ID do título pertencem a cadastros diferentes.
// Uma única ordem pode gerar vários títulos, inclusive em faixas diferentes.
function indexar(corte) {
  const secoes = new Map();
  const local = new Map();
  for (const [chave, nome] of SECOES) {
    const secao = corte[chave];
    if (!Array.isArray(secao?.grupos)) return null;
    const linhas = new Map();
    let total = 0;
    for (const grupo of secao.grupos) {
      if (!Array.isArray(grupo?.linhas)) return null;
      for (const linha of grupo.linhas) {
        const numero = chave === "os" ? linha?.numero : linha?.id;
        const id = String(numero ?? "").trim();
        if (!id || !Number.isSafeInteger(linha.centavos)) return null;
        const registro = (chave === "os" ? "os:" : "titulo:") + id;
        if (local.has(registro)) return null;
        local.set(registro, nome);
        linhas.set(registro, linha);
        total += linha.centavos;
      }
    }
    // Uma lista parcial não pode fazer os registros omitidos parecerem saídas.
    if (total !== secao.centavos || linhas.size !== secao.quantidade) return null;
    secoes.set(chave, linhas);
  }
  return { secoes, local };
}

/** Saída é apenas ausência na seção atual. Só o histórico de baixas comprova pagamento. */
export function compararCobrancas(anterior, atual) {
  if (!anterior || !atual || anterior.vendedor !== atual.vendedor ||
      anterior.fonte !== atual.fonte) return [];
  const a = indexar(anterior);
  const b = indexar(atual);
  if (!a || !b) return [];

  return SECOES.map(([chave, nome]) => {
    const antigas = a.secoes.get(chave);
    const novas = b.secoes.get(chave);
    const entraram = [], sairam = [], alterados = [];
    for (const [id, depois] of novas) {
      const antes = antigas.get(id);
      if (!antes) {
        entraram.push({ ...depois, outroGrupo: a.local.get(id) ?? "" });
      } else if (antes.centavos !== depois.centavos || antes.data !== depois.data) {
        // Um dia a mais de atraso, por si só, não muda o valor nem o vencimento.
        alterados.push({ antes, depois });
      }
    }
    for (const [id, antes] of antigas) {
      if (!novas.has(id)) sairam.push({ ...antes, outroGrupo: b.local.get(id) ?? "" });
    }
    return { chave, nome, antes: anterior[chave].centavos, depois: atual[chave].centavos,
      entraram, sairam, alterados };
  });
}
