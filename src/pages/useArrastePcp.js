import {useLayoutEffect,useRef} from 'react';
import {ETAPAS_PCP,MOVIVEIS} from '../lib/pcp-comercial.js';
import './ArrastePcp.css';

const movel=o=>o?.versao!=null&&o.podeMover!==false&&MOVIVEIS.includes(o.etapa);
const destinoValido=(o,etapa)=>MOVIVEIS.includes(etapa)&&etapa!==o.etapa;

function dica(o,etapa){
  if(destinoValido(o,etapa))return 'Soltar em '+ETAPAS_PCP[etapa];
  if(etapa==='finalizado')return 'Finalizado depende da baixa no sistema';
  if(etapa===o.etapa)return 'A O.S. já está nesta etapa';
  return 'Leve até a etapa desejada';
}

export function useArrastePcp({raiz,mover,desabilitado,ordens}){
  const gesto=useRef(null);
  // Os títulos da tabela ficam imediatamente abaixo das abas, mesmo com quebra de linha.
  const carregado=!!ordens;
  useLayoutEffect(()=>{
    const painel=raiz.current;
    const abas=painel?.querySelector('.pc-tabs');
    if(!abas)return;
    const altura=new ResizeObserver(()=>painel.style.setProperty('--pc-altura-abas',abas.offsetHeight+'px'));
    altura.observe(abas);
    return ()=>altura.disconnect();
  },[raiz,carregado,desabilitado]);

  useLayoutEffect(()=>()=>gesto.current?.cancelar(),[]);
  // Uma atualização automática pode trazer nova versão enquanto o cartão está na mão.
  useLayoutEffect(()=>{
    const g=gesto.current;
    if(!g)return;
    const atual=ordens?.find(o=>o.id===g.ordem.id);
    if(desabilitado||!g.tr.isConnected||!movel(atual)||atual.versao!==g.ordem.versao||atual.etapa!==g.ordem.etapa)g.cancelar();
    else g.mover=mover;
  });

  function iniciar(e,ordem){
    const painel=raiz.current,tr=e.currentTarget;
    const {pointerId,pointerType,clientX:x,clientY:y}=e;
    if(!painel||gesto.current||desabilitado||!movel(ordem)||e.button!==0||e.isPrimary===false||
      e.target.closest('button,a,input,textarea,select,label,[contenteditable]')||
      (pointerType==='touch'&&!e.target.closest('.pc-grip')))return;

    const eventos=new AbortController();
    const opcoes={signal:eventos.signal,capture:true};
    const g=gesto.current={ordem,tr,cancelar,mover};
    const abas=painel.querySelectorAll('.pc-tabs button[data-etapa]');
    let cartao,anterior;

    function cancelar(){
      eventos.abort();
      gesto.current=null;
      if(tr.hasPointerCapture?.(pointerId))tr.releasePointerCapture(pointerId);
      if(!cartao)return;
      cartao.remove();
      tr.removeAttribute('data-pc-origem');
      for(const aba of abas)aba.removeAttribute('data-pc-soltar');
    }
    function destacar(aba){
      aba.dataset.pcSoltar=destinoValido(ordem,aba.dataset.etapa)?'livre':'bloqueado';
    }
    function iniciarCartao(){
      try{tr.setPointerCapture(pointerId);}catch{cancelar();return;}
      tr.dataset.pcOrigem='';
      for(const aba of abas)destacar(aba);
      cartao=document.createElement('div');
      cartao.className='pc-arraste-flutuante';
      cartao.setAttribute('aria-hidden','true');
      document.body.append(cartao);
    }
    // A captura mantém o gesto na linha. O destino vem do ponto real de soltura.
    function alvo(ev){
      const aba=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.pc-tabs button[data-etapa]');
      return aba&&!aba.disabled&&painel.contains(aba)?aba:null;
    }
    function arrastar(ev){
      if(ev.pointerId!==pointerId)return;
      if(ev.buttons===0||!tr.isConnected)return cancelar();
      if(!cartao){
        if(Math.hypot(ev.clientX-x,ev.clientY-y)<(pointerType==='touch'?9:5))return;
        iniciarCartao();
        if(!cartao)return;
      }
      if(ev.cancelable)ev.preventDefault();
      const aba=alvo(ev);
      if(aba!==anterior){
        if(anterior)destacar(anterior);
        anterior=aba;
        if(aba&&destinoValido(ordem,aba.dataset.etapa))aba.dataset.pcSoltar='aqui';
        cartao.textContent='O.S. '+ordem.numero+' · '+dica(ordem,aba?.dataset.etapa);
      }
      const px=Math.max(6,Math.min(ev.clientX-35,window.innerWidth-cartao.offsetWidth-6));
      const py=Math.max(6,Math.min(ev.clientY+20,window.innerHeight-cartao.offsetHeight-6));
      cartao.style.transform='translate('+px+'px,'+py+'px)';
    }
    function soltar(ev){
      if(ev.pointerId!==pointerId)return;
      const etapa=cartao&&tr.isConnected&&alvo(ev)?.dataset.etapa;
      cancelar();
      if(destinoValido(ordem,etapa))g.mover(ordem,etapa);
    }

    window.addEventListener('pointermove',arrastar,{...opcoes,passive:false});
    window.addEventListener('pointerup',soltar,opcoes);
    window.addEventListener('pointerdown',ev=>{if(ev.pointerId!==pointerId)cancelar();},opcoes);
    window.addEventListener('pointercancel',ev=>{if(ev.pointerId===pointerId)cancelar();},opcoes);
    tr.addEventListener('lostpointercapture',ev=>{if(ev.target===tr&&ev.pointerId===pointerId)cancelar();},opcoes);
    window.addEventListener('keydown',ev=>{if(ev.key==='Escape')cancelar();},opcoes);
    window.addEventListener('blur',cancelar,{signal:eventos.signal});
    window.addEventListener('pagehide',cancelar,opcoes);
    document.addEventListener('visibilitychange',cancelar,opcoes);
  }

  function abrirSeletor(e){
    if(desabilitado||!e.target.closest('.pc-grip'))return;
    const seletor=e.currentTarget.querySelector('.pc-badge select:enabled');
    seletor?.focus({preventScroll:true});
    try{seletor?.showPicker?.();}catch{/* O seletor focado continua acessível pelo teclado. */}
  }

  return {linha:ordem=>({
    'data-pc-movel':!desabilitado&&movel(ordem)?'':undefined,
    onPointerDown:e=>iniciar(e,ordem),
    onClick:abrirSeletor,
  })};
}
