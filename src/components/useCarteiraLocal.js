import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { criarCarteira } from '../lib/carteira-local-licitacoes.mjs';
import { aoMudarSessao, podeAbrir } from '../lib/sessao.js';

const carteiras = new Map();
const simulacao = import.meta.env.MODE === 'review';
const encerrar = () => {
  for (const carteira of carteiras.values()) carteira.encerrar();
  carteiras.clear();
};
const remover = aoMudarSessao(encerrar);
if (import.meta.hot) import.meta.hot.dispose(() => { remover(); encerrar(); });

export default function useCarteiraLocal(area, sessao, exemplos) {
  const permitido = podeAbrir('licitacoes', sessao) && !!sessao?.usuario;
  const chave = JSON.stringify([area, sessao?.usuario, sessao?.id, sessao?.master, sessao?.permissoes, sessao?.vendedorId]);
  const carteira = useMemo(() => {
    if (!permitido) return criarCarteira();
    if (!carteiras.has(chave)) carteiras.set(chave, criarCarteira(simulacao ? exemplos : []));
    return carteiras.get(chave);
  }, [permitido, chave, exemplos]);
  const itens = useSyncExternalStore(carteira.assinar, carteira.ler, carteira.ler);
  const [erro, setErro] = useState('');
  const salvar = useCallback(novos => {
    if (!permitido) return false;
    try {
      carteira.substituir(itens, novos);
      setErro('');
      return true;
    } catch (e) { setErro(e.message || 'Não foi possível salvar na prévia.'); return false; }
  }, [carteira, permitido, itens]);
  return { itens, salvar, erro: permitido ? erro : 'Acesso a Licitações necessário.' };
}
