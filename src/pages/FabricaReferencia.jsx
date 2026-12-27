import { useEffect, useRef, useState } from 'react';
import { X, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { listarFotos } from '../services/fotos.js';
import { API } from '../lib/api.js';
import { selecionarFoto } from '../lib/fabrica-referencias.mjs';
import { caminhoManualMaquina } from '../lib/calc/manuais-maquinas.js';

export default function FabricaReferencia({bem, fechar}) {
  const caixa = useRef(null);
  const [estado, definir] = useState('carregando');
  const [fonte, setFonte] = useState('');
  const veiculo = bem.tipo === 'veiculo';

  useEffect(() => {
    const el=caixa.current;
    el.showModal();
    return () => el.close();
  },[]);

  useEffect(() => {
    let ativa = true;
    listarFotos(bem.id,'inventario').then(fotos => {
      if(!ativa) return;
      const url = selecionarFoto(bem, fotos, API);
      if(url)setFonte(url);
      else definir('ausente');
    }).catch(()=>{if(ativa)definir('ausente');});
    return () => {ativa=false;};
  },[bem]);

  return <dialog aria-labelledby="fabricafoto" ref={caixa} onCancel={e=>{e.preventDefault();fechar();}}
    onClick={e=>{if(e.target===e.currentTarget)fechar();}}
    className="fixed inset-0 m-auto w-[min(94vw,550px)] max-h-[92dvh] rounded-2xl border bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/35 md:mr-4">
    <div className="p-4">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 id="fabricafoto" className="text-lg font-bold">Patrimônio · {bem.cod}</h2>
        <button type="button" onClick={fechar} aria-label="Voltar ao modelo 3D" className="rounded-xl bg-slate-100 p-3">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      {estado==='carregando'&&<p role="status">Consultando a foto autorizada…</p>}
      {estado==='ausente'&&<p role="status">Foto indisponível nesta sessão. Confira a ficha no Patrimônio.</p>}
      {fonte&&estado!=='ausente'&&<div style={{display:estado==='pronta'?'grid':'none',placeItems:'center',background:'#f0f5f8',overflow:'hidden',borderRadius:12}}>
        <img src={fonte} referrerPolicy="no-referrer" draggable={false} alt={veiculo?'Detalhe visual do veículo':'Referência do equipamento no Patrimônio'}
          onLoad={(e)=>{
            const img=e.currentTarget;
            // Recorte restrito às fotos do cadastro conferidas para esta versão. Exclui a zona da placa.
            if(veiculo){
              const lateral=img.naturalWidth>img.naturalHeight;
              const mask=lateral?'inset(0 26% 28% 0)':'inset(0 0 58% 0)';
              img.style.clipPath=mask;
              img.style.marginBottom=lateral?'-14%':'-35%';
            }
            definir('pronta');
          }} onError={()=>definir('ausente')}
          style={{display:'block',maxWidth:'100%',maxHeight:'65dvh',objectFit:'contain'}} />
      </div>}
      <p className="mt-3 text-sm text-slate-600">{veiculo
        ? 'Recorte da foto do bem. A representação em 3D é aproximada. Confira a disponibilidade com a frota.'
        : 'Imagem da ficha técnica. Pode ser uma referência do fabricante. Confira a instalação na foto do setor.'}</p>
      {!veiculo&&<Link to={caminhoManualMaquina({id:bem.ref})} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-teal-800">
        <BookOpen size={16} aria-hidden="true"/>Abrir manual no Patrimônio
      </Link>}
    </div>
  </dialog>;
}
