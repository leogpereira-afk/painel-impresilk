import { janelasHistoricas, mesclarOrdensComerciais } from '../_shared/carteira-historica.mjs';
import { conferirValorComercial, dinheiro, normal } from '../_shared/comercial.mjs';
import { ordensPorAprovacao } from '../_shared/vendas-aprovadas.mjs';

const texto = (v) => String(v ?? '').trim();
const indisponivel = () => Error('A consulta de vendas do mês está incompleta.');
const campos = 'id,valor,bruto,desconto,vendedor,comercial,atualizado_em';

// A mesma abrangência do Dashboard Comercial. Uma ordem sem empresa
// confirmada fica entre os registros a conferir, fora do total de vendas.
const empresas = new Set([
  'impresilk',
  'impresilk comunicacao visual',
  'impresilk comunicacao visual ltda',
  'impresilk c. v. ltda',
  'universo',
  'universo c. v ltda',
]);

async function paginas(criar) {
  const itens = [];
  for (let i = 0; i < 100000; i += 500) {
    const { data, error } = await criar().range(i, i + 499);
    if (error || !Array.isArray(data)) throw indisponivel();
    itens.push(...data);
    if (data.length < 500) return itens;
  }
  throw indisponivel();
}

function incluirUnico(mapa, chave, id) {
  if (chave) mapa.set(chave, mapa.has(chave) && mapa.get(chave) !== id ? null : id);
}

// A correspondência por rótulo existe só dentro do catálogo do ERP.
// Para associar a uma pessoa, exigimos o vínculo explícito ou uma conta do Painel.
function vincular(pessoas, vendedores, papeis, vinculos) {
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const porNumero = new Map();
  for (const p of pessoas) if (/^\d{6}$/.test(p.idPessoa)) incluirUnico(porNumero, texto(p.idPessoa), p.id);
  const rotulos = new Map();
  const ids = new Set();
  for (const v of vendedores) {
    const id = texto(v.id);
    if (!id || ids.has(id)) throw indisponivel();
    ids.add(id);
    incluirUnico(rotulos, normal(v.nome), id);
  }
  const confirmar = (chave) => (ids.has(texto(chave)) ? texto(chave) : rotulos.get(normal(chave)));
  const porVendedor = new Map();
  for (const p of pessoas) incluirUnico(porVendedor, confirmar(p.vinculo), p.id);
  for (const { conta, vendedor_id } of papeis) {
    const numero = texto(conta.id_pessoa);
    const p = porId.get(texto(conta.colaborador_id) || porNumero.get(numero));
    if (!p || texto(p.vinculo)) continue;
    if (numero && p.idPessoa && numero !== texto(p.idPessoa)) continue;
    const configurado = Object.hasOwn(vinculos, conta.usuario) && vinculos[conta.usuario];
    incluirUnico(porVendedor, confirmar(configurado || vendedor_id), p.id);
  }
  const porPessoa = new Map();
  for (const id of porVendedor.values()) if (id) porPessoa.set(id, { quantidade: 0, centavos: 0 });
  function daOrdem(o) {
    const id = texto(o.vendedorErpId || o.responsavelId);
    const vendedor =
      id ||
      (ids.has(texto(o.vendedorId))
        ? texto(o.vendedorId)
        : rotulos.get(normal(o.vendedorNome || o.vendedor)));
    return porPessoa.get(porVendedor.get(vendedor));
  }
  return { porPessoa, daOrdem };
}

