import {useRef, useState, useLayoutEffect, useEffect, useCallback} from 'react';
import {createPortal} from 'react-dom';
import {Bookmark, Expand, FoldVertical, Link2, List, Maximize, Minus, Move, Network, Plus, Save, Scan, Search, SlidersHorizontal, X} from 'lucide-react';
import {cores} from './organograma-motor.mjs';
import {Mapa} from './Organizar.jsx';
import ArvoreSetores from './ArvoreSetores.jsx';
import CartaoRH from './CartaoRH.jsx';
import {Imprimir} from './Impressao.jsx';
import {Gaveta, Personalizar, MinhasVisoes, Relacoes, alternar} from './PersonalizarVisao.jsx';
import './visao-mapa.css';

export default function VisaoMapa({p,setores,estado,detalhar,destacarId,ir,gerenciar,dataRH,resultados,reuniao,apresentar}){
  const {v,alterar,visiveis,expandidos,q,buscar,reabertura}=p;
  const c=v.campos;
  const livre=!v.lista&&(v.modo==='livre'||(v.modo==='auto'&&setores.some(s=>s.posicao)));
  const ref=useRef(null),pan=useRef(null),dialogo=useRef(null);
  const [aba,abrir]=useState('');
  const [alvo,selecionar]=useState('');
  const [largura,medir]=useState(0);
  const atual=visiveis.find(s=>s.id===alvo);
  const ativa=p.banco.itens.find(i=>i.id===p.ativa);
  const zoom=useCallback(n=>alterar({zoom:Math.max(.1,Math.min(2.5,n))}),[alterar]);
  const mover=useCallback(posicoes=>alterar({posicoes:{...v.posicoes,...posicoes}}),[alterar,v.posicoes]);
  const quadro=()=>ref.current?.querySelector('.ov-map-scroll,.ovp-janela');
  const posicao=()=>({x:quadro()?.scrollLeft||0,y:quadro()?.scrollTop||0});
  const fechar=()=>{abrir('');selecionar('');p.avisar('');};
  const todos=()=>{alterar({ocultos:[],nivel:0,filtro:''});buscar('');};
  function escolher(s){
    selecionar(s.id);
    abrir('setor');
    const cartao=ref.current?.querySelector('[data-setor="'+CSS.escape(s.id)+'"]');
    cartao?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  const atalho=escolher;
  const equipeVisivel = new Map(visiveis.flatMap(s=>s.equipe.map(a=>[a.id,a.nome])));
  const substitutos = c.cobertura && c.nomes && atual?.equipe.flatMap(a=>
    (a.substitutos||[]).filter(id=>equipeVisivel.has(id)).map(id=>a.nome+' · '+equipeVisivel.get(id)));
  function ajustar(){
    const tela=quadro(),mapa=tela?.firstElementChild;
    if(!mapa)return;
    const altura=Math.min(window.innerHeight*.8,window.innerHeight-100);
    zoom(Math.min(tela.clientWidth/mapa.offsetWidth,altura/mapa.offsetHeight,1));
    tela.scrollTo(0,0);
  }
  useLayoutEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const r=new ResizeObserver(()=>medir(el.clientWidth));
    r.observe(el);
    medir(el.clientWidth);
    return ()=>r.disconnect();
  },[reuniao,p.pronto]);
  useLayoutEffect(()=>{
    if(!reuniao||!dialogo.current)return;
    const el=dialogo.current;
    el.showModal();
    const antes=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow=antes;};
  },[reuniao,p.pronto]);
  useEffect(()=>{
    if(livre)return;
    const h=requestAnimationFrame(()=>quadro()?.scrollTo(v.enquadramento.x,v.enquadramento.y));
    return ()=>cancelAnimationFrame(h);
  },[livre,reabertura,v.enquadramento,reuniao]);
  function iniciar(e){
    if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('button, input, select, a'))return;
    const el=e.currentTarget;
    el.setPointerCapture(e.pointerId);
    pan.current={x:el.scrollLeft+e.clientX,y:el.scrollTop+e.clientY};
  }
  function arrastar(e){
    if(pan.current&&e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.scrollTo(pan.current.x-e.clientX,pan.current.y-e.clientY);
  }
  if(!p.pronto)return <p role="status">Abrindo visão…</p>;
  const editar=!reuniao&&gerenciar?gerenciar:undefined;
  const grafo=<section className="ov-canvas ovp" aria-label="Visão do organograma">
    <div className="ov-tools ovp-tools">
      {reuniao?<strong>Impresilk · {reuniao==='protegida'?'Reunião sem valores':'Organograma'}</strong>:<>
        <label className="ov-search"><Search/><input type="search" placeholder="Buscar no mapa" aria-label="Buscar no mapa" value={q} onChange={e=>buscar(e.target.value)}/></label>
        <select aria-label="Filtrar setores" value={v.filtro} onChange={e=>alterar({filtro:e.target.value})}>
          <option value="">Todos os setores</option>
          {c.alertas&&Object.entries(cores).map(([id,n])=><option key={id} value={id}>{n}</option>)}
          {c.cobertura&&<option value="postos">Posto sem cobertura</option>}
          {c.sugestoes&&<option value="proposta">Com proposta de setor</option>}
          {c.quantidades&&<option value="vazio">Sem pessoa vinculada</option>}
        </select>
        <button className="ov-btn" onClick={()=>alterar({modo:livre?'arvore':'livre',lista:false})}>{livre?<><Network/>Hierarquia</>:<><Move/>Mapa livre</>}</button>
        <button className="ov-btn" onClick={()=>alterar({lista:!v.lista})}><List/>{v.lista?'Ver mapa':'Ver em lista'}</button>
        <button className="ov-btn ovp-azul" onClick={()=>abrir('Personalizar')}><SlidersHorizontal/>Personalizar</button>
      </>}
      <button className="ov-btn" aria-pressed={v.expandido} onClick={()=>p.expandir(posicao())}>
        {v.expandido?<><FoldVertical/>Voltar à visão anterior</>:<><Expand/>Expandir tudo</>}
      </button>
      {!reuniao&&<>
        <button className="ov-btn ov-primary" onClick={()=>abrir('Salvar visão')}><Save/>Salvar visão</button>
        {!!visiveis.length&&<Imprimir setores={visiveis} setoresExpandidos={expandidos} campos={c}
          dataRH={c.datas?dataRH:''} mapaRef={ref}
          renderMapa={lista=><ArvoreSetores setores={lista} No={CartaoRH} campos={c} detalhar={()=>{}}/>}/>}
      </>}
      {reuniao&&<button className="ov-btn" onClick={()=>apresentar(false)}><X/>Sair da tela cheia</button>}
    </div>
    <div className="ovp-controles">
      {!reuniao&&<>
        <button className="ovp-link" onClick={()=>abrir('Minhas visões')}><Bookmark/>Minhas visões</button>
        <span>{ativa?.nome||v.modelo} · {visiveis.length} de {setores.length} setores</span>
        {visiveis.length<setores.length&&<button className="ovp-link" onClick={todos}>Mostrar todos os setores</button>}
      </>}
      <div className="ovp-zoom">
        {!livre&&!v.lista&&<>
          <button aria-label="Diminuir zoom" onClick={()=>zoom(v.zoom-.1)}><Minus/></button>
          <button title="Restaurar zoom" onClick={()=>zoom(1)}>{Math.round(v.zoom*100)}%</button>
          <button aria-label="Aumentar zoom" onClick={()=>zoom(v.zoom+.1)}><Plus/></button>
          <button onClick={ajustar}><Scan/>Ajustar à tela</button>
        </>}
        {!reuniao&&<button onClick={()=>apresentar(true)}><Maximize/>Tela cheia</button>}
      </div>
    </div>
    <div ref={ref}>
      {!visiveis.length?<p className="ovp-vazio">Nenhum setor nesta visão. Reveja a busca ou os filtros.</p>:
       livre?<Mapa key={reabertura} setores={visiveis} estado={estado} campos={c} No={CartaoRH}
         destacarId={alvo||destacarId} detalhar={atalho} ir={ir} podeOrganizar={!!editar}
         aoMoverPrivado={reuniao?undefined:mover} zoomInicial={v.zoom} aoZoom={zoom} enquadramento={p.ativa || v.enquadramento.x || v.enquadramento.y ? v.enquadramento : undefined} gerenciar={editar}/>:
       v.lista?<div className="ov-tree ovp-lista">{visiveis.map(s=><CartaoRH key={s.id} s={s} detalhar={atalho}/>)}</div>:
       <div className="ovp-janela" onPointerDown={iniciar} onPointerMove={arrastar} onLostPointerCapture={()=>{pan.current=null;}}>
         <div style={{container:'org / inline-size',width:largura?Math.max(largura,v.expandido?1060:0):'100%',zoom:v.zoom,margin:'auto'}}>
           <ArvoreSetores setores={visiveis} No={CartaoRH} campos={c} detalhar={atalho} destacarId={alvo||destacarId} gerenciar={editar}/>
         </div>
       </div>}
    </div>
    {aba&&<Gaveta titulo={aba==='setor'?atual?.nome||'Setor':aba} fechar={fechar}>
      {aba==='Personalizar'?<Personalizar p={p} setores={setores} resultados={resultados} tudo={todos}/>:
       aba==='setor'?atual&&<>
         <div className="ov-tree ovp-ficha"><CartaoRH s={atual} detalhar={fechar}/></div>
         {!reuniao&&!p.restrita&&<button className="ov-btn ov-primary" onClick={()=>{fechar();detalhar(atual);}}>Abrir ficha completa</button>}
         {!!substitutos?.length&&<><h3>Titular e substituto</h3>{substitutos.map(linha=><p key={linha}>{linha}</p>)}</>}
         <Relacoes s={atual} setores={visiveis} ir={escolher}/>
         {!reuniao&&!v.expandido&&<button className="ov-btn" onClick={()=>{alterar({recolhidos:alternar(v.recolhidos,alvo)});fechar();}}>
           {atual.resumido?'Abrir cartão':'Recolher cartão'}</button>}
         {editar&&<button className="ov-btn" onClick={()=>editar(atual)}><Link2/>Gerenciar vínculos</button>}
       </>:<MinhasVisoes p={p} posicao={posicao} fechar={fechar} salvando={aba==='Salvar visão'}/>}
    </Gaveta>}
  </section>;
  return reuniao?createPortal(<dialog ref={dialogo} className="ov ovp-reuniao" aria-label="Organograma em tela cheia" onCancel={()=>apresentar(false)}>{grafo}</dialog>,document.body):grafo;
}
