import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {BookOpen,CheckSquare,ChevronLeft,ChevronRight,Folder,Maximize,Minimize,Minus,Network,PanelLeft,Plus,Presentation,Search,X} from 'lucide-react';
import {chamarComercial} from '../../../services/comercial.js';
import {carregarEdicao,guardarPosicao,lerPosicao} from './modelo.js';
import Slide,{Miniaturas} from './Slide.jsx';
import Teste from './Teste.jsx';
import './mapas.css';

function Controle({nome,children,...props}){
  return <button type="button" title={nome} aria-label={nome} {...props}>{children}</button>;
}

function Livro({dados,usuario,fechar}){
  const {mapas,questoes,links}=dados;
  const [n,setN]=useState(()=>lerPosicao(dados,usuario));
  const treino=useRef(n);
  const [lendo,ler]=useState(false);
  const [zoom,setZoom]=useState(100);
  const [aberto,mostrarLista]=useState(false);
  const [busca,filtrar]=useState('');
  const [tela,telaCheia]=useState(false);
  const [modo,mudar]=useState('mapas');
  const [prova,responder]=useState({indice:0,respostas:[]});
  const painel=useRef(null),visor=useRef(null),input=useRef(null),toque=useRef(null);
  const teste=modo==='teste',revisao=modo==='revisao';
  const inicio=n===1,fim=n===mapas.length;
  const tamanho=teste?questoes.length:mapas.length;
  const passo=teste?Math.min(prova.indice+1,tamanho):n;
  const m=mapas[n-1];

  useEffect(()=>{
    function atualizar(){telaCheia(document.fullscreenElement===painel.current);}
    document.addEventListener('fullscreenchange',atualizar);
    return ()=>document.removeEventListener('fullscreenchange',atualizar);
  },[]);
  useEffect(()=>{
    if(!aberto)return;
    input.current?.focus();
    painel.current?.querySelector('[aria-current="step"]')?.scrollIntoView({block:'nearest'});
  },[aberto]);
  useLayoutEffect(()=>{
    const v=visor.current;
    v.scrollTo(0,0);
    v.focus({preventScroll:true});
  },[n,modo,prova.indice]);
  async function ampliar(){
    if(document.fullscreenElement===painel.current){await document.exitFullscreen();return;}
    if(tela){telaCheia(false);return;}
    try{await painel.current.requestFullscreen();}
    catch{telaCheia(true);}
  }
  function listar(sim){
    mostrarLista(sim);filtrar('');
    if(!sim)visor.current?.focus({preventScroll:true});
  }
  function ir(numero,origem=revisao?'revisao':'mapas'){
    if(numero<1||numero>mapas.length)return;
    listar(false);
    ler(false);
    visor.current?.scrollTo(0,0);
    mudar(origem);
    setN(numero);
    if(origem==='mapas'){
      treino.current=numero;
      guardarPosicao(dados,usuario,numero);
    }
  }
  function testeAqui(){listar(false);mudar('teste');}
  function mover(delta){
    if(teste){
      const i=prova.indice;
      if(i+delta<0||i+delta>questoes.length||(delta>0&&prova.respostas[i]===undefined))return;
      responder({...prova,indice:i+delta});
    }else ir(n+delta,revisao?'revisao':'mapas');
  }
  function tecla(e){
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.key==='Escape'&&aberto){e.preventDefault();listar(false);return;}
    if(aberto||e.target.type==='search')return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();mover(e.key==='ArrowRight'?1:-1);
    }else if(!teste&&['Home','End'].includes(e.key)){
      e.preventDefault();ir(e.key==='Home'?1:mapas.length);
    }
  }
  function gesto(e){
    const inicio=toque.current,fim=e.changedTouches[0];
    toque.current=null;
    if(!inicio||zoom!==100||teste||aberto||e.touches.length)return;
    const dx=fim.clientX-inicio.clientX;
    if(Math.abs(dx)>65&&Math.abs(dx)>2*Math.abs(fim.clientY-inicio.clientY))mover(dx<0?1:-1);
  }
  return <div ref={painel} className={'mm-livro'+(tela?' mm-cheia':'')} onKeyDown={tecla}>
    <header className="mm-topo">
      <span className="mm-marca"><Network size={20}/>Mapas Mentais</span>
      <div className="mm-modos">
        <button aria-expanded={aberto} aria-label="Consulta rápida" onClick={()=>listar(!aberto)}><Search size={16}/><span>Consulta</span></button>
        <button aria-pressed={!teste&&!aberto} onClick={()=>ir(treino.current,'mapas')}><Presentation size={17}/>Treinamento</button>
        <button aria-pressed={teste&&!aberto} onClick={testeAqui}><CheckSquare size={16}/>{revisao?'Voltar ao teste':'Teste'}</button>
      </div>
      <div className="mm-controles">
        <Controle nome={tela?'Sair da tela cheia':'Tela cheia'} onClick={ampliar}>{tela?<Minimize/>:<Maximize/>}</Controle>
        <Controle nome="Fechar mapas" onClick={fechar}><X/></Controle>
      </div>
    </header>
    <div className="mm-conteudo">
      {aberto&&<aside className="mm-indice" aria-label="Consulta por assunto">
        <div className="mm-pesquisa"><Search size={17}/><input type="search" aria-label="Buscar nos mapas" placeholder="Buscar nos mapas" ref={input}
          value={busca} onChange={e=>filtrar(e.target.value)}/>
          <Controle nome="Recolher miniaturas" onClick={()=>listar(false)}><X size={17}/></Controle>
        </div>
        <div className="mm-recursos">
          <a href={links.guia} target="_blank" rel="noopener noreferrer"><BookOpen size={16}/>Guia</a>
          <a href={links.home} target="_blank" rel="noopener noreferrer"><Folder size={16}/>Pasta Comercial</a>
        </div>
        <Miniaturas mapas={mapas} busca={busca} atual={n} escolher={num=>ir(num)}/>
      </aside>}
      <section className="mm-visor" ref={visor} tabIndex={-1} aria-label={teste?'Teste prático':'Apresentação'}
        onTouchStart={e=>{toque.current=e.touches.length===1?e.touches[0]:null;}} onTouchEnd={gesto} onTouchCancel={()=>{toque.current=null;}}>
        <div className="mm-quadro" key={modo+(teste?prova.indice:n)} style={{'--zoom':zoom/100}}>
          {teste?<Teste questoes={questoes} estado={prova} alterar={responder} revisar={numero=>ir(numero,'revisao')}/>:
           <Slide mapa={m} lendo={lendo} ler={ler} procedimento={dados.procedimentos?.[m.etapa]} links={links} ir={num=>ir(num,modo)} teste={testeAqui}/>}
        </div>
      </section>
    </div>
    <div className="mm-progresso" role="progressbar" aria-label={teste?'Questão atual':'Mapa atual'} aria-valuemin={1} aria-valuemax={tamanho} aria-valuenow={passo}>
      <span style={{width:(100*passo/tamanho)+'%'}}/>
    </div>
    <footer className="mm-base">
      <div className="mm-controles">
        <Controle nome="Miniaturas" aria-expanded={aberto} onClick={()=>listar(!aberto)}><PanelLeft/></Controle>
        <button onClick={()=>ir(1)} className="mm-inicio" title="Mapa central" aria-label="Mapa central"><Network size={17}/><span>Mapa central</span></button>
        <a href={links.guia} target="_blank" rel="noopener noreferrer" aria-label="Guia prático" title="Guia prático"><BookOpen size={17}/><span>Guia</span></a>
        <a href={links.home} target="_blank" rel="noopener noreferrer" aria-label="Pasta Comercial" title="Pasta Comercial"><Folder size={17}/></a>
      </div>
      <div className="mm-navegar">
        {!teste&&<Controle nome="Mapa anterior" disabled={inicio} onClick={()=>mover(-1)}><ChevronLeft/></Controle>}
        <span>{passo} / {tamanho}</span>
        {!teste&&<Controle nome="Próximo mapa" disabled={fim} onClick={()=>mover(1)}><ChevronRight/></Controle>}
      </div>
      <div className="mm-controles">
        <Controle nome="Reduzir" disabled={zoom<=80} onClick={()=>setZoom(zoom-20)}><Minus/></Controle>
        <Controle className="mm-escala" nome="Restaurar zoom" onClick={()=>setZoom(100)}>{zoom}%</Controle>
        <Controle nome="Ampliar" disabled={zoom>=180} onClick={()=>setZoom(zoom+20)}><Plus/></Controle>
      </div>
    </footer>
  </div>;
}

