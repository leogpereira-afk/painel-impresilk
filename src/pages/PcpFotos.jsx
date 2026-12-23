import {useEffect,useRef,useState} from 'react';
import {Camera,ChevronDown,ChevronLeft,ChevronRight,Expand,ImagePlus,Upload,X} from 'lucide-react';
import {ETAPAS_PCP,momentoPcp} from '../lib/pcp-comercial.js';
import './PcpFotos.css';

const rotulo=n=>n===1?'1 foto':n+' fotos';
const sessao=e=>e?.status===401||e?.status===403;
const falha='Não foi possível ler a foto. Escolha outra imagem.';

// Recria os pixels sem transmitir o arquivo original, a localização EXIF
// ou o nome no dispositivo. Uma imagem por vez limita a memória no celular.
async function compactar(arquivo){
  if(!/^image\/(jpe?g|png|webp|heic|heif|avif)$/i.test(arquivo.type))throw Error('Selecione uma foto em JPG, PNG, WebP, AVIF ou HEIC.');
  if(arquivo.size>25*1024*1024)throw Error('Selecione uma foto de até 25 MB.');
  const img=await new Promise((resolve,reject)=>{
    const leitor=new FileReader(),foto=new Image();
    foto.onload=()=>resolve(foto);
    leitor.onerror=foto.onerror=()=>reject(Error(falha));
    leitor.onload=()=>{foto.src=leitor.result;};
    leitor.readAsDataURL(arquivo);
  });
  const escala=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*escala));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*escala));
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const qualidade of [0.83,0.74,0.63,0.5]){
    const imagem=canvas.toDataURL('image/jpeg',qualidade);
    if(imagem.startsWith('data:image/jpeg;base64,')&&imagem.length<=1000000)return imagem;
  }
  throw Error('A imagem ficou muito grande. Selecione uma foto menor.');
}

export function BotaoFotos({ordem,abrir}){
  const n=ordem.totalFotos;
  const titulo=ordem.podeAnotar?'Fotos da O.S. '+ordem.numero+(n!=null?' ('+n+')':''):'Fotos indisponíveis até confirmar o vínculo da O.S.';
  return <button type="button" className="pcf-atalho" aria-label={titulo} title={titulo} aria-haspopup="dialog"
    data-anexos={!!n||undefined} onClick={abrir} disabled={!ordem.podeAnotar}>
    <Camera size={15} aria-hidden="true"/>{n>0&&<span>{n>99?'99+':n}</span>}
  </button>;
}

