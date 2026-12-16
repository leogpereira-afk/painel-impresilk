import { protegerVolta } from '../../../lib/navegacao-consultoria.js';
import { createContext, useContext, useEffect, useId, useRef } from 'react';

// Mapa efêmero por ficha. Só registra a existência do rascunho, nunca seu conteúdo.
export const Rascunhos = createContext(null);

export function useRascunho(operacao) {
  const atuais = useContext(Rascunhos);
  const id = useId();
  const alterado = useRef(false);
  useEffect(() => () => { atuais?.delete(id); }, [atuais, id]);
  useEffect(() => {
    function avisar(evento) {
      if (alterado.current) {
        evento.preventDefault();
        evento.returnValue = true;
      }
    }
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, []);
  return () => {
    alterado.current = true;
    atuais?.set(id, operacao);
  };
}

export function permitirSaida(atuais, pessoa = false) {
  const pendente = [...atuais.values()].some(op => !pessoa || op === 'avaliacao' || op === 'pdi');
  return !pendente || window.confirm(pessoa
    ? 'A ficha individual tem alterações sem salvar. Descartar o rascunho e sair da ficha?'
    : 'Esta consultoria tem alterações sem salvar. Descartar os rascunhos e sair?');
}

// Em produção o roteador usa o caminho, na prévia usa o fragmento.
// Abas da mesma ficha preservam o editor. A lista e outra ficha o desmontam.
export function mesmaFicha(origem, destino, previa = false) {
  if (origem.origin !== destino.origin) return false;
  const rota = url => previa && url.hash.startsWith('#/') ? new URL(url.hash.slice(1), url) : url;
  const a = rota(origem), b = rota(destino);
  const id = a.searchParams.get('processo');
  return !!id && a.pathname === b.pathname && id === b.searchParams.get('processo');
}

export function useProtegerFicha(interna) {
  const atuais = useContext(Rascunhos);
  useEffect(() => {
    if (!interna || !atuais) return;
    const origem = new URL(window.location.href);
    const indice = window.history.state?.idx;
    const sair = url => !mesmaFicha(origem, url, import.meta.env.MODE === 'review');
    function clicar(evento) {
      if (!atuais.size || evento.defaultPrevented || evento.button !== 0 ||
          evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
      const link = evento.target.closest?.('a[href]');
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      const destino = new URL(link.href, origem);
      if (destino.origin === origem.origin && sair(destino) && !permitirSaida(atuais)) {
        evento.preventDefault();
        evento.stopPropagation();
      }
    }
    function voltar(evento) {
      // O popstate ocorre após a mudança da URL. Interceptar antes do
      // roteador e retornar ao índice original mantém o formulário montado.
      const outro = evento.state?.idx;
      if (!atuais.size || !Number.isInteger(indice) || !Number.isInteger(outro) || outro === indice) return;
      if (sair(new URL(window.location.href)) && !permitirSaida(atuais)) {
        evento.stopImmediatePropagation();
        window.history.go(indice - outro);
      }
    }
    document.addEventListener('click', clicar, true);
    const remover = protegerVolta(voltar);
    return () => {
      document.removeEventListener('click', clicar, true);
      remover();
    };
  });
}
