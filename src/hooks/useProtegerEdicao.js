import {useEffect} from 'react';

// Não persistir texto da sessão no navegador. O aviso nativo cobre recarga e
// fechamento. Os links internos do React Router não disparam beforeunload.
export function useProtegerEdicao(pendente,mensagem,manterComercial=false){
  useEffect(()=>{
    if(!pendente)return;
    const avisar=e=>{e.preventDefault();e.returnValue=true;};
    function manter(destino){
      if(destino.origin!==location.origin)return true;
      const previa=import.meta.env.MODE==='review';
      const rota=url=>previa&&url.hash.startsWith('#/')?url.hash.slice(1).split('?')[0]:url.pathname;
      const atual=rota(location),proxima=rota(destino);
      if(proxima===atual)return true;
      const comercial=(previa?'/':import.meta.env.BASE_URL)+'comercial';
      const dentro=p=>p===comercial||p.startsWith(comercial+'/');
      return manterComercial&&dentro(atual)&&dentro(proxima);
    }
    function clicar(e){
      if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const link=e.target.closest?.('a[href]');
      if(!link||link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
      if(!manter(new URL(link.href,location.href))&&!window.confirm(mensagem)){
        e.preventDefault();
        e.stopPropagation();
      }
    }
    function navegar(e){
      if(e.navigationType==='traverse'&&e.destination.sameDocument&&e.cancelable&&
        !manter(new URL(e.destination.url))&&!window.confirm(mensagem))e.preventDefault();
    }
    window.addEventListener('beforeunload',avisar);
    document.addEventListener('click',clicar,true);
    window.navigation?.addEventListener('navigate',navegar);
    return ()=>{
      window.removeEventListener('beforeunload',avisar);
      document.removeEventListener('click',clicar,true);
      window.navigation?.removeEventListener('navigate',navegar);
    };
  },[pendente,mensagem,manterComercial]);
}
