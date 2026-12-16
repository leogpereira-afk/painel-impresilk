// Só o recrutamento informa vagas em seleção. O planejamento do mapa é independente.
const situacoes = ['Aberta', 'Em triagem'];
const campos = {
  areas: 'id,nome:registro->>nome',
  vagas:
    'titulo:registro->>titulo,areaId:registro->>areaId,status:registro->>status,quantidade:registro->>quantidade,empresa:registro->>empresa',
};

async function ler(sb, colecao) {
  const linhas = [];
  for (let de = 0; ; de += 200) {
    let q = sb.from('registros').select(campos[colecao]).eq('colecao', colecao).eq('apagado', false);
    if (colecao === 'vagas') {
      q = q
        .in('registro->>status', situacoes)
        .or('registro->>empresa.eq.Impresilk,registro->>empresa.is.null,registro->>empresa.eq.""');
    }
    const { data, error } = await q.order('id').range(de, de + 199);
    if (error || !Array.isArray(data)) throw Error('Falha na leitura das vagas do RH.');
    linhas.push(...data);
    if (data.length < 200) return linhas;
  }
}

export async function vagasDoRH(sb) {
  const [vagas, areas] = await Promise.all([ler(sb, 'vagas'), ler(sb, 'areas')]);
  const nomes = new Map(areas.map((a) => [a.id, a.nome?.trim()]));
  return vagas
    .filter((v) => (!v.empresa || v.empresa === 'Impresilk') && situacoes.includes(v.status))
    .map((v) => {
      const quantidade = Number(v.quantidade ?? 1);
      if (!Number.isSafeInteger(quantidade) || quantidade < 1 || !v.titulo?.trim())
        throw Error('Confira os dados da vaga.');
      return {
        titulo: v.titulo.trim(),
        area: nomes.get(v.areaId) || 'Área não informada',
        quantidade,
        status: v.status,
      };
    })
    .sort(
      (a, b) =>
        situacoes.indexOf(a.status) - situacoes.indexOf(b.status) ||
        a.area.localeCompare(b.area, 'pt-BR') ||
        a.titulo.localeCompare(b.titulo, 'pt-BR')
    );
}
