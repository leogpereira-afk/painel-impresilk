import {useState} from 'react';
import {ArrowRight,ArrowUpRight,BookOpen,FolderOpen,FileText} from 'lucide-react';
import Silk from '../../Silk.jsx';
import {buscar} from './modelo.js';

export function Figura({n}){
  if(!n)return <Silk decorative portrait/>;
  return <span className="mm-figura" aria-hidden="true" style={{backgroundPosition:((n-1)%3)*50+'% '+Math.floor((n-1)/3)*50+'%'}}/>;
}
function Acao({destino,links,ir,children,...props}){
  if(typeof destino==='number')return <button type="button" {...props} onClick={()=>ir(destino)}>{children}<ArrowRight size={16}/></button>;
  return <a {...props} href={links[destino]} rel="noopener noreferrer" target="_blank">{children}<ArrowUpRight size={16}/></a>;
}

export function Miniaturas({mapas,busca,atual,escolher}){
  const itens=mapas.map((m,i)=>({m,n:i+1})).filter(({m})=>buscar(m,busca));
  return <div className="mm-lista">
    {itens.length===0&&<p>Nenhum mapa encontrado. Tente um produto ou uma etapa.</p>}
    {itens.map(({m,n})=><button key={n} className="mm-item" aria-current={atual===n?'step':undefined} onClick={()=>escolher(n)}>
      <span className="mm-mini"><Figura n={m.figura}/></span>
      <span><small>{String(n).padStart(2,'0')} / Etapa {m.etapa}</small>{m.titulo}</span>
    </button>)}
  </div>;
}

function Conectores({total}){
  const porLado=total/2;
  return <svg className="mm-linhas" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({length:total},(_,i)=>{
      const y=100*((i%porLado)+.5)/porLado;
      const s=i<porLado?-1:1;
      return <path key={i} className={'mm-cor-'+i} d={'M50 50 C'+(50+s*9)+' 50 '+(50+s*6)+' '+y+' '+(50+s*15)+' '+y}
        stroke="var(--ramo)" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke"/>;
    })}
  </svg>;
}

function Procedimento({pop,voltar}){
  return <section className="mm-pop">
    <div>
      {pop.intro&&<p className="mm-resumo">{pop.intro}</p>}
      <h3>{pop.como}</h3>
      <ol>{pop.passos.map((texto,i)=><li key={i}>{texto}</li>)}</ol>
    </div>
    <div>
      <div className="mm-caso"><small>Na prática</small><h3>{pop.caso}</h3><p>{pop.resposta}</p></div>
      <h3>Antes de concluir</h3>
      {pop.conferir.map((item,i)=><label key={i}><input type="checkbox"/>{item}</label>)}
      <div className="mm-exercicio"><small>Exercício</small><p>{pop.pratica}</p></div>
      <div className="mm-atalhos"><button onClick={voltar}>Voltar ao mapa</button></div>
    </div>
  </section>;
}

export default function Slide({mapa:m,links,ir,teste,procedimento}){
  const [lendo,ler]=useState(false);
  function alternar(e){
    e.currentTarget.closest('.mm-visor')?.scrollTo(0,0);
    e.currentTarget.closest('.mm-slide')?.querySelector('.mm-ler')?.focus({preventScroll:true});
    ler(!lendo);
  }
  return <article className="mm-slide">
    <div className="mm-titulo">
      <div>
        <small>Etapa {m.etapa} <span>/</span> {m.tema}</small>
        <h2 aria-live="polite">{lendo?procedimento.titulo:m.titulo}</h2>
      </div>
      <div className="mm-documentos">
        {procedimento&&<button type="button" className="mm-ler" aria-expanded={lendo} onClick={alternar}><BookOpen size={16}/>{lendo?'Ver mapa':'Ler POP'}</button>}
        <a href={links['pop'+m.etapa]} target="_blank" rel="noopener noreferrer" title="Abrir POP no Google Drive"><ArrowUpRight size={16}/>{procedimento?'Drive':'Ler POP'}</a>
        <a href={links[m.pasta||'et'+m.etapa]} target="_blank" rel="noopener noreferrer"><FolderOpen size={16}/>Pasta</a>
      </div>
    </div>
    {lendo?<Procedimento pop={procedimento} voltar={alternar}/>:<>
    <p className="mm-resumo">{m.resumo}</p>
    <div className="mm-diagrama" style={{'--por-lado':m.ramos.length/2}}>
      <Conectores total={m.ramos.length}/>
      <div className="mm-centro"><Figura n={m.figura}/><b>{m.rotulo}</b></div>
      {m.ramos.map((r,i)=><Acao key={i} className={'mm-ramo mm-cor-'+i+(i<m.ramos.length/2?' mm-esq':'')}
        destino={r.destino} ir={ir} links={links}>
        <span className="mm-circulo"><Figura n={r.figura}/></span>
        <span className="mm-textos"><strong><i>{String(i+1).padStart(2,'0')}</i>{r.nome}</strong>
          {r.itens.map((linha,k)=><span key={k}>{linha}</span>)}
        </span>
      </Acao>)}
    </div>
    <div className="mm-dica"><Silk portrait decorative/><p>{m.dica}</p></div>
    <div className="mm-atalhos">
      {m.etapa==='10'&&<button onClick={teste} className="mm-iniciar"><FileText size={15}/>Responder aqui</button>}
      {m.atalhos.map((a,i)=><Acao key={i} ir={ir} links={links} destino={a.destino}>{a.nome}</Acao>)}
    </div>
    </>}
  </article>;
}
