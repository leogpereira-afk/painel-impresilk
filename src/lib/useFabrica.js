import {useEffect, useState} from 'react';
import {comCracha, ehDirecao} from './sessao.js';
import {API} from './api.js';

// Apenas para o atalho e a entrada. O servidor decide novamente a cada download.
export function useFabrica(sessao, direta) {
  const [consulta, guardar]=useState(null);
  const titular=ehDirecao(sessao);
  const usuario=!titular && !sessao?.trocarSenha && import.meta.env.MODE!=='review' && sessao?.usuario;
  useEffect(()=>{
    if(!usuario) return;
    const ctl=new AbortController();
    let atual=true;
    const limite=setTimeout(()=>ctl.abort(),12000);
    const consultar=async()=>{
      let estado='negado';
      try {
        const r=await comCracha(API+'/painel-fabrica-3d?acesso=1',{signal:ctl.signal,cache:'no-store'});
        if(r.ok && (await r.json()).acesso===true) estado='treino';
        else if(r.status!==403) estado='falha';
      } catch {estado='falha';}
      finally {clearTimeout(limite);}
      if(atual) guardar({usuario,direta,estado});
    };
    consultar();
    return ()=>{atual=false;clearTimeout(limite);ctl.abort();};
  },[usuario,direta]);
  if(titular && !sessao.trocarSenha) return 'titular';
  if(!usuario) return 'negado';
  return consulta?.usuario===usuario && consulta.direta===direta ? consulta.estado : 'aguarde';
}
