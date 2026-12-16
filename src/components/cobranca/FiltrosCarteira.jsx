import {useEffect, useRef, useState} from 'react';
import {ArrowDownUp, ChevronDown, RotateCcw, Search, SlidersHorizontal, UsersRound, X} from 'lucide-react';
import {CONTATOS, FAIXAS, FILTROS_INICIAIS, NEGOCIACOES, ORDENS, PRIORIDADES, filtrosAtivos, nomeVendedor} from '../../lib/calc/resumoCarteira.js';

function Escolha({texto,opcoes,todos='Todas',valor,aoMudar,desativado}) {
  return <label className="ca2-campo">{texto}
    <select value={valor} disabled={desativado} onChange={e=>aoMudar(e.target.value)}>
      <option value="">{todos}</option>
      {Object.entries(opcoes).map(([id,nome])=><option key={id} value={id}>{nome}</option>)}
    </select>
  </label>;
}
export function Vendedor({opcoes,valor,mudar,disabled}){
  const pai=useRef(null);
  const [aberto,abrir]=useState(false);
  const [termo,procurar]=useState('');
  useEffect(()=>{
    if(!aberto)return;
    function fora(e){if(!pai.current?.contains(e.target))abrir(false);}
    function sair(e){if(e.key==='Escape'){abrir(false);pai.current?.querySelector('button')?.focus();}}
    document.addEventListener('pointerdown',fora);
    document.addEventListener('focusin',fora);
    document.addEventListener('keydown',sair);
    return ()=>{
      document.removeEventListener('pointerdown',fora);
      document.removeEventListener('focusin',fora);
      document.removeEventListener('keydown',sair);
    };
  },[aberto]);
  const titulo=!valor.length?'Todos os vendedores':valor.length===1?nomeVendedor(valor[0]):valor.length+' selecionados';
  const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const lista=opcoes.filter(o=>norm(nomeVendedor(o)).includes(norm(termo.trim())));
  return <div className="ca2-vendedor" ref={pai}>
    <button type="button" className="ca2-btn" disabled={disabled} aria-label={'Vendedor · '+titulo}
      aria-expanded={aberto&&!disabled} onClick={()=>{abrir(!aberto);procurar('');}}>
      <UsersRound size={16}/><span>{disabled?'Vendedores indisponíveis':titulo}</span><ChevronDown size={15}/>
    </button>
    {aberto&&!disabled&&<div className="ca2-pop" role="group" aria-label="Filtrar por vendedor">
      <div className="ca2-linha"><b>Vendedores</b><button type="button" className="ca2-link" onClick={()=>{mudar([]);procurar('');}}>Selecionar todos</button></div>
      {opcoes.length>7&&<input aria-label="Buscar vendedor" placeholder="Buscar vendedor" value={termo} onChange={e=>procurar(e.target.value)}/>}
      <div className="ca2-checks">
        {lista.map(v=><label key={v}>
          <input type="checkbox" checked={valor.includes(v)} onChange={e=>mudar(e.target.checked?[...valor,v]:valor.filter(x=>x!==v))}/>
          {nomeVendedor(v)}
        </label>)}
        {!lista.length&&<small>Nenhum vendedor encontrado.</small>}
      </div>
      <p className="ca2-sutil">Sem seleção, todos entram. Um título compartilhado soma uma única vez.</p>
      <button type="button" className="ca2-btn ca2-principal" onClick={()=>{abrir(false);pai.current?.querySelector('button')?.focus();}}>Concluir</button>
    </div>}
  </div>;
}

