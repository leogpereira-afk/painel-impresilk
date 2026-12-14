import {useId, useRef, useState} from 'react';
import {ArrowLeft, Check, ChevronDown, Eye, Inbox, Search, X} from 'lucide-react';
import {normal} from '../../lib/calc/organizarEmail.js';

export default function SeletorCaixa({caixas, selecionada, escolher, bloqueado}){
  const janela=useRef(null), pesquisa=useRef(null);
  const titulo=useId();
  const [busca, filtrar]=useState('');
  const texto=normal(busca);
  const resultado=caixas.filter(c=>normal(c.nome+' '+c.email).includes(texto));
  function abrir(){
    janela.current.showModal();
    pesquisa.current.focus();
  }
  function mudar(caixa){
    janela.current.close();
    if(!bloqueado)escolher(caixa);
  }
  return <>
    <div className="em-direcao">
      {selecionada
        ? <span className="em-visualizacao" role="status"><Eye size={15} aria-hidden="true"/>Somente leitura</span>
        : <span className="em-visualizacao"><Inbox size={15} aria-hidden="true"/>Minha caixa</span>}
      {selecionada&&<button className="em-link" type="button" disabled={bloqueado} onClick={()=>escolher(null)}>
        <ArrowLeft size={15} aria-hidden="true"/>Minha caixa
      </button>}
      <button type="button" className="em-btn em-escolher" aria-haspopup="dialog" disabled={bloqueado} onClick={abrir}>
        Escolher caixa <ChevronDown size={15} aria-hidden="true"/>
      </button>
    </div>
    <dialog className="em-caixas" ref={janela} aria-labelledby={titulo} onClose={()=>filtrar('')}>
      <header>
        <h2 id={titulo}>Escolher caixa</h2>
        <button type="button" className="em-ico" aria-label="Fechar seletor de caixas" onClick={()=>janela.current.close()}><X size={18}/></button>
      </header>
      <p>Você pode consultar as outras caixas sem marcar as mensagens como lidas.</p>
      <label className="em-pesquisa"><Search size={17} aria-hidden="true"/>
        <input type="search" ref={pesquisa} value={busca} onChange={e=>filtrar(e.target.value)} aria-label="Buscar caixa por nome ou e-mail" placeholder="Buscar por nome ou e-mail"/>
      </label>
      <div className="em-opcoes-caixa">
        {resultado.map(c=>{
          const atual=selecionada?selecionada.id===c.id:c.propria;
          return <button key={c.id} type="button" aria-current={atual?'true':undefined} onClick={()=>mudar(c.propria?null:c)}>
            <span className="em-iniciais" aria-hidden="true">{(c.nome||c.email).trim().split(/\s+/).slice(0,2).map(n=>n.charAt(0)).join('').toUpperCase()}</span>
            <span><strong>{c.nome}{c.propria?' · Minha caixa':''}</strong><small>{c.email}</small></span>
            {atual&&<Check size={18} aria-hidden="true"/>}
          </button>;
        })}
        {!resultado.length&&<p role="status">Nenhuma caixa encontrada.</p>}
      </div>
    </dialog>
  </>;
}