async function ordensDoMes(sb, inicio, fim, recentes, historico) {
  const lidas = new Set(historico.map((o) => texto(o.id)));
  const conferir = new Set();
  const cache = recentes.filter((o) => {
    if (lidas.has(texto(o.id))) return true;
    const dia = texto(o.dataAprovacao).slice(0, 10);
    if (!o.id || dia < inicio || dia >= fim) return false;
    conferir.add(texto(o.id));
    return true;
  });
  // Mesmo fora da janela, uma versão posterior na tabela pode ter anulado
  // ou alterado a aprovação de uma O.S. ainda presente no cache do mês.
  const ids = [...conferir];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb
      .from('painel_ordens')
      .select(campos)
      .in('id', ids.slice(i, i + 100));
    if (error || !Array.isArray(data)) throw indisponivel();
    historico.push(...data);
  }
  // Nomes de campo diferentes para o mesmo valor. Uma versão recente na
  // tabela deve prevalecer também sobre o valor bruto do cache.
  const tabela = historico.map((o) => ({ ...o, valorBruto: o.bruto }));
  return ordensPorAprovacao(mesclarOrdensComerciais(tabela, cache));
}

export async function vendasDoMes(sb, mes, pessoas) {
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes) || mes > hoje.slice(0, 7)) throw indisponivel();
  const inicio = mes + '-01';
  const fim = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 1)).toISOString().slice(0, 10);
  const ate = hoje < fim ? hoje : new Date(Date.parse(fim) - 86400000).toISOString().slice(0, 10);
  const fonte = (chave, colunas) => sb.from('painel_cache').select(colunas).eq('chave', chave).single();
  const [catalogo, carga, recentes, regras, historico] = await Promise.all([
    fonte('comercial_catalogo', 'completo:valor->completo,vendedores:valor->vendedores'),
    fonte('comercial_carga_status', 'janelas:valor->janelas'),
    fonte('ordens', 'valor'),
    sb
      .from('painel_registros')
      .select('vinculos:registro->vinculos')
      .eq('colecao', 'comercial_config')
      .eq('id', 'regras')
      .maybeSingle(),
    paginas(() =>
      sb
        .from('painel_ordens')
        .select(campos)
        .gte('comercial->>dataAprovacao', inicio)
        .lt('comercial->>dataAprovacao', fim)
        .order('id')
    ),
  ]);
  if (
    catalogo.error ||
    carga.error ||
    recentes.error ||
    regras.error ||
    catalogo.data?.completo !== true ||
    !Array.isArray(catalogo.data.vendedores) ||
    !Array.isArray(recentes.data?.valor) ||
    !janelasHistoricas(carga.data, 'ordens_aprovacao').some((j) => j.desde <= inicio && j.ate >= ate)
  )
    throw indisponivel();

  const vinculos = regras.data?.vinculos ?? {};
  if (typeof vinculos !== 'object' || Array.isArray(vinculos)) throw indisponivel();
  const login = Object.keys(vinculos).length ? ',usuario' : '';
  const [papeis, ordens] = await Promise.all([
    paginas(() =>
      sb
        .from('acesso_papel')
        .select('vendedor_id,conta:acesso_conta!inner(colaborador_id,id_pessoa' + login + ')')
        .eq('sistema', 'painel')
        .eq('ativo', true)
        .eq('conta.ativo', true)
        .order('conta_id')
    ),
    ordensDoMes(sb, inicio, fim, recentes.data.valor, historico),
  ]);
  const { porPessoa, daOrdem } = vincular(pessoas, catalogo.data.vendedores, papeis, vinculos);
  let pendentes = 0,
    inconsistentes = 0;
  for (const o of ordens) {
    if (o.data < inicio || o.data > ate || o.cancelada) continue;
    const tipo = normal(o.tipo);
    const empresa = normal(o.empresaNome || o.empresa_nome || o.empresa?.nome || o.empresa);
    if ((tipo && tipo !== 'normal') || (empresa && !empresas.has(empresa))) continue;
    const centavos = dinheiro(conferirValorComercial(o).valor);
    if (!tipo || !empresa || !Number.isSafeInteger(centavos)) {
      inconsistentes++;
      continue;
    }
    const medida = daOrdem(o);
    if (!medida) {
      pendentes++;
      continue;
    }
    medida.quantidade++;
    medida.centavos += centavos;
    if (!Number.isSafeInteger(medida.centavos)) throw indisponivel();
  }
  return { porPessoa, pendentes, inconsistentes };
}
