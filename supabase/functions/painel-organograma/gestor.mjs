import { identidadePresenca } from '../_shared/reunioes-presenca.mjs';

// O JWT identifica a conta do Painel. O autor do lançamento no RH vem do vínculo
// da conta e precisa ter acesso de administração vigente no próprio RH.
export async function administradorRH(sb, login) {
  const { rhId, indisponivel } = await identidadePresenca(sb, login);
  if (indisponivel) throw Error('Consulta de acesso indisponível.');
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

const id = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9_.:-]{0,99}$/i.test(v);
export function pedidoGestor(c) {
  return (
    Object.keys(c).length === 6 &&
    id(c.pessoaId) &&
    (c.gestorId === null || id(c.gestorId)) &&
    (c.anterior === null || id(c.anterior)) &&
    c.pessoaId !== c.gestorId &&
    c.anterior !== c.gestorId &&
    Number.isSafeInteger(c.versao) &&
    c.versao >= 0 &&
    Number.isSafeInteger(c.versaoRH) &&
    c.versaoRH >= 0
  );
}

export async function gravarGestor(sb, pedido, autor) {
  const { data, error } = await sb.rpc('painel_organograma_gestor', {
    p_pessoa: pedido.pessoaId,
    p_gestor: pedido.gestorId,
    p_anterior: pedido.anterior,
    p_versao: pedido.versao,
    p_versao_rh: pedido.versaoRH,
    p_autor: autor,
  });
  if (error) throw error;
  return data;
}
