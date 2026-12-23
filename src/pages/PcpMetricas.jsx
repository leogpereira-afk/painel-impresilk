import {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronRight,Clock3,Timer} from 'lucide-react';
import {ETAPAS_PCP,momentoPcp,nomeVendedor,corEtapa} from '../lib/pcp-comercial.js';
import {duracaoPcp,indicadoresPcp,qualidadePcp,tempoPassagem,temposOrdem,tempoTotalPcp} from '../lib/pcp-tempos.js';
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
  const ciclo=ordem&&tempoTotalPcp(ordem,agora);
  const ativa=ordem?.passagens.find(p=>!p.fim);
  return <details className="pct-ordem" open={aberto} onToggle={e=>expandir(e.currentTarget.open)}>
    <summary>Tempo por etapa</summary>
    {aberto&&(aviso||(!grupos.length&&!ciclo?<p>Ainda não há horários confirmados para esta O.S.</p>:<>
      {ativa&&<div className="pct-relogio"><span><Timer size={16}/>Agora em {ETAPAS_PCP[ativa.etapa]}</span>
        <b>{cronometro(ativa,agora)}</b></div>}
      {ciclo&&<section><header><strong>Tempo total da O.S.</strong><b>{textoCiclo(ciclo)}</b></header>
        <p>{ciclo.parcial?'Desde a primeira passagem registrada':'Desde o cadastro no PCP'} até {ordem.concluidaEm?'a baixa':'agora'}.</p>
      </section>}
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

const textoCiclo=c=>(c?.parcial?'Pelo menos ':'')+duracaoPcp(c?.ms);
const mediaEtapa=g=>(g?.estimadas?'≈ ':'')+duracaoPcp(g?.media);
const nomes={fluxo:'Produção',comercial:'Comercial e Designer',qualidade:'Qualidade'};

function linhaDetalhe({ordem,passagem:p,ciclo,ocorrencia:o,ms},agora){
  if(o)return [momentoPcp(o.em)+' · '+o.setor+' · '+(o.responsavel?.nome||'Em apuração')+' · '+(o.motivo||'Sem motivo registrado'),
    (p?.estimada?'≈ ':'')+duracaoPcp(ms)];
  if(ordem.etapa==='finalizado'&&!p)return ['Baixa em '+momentoPcp(ordem.concluidaEm),textoCiclo(ciclo)];
  return [p?ETAPAS_PCP[p.etapa]+' · '+momentoPcp(p.inicio)+' → '+(p.fim?momentoPcp(p.fim):'agora'):
    ETAPAS_PCP[ordem.etapa]+' · Entrada sem horário',p?tempoPassagem(p,agora):'—'];
}

function ListaPassagens({linhas,agora,abrirOrdem}){
  const [limite,ampliar]=useState(8);
  return <div className="pct-lista">
    {!linhas.length&&<p className="pc-empty">Nenhum registro neste recorte.</p>}
    {linhas.slice(0,limite).map((l,i)=>{
      const [descricao,valor]=linhaDetalhe(l,agora);
      return <button key={l.ordem.id+'-'+i} type="button" onClick={()=>abrirOrdem(l.ordem)}>
        <b>{l.ordem.numero}</b>
        <span>{l.ordem.cliente}<small>{nomeVendedor(l.ordem)} · {descricao}</small></span>
        <strong>{valor}</strong><ChevronRight size={15} aria-hidden="true"/>
      </button>;
    })}
    {linhas.length>limite&&<button className="pct-mais" type="button" onClick={()=>ampliar(n=>n+20)}>Ver mais · {linhas.length-limite} restantes</button>}
  </div>;
}

function useIndicador(inicial){
  const [ativo,selecionar]=useState(inicial);
  function escolher(id,rolar=true){
    selecionar(id);
    if(!rolar)return;
    requestAnimationFrame(()=>{
      const lista=ref.current;
      if(lista&&lista.getBoundingClientRect().top>window.innerHeight-160){
        lista.scrollIntoView({block:'start'});
      }
    });
  }
  const ref=useRef(null);
  return [ativo,escolher,ref];
}

function Lista({titulo,linhas,children,alvo,...props}){
  return <section className="pc-sheet pct-detalhe" ref={alvo}>
    <header><h2 aria-live="polite">{titulo}</h2>{children||<small>{linhas.length} {linhas.length===1?'registro':'registros'}</small>}</header>
    <ListaPassagens key={titulo} {...props} linhas={linhas}/>
  </section>;
}

function Indicadores({itens,atual,selecionar}){
  return <div className="pc-sheet pct-indicadores">
    {itens.map(item=><button type="button" key={item.id} data-cor={item.cor||0}
      aria-pressed={atual===item.id} onClick={()=>selecionar(item.id)}>
      <span>{item.titulo}</span><b>{item.valor}</b><small>{item.detalhe}</small>
    </button>)}
  </div>;
}

function Medias({r,etapa,selecionar}){
  const maior=r.gargalo?.media;
  const parciais=r.etapas.reduce((n,g)=>n+g.parciais,0);
  return <section className="pc-sheet pct-resumo" aria-label="Tempo médio por etapa">
    <div className="pct-cab"><span>Etapa</span><span>Tempo médio</span><span>Passagens</span><span>Na etapa agora</span></div>
    {r.etapas.map(g=><button type="button" key={g.etapa} aria-pressed={etapa===g.etapa} data-cor={corEtapa(g.etapa)}
      onClick={()=>selecionar(g)}>
      <span>{ETAPAS_PCP[g.etapa]}</span>
      <span><i><i style={{width:(maior?100*g.media/maior:0)+'%'}}/></i>
        <strong>{mediaEtapa(g)}</strong></span>
      <span>{g.concluidas.length}</span><b>{g.abertas.length}</b>
    </button>)}
    <p>Média das passagens encerradas no período, incluindo retornos. ≈ indica estimativas pela sincronização.
      {parciais>0&&' '+parciais+(parciais===1?' passagem parcial ficou':' passagens parciais ficaram')+' fora das médias.'}</p>
  </section>;
}

function Fluxo({r,...props}){
  const [selecao,selecionar,alvo]=useIndicador('');
  const [fechadas,alternar]=useState(false);
  const {gargalo:g,permanencias,finalizadas,ciclos,mediaTotal}=r;
  const itens=[
    {id:'concluidas',titulo:'O.S. concluídas',valor:finalizadas.length,detalhe:'Baixas no período',linhas:finalizadas,cor:3},
    {id:'ciclo',titulo:'Tempo médio total',valor:duracaoPcp(mediaTotal),detalhe:ciclos.length+' de '+finalizadas.length+' com horários',linhas:ciclos},
    {id:'gargalo',titulo:'Maior tempo médio',valor:g?ETAPAS_PCP[g.etapa]:'—',detalhe:g?mediaEtapa(g)+' · possível gargalo':'Sem passagens completas',
      linhas:g?.concluidas||[],cor:1},
    {id:'fila',titulo:'Há mais tempo na etapa',valor:permanencias.length?tempoPassagem(permanencias[0].passagem,props.agora):'—',
      detalhe:permanencias.length?'O.S. '+permanencias[0].ordem.numero:'Sem horário de entrada',linhas:permanencias,cor:2},
  ];
  const card=itens.find(i=>i.id===selecao);
  const etapa=r.etapas.find(g=>g.etapa===selecao)||r.etapas.find(g=>g.abertas.length)||r.etapas.find(g=>g.concluidas.length)||r.etapas[0];
  return <>
    <Indicadores itens={itens} atual={selecao} selecionar={selecionar}/>
    <Medias r={r} etapa={!card&&etapa.etapa} selecionar={g=>{selecionar(g.etapa);alternar(!g.abertas.length&&!!g.concluidas.length);}}/>
    {card?<Lista alvo={alvo} titulo={card.titulo} linhas={card.linhas} {...props}/>:
      <Lista alvo={alvo} titulo={ETAPAS_PCP[etapa.etapa]} key={etapa.etapa+fechadas} linhas={fechadas?etapa.concluidas:etapa.abertas} {...props}>
        <div role="group" aria-label="Passagens na etapa">
          <button type="button" aria-pressed={!fechadas} onClick={()=>alternar(false)}>Agora · {etapa.abertas.length}</button>
          <button type="button" aria-pressed={fechadas} onClick={()=>alternar(true)}>Encerradas · {etapa.concluidas.length}</button>
        </div>
      </Lista>}
  </>;
}

function Comercial({r,...props}){
  const [selecao,selecionar,alvo]=useIndicador('aprovacao');
  const itens=[
    ...r.etapas.filter(g=>['aguardando','designer'].includes(g.etapa)).map(g=>({
      id:g.etapa,titulo:ETAPAS_PCP[g.etapa],valor:mediaEtapa(g),cor:corEtapa(g.etapa),
      detalhe:'Média · '+g.concluidas.length+(g.concluidas.length===1?' passagem':' passagens'),linhas:g.concluidas})),
    {id:'aprovacao',titulo:'Aguardando aprovação',valor:r.aprovacao.length,detalhe:'Sinalizadas agora',linhas:r.aprovacao,cor:4},
    {id:'volume',titulo:'Volume de O.S.',valor:r.carteira.length,detalhe:'Abertas e concluídas',linhas:r.carteira,cor:2},
  ];
  const grupos=r.vendedores.map(v=>({...v,id:'vendedor-'+v.nome,titulo:v.nome}));
  const atual=[...itens,...grupos].find(i=>i.id===selecao)||itens.at(-1);
  return <>
    <Indicadores itens={itens} atual={atual.id} selecionar={selecionar}/>
    <section className="pc-sheet pct-volume">
      <div><span>Vendedor</span><span>Abertas</span><span>Concluídas</span><span>Total</span></div>
      {grupos.map(v=><button key={v.id} type="button" aria-pressed={v.id===atual.id} onClick={()=>selecionar(v.id)}>
        <span>{v.nome}</span><span>{v.abertas}</span><span>{v.finalizadas}</span><b>{v.linhas.length}</b>
      </button>)}
      {!grupos.length&&<p className="pc-empty">Nenhuma ordem para este filtro.</p>}
    </section>
    <Lista alvo={alvo} titulo={atual.titulo} linhas={atual.linhas} {...props}/>
  </>;
}

function RecorteQualidade({r,ocorrencias,...props}){
  const [filtros,filtrar]=useState({setor:'',pessoa:''});
  const [selecao,selecionar,alvo]=useIndicador('entradas');
  const q=useMemo(()=>qualidadePcp(r,ocorrencias,filtros),[r,ocorrencias,filtros]);
  const mudar=(campo,valor)=>{filtrar(f=>({...f,[campo]:valor}));selecionar('entradas',false);};
  const itens=[
    {id:'entradas',titulo:'Retrabalhos',valor:q.entradas.length,detalhe:'Entradas no período',linhas:q.entradas,cor:5},
    {id:'distintas',titulo:'O.S. com retrabalho',valor:q.percentual==null?'—':q.percentual.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',
      detalhe:q.distintas.length+' de '+r.carteira.length+' O.S.',linhas:q.distintas},
    {id:'reincidencias',titulo:'Reincidências',valor:q.reincidencias.length,detalhe:'Após a primeira entrada',linhas:q.reincidencias,cor:4},
    {id:'horas',titulo:'Tempo em retrabalho',valor:(q.estimado?'≈ ':'')+duracaoPcp(q.tempo),detalhe:q.horas.length+' de '+q.entradas.length+' com horários',linhas:q.horas,cor:2},
    {id:'pendentes',titulo:'Em apuração',valor:q.pendentes.length,detalhe:'Sem atribuição',linhas:q.pendentes,cor:1},
  ];
  const categorias=[['Setor de origem',q.porSetor],['Tipo de falha',q.porFalha],['Colaborador',q.porPessoa]];
  const grupos=categorias.map(([titulo,lista])=>({titulo,lista:lista.map(g=>({...g,chave:titulo+'-'+g.id,titulo:g.nome}))}));
  const atual=itens.find(i=>i.id===selecao)||grupos.flatMap(g=>g.lista).find(g=>g.chave===selecao)||itens[0];
  return <>
    <div className="pct-filtros">
      <select aria-label="Setor de origem do retrabalho" value={filtros.setor} onChange={e=>mudar('setor',e.target.value)}>
        <option value="">Todos os setores</option>
        {filtros.setor&&!q.setores.some(s=>s.id===filtros.setor)&&<option>{filtros.setor}</option>}
        {q.setores.map(s=><option key={s.id}>{s.nome}</option>)}
      </select>
      <select aria-label="Colaborador responsável pelo retrabalho" value={filtros.pessoa??'--'} onChange={e=>mudar('pessoa',e.target.value==='--'?null:e.target.value)}>
        <option value="">Todos os colaboradores</option>
        <option value="--">Em apuração</option>
        {filtros.pessoa&&!q.pessoas.some(p=>p.id===filtros.pessoa)&&<option value={filtros.pessoa}>Sem ocorrência no filtro</option>}
        {q.pessoas.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
    </div>
    <Indicadores itens={itens} atual={atual.id} selecionar={selecionar}/>
    <div className="pct-grupos">
      {grupos.map(g=><section key={g.titulo} className="pc-sheet">
        <h2>{g.titulo}</h2>
        {g.lista.map(i=><button key={i.chave} type="button" aria-pressed={i.chave===selecao} onClick={()=>selecionar(i.chave)}>
          <span>{i.nome}</span><b>{i.total}</b>
        </button>)}
        {!g.lista.length&&<p>Nenhuma ocorrência.</p>}
      </section>)}
    </div>
    <p>Antes de comparar pessoas, confira o volume de serviços executado por cada uma. Os colaboradores aparecem em ordem alfabética.
      {q.semRegistro.length>0&&' Fora do cálculo por falta de registro completo ou data de entrada · '+q.semRegistro.length+'.'}</p>
    <Lista alvo={alvo} titulo={atual.titulo} linhas={atual.linhas} {...props}/>
  </>;
}

function Qualidade({consultar,aoErroSessao,revisao,...props}){
  const [entradas,guardar]=useState(null);
  const [erro,falhou]=useState(false);
  const [rodada,tentar]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    falhou(false);
    consultar({action:'retrabalhos'},ctrl.signal).then(d=>{
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(d?.ocorrencias))throw Error();
      guardar(d.ocorrencias);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      guardar(null);
      if(e?.status===401||e?.status===403)aoErroSessao(e);
      else falhou(true);
    });
    return ()=>ctrl.abort();
  },[consultar,revisao,aoErroSessao,rodada]);
  if(erro)return <div className="pc-sheet pc-empty" role="alert">Erro ao consultar retrabalhos. <button type="button" onClick={()=>tentar(v=>v+1)}>Tentar novamente</button></div>;
  if(!entradas)return <p className="pc-empty" role="status">Consultando retrabalhos…</p>;
  return <RecorteQualidade {...props} ocorrencias={entradas}/>;
}

export function MetricasPcp(props){
  const [dias,periodo]=useState(30);
  const [vendedor,filtrar]=useState('');
  const [aba,trocar]=useState('fluxo');
  const {dados,agora,aviso}=useTempos(props);
  const r=useMemo(()=>dados&&indicadoresPcp(dados,dias,vendedor),[dados,dias,vendedor]);
  const vendedores=useMemo(()=>dados&&[...new Set(dados.ordens.map(nomeVendedor))].sort((a,b)=>a.localeCompare(b,'pt-BR')),[dados]);
  if(aviso)return <div className="pc-sheet pc-empty">{aviso}</div>;
  const detalhe={r,agora,abrirOrdem:props.abrirOrdem};
  return <div className="pct-metricas">
    <header><div><h1><Clock3 size={20} aria-hidden="true"/>Métricas do PCP</h1>
      <small>{momentoPcp(r.desde)} a {momentoPcp(r.ate)} · horas corridas</small></div>
      <div className="pct-filtros">
        <select aria-label="Período das métricas" value={dias} onChange={e=>periodo(Number(e.target.value))}>
          <option value={1}>Hoje</option>
          {[7,30,90].map(n=><option value={n} key={n}>Últimos {n} dias</option>)}
        </select>
        <select aria-label="Vendedor nas métricas" value={vendedor} onChange={e=>filtrar(e.target.value)}>
          <option value="">Todos os vendedores</option>
          {vendedor&&!vendedores.includes(vendedor)&&<option>{vendedor}</option>}
          {vendedores.map(v=><option key={v}>{v}</option>)}
        </select>
      </div>
    </header>
    <div role="group" aria-label="Áreas de análise" className="pct-abas">
      {Object.entries(nomes).map(([id,nome])=><button key={id} type="button" aria-pressed={id===aba} onClick={()=>trocar(id)}>{nome}</button>)}
    </div>
    {aba==='fluxo'?<Fluxo {...detalhe}/>:aba==='comercial'?<Comercial {...detalhe}/>:
      <Qualidade {...props} {...detalhe}/>}
    <details className="pc-sheet pct-metodo"><summary>Como calculamos os indicadores</summary>
      <p>O período segue o horário de Brasília. A carteira soma as O.S. abertas agora e as finalizadas no período, uma vez por ordem. Aprovação considera somente os pedidos sinalizados como pendentes. A maior espera considera a entrada atual de cada ordem com horário conhecido.</p>
      <p>A média de cada etapa divide o tempo das passagens encerradas no período pelo número delas, incluindo retornos. A etapa com a maior média indica um possível gargalo. A média total divide a soma dos tempos do cadastro no PCP até a baixa pela quantidade de O.S. concluídas no período com os dois horários confirmados. Tempos parciais ficam fora das médias.</p>
      <p>Em Qualidade, cada entrada com motivo registrado conta uma ocorrência. A taxa divide as O.S. distintas com retrabalho no período pelo total da carteira do vendedor selecionado. Setor e colaborador filtram apenas as ocorrências. Reincidências contam entradas além da primeira na mesma O.S. no recorte. Casos sem ficha ficam em apuração.</p>
      <p>O tempo de retrabalho soma as passagens associadas às entradas selecionadas até a saída ou a última consulta. Desconsideramos movimentos desfeitos e passagens sem horário de entrada identificado.</p>
    </details>
  </div>;
}
