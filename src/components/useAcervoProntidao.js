import { useCallback, useEffect, useState } from 'react';
import { listarDocumentos } from '../services/documentos.js';
import { listarKits } from '../services/licitacoes-kits.js';
import { podeAbrir } from '../lib/sessao.js';
import { documentoEmpresa, hojeBrasilia } from '../lib/calc/documentos-licitacoes.js';

export function recorteEmpresarial(dados) {
  if (!Array.isArray(dados?.itens) || !Array.isArray(dados?.titulares)) throw new Error('Consulta documental incompleta.');
  const titulares = dados.titulares.filter(t => t.tipo === 'empresa');
  const documentos = dados.itens.filter(d => documentoEmpresa(d) && titulares.some(t => t.id === d.titularId) &&
    (d.usoLicitacoes || d.kitItemId || d.responsavelKit));
  const ids = new Set(documentos.map(d => d.responsavelId).filter(Boolean));
  return { documentos, titulares, pessoas: (dados.pessoas || []).filter(p => ids.has(p.id)) };
}

// Na aba Documentos a própria tela fornece o acervo atualizado, inclusive
// alterações em memória. Nas demais abas usamos a mesma API, somente em leitura.
export default function useAcervoProntidao(sessao, naAbaDocumentos) {
  const permitido = podeAbrir('licitacoes', sessao) && podeAbrir('documentos', sessao);
  const [base, setBase] = useState(null);
  const [tentativa, repetir] = useState(0);
  const [hoje, setHoje] = useState(hojeBrasilia);
  const receber = useCallback((dados, kits, erro) => {
    if (!permitido) return;
    setBase(erro ? { erro: 'Acervo indisponível. Atualize os documentos para conferir a prontidão.' }
      : dados ? { ...recorteEmpresarial(dados), kits } : null);
  }, [permitido]);
  useEffect(() => {
    const atualizar = () => setHoje(hojeBrasilia());
    const timer = window.setInterval(atualizar, 30000);
    window.addEventListener('focus', atualizar);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', atualizar); };
  }, []);
  useEffect(() => {
    if (!permitido || naAbaDocumentos) return;
    const c = new AbortController();
    const opcoes = { signal: c.signal, vigente: () => !c.signal.aborted };
    Promise.all([listarDocumentos(opcoes), listarKits(opcoes).catch(() => null)])
      .then(([dados, kits]) => { if (!c.signal.aborted) receber(dados, kits); })
      .catch(() => { if (!c.signal.aborted) receber(null, null, true); });
    return () => c.abort();
  }, [permitido, naAbaDocumentos, receber, tentativa]);
  return { base: permitido ? base : null, permitido, hoje, receber, atualizar: () => { setBase(null); repetir(t => t + 1); } };
}