function Visor({fotos,ordem,consultar,aoErroSessao}){
  const [selecao,selecionar]=useState('');
  const [foto,mostrar]=useState(null);
  const [erro,falhou]=useState(false);
  const [rodada,tentar]=useState(0);
  const modal=useRef(null);
  const indice=Math.max(0,fotos.findIndex(f=>f.id===selecao));
  const meta=fotos[indice],fotoId=meta.id,id=ordem.id;
  const mover=passo=>selecionar(fotos[(indice+passo+fotos.length)%fotos.length].id);
  useEffect(()=>{
    const ctrl=new AbortController();
    falhou(false);
    mostrar(null);
    consultar({action:'foto',id,fotoId},ctrl.signal).then(r=>{
      if(ctrl.signal.aborted)return;
      if(r.foto?.id!==fotoId||!r.foto?.imagem?.startsWith('data:image/jpeg;base64,'))throw Error();
      mostrar(r.foto);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(sessao(e))aoErroSessao(e);
      else falhou(true);
    });
    return ()=>ctrl.abort();
  },[id,fotoId,consultar,aoErroSessao,rodada]);

  const legenda=<figcaption>
    {meta.observacao&&<p>{meta.observacao}</p>}
    <small>{meta.autor} · {ETAPAS_PCP[meta.etapa]||meta.etapa} · {momentoPcp(meta.em)}</small>
  </figcaption>;
  const imagem=erro?<p role="alert">Foto indisponível. <button type="button" onClick={()=>tentar(n=>n+1)}>Tentar novamente</button></p>:
    foto?.id===fotoId?<img src={foto.imagem} alt={meta.observacao||'Foto '+(indice+1)+' da O.S. '+ordem.numero}
      onError={()=>falhou(true)}/>:<p role="status">Abrindo foto…</p>;
  const navegacao=fotos.length>1&&<div className="pcf-paginas">
    <button type="button" aria-label="Foto anterior" onClick={()=>mover(-1)}><ChevronLeft size={18}/></button>
    <span aria-live="polite">{indice+1} / {fotos.length}</span>
    <button type="button" aria-label="Próxima foto" onClick={()=>mover(1)}><ChevronRight size={18}/></button>
  </div>;
  return <>
    <figure>
      {erro||foto?.id!==fotoId?<div className="pcf-quadro">{imagem}</div>:
        <button type="button" className="pcf-quadro" aria-label="Ampliar foto" onClick={()=>modal.current.showModal()}>
          {imagem}<span><Expand size={15}/></span>
        </button>}
      {legenda}
      {navegacao}
    </figure>
    <dialog className="pcf-modal" ref={modal} aria-label={'Fotos da O.S. '+ordem.numero}
      onCancel={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>{
        if(e.key==='ArrowLeft')mover(-1);
        if(e.key==='ArrowRight')mover(1);
      }}>
      <div><header>O.S. {ordem.numero}<button type="button" className="pc-icon" aria-label="Fechar foto" onClick={()=>modal.current.close()}><X size={18}/></button></header>
        <figure><div className="pcf-quadro">{imagem}</div>{legenda}{navegacao}</figure>
      </div>
    </dialog>
  </>;
}

