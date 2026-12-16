import { vendasDoMes } from './vendas.mjs';
import { entregasDoMes } from './entregas.mjs';

// A lotação vem da última versão compartilhada. Nunca aceite grupos montados
// pelo navegador para consultar salários. Fichas e remunerações não saem daqui.
export function equipeDoMapa(documento, fichas) {
  const mapa = new Map(documento.pessoas.map((p) => [p.id, p]));
  const fora = new Set(documento.fora);
  const ativos = new Set(documento.setores.filter((s) => s.ativo).map((s) => s.id));
  const setores = new Map();
  const pessoas = [];
  let semSetor = 0;
  for (const p of fichas) {
    if (fora.has(p.id)) continue;
    const lotacao = mapa.get(p.id);
    if (!lotacao || !ativos.has(lotacao.setorId)) {
      semSetor++;
      continue;
    }
    const setorId = lotacao.setorId;
    if (!setores.has(setorId)) setores.set(setorId, { setorId, centavos: 0, informados: 0, total: 0 });
    const setor = setores.get(setorId);
    setor.total++;
    const valor = Number(p.salario);
    if (valor > 0 && Number.isSafeInteger(Math.round(valor * 100))) {
      setor.centavos += Math.round(valor * 100);
      setor.informados++;
    }
    pessoas.push({ id: p.id, idPessoa: p.idPessoa, vinculo: lotacao.vinculo });
  }
  return { pessoas, setores: [...setores.values()], semSetor };
}

async function equipeAtiva(sb) {
  const lista = [];
  for (let i = 0; ; i += 200) {
    const { data, error } = await sb
      .from('registros')
      .select('id,salario:registro->>salario,idPessoa:registro->>idPessoa')
      .eq('colecao', 'colaboradores')
      .eq('apagado', false)
      .or('registro->>statusId.is.null,registro->>statusId.neq.inativo')
      .or('registro->>dataDesligamento.is.null,registro->>dataDesligamento.eq.""')
      .or('registro->>empresa.eq.Impresilk,registro->>empresa.is.null,registro->>empresa.eq.""')
      .order('id')
      .range(i, i + 199);
    if (error || !Array.isArray(data)) throw Error('Falha ao consultar o quadro do RH.');
    lista.push(...data);
    if (data.length < 200) break;
  }
  if (!lista.length) throw Error('Quadro indisponível.');
  return lista;
}

export async function resultadosDoMes(sb, mes, documento) {
  const { pessoas, setores, semSetor } = equipeDoMapa(documento, await equipeAtiva(sb));
  const [vendas, entregas] = await Promise.all([
    vendasDoMes(sb, mes, pessoas).catch(() => null),
    entregasDoMes(sb, mes, pessoas).catch(() => null),
  ]);
  const medida = (valor) => (valor ? { quantidade: valor.quantidade, centavos: valor.centavos } : null);
  return {
    mes,
    setores,
    semSetor,
    vendasPendentes: vendas?.pendentes ?? null,
    inconsistentes: vendas?.inconsistentes ?? null,
    entregasPendentes: entregas?.pendentes ?? null,
    pessoas: pessoas.map(({ id }) => ({
      id,
      vendas: medida(vendas?.porPessoa.get(id)),
      entregas: medida(entregas?.porPessoa.get(id)),
    })),
  };
}
