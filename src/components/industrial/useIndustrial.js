import {useCallback,useEffect,useRef,useState} from 'react';
import {previaIndustrial} from '../../review/passaportes.mjs';

export const demo = import.meta.env.MODE==='review';
const chave = 'impresilk.industrial.exemplos.1';
const demoAtual = hoje => {
  try { return JSON.parse(sessionStorage.getItem(chave)) || previaIndustrial(hoje); }
  catch { return previaIndustrial(hoje); }
};
export default function useIndustrial(hoje) {
  const [base,definir]=useState(()=>demo?demoAtual(hoje):null);
  const [erro,falha]=useState('');
  const [gravando,esperar]=useState(false);
  const [tentativa,repetir]=useState(0);
  const controle=useRef(null), ocupado=useRef(false);
  useEffect(()=>{
    const c=new AbortController();
    controle.current=c;
    if (!demo) {
      definir(null);
      import('../../services/industrial.js').then(m=>m.carregarIndustrial(c.signal))
        .then(v=>{if (!c.signal.aborted) definir(v);})
        .catch(e=>{if(!c.signal.aborted) falha(e.message || 'Consulta indisponível');});
    }
    return ()=>c.abort();
  },[tentativa]);
  const recarregar=useCallback(()=>{falha('');repetir(v=>v+1);},[]);
  // Os formulários entregam uma mudança inteira. Nunca sobrescrever uma revisão concorrente.
  const salvar=async (mudancas,motivo)=>{
    const signal=controle.current.signal;
    if (!base?.podeEditar || ocupado.current || signal.aborted || base.rhIndisponivel) return false;
    ocupado.current=true; esperar(true); falha('');
    try {
      const dados={...base.dados,...mudancas};
      let nova;
      if (demo) {
        const previa=demoAtual(hoje);
        if (previa.versao!==base.versao) throw new Error('Versão alterada. Reabra a demonstração.');
        const versao=base.versao+1;
        nova={...base,dados,versao,historico:[{versao,motivo,autor:'Demonstração',salvoEm:new Date().toISOString()},...base.historico]};
        sessionStorage.setItem(chave,JSON.stringify(nova));
      } else {
        const m=await import('../../services/industrial.js');
        nova=await m.salvarIndustrial(base.versao,dados,motivo,signal);
      }
      if (signal.aborted) return false;
      definir(nova); return true;
    } catch(e) {
      if(!signal.aborted && (e.status===401 || e.status===403)) definir(null);
      if(!signal.aborted) falha(e.message || 'Não foi possível salvar. Confira a versão antes de tentar novamente.');
      return false;
    } finally {ocupado.current=false;if (!signal.aborted) esperar(false);}
  };
  return {base,erro,gravando,salvar,recarregar};
}
