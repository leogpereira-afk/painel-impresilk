const inativos = new Set(['inativo', 'inativa', '2', 'false', '0']);
const desativado = x => inativos.has(String(x?.status ?? '').trim().toLowerCase());
const temCanal = c => [c?.celular, c?.email].some(x => String(x ?? '').trim());

export function contatosFinanceiros(cliente) {
  if (!cliente || desativado(cliente)) return [];
  const contatos = Array.isArray(cliente.contatos) ? cliente.contatos : [];
  const ativos = contatos.filter(c => c && !desativado(c) && temCanal(c));
  const financeiros = ativos.filter(c => c.financeiro === true);
  if (financeiros.length) return financeiros;
  if (ativos.length) return ativos;
  const geral = { id: 'cadastro', nome: 'Contato geral do cadastro', celular: cliente.telefone || '', email: cliente.email || '' };
  return temCanal(geral) ? [geral] : [];
}

// A busca no Mubi é feita por ID de título. Um nome em comum não identifica um destinatário.
export function titulosPorDocumento(titulos) {
  const vistos = new Set();
  return (titulos || []).filter(t => {
    if (!/^[1-9]\d{0,12}$/.test(String(t?.id ?? '')) || t.ambiguo || t.bloqueio) return false;
    const d = String(t.cnpj || '').replace(/\D/g, '');
    if (![11, 14].includes(d.length) || vistos.has(d)) return false;
    vistos.add(d);
    return true;
  });
}

export function diaValido(dia) {
  if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  const data = new Date(dia + 'T12:00:00Z');
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === dia;
}

export function proximaConferencia(promessa, hoje) {
  if (!diaValido(promessa) || promessa < hoje) return hoje;
  const dia = new Date(promessa + 'T12:00:00Z');
  dia.setUTCDate(dia.getUTCDate() + 1);
  return dia.toISOString().slice(0, 10);
}
