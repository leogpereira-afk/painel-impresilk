import {useEffect,useMemo,useState} from 'react';
import {ChevronRight,Clock3,Timer} from 'lucide-react';
import {ETAPAS_PCP,momentoPcp} from '../lib/pcp-comercial.js';
import {duracaoPcp,resumoTempos,tempoPassagem,temposOrdem} from '../lib/pcp-tempos.js';
import './PcpMetricas.css';

function useTempos({consultar,revisao,aoErroSessao,id},ativo=true){
  const [dados,guardar]=useState(null);
  const [erro,falhou]=useState(false);
  const [tentativa,tentar]=useState(0);
  const [agora,marcar]=useState(0);
  useEffect(()=>{
    if(!ativo)return;
    const ctrl=new AbortController();
    let timer;
    falhou(false);
    consultar({action:'metricas',id},ctrl.signal).then(r=>{
      if(ctrl.signal.aborted)return;
      const recebido=performance.now(),servidor=Date.parse(r.consultadoEm);
      if(!Number.isFinite(servidor)||!Array.isArray(r.ordens))throw Error();
      guardar(r);
      marcar(servidor);
      timer=setInterval(()=>marcar(servidor+performance.now()-recebido),id?1000:15000);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      guardar(null);
      if(e?.status===401||e?.status===403)aoErroSessao(e);
      else falhou(true);
    });
    return ()=>{clearInterval(timer);ctrl.abort();};
  },[ativo,consultar,revisao,aoErroSessao,id,tentativa]);
  const aviso=erro?<p role="alert">Não foi possível consultar os tempos. <button type="button" onClick={()=>tentar(n=>n+1)}>Tentar novamente</button></p>:
    !dados?<p role="status">Consultando tempos…</p>:null;
  return {dados,agora,aviso};
}

