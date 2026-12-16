import { identidadePresenca } from '../_shared/reunioes-presenca.mjs';

// A conta do Painel precisa ter vínculo inequívoco e o perfil vigente no RH.
export async function administradorRH(sb, login) {
  const { rhId, indisponivel } = await identidadePresenca(sb, login);
  if (indisponivel) throw Error('Acesso ao RH indisponível');
  if (!rhId) return null;
  const { data, error } = await sb
    .from('perfis')
    .select('colaborador_id')
    .eq('colaborador_id', rhId)
    .eq('ativo', true)
    .eq('perfil', 'ADMIN_RH')
    .limit(1);
  if (error) throw error;
  return data?.[0]?.colaborador_id === rhId ? rhId : null;
}

// Projeção fechada do RH. A função não lê a ficha completa nem documentos.
// O status segue a regra "conta como ativo" do cadastro do RH.
const campos = {
  status: 'id,conta:registro->>contaComoAtivo',
  areas: 'id,nome:registro->>nome',
  cargos: 'id,nome:registro->>nome,tecnicas:registro->>competenciasTecnicas',
  colaboradores: [
    'id',
    'nome:registro->>nome',
    'empresa:registro->>empresa',
    'setor:registro->>setor',
    'areaId:registro->>areaId',
    'cargoId:registro->>cargoId',
    'cargoLivre:registro->>cargoLivre',
    'direcao:registro->>ehDirecao',
    'statusId:registro->>statusId',
    'saida:registro->>dataDesligamento',
    'fotoDataUrl:registro->>fotoDataUrl',
  ].join(','),
};
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const retrato = (v) =>
  typeof v === 'string' &&
  v.length <= 300000 &&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
    ? v
    : null;

async function ler(sb, colecao) {
  const linhas = [];
  for (let inicio = 0; ; inicio += 100) {
    let q = sb.from('registros').select(campos[colecao]).eq('colecao', colecao).eq('apagado', false);
    if (colecao === 'colaboradores') {
      q = q
        .eq('registro->>empresa', 'Impresilk')
        .or('registro->>dataDesligamento.is.null,registro->>dataDesligamento.eq.""');
    }
    const { data, error } = await q.order('id').range(inicio, inicio + 99);
    if (error || !Array.isArray(data)) throw Error('Consulta parcial ao RH');
    linhas.push(...data.filter((r) => r.apagado !== true && r.apagado !== 'true'));
    if (data.length < 100) return linhas;
  }
}

export async function carregarEquipe(sb) {
  const [status, colaboradores, areas, cargos] = await Promise.all(
    ['status', 'colaboradores', 'areas', 'cargos'].map((k) => ler(sb, k)),
  );
  const ativos = new Set(status.filter((s) => String(s.conta) === 'true').map((s) => s.id));
  if (!ativos.size) throw Error('Situações do RH indisponíveis');
  const porArea = new Map(areas.map((a) => [a.id, texto(a.nome)]));
  const porCargo = new Map(cargos.map((c) => [c.id, c]));
  const ids = new Set();
  const pessoas = [];
  for (const p of colaboradores) {
    if (p.empresa !== 'Impresilk' || texto(p.saida) || p.statusId === 'inativo') continue;
    if (!ativos.has(p.statusId) && p.statusId !== 'direcao' && String(p.direcao) !== 'true') continue;
    const id = texto(p.id),
      nome = texto(p.nome);
    if (!id || !nome || ids.has(id)) throw Error('Identificação do RH incompleta');
    ids.add(id);
    const cargo = porCargo.get(p.cargoId);
    pessoas.push({
      id,
      nome,
      cargo: texto(cargo?.nome) || texto(p.cargoLivre),
      setor: texto(p.setor) || porArea.get(p.areaId) || '',
      tecnicas: texto(cargo?.tecnicas),
      fotoDataUrl: retrato(p.fotoDataUrl),
    });
  }
  pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { pessoas };
}
