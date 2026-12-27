import {useCallback,useEffect,useRef,useState} from 'react'
import {permitida,resumirMudancas} from '../lib/fabrica-visor.mjs'
import './fabrica-visor.css'

function soltar(fonte){
  fonte?.fluxo?.getTracks().forEach(t=>t.stop())
  if(fonte?.url) URL.revokeObjectURL(fonte.url)
}

export default function FabricaVisor({pedido,encerrar,verFicha}){
  const modal=useRef(null),video=useRef(null),arquivo=useRef(null),origem=useRef(null),versao=useRef(0)
  const [modo,modoEm]=useState(''),[aviso,avisar]=useState(''),[grade,dividir]=useState(1)
  const [postos,vincular]=useState({}),[mudanca,medir]=useState(null),[foco,escolher]=useState(0)
  const [aberto,abrir]=useState(true),[bem,selecionar]=useState(pedido.alvo)
  const [pronto,marcar]=useState(false)
  const limpar=useCallback(()=>{
    versao.current++
    soltar(origem.current)
    origem.current=null
    const v=video.current
    if(v){v.pause();v.srcObject=null;v.removeAttribute('src');v.load()}
  },[])
  const parar=useCallback(()=>{
    limpar()
    encerrar()
  },[limpar,encerrar])
  useEffect(()=>{
    const pararOculto=()=>{if(document.hidden&&origem.current)parar()}
    document.addEventListener('visibilitychange',pararOculto)
    window.addEventListener('pagehide',parar)
    const t=setTimeout(parar,15*60*1000)
    return ()=>{
      clearTimeout(t);document.removeEventListener('visibilitychange',pararOculto)
      window.removeEventListener('pagehide',parar);limpar()
    }
  },[parar,limpar])
  useEffect(()=>{
    abrir(true);selecionar(pedido.alvo)
    escolher(p=>{const i=Object.keys(postos).find(i=>postos[i]===pedido.alvo);return i===undefined?p:+i})
    // O alvo muda apenas quando a pessoa abre outra ficha.
  },[pedido]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if(aberto)modal.current.showModal()
    else modal.current.close()
  },[aberto])
  useEffect(()=>{
    if(!modo||!pronto)return
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=96
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    if(!ctx)return
    let anterior=null,instante=-1
    const timer=setInterval(()=>{
      const el=video.current
      if(!el||el.paused||el.seeking||el.ended||el.readyState<2||el.currentTime===instante){
        anterior=null;medir(null);return
      }
      try{
        ctx.drawImage(el,0,0,96,96)
        const atual=ctx.getImageData(0,0,96,96).data
        medir(resumirMudancas(anterior,atual,grade))
        instante=el.currentTime;anterior=atual
      }catch{anterior=null;medir(null)}
    },800)
    return ()=>{clearInterval(timer);anterior=null;ctx.clearRect(0,0,96,96)}
  },[grade,modo,pronto])
  async function abrirFonte(file){
    if(origem.current)return
    const seq=++versao.current
    avisar('');marcar(false);medir(null)
    try{
      if(!file){
        const fluxo=await navigator.mediaDevices.getDisplayMedia({
          video:{frameRate:{ideal:6,max:12}},audio:false,monitorTypeSurfaces:'exclude',
          selfBrowserSurface:'exclude',surfaceSwitching:'exclude',systemAudio:'exclude'
        })
        if(seq!==versao.current||document.hidden||!permitida(fluxo)){
          soltar({fluxo})
          if(seq===versao.current)avisar('Selecione somente a aba ou janela que exibe as câmeras.')
          return
        }
        origem.current={fluxo}
        fluxo.getVideoTracks()[0].addEventListener('ended',parar,{once:true})
        video.current.srcObject=fluxo
        modoEm('Janela compartilhada')
      }else{
        if(!['video/mp4','video/webm','video/quicktime'].includes(file.type))throw Error()
        origem.current={url:URL.createObjectURL(file)}
        video.current.src=origem.current.url
        modoEm('Gravação local')
      }
      await video.current.play()
    }catch{
      if(seq===versao.current){limpar();modoEm('');avisar(file?'Não foi possível reproduzir. Use MP4 ou WebM compatível com este navegador.':'Nenhuma janela foi aberta. Escolha a janela da central ou abra uma gravação local.')}
    }
  }
  const rotulo=i=>pedido.opcoes.find(o=>o.id===postos[i])?.nome
  const alteradas=mudanca?.filter(n=>n>=3).length
  const ativo=!!modo
  function mudarGrade(n){
    dividir(n);escolher(0);medir(null);vincular({})
  }
  return <>
    <dialog ref={modal} className="fv-eleven" aria-label="Movimento por câmera" onCancel={e=>{e.preventDefault();parar()}}>
      <header>
        <div><small>Direção · somente neste aparelho</small><h2>Movimento por câmera</h2></div>
        {ativo&&pronto&&<button onClick={()=>abrir(false)}>Voltar à fábrica</button>}
        <button className="fv-stop" onClick={parar}>{ativo?'Encerrar':'Fechar'}</button>
      </header>
      {!ativo&&<section>
        <h3>Abra a grade de câmeras</h3>
        <p>Na central autorizada, deixe visíveis só os canais da fábrica, sem menus. Selecione a aba ou janela dessa central. Também é possível examinar uma gravação.</p>
        <div className="fv-row">
          {navigator.mediaDevices?.getDisplayMedia&&<button className="fv-main" onClick={()=>abrirFonte(null)}>Escolher janela das câmeras</button>}
          <button onClick={()=>arquivo.current.click()}>Abrir gravação local</button>
          <input ref={arquivo} hidden type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)abrirFonte(f)}}/>
        </div>
        <p>Sem áudio, gravação ou envio de imagens. A análise termina ao sair da página, trocar de aba, encerrar ou completar 15 minutos.</p>
      </section>}
      {aviso&&<p role="alert">{aviso}</p>}
      {ativo&&<div className="fv-row"><b>{modo}</b>
        <select aria-label="Divisão da grade" value={grade} onChange={e=>mudarGrade(+e.target.value)}>{[1,2,3,4].map(i=><option value={i} key={i}>{i} × {i} · {i*i} {i===1?'quadro':'quadros'}</option>)}</select>
        <span>{mudanca?alteradas+' de '+mudanca.length+' com mudança visual':'Aguardando imagens em movimento'}</span>
      </div>}
      <div className="fv-view" hidden={!ativo}>
        <video muted playsInline ref={video} onLoadedData={()=>marcar(true)} onError={()=>{if(origem.current){limpar();modoEm('');avisar('Vídeo incompatível. Tente um MP4 ou WebM.')}}}/>
        {ativo&&<div className="fv-grid" style={{gridTemplateColumns:'repeat('+grade+', minmax(0, 1fr))',gridTemplateRows:'repeat('+grade+', minmax(0, 1fr))'}}>
          {Array.from({length:grade*grade},(_,i)=><button key={i} aria-label={'Quadro '+(i+1)} aria-pressed={foco===i}
          onClick={()=>{escolher(i);selecionar(postos[i]||pedido.alvo)}}><span className={mudanca?.[i]>=3?'fv-change':''}>{i+1} {rotulo(i)||''}</span></button>)}
        </div>}
      </div>
      {ativo&&<section>
        {modo==='Gravação local'&&<div className="fv-row"><button onClick={()=>{const v=video.current;if(v.paused)v.play().catch(()=>{});else v.pause()}}>Tocar ou pausar</button>
        <button onClick={()=>{video.current.currentTime=0;medir(null)}}>Voltar ao início</button></div>}
        <div className="fv-row"><b>Quadro {foco+1}</b>
          <select value={bem} aria-label="Máquina ou setor" onChange={e=>selecionar(e.target.value)}>
            <option value="">Escolha a máquina ou o setor</option>
            {pedido.opcoes.map(o=><option value={o.id} key={o.id}>{o.nome}</option>)}
          </select>
          <button className="fv-main" disabled={!bem} onClick={()=>vincular({...postos,[foco]:bem})}>Vincular nesta sessão</button>
          {rotulo(foco)&&<><button onClick={()=>{abrir(false);verFicha(postos[foco])}}>Ver ficha</button>
          <button onClick={()=>{vincular({...postos,[foco]:''});selecionar('')}}>Desvincular</button></>}
        </div>
        <p>{rotulo(foco)||'Sem vínculo'} · {mudanca?mudanca[foco]+'% da imagem mudou na última comparação.':'Aguardando comparação.'} O destaque indica mudança de pelo menos 3% da imagem. Luz e enquadramento também interferem. A leitura não mede peças, presença nem paradas.</p>
        <small>A numeração indica a posição na grade. Ao mudar a divisão, a ordem dos canais ou a fonte, refaça os vínculos. Encerre antes de mudar a fonte.</small>
      </section>}
    </dialog>
    {!aberto&&ativo&&<div className="fv-mini"><button onClick={()=>abrir(true)}>{modo} · ampliar</button><button className="fv-stop" onClick={parar}>Encerrar</button></div>}
  </>
}
