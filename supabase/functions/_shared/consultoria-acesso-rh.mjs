// Leitura opcional e exclusiva da ficha aberta pela gestão. Nunca reutilizar
// este resultado na gravação do processo nem no catálogo geral de pessoas.
import { idValido } from './reunioes.mjs';

const texto = v => typeof v === 'string' ? v.trim().slice(0, 180) : '';
const retrato = v => typeof v === 'string' && v.length <= 300000 &&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : '';

async function porId(sb, colecao, colunas, ids) {
  const lista = [...new Set(ids.filter(idValido))];
  const resultado = new Map();
  let parcial = false;
  // Dividir os IDs mantém curta a URL do PostgREST mesmo com 150 envolvidos.
  for (let i = 0; i < lista.length; i += 30) {
    const lote = lista.slice(i, i + 30);
    try {
      const { data, error } = await sb.from('registros').select(colunas)
        .eq('colecao', colecao).eq('apagado', false).in('id', lote);
      if (error || !Array.isArray(data)) { parcial = true; continue; }
      for (const p of data) {
        if (!lote.includes(p.id) || p.apagado) continue;
        if (colecao === 'colaboradores' && (p.statusId === 'inativo' || p.dataDesligamento ||
            (texto(p.empresa) && texto(p.empresa) !== 'Impresilk'))) continue;
        resultado.set(p.id, p);
      }
    } catch {
      parcial = true;
      // O cadastro da consultoria e as iniciais continuam disponíveis.
    }
  }
  return { registros: resultado, parcial };
}

export async function perfisConsultoria(sb, envolvidos) {
  const vigencia = 'statusId:registro->>statusId,dataDesligamento:registro->>dataDesligamento,empresa:registro->>empresa';
  const consulta = await porId(sb, 'colaboradores',
    'id,gestorId:registro->>gestorId,cargoId:registro->>cargoId,areaId:registro->>areaId,' +
    'cargoLivre:registro->>cargoLivre,fotoDataUrl:registro->>fotoDataUrl,' + vigencia,
    envolvidos.map(p => p.rhId));
  const pessoas = consulta.registros;
  const fichas = [...pessoas.values()];
  const nomes = 'id,nome:registro->>nome';
  // Apenas o nome é necessário para identificar o gestor. Seu retrato e seu
  // perfil não são solicitados por essa relação.
  const auxiliares = await Promise.all([
    porId(sb, 'colaboradores', nomes + ',' + vigencia, fichas.map(p => p.gestorId)),
    porId(sb, 'cargos', nomes, fichas.map(p => p.cargoId)),
    porId(sb, 'areas', nomes, fichas.map(p => p.areaId)),
  ]);
  const [gestores, cargos, areas] = auxiliares.map(x => x.registros);
  const perfis = envolvidos.map(p => {
    const ficha = pessoas.get(p.rhId);
    return {
      rhId: p.rhId,
      fotoDataUrl: retrato(ficha?.fotoDataUrl),
      gestor: ficha?.gestorId === p.rhId ? '' : texto(gestores.get(ficha?.gestorId)?.nome),
      cargo: texto(cargos.get(ficha?.cargoId)?.nome) || texto(ficha?.cargoLivre) || texto(p.cargo),
      area: texto(areas.get(ficha?.areaId)?.nome) || texto(p.area),
    };
  });
  return { perfis, parcial: consulta.parcial || auxiliares.some(x => x.parcial) };
}
