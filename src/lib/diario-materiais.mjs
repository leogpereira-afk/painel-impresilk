const pastasPrincipais = ['Devolutivas individuais', 'Questionários', 'Materiais da direção', 'Kit completo'];
const pastaLegada = 'Materiais dos encontros';

export function caminhoMaterial(material) {
  const partes = String(material.titulo || material.arquivo || '').split(' / ').map(p => p.trim());
  const organizado = partes.length > 1 && pastasPrincipais.includes(partes[0]) && partes.every(Boolean);
  return organizado
    ? {pastas:partes.slice(0,-1),nome:partes.at(-1)}
    : {pastas:[pastaLegada],nome:material.titulo || material.arquivo};
}

export function listarPastaMateriais(materiais, caminho = []) {
  const pastas = new Map(), arquivos = [];
  for (const material of materiais) {
    const item = caminhoMaterial(material);
    if (!caminho.every((nome, i) => item.pastas[i] === nome)) continue;
    if (item.pastas.length === caminho.length) {
      arquivos.push({material,nome:item.nome});
      continue;
    }
    const nome = item.pastas[caminho.length];
    if (!pastas.has(nome)) pastas.set(nome,{nome,caminho:[...caminho,nome],quantidade:0});
    pastas.get(nome).quantidade++;
  }
  const ordem = [...pastasPrincipais,pastaLegada];
  return {
    pastas:[...pastas.values()].sort((a,b) => caminho.length
      ? a.nome.localeCompare(b.nome,'pt-BR')
      : ordem.indexOf(a.nome)-ordem.indexOf(b.nome)),
    arquivos:arquivos.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')),
  };
}