export default function FiltrosCarteira({visao,opcoes,aoMudar,aba,limpar,aVencer}){
  const [mais,mostrar]=useState(false);
  const f=visao.filtros;
  const mudar=(chave,v)=>aoMudar({...f,[chave]:v});
  const ativos=filtrosAtivos(f);
  const tirar=(chave,v)=>mudar(chave,chave==='vendedores'?f.vendedores.filter(x=>x!==v):FILTROS_INICIAIS[chave]);
  const numero=(chave,rotulo,dias=false)=><label className="ca2-campo">{rotulo}
    <input type="number" value={f[chave]} min="0" inputMode={dias?'numeric':'decimal'} step={dias?'1':'0.01'}
      placeholder={dias?'Dias':'R$'} onChange={e=>mudar(chave,e.target.value)}/>
  </label>;
  const data=aba==='faturar'?'Entrega':aba==='cobranca'||aba==='lista'?'Vencimento':'Período';
  return <section className="ca2-filtros sem-impressao" aria-label="Filtros da carteira">
    <div className="ca2-barra">
      <label className="ca2-busca"><Search size={16} aria-hidden/>
        <input type="search" aria-label="Buscar cliente, O.S. ou nota" placeholder="Cliente, O.S. ou nota" value={f.busca} onChange={e=>mudar('busca',e.target.value)}/>
      </label>
      <Vendedor opcoes={opcoes} valor={f.vendedores} mudar={v=>mudar('vendedores',v)} disabled={!visao.cobertura.vendedores}/>
      <label className="ca2-ordem"><ArrowDownUp size={16} aria-hidden/>
        <select aria-label="Ordenar por" value={aVencer&&['manual','atraso'].includes(f.ordem)?'silk':f.ordem} onChange={e=>mudar('ordem',e.target.value)}>
          {Object.entries(ORDENS).filter(([id])=>!aVencer||!['manual','atraso'].includes(id)).map(([id,nome])=><option key={id} value={id}>{aVencer&&id==='silk'?'Vencimento mais próximo':nome}</option>)}
        </select>
      </label>
      <button type="button" className={'ca2-btn'+(mais?' ca2-selecionado':'')} aria-expanded={mais}
        aria-controls="ca2-mais" onClick={()=>mostrar(!mais)}><SlidersHorizontal size={16}/>Filtros{ativos.length?' ('+ativos.length+')':''}</button>
    </div>
    {mais&&<div id="ca2-mais" className="ca2-extra">
      <div className="ca2-campos">
        <label className="ca2-campo">{data} de<input type="date" value={f.de} onChange={e=>mudar('de',e.target.value)}/></label>
        <label className="ca2-campo">{data} até<input type="date" value={f.ate} onChange={e=>mudar('ate',e.target.value)}/></label>
        {numero('min','Saldo mínimo')}{numero('max','Saldo máximo')}
        {!aVencer&&<>{numero('diasMin','Mínimo de dias',true)}{numero('diasMax','Máximo de dias',true)}
        <Escolha texto="Prioridade Silk" opcoes={FAIXAS} valor={f.faixa} aoMudar={v=>mudar('faixa',v)}/>
        <Escolha texto="Prioridade da equipe" opcoes={PRIORIDADES} valor={f.prioridade} aoMudar={v=>mudar('prioridade',v)} desativado={!visao.diario}/>
        <Escolha texto="Situação da negociação" opcoes={NEGOCIACOES} valor={f.situacao} aoMudar={v=>mudar('situacao',v)} desativado={!visao.diario}/>
        <Escolha texto="Histórico de contato" opcoes={CONTATOS} todos="Todos" valor={f.contato} aoMudar={v=>mudar('contato',v)} desativado={!visao.diario}/></>}
      </div>
      <p className="ca2-sutil">Datas pelo vencimento do título, entrega da O.S., aprovação da venda ou recebimento da baixa. Os limites de valor valem por lançamento. Negociação, contato e prioridade da equipe valem só para cobranças.</p>
    </div>}
    {(ativos.length>0||f.ordem!=='silk')&&<div className="ca2-chips">
      {ativos.map(([chave,texto,v])=><button type="button" key={chave+(v||'')} onClick={()=>tirar(chave,v)} aria-label={'Remover filtro '+texto}>{texto}<X size={13}/></button>)}
      <button type="button" className="ca2-link" onClick={limpar}><RotateCcw size={13}/> Limpar tudo</button>
    </div>}
  </section>;
}
