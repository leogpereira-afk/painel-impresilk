// Projeção por inclusão. As competências são as do cargo, nunca avaliações pessoais.
const colunas = {
  colaboradores: [
    'id',
    'versaoRH:rh_versao',
    'apagado',
    'nome:registro->>nome',
    'empresa:registro->>empresa',
    'statusId:registro->>statusId',
    'dataDesligamento:registro->>dataDesligamento',
    'areaId:registro->>areaId',
    'cargoId:registro->>cargoId',
    'cargoLivre:registro->>cargoLivre',
    'setor:registro->>setor',
    'subarea:registro->>subarea',
    'gestorId:registro->>gestorId',
  ].join(','),
  areas: 'id,apagado,nome:registro->>nome,ordem:registro->>ordem',
  cargos:
    'id,apagado,nome:registro->>nome,tecnicas:registro->>competenciasTecnicas,comportamentais:registro->>competenciasComportamentais',
};
const texto = (s) => (typeof s === 'string' ? s.trim() || null : null);
const vigente = (r) => r.apagado === false || r.apagado == null;
const retrato = (s) =>
  typeof s === 'string' &&
  s.length <= 300000 &&
  /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(s)
    ? s
    : null;

async function ler(sb, colecao, comFotos) {
  // A validação do mapa precisa do quadro atual, sem transferir os retratos.
  const campos =
    colecao === 'colaboradores' && comFotos
      ? colunas[colecao] + ',fotoDataUrl:registro->>fotoDataUrl'
      : colunas[colecao];
  const linhas = [];
  for (let n = 0; ; n += 200) {
    let q = sb.from('registros').select(campos).eq('colecao', colecao).eq('apagado', false);
    if (colecao === 'colaboradores') {
      q = q
        .or('registro->>statusId.is.null,registro->>statusId.neq.inativo')
        .or('registro->>dataDesligamento.is.null,registro->>dataDesligamento.eq.""')
        .or('registro->>empresa.eq.Impresilk,registro->>empresa.is.null,registro->>empresa.eq.""');
    }
    const { data, error } = await q.order('id').range(n, n + 199);
    if (error || !Array.isArray(data)) throw Error('Falha na leitura do RH');
    linhas.push(...data);
    if (data.length < 200) return linhas;
  }
}

export async function carregarEquipe(sb, { comFotos = true } = {}) {
  const registros = await Promise.all(['colaboradores', 'areas', 'cargos'].map((c) => ler(sb, c, comFotos)));
  if (registros.some((r) => !r.length)) throw Error('Cadastro indisponível');
  return projetarEquipe(...registros);
}

export function projetarEquipe(fichas, areas, cargos) {
  const porOrdem = (a, b) =>
    Number(a.ordem || 0) - Number(b.ordem || 0) || a.nome.localeCompare(b.nome, 'pt-BR');
  const departamentos = areas.filter((a) => vigente(a) && texto(a.nome)).sort(porOrdem);
  const porArea = new Map(departamentos.map((a, i) => [a.id, { nome: texto(a.nome), ordem: i }]));
  const porCargo = new Map(cargos.filter(vigente).map((c) => [c.id, c]));
  // Mesma regra de noQuadro do organograma do RH, inclusive a ficha sem empresa informada.
  const equipe = fichas.filter(
    (p) =>
      vigente(p) &&
      texto(p.statusId) !== 'inativo' &&
      !texto(p.dataDesligamento) &&
      (!texto(p.empresa) || texto(p.empresa) === 'Impresilk')
  );
  const ids = new Set(equipe.map((p) => texto(p.id)));
  if (!equipe.length || ids.size !== equipe.length || ids.has(null)) throw Error('Confira os vínculos do RH');
  const pessoas = equipe.map((p) => {
    const id = texto(p.id),
      gestor = texto(p.gestorId),
      nome = texto(p.nome);
    if (!nome) throw Error('Cadastro incompleto');
    const cargo = porCargo.get(p.cargoId),
      area = porArea.get(p.areaId);
    return {
      id,
      nome,
      ...(Number.isSafeInteger(p.versaoRH) ? { versaoRH: p.versaoRH } : {}),
      empresa: texto(p.empresa),
      gestor: gestor !== id && ids.has(gestor) ? gestor : null,
      cargo_id: cargo ? texto(p.cargoId) : null,
      cargo: texto(cargo?.nome) || texto(p.cargoLivre),
      area_id: area ? texto(p.areaId) : null,
      area: area?.nome || null,
      setor: texto(p.setor),
      subarea: texto(p.subarea),
      tecnicas: texto(cargo?.tecnicas),
      comportamentais: texto(cargo?.comportamentais),
      fotoDataUrl: retrato(p.fotoDataUrl),
    };
  });
  const posicao = (p) => porArea.get(p.area_id)?.ordem ?? Infinity;
  pessoas.sort((a, b) => posicao(a) - posicao(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const data = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  })
    .format(new Date())
    .replace(', ', ' às ');
  return { pessoas, areas: [...new Set([...porArea.values()].map((a) => a.nome))], data };
}