export function FotosPcp({ordem,consultar,aoErroSessao,aoAtualizar,iniciarAberto,aoEnviar}){
  const [aberto,expandir]=useState(!!iniciarAberto);
  const [fotos,guardar]=useState(null);
  const [pendentes,preparar]=useState([]);
  const [erro,falhou]=useState('');
  const [status,informar]=useState('');
  const [ocupado,ocupar]=useState(false);
  const [falhaLista,indisponivel]=useState(false);
  const [rodada,reler]=useState(0);
  const camera=useRef(null),galeria=useRef(null),controle=useRef(null);
  const {id,versao,totalFotos,podeAnotar,etapa}=ordem;
  const n=fotos?.length??totalFotos;
  const editar=podeAnotar&&etapa!=='finalizado'&&!!versao;
  useEffect(()=>()=>controle.current?.abort(),[]);
  useEffect(()=>{
    if(!aberto||!podeAnotar)return;
    const ctrl=new AbortController();
    indisponivel(false);
    consultar({action:'fotos',id},ctrl.signal).then(r=>{
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(r?.fotos))throw Error();
      guardar(r.fotos);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(sessao(e))aoErroSessao(e);
      else indisponivel(true);
    });
    return ()=>ctrl.abort();
  },[aberto,podeAnotar,id,totalFotos,consultar,aoErroSessao,rodada]);

  if(!podeAnotar)return null;
  function iniciar(){
    if(controle.current)return;
    const ctrl=new AbortController();
    controle.current=ctrl;
    ocupar(true);aoEnviar?.(true);
    falhou('');informar('');
    return ctrl;
  }
  function concluir(){
    controle.current=null;
    ocupar(false);aoEnviar?.(false);
  }
  async function escolher(e){
    const arquivos=Array.from(e.target.files||[]);
    e.target.value='';
    if(!arquivos.length)return;
    if(arquivos.length+pendentes.length>10){falhou('Selecione até 10 fotos por envio.');return;}
    const ctrl=iniciar();
    if(!ctrl)return;
    try{
      for(const [i,arquivo] of arquivos.entries()){
        informar('Preparando foto '+(i+1)+' de '+arquivos.length+'…');
        try{
          const imagem=await compactar(arquivo);
          if(ctrl.signal.aborted)return;
          const nova={imagem,observacao:'',fotoId:crypto.randomUUID()};
          preparar(itens=>[...itens,nova]);
        }catch(e){
          if(ctrl.signal.aborted)return;
          falhou('Foto '+(i+1)+' · '+(e.message||falha));
        }
      }
    }finally{informar('');concluir();}
  }
  async function enviar(){
    if(!editar||!pendentes.length)return;
    const ctrl=iniciar();
    if(!ctrl)return;
    let enviados=0;
    try{
      for(const foto of pendentes){
        informar('Enviando foto '+(enviados+1)+' de '+pendentes.length+'…');
        const r=await consultar({action:'anexar',id,versao,...foto},ctrl.signal);
        if(ctrl.signal.aborted)return;
        if(!r?.ok||r.id!==foto.fotoId)throw Error();
        enviados++;
        preparar(itens=>itens.filter(f=>f.fotoId!==foto.fotoId));
      }
    }catch(e){
      if(sessao(e))aoErroSessao(e);
      else falhou(e.status===409?'A O.S. mudou. Confira a etapa e os anexos antes de tentar novamente.':
        e.status===400?e.message:'Não foi possível confirmar o envio. Confira os anexos e tente novamente.');
    }finally{
      if(!ctrl.signal.aborted){
        informar(enviados?enviados===1?'1 foto anexada.':enviados+' fotos anexadas.':'');
        reler(i=>i+1);
        aoAtualizar?.();
      }
      concluir();
    }
  }
  return <details className="pcf-fotos" open={aberto} onToggle={e=>expandir(e.currentTarget.open)}>
    <summary><Camera size={16}/>Fotos da O.S.{n!=null&&<b>{n}</b>}<ChevronDown size={15}/></summary>
    {aberto&&<>
      {editar&&<div className="pcf-origem">
        <input type="file" accept="image/*" hidden capture="environment" ref={camera} onChange={escolher} aria-label="Foto da câmera"/>
        <input type="file" accept="image/*" hidden multiple ref={galeria} onChange={escolher} aria-label="Selecionar imagens"/>
        <button type="button" disabled={ocupado} onClick={()=>camera.current.click()}><Camera size={16}/>Tirar foto</button>
        <button type="button" disabled={ocupado} onClick={()=>galeria.current.click()}><ImagePlus size={16}/>Escolher fotos</button>
      </div>}
      {pendentes.map((f,i)=><div key={f.fotoId} className="pcf-pendente">
        <img src={f.imagem} alt={'Prévia da foto '+(i+1)}/>
        <textarea disabled={ocupado} aria-label={'Observação da foto '+(i+1)} rows={2} maxLength={500} value={f.observacao}
          placeholder="Observação opcional" onChange={e=>{
            const observacao=e.target.value;
            preparar(itens=>itens.map(item=>item===f?{...item,observacao}:item));
          }}/>
        <button type="button" disabled={ocupado} aria-label={'Retirar foto '+(i+1)+' da seleção'}
          onClick={()=>preparar(itens=>itens.filter(item=>item!==f))}><X size={16}/></button>
      </div>)}
      {!!pendentes.length&&editar&&<button className="pcf-enviar" type="button" disabled={ocupado} onClick={enviar}>
        <Upload size={15}/>Anexar {rotulo(pendentes.length)} · {ETAPAS_PCP[etapa]}</button>}
      {status&&<p role="status">{status}</p>}
      {erro&&<p role="alert">{erro}</p>}
      {falhaLista?<p role="alert">Fotos indisponíveis. <button type="button" onClick={()=>reler(i=>i+1)}>Tentar novamente</button></p>:
        !fotos?<p role="status">Consultando fotos…</p>:fotos.length?
          <Visor key={fotos[0].id} fotos={fotos} ordem={ordem} consultar={consultar} aoErroSessao={aoErroSessao}/>:
          !pendentes.length&&<p>Nenhuma foto anexada.</p>}
    </>}
  </details>;
}