export default function MapasMentais({usuario,fechar}){
  const dialogo=useRef(null);
  const [dados,carregar]=useState(null),[falhou,falhar]=useState(false),[tentativa,repetir]=useState(0);
  useLayoutEffect(()=>{
    const el=dialogo.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const ctl=new AbortController();
    chamarComercial('mapasMentais',{},ctl.signal).then(carregarEdicao).then(d=>{if(!ctl.signal.aborted)carregar(d);})
      .catch(()=>{if(!ctl.signal.aborted)falhar(true);});
    return ()=>ctl.abort();
  },[tentativa]);
  return createPortal(<dialog className="mm-modal" ref={dialogo} aria-label="Mapas Mentais do Comercial"
    onCancel={e=>{e.preventDefault();fechar();}}>
    {dados?<Livro dados={dados} usuario={usuario} fechar={fechar}/>:<div className="mm-espera">
      <Network size={32}/>
      <p role="status">{falhou?'Não foi possível abrir os mapas. Confira sua conexão e o acesso ao Comercial.':'Abrindo os mapas do Comercial…'}</p>
      {falhou&&<button onClick={()=>{falhar(false);repetir(tentativa+1);}}>Tentar novamente</button>}
      <button onClick={fechar}>Fechar</button>
    </div>}
  </dialog>,document.body);
}
