const COBRANCAS = Object.freeze(['recebiveis', 'ordens']);
const VENDAS = Object.freeze(['orcamentos']);
// Apenas as telas que calculam números do ERP pedem suas fontes.
export const FONTES_POR_ROTA = Object.freeze({
  '/comercial/cobrancas': COBRANCAS,
  '/comercial/contas-atrasadas': COBRANCAS,
  '/orcamentos/mesa': VENDAS,
  '/marketing': VENDAS,
});
const SEM_FONTES = Object.freeze([]);
export function fontesDaRota(rota, busca = '') {
  const caminho = String(rota || '').replace(/\/+$/, '').toLowerCase() || '/';
  if (caminho === '/marketing') {
    const params = new URLSearchParams(busca);
    if ((params.get('v') ?? params.get('aba')) === 'materiais') return SEM_FONTES;
  }
  return FONTES_POR_ROTA[caminho] || SEM_FONTES;
}