function cronometro(p,agora){
  const s=Math.max(0,Math.floor((agora-Date.parse(p.inicio))/1000));
  return (p.parcial?'Pelo menos ':p.estimada?'≈ ':'')+
    [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
}

export function TemposDaOrdem(props){
  const [aberto,expandir]=useState(!!props.iniciarAberto);
  const {dados,agora,aviso}=useTempos(props,aberto);
  const ordem=dados?.ordens.find(o=>o.id===props.id);
  const grupos=ordem?temposOrdem(ordem,agora):[];
  const ativa=ordem?.passagens.find(p=>!p.fim);
  return <details className="pct-ordem" open={aberto} onToggle={e=>expandir(e.currentTarget.open)}>
    <summary>Tempo por etapa</summary>
    {aberto&&(aviso||(!grupos.length?<p>Ainda não há horários confirmados para esta O.S.</p>:<>
      {ativa&&<div className="pct-relogio"><span><Timer size={16}/>Agora em {ETAPAS_PCP[ativa.etapa]}</span>
        <b>{cronometro(ativa,agora)}</b></div>}
      {grupos.map(g=><section key={g.etapa}>
        <header><strong>{ETAPAS_PCP[g.etapa]}</strong><b>{g.tempo}</b></header>
        {g.visitas.map((p,i)=><p key={p.inicio+'-'+i}>
          {momentoPcp(p.inicio)} → {p.fim?momentoPcp(p.fim):'agora'}
          {g.visitas.length>1&&<b> · {tempoPassagem(p,agora)}</b>}
        </p>)}
        {g.semInicio&&<p>Entrada atual sem horário confirmado.</p>}
      </section>)}
      <small>Horas corridas. Somamos os retornos à mesma etapa. O símbolo ≈ indica uma estimativa pela sincronização.</small>
    </>))}
  </details>;
}

function ListaPassagens({linhas,agora,abrirOrdem}){
  const [limite,ampliar]=useState(8);
  return <div className="pct-lista">
    {!linhas.length&&<p className="pc-empty">Nenhuma passagem neste recorte.</p>}
    {linhas.slice(0,limite).map(({ordem,passagem:p},i)=>
      <button key={ordem.id+'-'+i} type="button" onClick={()=>abrirOrdem(ordem)}>
        <b>{ordem.numero}</b>
        <span>{ordem.cliente}<small>{p?momentoPcp(p.inicio)+' → '+(p.fim?momentoPcp(p.fim):'agora'):'Entrada sem horário'}</small></span>
        <strong>{p?tempoPassagem(p,agora):'—'}</strong>
        <ChevronRight size={15} aria-hidden="true"/>
      </button>)}
    {linhas.length>limite&&<button className="pct-mais" type="button" onClick={()=>ampliar(n=>n+20)}>Ver mais · {linhas.length-limite} restantes</button>}
  </div>;
}

export function MetricasPcp(props){
  const [dias,periodo]=useState(30);
  const [etapa,selecionar]=useState('');
  const [fechadas,alternar]=useState(false);
  const {dados,agora,aviso}=useTempos(props);
  const r=useMemo(()=>dados&&resumoTempos(dados,dias),[dados,dias]);
  if(aviso)return <div className="pc-sheet pc-empty">{aviso}</div>;
  const maior=Math.max(...r.etapas.map(g=>g.media||0));
  const atual=r.etapas.find(g=>g.etapa===etapa)||r.etapas.find(g=>g.abertas.length)||r.etapas.find(g=>g.concluidas.length)||r.etapas[0];
  const parciais=r.etapas.reduce((n,g)=>n+g.parciais,0);
  return <div className="pct-metricas">
    <header><div><h1><Clock3 size={20} aria-hidden="true"/>Tempo por etapa</h1>
      <small>Saídas de {momentoPcp(r.desde)} a {momentoPcp(r.ate)} · horas corridas</small></div>
      <select aria-label="Período das saídas" value={dias} onChange={e=>periodo(Number(e.target.value))}>
        <option value={1}>Hoje</option>
        {[7,30,90].map(n=><option value={n} key={n}>Últimos {n} dias</option>)}
      </select>
    </header>
    <section className="pc-sheet pct-resumo" aria-label="Tempo médio por etapa">
      <div className="pct-cab"><span>Etapa</span><span>Tempo médio</span><span>Passagens</span><span>Na etapa agora</span></div>
      {r.etapas.map((g,i)=><button type="button" key={g.etapa} aria-pressed={atual===g} data-cor={[1,2,4,3,5][i]}
        onClick={()=>{selecionar(g.etapa);alternar(!g.abertas.length&&!!g.concluidas.length);}}>
        <span>{ETAPAS_PCP[g.etapa]}</span>
        <span><i><i style={{width:(maior?100*g.media/maior:0)+'%'}}/></i>
          <strong>{g.estimadas?'≈ ':''}{duracaoPcp(g.media)}</strong></span>
        <span>{g.concluidas.length}</span><b>{g.abertas.length}</b>
      </button>)}
      <p>O tempo médio considera cada passagem encerrada, inclusive retornos. A fila atual mostra todas as O.S. abertas na etapa.
        {' '}≈ inclui horários estimados pela sincronização.
        {parciais>0&&' '+parciais+(parciais===1?' passagem parcial ficou':' passagens parciais ficaram')+' fora das médias.'}</p>
    </section>
    <section className="pc-sheet pct-detalhe">
      <header><h2>{ETAPAS_PCP[atual.etapa]}</h2><div role="group" aria-label="Passagens na etapa">
        <button type="button" aria-pressed={!fechadas} onClick={()=>alternar(false)}>Agora · {atual.abertas.length}</button>
        <button type="button" aria-pressed={fechadas} onClick={()=>alternar(true)}>Encerradas · {atual.concluidas.length}</button>
      </div></header>
      <ListaPassagens key={[atual.etapa,fechadas,dias].join('-')} linhas={fechadas?atual.concluidas:atual.abertas}
        agora={agora} abrirOrdem={props.abrirOrdem}/>
    </section>
  </div>;
}
