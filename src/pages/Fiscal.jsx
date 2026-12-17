import React, { useEffect, useRef, useState } from 'react';
import { API } from '../lib/api.js';
import { comCracha, ehDirecao } from '../lib/sessao.js';
import { prepararBase } from '../lib/fiscal/base.mjs';
import { abrirFiscal } from '../lib/fiscal/painel.js';

export default function Fiscal() {
  const host = useRef(null);
  const [estado, setEstado] = useState({carregando:true});
  const [versao, recarregar] = useState(0);
  useEffect(() => {
    const controller=new AbortController();
    let ativo=true;
    const limite=setTimeout(()=>controller.abort(),30000);
    async function obter() {
      if (!ehDirecao()) throw Error('Sem acesso.');
      if (import.meta.env.MODE==='review') {
        const { amostraFiscal }=await import('../review/fiscal.mjs');
        return prepararBase(amostraFiscal());
      }
      const res=await comCracha(API+'/painel-fiscal',{cache:'no-store',signal:controller.signal});
      if (!res.ok || !ehDirecao()) throw Error('Consulta recusada.');
      return prepararBase((await res.json()).meses);
    }
    obter().then(base=>{if(ativo)setEstado({base})}).catch(()=>{if(ativo)setEstado({erro:true})}).finally(()=>clearTimeout(limite));
    return ()=>{ativo=false;controller.abort();clearTimeout(limite)};
  },[versao]);
  useEffect(()=>{
    if(!estado.base || !host.current)return;
    return abrirFiscal(host.current,estado.base,import.meta.env.MODE==='review',()=>{
      setEstado({carregando:true});recarregar(v=>v+1);
    });
  },[estado.base]);
  if(estado.carregando)return <p role="status">Consultando o histórico fiscal do Mubisys…</p>;
  if(estado.erro)return <section role="alert"><h2>Fiscal indisponível</h2>
    <p>Não foi possível confirmar a sessão ou a carga das notas. Nenhum valor foi substituído por zero.</p>
    <button className="btn" type="button" onClick={()=>{setEstado({carregando:true});recarregar(v=>v+1)}}>Tentar novamente</button></section>;
  return <div ref={host} data-fiscal="" />;
}
