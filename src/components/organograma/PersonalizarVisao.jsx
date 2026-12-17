import {useState, useEffect, useRef} from 'react';
import {Check, Copy, Pencil, Star, Trash2, X} from 'lucide-react';
import {gruposCampos, modelos, profundidade, chaveEquipe, chaveLigacao} from './visoes-pessoais.mjs';
import {listarVinculos} from './multivinculos.mjs';

export const alternar=(lista,id)=>lista.includes(id)?lista.filter(k=>k!==id):[...lista,id];
const tipos={principal:'Chefia principal',funcional:'Chefia funcional',lateral:'Colaboração'};
const seta=v=>v.tipo==='lateral'?' ↔ ':' → ';

export function Gaveta({titulo,fechar,children}){
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="ovp-gaveta" ref={ref} aria-label={titulo} onCancel={fechar}
    onClick={e=>{if(e.target===e.currentTarget && e.clientX<ref.current.getBoundingClientRect().left)fechar();}}>
    <header><h2>{titulo}</h2><button className="ov-icon" aria-label="Fechar painel" onClick={fechar}><X/></button></header>
    <div className="ovp-conteudo">{children}</div>
    <footer><button className="ov-btn ov-primary" onClick={fechar}><Check/>Concluir</button></footer>
  </dialog>;
}

