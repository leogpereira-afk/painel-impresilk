// Não aceitar endereços, cabeçalhos nem parâmetros vindos do quadro.
const destinos = new Map(Object.entries({
  sistema:'https://mubisys.com/index.php?app',
  roland:'https://www.rolanddg.com.br/suporte/suporte-tecnico',
  akad:'https://akad.com.br/servicos',
  schulz:'https://www.schulz.com.br/pt_BR/pos-venda',
  boxer:'https://boxersoldas.com.br/suporte/',
  metalique:'https://metalique.com.br/suporte',
  prool:'https://prool.com.br/prool-refiladeira/',
  baysoon:'https://cnbaysoon.com/baysoon-bn-300uv-30cm-uv-dtf-sticker-printer/',
  gweike:'https://www.gwklaser.com/contact/',
  luhongda:'https://www.lhdmachine.com/contactus.html',
}));
export function canalOperacional(consultar,revogar) {
  let ctl=null, fim=false;
  const enviar=(p,obj)=>{try{p.postMessage(obj);}finally{p.close();}};
  return {
    async atender(porta) {
      if (fim||ctl){enviar(porta,{erro:'indisponivel'});return;}
      const ativo=new AbortController();
      ctl=ativo;
      const limite=setTimeout(()=>ativo.abort(),16000);
      try {
        const r=await consultar(ativo.signal);
        if(fim)return;
        if(r.status===401||r.status===403){fim=true;revogar();return;}
        if(!r.ok)throw Error();
        const dados=await r.json();
        if(!fim && !ativo.signal.aborted && dados?.versao===1)porta.postMessage(dados);
        else if(!fim)porta.postMessage({erro:'indisponivel'});
      } catch { if(!fim)porta.postMessage({erro:'indisponivel'}); }
      finally { clearTimeout(limite);porta.close();ctl=null; }
    },
    visitar(pagina) {
      if(!fim&&destinos.has(pagina)&&navigator.userActivation?.isActive)
        window.open(destinos.get(pagina),'_blank','noopener,noreferrer');
    },
    fechar(){fim=true;ctl?.abort();},
  };
}