export function Personalizar({p,setores,resultados,tudo}){
  const {v,alterar,chaves}=p;
  const indice=new Map(setores.map(s=>[s.id,s]));
  const niveis=Math.max(1,...setores.map(s=>profundidade(s,indice)));
  function incluir(tipo,id,label){
    return <label key={tipo+id}><input type="checkbox" checked={!v[tipo].includes(id)} disabled={!id}
      onChange={()=>alterar({[tipo]:alternar(v[tipo],id)})}/>{label}</label>;
  }
  return <>
    <p>As escolhas valem só para esta visão. Nenhuma pessoa será inativada.</p>
    <div className="ovp-modelos">{Object.keys(modelos).map(nome=>
      <button key={nome} className="ov-btn" aria-pressed={nome===v.modelo}
        onClick={()=>alterar({modelo:nome,campos:{...modelos[nome]},filtro:''})}>{nome}</button>)}</div>
    <details>
      <summary>Setores, níveis e pessoas · {p.visiveis.length}/{setores.length}</summary>
      <button onClick={tudo} className="ov-btn">Mostrar todos os setores</button>
      <label>Até o nível<select value={v.nivel} onChange={e=>alterar({nivel:Number(e.target.value)})}>
        <option value="0">Todos</option>
        {Array.from({length:niveis},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
      </select></label>
      {setores.map(s=><div key={s.id} className="ovp-escolha">
        {incluir('ocultos',s.id,s.nome)}
        {!!(s.equipe.length||s.equipes?.length)&&<details><summary>Escolher equipe e pessoas</summary>
          {s.equipes?.map(g=>incluir('equipes',chaveEquipe(s,g),'Equipe · '+g.nome))}
          {s.equipe.map(a=>incluir('pessoas',chaves.get(a.id),a.nome))}
        </details>}
      </div>)}
    </details>
    {gruposCampos.map(([grupo,itens],i)=><details key={grupo} open={i<2}>
      <summary>{grupo}</summary>
      {Object.entries(itens).filter(([id])=>resultados||!['salarios','entregas','vendas'].includes(id))
        .map(([id,nome])=><label key={id}>
          <input type="checkbox" checked={v.campos[id]} onChange={()=>alterar({
            campos:{...v.campos,[id]:!v.campos[id]},modelo:'Personalizado',filtro:''
          })}/>{nome}
        </label>)}
    </details>)}
    <details><summary>Ligações individuais</summary>
      {listarVinculos(setores).map(l=>incluir('ligacoes',chaveLigacao(l),
        indice.get(l.origemId).nome+seta(l)+indice.get(l.destinoId).nome+' · '+tipos[l.tipo]))}
    </details>
    <button className="ov-btn" onClick={()=>p.abrir(null)}>Restaurar visão completa</button>
  </>;
}

export function MinhasVisoes({p,posicao,fechar,salvando}){
  const {banco,ativa,abrir,gravar,erro}=p;
  const atual=banco.itens.find(i=>i.id===ativa);
  const [nome,escrever]=useState(salvando&&atual?atual.nome:'');
  const [editar,selecao]=useState(null);
  function concluir(e){
    e.preventDefault();
    if(!nome.trim())return;
    if(editar){
      if(banco.itens.some(i=>i.id!==editar.id&&i.nome.toLowerCase()===nome.trim().toLowerCase())){
        p.avisar('Esse nome já está em uso.');return;
      }
      const item={...editar,nome:nome.trim()};
      if(gravar(banco.itens.some(i=>i.id===editar.id)?banco.itens.map(i=>i.id===editar.id?item:i):[...banco.itens,item])){
        selecao(null);escrever('');
      }
    }else if(p.salvar(nome,atual?.nome===nome?ativa:null,posicao()))fechar();
  }
  function excluir(i){
    if(!window.confirm('Excluir a visão “'+i.nome+'” deste navegador?'))return;
    if(gravar(banco.itens.filter(j=>j.id!==i.id),banco.padrao===i.id?'':banco.padrao)){
      if(ativa===i.id)abrir(null);
      selecao(null);escrever('');
    }
  }
  return <>
    <p>Suas visões ficam nesta conta e neste navegador. Ao abrir, os dados são consultados de novo.</p>
    <form onSubmit={concluir}>
      <label>Nome da visão<input maxLength={64} value={nome} required placeholder="Reunião da equipe" onChange={e=>escrever(e.target.value)}/></label>
      <button className="ov-btn ov-primary" disabled={!nome.trim()}>{editar?'Confirmar nome':atual?.nome===nome?'Atualizar visão':'Salvar como'}</button>
      {editar&&<button type="button" className="ov-btn" onClick={()=>{selecao(null);escrever('');}}>Cancelar</button>}
    </form>
    {erro&&<p role="alert">{erro}</p>}
    <h3>Minhas visões</h3>
    {!banco.itens.length&&<p>Ainda não há visões salvas.</p>}
    {banco.itens.map(i=>{
      const padrao=banco.padrao===i.id;
      return <div key={i.id} className="ovp-salva">
        <button className="ov-btn" aria-pressed={i.id===ativa} onClick={()=>{abrir(i);fechar();}}>{i.nome}</button>
        <button className="ov-icon" aria-label={padrao?'Retirar padrão':'Definir como padrão'} title={padrao?'Retirar padrão':'Definir como padrão'} onClick={()=>gravar(banco.itens,padrao?'':i.id)}><Star fill={padrao?'currentColor':'none'}/></button>
        <button className="ov-icon" aria-label="Renomear" title="Renomear" onClick={()=>{selecao(i);escrever(i.nome);}}><Pencil/></button>
        <button className="ov-icon" aria-label="Duplicar" title="Duplicar" onClick={()=>{selecao({...i,id:crypto.randomUUID()});escrever(i.nome.slice(0,56)+' · cópia');}}><Copy/></button>
        <button className="ov-icon" aria-label="Excluir visão" title="Excluir visão" onClick={()=>excluir(i)}><Trash2/></button>
      </div>;
    })}
    <button className="ov-btn" onClick={()=>{abrir(null);fechar();}}>Visão original</button>
  </>;
}

export function Relacoes({s,setores,ir}){
  const links=listarVinculos(setores).filter(l=>l.origemId===s.id||l.destinoId===s.id);
  return <>
    <h3>{links.length} {links.length===1?'ligação':'ligações'}</h3>
    {links.map(l=>{
      const inicio=l.origemId===s.id;
      const outro=setores.find(a=>a.id===(inicio?l.destinoId:l.origemId));
      return <button key={chaveLigacao(l)} className="ov-btn ovp-ligacao" onClick={()=>ir(outro)}>
        <span>{inicio?s.nome:outro.nome}{seta(l)}{inicio?outro.nome:s.nome}</span>
        <small>{tipos[l.tipo]}{l.descricao?' · '+l.descricao:''}</small>
      </button>;
    })}
  </>;
}
