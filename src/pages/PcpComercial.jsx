import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {
  ArrowLeft,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,CircleAlert,CircleCheck,
  Clock3,Factory,History,Layers,MessageCircle,MessageSquare,PackageCheck,Plus,RefreshCw,
  RotateCcw,Search,SearchX,Users,Wrench,X,
} from 'lucide-react';
import {useFiltroCentral} from '../hooks/useFiltroCentral.js';
import {
  ABAS_PCP,ETAPAS_PCP,MOVIVEIS,contatoPcp,momentoPcp,nomeVendedor,permiteAnotar,permiteMover,recortePcp,
} from '../lib/pcp-comercial.js';
import './PcpComercial.css';

const ICONES=[Layers,Clock3,Factory,PackageCheck,Wrench,RotateCcw,CircleCheck];
const PERIODOS=[[30,'Últimos 30 dias'],[7,'Últimos 7 dias'],[1,'Hoje'],[0,'Todo o período']];
const INICIAL={aba:'abertas',busca:'',vendedor:'',meus:false,pagina:1};
const semAcesso=e=>e?.status===401||e?.status===403;
const tituloEtapa=etapa=>ETAPAS_PCP[etapa]||ETAPAS_PCP.conferir;
const corEtapa=etapa=>ABAS_PCP.indexOf(etapa);

function useOrdens(consultar){
  const [fonte,guardar]=useState(null);
  const [atualizando,carregar]=useState(true);
  const [gravando,gravar]=useState(false);
  const [erro,falhou]=useState('');
  const leitura=useRef(null);
  const envio=useRef(null);
  const periodo=useRef(30);

  const bloquear=useCallback(()=>{
    leitura.current?.abort();
    guardar(null);
    carregar(false);
    falhou('Acesso indisponível. Confira a sua sessão.');
  },[]);

  const atualizar=useCallback(async (dias=periodo.current)=>{
    if(leitura.current||envio.current)return;
    const ctrl=new AbortController();
    leitura.current=ctrl;
    carregar(true);
    try{
      const d=await consultar({action:'listar',periodo:dias},ctrl.signal);
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(d?.ordens))throw Error('Consulta incompleta.');
      periodo.current=dias;
      guardar({...d,periodo:dias});
      falhou('');
    }catch(e){
      if(!ctrl.signal.aborted){
        if(semAcesso(e))bloquear();
        else falhou('Não foi possível atualizar as ordens de serviço.');
      }
    }finally{
      if(leitura.current===ctrl){leitura.current=null;carregar(false);}
    }
  },[consultar,bloquear]);

  useEffect(()=>{
    const seVisivel=()=>{if(!document.hidden)atualizar();};
    atualizar();
    const timer=setInterval(seVisivel,60000);
    document.addEventListener('visibilitychange',seVisivel);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener('visibilitychange',seVisivel);
      leitura.current?.abort();
      leitura.current=null;
      envio.current=null;
    };
  },[atualizar]);

  async function salvar(body){
    if(envio.current)throw Error('Aguarde a gravação anterior.');
    // Um retorno antigo da lista não pode desfazer a confirmação de uma edição.
    leitura.current?.abort();
    leitura.current=null;
    carregar(false);
    envio.current=body;
    gravar(true);
    let recarregar=false;
    try{
      const d=await consultar(body);
      if(envio.current!==body||d?.ordem?.id!==body.id)throw Error('Resposta sem confirmação.');
      guardar(f=>f&&({...f,ordens:f.ordens.map(o=>o.id===body.id?d.ordem:o)}));
      return d;
    }catch(e){
      if(envio.current===body){
        if(semAcesso(e))bloquear();
        else recarregar=true;
      }
      throw e;
    }finally{
      if(envio.current===body){
        envio.current=null;
        gravar(false);
        if(recarregar)atualizar();
      }
    }
  }
  return {fonte,atualizando,gravando,erro,atualizar,salvar,bloquear};
}

function Telefone({ordem}){
  const {texto,url}=contatoPcp(ordem.telefone);
  return url?<a className="pc-link" href={url} target="_blank" rel="noopener noreferrer"
    aria-label={'Abrir WhatsApp de '+ordem.cliente+' · '+texto}>
    <MessageCircle aria-hidden="true" size={16}/>{texto}</a>:<span className="pc-muted">{texto}</span>;
}

function Avatar({nome}){
  const partes=(nome.trim()||'Equipe').split(/\s+/);
  const sigla=partes[0][0]+(partes.length>1?partes.at(-1)[0]:'');
  const cor=Array.from(nome).reduce((n,c)=>n+c.charCodeAt(0),0)%5+1;
  return <span className="pc-avatar" data-cor={cor} aria-hidden="true">{sigla.toUpperCase()}</span>;
}

function Vendedor({ordem}){
  const nome=nomeVendedor(ordem);
  return <span className="pc-owner">{ordem.vendedor?.trim()&&<Avatar nome={nome}/>}{nome}</span>;
}

function Situacao({ordem,mover,ocupado}){
  const {etapa,pendencia,numero,concluidaEm}=ordem;
  if(etapa==='finalizado')return <span className="pc-date">
    <CircleCheck size={15} aria-hidden="true"/>{momentoPcp(concluidaEm)}</span>;
  return <span className={'pc-badge'+(mover?' is-editable':'')} data-cor={corEtapa(etapa)} title={pendencia||undefined}>
    {pendencia?<CircleAlert size={14} aria-label={pendencia}/>:<span className="pc-dot"/>}
    {tituloEtapa(etapa)}
    {mover&&<><ChevronDown size={13} aria-hidden="true"/>
      <select value={etapa} aria-label={'Alterar situação da O.S. '+numero}
        disabled={ocupado} onChange={e=>mover(ordem,e.target.value)}>
        {MOVIVEIS.map(k=><option value={k} key={k}>{ETAPAS_PCP[k]}</option>)}
      </select></>}
  </span>;
}

function Aviso({children,erro=false,fechar}){
  return <div className="pc-notice" role={erro?'alert':'status'}>
    <span>{children}</span>{fechar&&<button type="button" aria-label="Fechar aviso" onClick={fechar}><X size={15}/></button>}
  </div>;
}

function Historico({ordem,consultar,podeAnotar,salvar,bloquear,fechar,gravando}){
  const ref=useRef(null);
  const tentativa=useRef(null);
  const [detalhe,guardar]=useState(null);
  const [texto,escrever]=useState('');
  const [erro,falhou]=useState('');
  const [etapas,trocar]=useState(false);
  const [rodada,repetir]=useState(0);
  const visto=useRef(null);
  const {id,numero,versao,totalObservacoes}=ordem;
  const editavel=podeAnotar&&detalhe?.ordem.podeAnotar!==false;
  useEffect(()=>{
    const dialogo=ref.current;
    dialogo.showModal();
    return ()=>dialogo.close();
  },[]);
  useEffect(()=>{
    if(gravando)return;
    if(visto.current&&visto.current.versao===versao&&visto.current.totalObservacoes===totalObservacoes)return;
    const ctrl=new AbortController();
    consultar({action:'detalhe',id},ctrl.signal).then(d=>{
      if(ctrl.signal.aborted)return;
      if(d?.ordem?.id!==id)throw Error('Ordem não confirmada.');
      visto.current={versao,totalObservacoes};
      guardar(d);
    }).catch(e=>{
      if(ctrl.signal.aborted)return;
      if(semAcesso(e))bloquear();
      else falhou('Não foi possível consultar o histórico desta ordem.');
    });
    return ()=>ctrl.abort();
  },[id,versao,totalObservacoes,rodada,consultar,bloquear,gravando]);

  async function enviar(e){
    e.preventDefault();
    const anotacao=texto.trim();
    if(!anotacao||!editavel||gravando||!detalhe)return;
    falhou('');
    try{
      if(tentativa.current?.texto!==anotacao)tentativa.current={action:'observar',id,texto:anotacao,chave:crypto.randomUUID()};
      const d=await salvar(tentativa.current);
      visto.current=d.ordem;
      guardar(d);
      escrever('');
      tentativa.current=null;
    }catch{
      falhou('Não foi possível confirmar a anotação. Confira o histórico e tente salvar o mesmo texto novamente.');
    }
  }
  const eventos=detalhe&&(etapas?detalhe.movimentacoes:detalhe.observacoes);
  const sair=()=>{if(!gravando)fechar();};
  return <dialog ref={ref} className="pc-drawer" aria-labelledby="pc-ordem"
    onCancel={e=>{e.preventDefault();sair();}} onClick={e=>{if(e.target===e.currentTarget&&e.clientX<ref.current.getBoundingClientRect().left)sair();}}>
    <div className="pc-drawer-head">
      <h2 id="pc-ordem"><MessageSquare size={19} aria-hidden="true"/>O.S. {numero}</h2>
      <button className="pc-icon" type="button" disabled={gravando} onClick={sair} aria-label="Fechar histórico"><X size={16}/></button>
    </div>
    <h3>{ordem.cliente}</h3>
    <div className="pc-info"><Vendedor ordem={ordem}/><Telefone ordem={ordem}/></div>
    <Situacao ordem={ordem}/>
    {ordem.pendencia&&<p className="pc-muted">{ordem.pendencia}</p>}
    <div className="pc-log-tabs" role="group" aria-label="Histórico da ordem">
      <button type="button" aria-pressed={!etapas} onClick={()=>trocar(false)}>Observações ({detalhe?.observacoes.length??totalObservacoes})</button>
      <button type="button" aria-pressed={etapas} onClick={()=>trocar(true)}>Histórico de etapas</button>
    </div>
    {erro&&<Aviso erro>{erro} <button type="button" disabled={gravando} onClick={()=>{visto.current=null;guardar(null);falhou('');repetir(n=>n+1);}}>Atualizar histórico</button></Aviso>}
    {!detalhe&&!erro&&<p role="status">Consultando histórico…</p>}
    {!etapas&&editavel&&<form onSubmit={enviar}>
      <textarea rows={3} maxLength={1000} required value={texto} disabled={gravando} aria-label="Nova observação"
        placeholder="Escreva uma observação…" onChange={e=>escrever(e.target.value)}/>
      <div className="pc-editor"><span>{texto.length}/1000</span>
        <button type="submit" disabled={!detalhe||!texto.trim()||gravando}><Plus size={15} aria-hidden="true"/>{gravando?'Salvando…':'Salvar observação'}</button>
      </div>
    </form>}
    {eventos&&<div aria-live="polite">{eventos.length?<ol className="pc-log">
      {eventos.map((item,i)=><li key={item.em+'-'+i}>
        {etapas?<span className="pc-avatar" data-cor="2"><History size={14} aria-hidden="true"/></span>:<Avatar nome={item.autor||'Equipe'}/>}
        <div><header><b>{item.autor}</b><time dateTime={item.em}>{momentoPcp(item.em)}</time></header>
        <p>{etapas?[item.de&&tituloEtapa(item.de),tituloEtapa(item.para)].filter(Boolean).join(' → '):item.texto}</p></div>
      </li>)}
    </ol>:<p className="pc-empty">{etapas?'Nenhuma mudança de etapa registrada.':'Nenhuma observação nesta O.S.'}</p>}</div>}
  </dialog>;
}

function Paginacao({recorte,alterar}){
  const {atual,paginas,total,inicio,linhas}=recorte;
  const primeira=Math.max(1,Math.min(paginas-2,atual-1));
  return <div className="pc-footer">
    <span aria-live="polite">{total? (inicio+1)+'–'+(inicio+linhas.length)+' de ':''}{total} {total===1?'ordem':'ordens'}</span>
    {paginas>1&&<div className="pc-index" role="group" aria-label="Páginas">
      <button type="button" aria-label="Página anterior" disabled={atual===1} onClick={()=>alterar(atual-1)}><ChevronLeft size={16}/></button>
      {Array.from({length:Math.min(paginas,3)},(_,i)=>primeira+i).map(n=>
        <button type="button" key={n} aria-label={'Página '+n} aria-current={atual===n?'page':undefined} onClick={()=>alterar(n)}>{n}</button>)}
      <button type="button" aria-label="Próxima página" disabled={atual===paginas} onClick={()=>alterar(atual+1)}><ChevronRight size={16}/></button>
    </div>}
  </div>;
}

export default function PcpComercial({consultar,onVoltar}){
  const raiz=useRef(null);
  const [compacto,compactar]=useState(false);
  const [filtro,filtrar]=useFiltroCentral('pcp',INICIAL);
  const [id,abrir]=useState(null);
  const [aviso,avisar]=useState(null);
  const {fonte,atualizando,gravando,erro,atualizar,salvar,bloquear}=useOrdens(consultar);
  const {aba,busca,meus}=filtro;
  const finais=aba==='finalizado';
  const vendedor=fonte?.geral?(meus?fonte.meuVendedor:filtro.vendedor):'';
  const ordem=id==null?null:fonte?.ordens.find(o=>o.id===id);
  const vendedores=useMemo(()=>[...new Set(fonte?.ordens.map(nomeVendedor))].sort((a,b)=>a.localeCompare(b,'pt-BR')),[fonte]);
  const recorte=useMemo(()=>recortePcp(fonte?.ordens||[],{...filtro,vendedor},compacto?4:8),[fonte,filtro,vendedor,compacto]);
  useEffect(()=>{
    const observer=new ResizeObserver(([e])=>compactar(e.contentRect.width<=685));
    observer.observe(raiz.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{if(id!=null&&!ordem)abrir(null);},[id,ordem]);

  function aplicar(valores){
    filtrar(f=>({...f,pagina:1,...valores}));
    avisar(null);
  }
  async function mover(o,etapa){
    if(!permiteMover(fonte,o)||!MOVIVEIS.includes(etapa)||etapa===o.etapa||gravando)return;
    avisar(null);
    try{
      const d=await salvar({action:'mover',id:o.id,etapa,versao:o.versao,chave:crypto.randomUUID()});
      avisar({texto:'O.S. '+o.numero+' · '+tituloEtapa(d.ordem.etapa)});
    }catch(e){
      avisar({erro:true,texto:e?.status===409?'A O.S. mudou. Confira a etapa atual antes de tentar novamente.':'Não foi possível confirmar a mudança de etapa. Confira a atualização.'});
    }
  }
  const sincronizacao=fonte?.atualizadoEm||fonte?.consultadoEm;
  const rotuloHora=fonte?.atualizadoEm?'Atualizado às ':'Consulta às ';
  return <div ref={raiz} className="pcpcom">
    <div className="pc-heading">
      <h1><Factory size={22} aria-hidden="true"/>Ordens de serviço</h1>
      <div className="pc-sync">
        {sincronizacao&&<><span className={'pc-led'+(erro||fonte.aviso?' is-late':'')}/>
          <time dateTime={sincronizacao} title={rotuloHora+momentoPcp(sincronizacao)}>
            <span className="pc-full">{rotuloHora}</span>{momentoPcp(sincronizacao,true)}
          </time></>}
        <button type="button" className="pc-icon" disabled={atualizando||gravando} aria-busy={atualizando}
          onClick={()=>atualizar()} aria-label="Atualizar pedidos" title="Atualizar pedidos"><RefreshCw size={15}/></button>
        {onVoltar&&<button type="button" className="pc-icon" onClick={onVoltar} aria-label="Voltar à visão geral" title="Voltar à visão geral"><ArrowLeft size={16}/></button>}
      </div>
    </div>
    {fonte&&<div className="pc-tabs" role="group" aria-label="Etapas das ordens de serviço">
      {ABAS_PCP.map((etapa,i)=>{
        const Icone=ICONES[i];
        return <button type="button" key={etapa} aria-pressed={aba===etapa} data-cor={i}
          title={etapa==='finalizado'?PERIODOS.find(([dias])=>dias===fonte.periodo)?.[1]:undefined}
          onClick={()=>aplicar({aba:etapa})}>
          <b><Icone size={17} aria-hidden="true"/>{recorte.totais[etapa]}</b>
          <span>{ETAPAS_PCP[etapa]}</span>
        </button>;
      })}
    </div>}
    <div className="pc-sheet">
      {!fonte&&!erro&&<div className="pc-empty" role="status">Consultando ordens de serviço…</div>}
      {erro&&<Aviso erro>{erro} {fonte&&'Exibindo a última consulta. '}
        <button type="button" disabled={atualizando||gravando} onClick={()=>atualizar()}>Tentar novamente</button></Aviso>}
      {fonte&&<>
        {fonte.aviso&&<Aviso>{fonte.aviso}</Aviso>}
        <div className="pc-tools">
          <label className="pc-search"><Search size={16} aria-hidden="true"/>
            <input type="search" autoComplete="off" value={busca} onChange={e=>aplicar({busca:e.target.value})}
              maxLength={90} aria-label="Buscar por O.S., cliente ou telefone" placeholder="Buscar por O.S., cliente ou telefone"/>
          </label>
          {fonte.geral&&<label className="pc-choice"><Users size={16} aria-hidden="true"/>
            <select aria-label="Filtrar por vendedor" value={vendedor||''} onChange={e=>aplicar({vendedor:e.target.value,meus:false})}>
              <option value="">Todos os vendedores</option>
              {vendedor&&!vendedores.includes(vendedor)&&<option>{vendedor}</option>}
              {vendedores.map(v=><option key={v}>{v}</option>)}
            </select><ChevronDown size={14} aria-hidden="true"/>
          </label>}
          {fonte.meuVendedor&&<label className="pc-mine" title={fonte.meuVendedor}>
            <input type="checkbox" role="switch" checked={meus||!fonte.geral} disabled={!fonte.geral} onChange={e=>aplicar({meus:e.target.checked})}/>
            Meus pedidos
          </label>}
          {finais&&<label className="pc-choice pc-period"><CalendarDays size={16} aria-hidden="true"/>
            <select aria-label="Período de conclusão" disabled={atualizando||gravando} value={fonte.periodo}
              onChange={e=>{aplicar({});atualizar(Number(e.target.value));}}>
              {PERIODOS.map(([n,t])=><option key={n} value={n}>{t}</option>)}
            </select><ChevronDown size={14} aria-hidden="true"/>
          </label>}
        </div>
        {aviso&&<Aviso erro={aviso.erro} fechar={()=>avisar(null)}>{aviso.texto}</Aviso>}
        {gravando&&!ordem&&<Aviso>Salvando etapa…</Aviso>}
        <table className="pc-table" aria-label="Ordens de serviço" aria-busy={atualizando}>
          <thead><tr>{['O.S.','Cliente','Telefone','Vendedor',finais?'Conclusão':'Situação','Observações'].map(s=>
            <th key={s} scope="col">{s}</th>)}</tr></thead>
          <tbody>{recorte.linhas.map(o=><tr key={o.id}>
            <td><button className="pc-number" type="button" aria-haspopup="dialog" aria-label={'Detalhes da O.S. '+o.numero} onClick={()=>abrir(o.id)}>{o.numero}</button></td>
            <td>{o.cliente||'Cliente não informado'}</td>
            <td><Telefone ordem={o}/></td>
            <td><Vendedor ordem={o}/></td>
            <td><Situacao ordem={o} mover={permiteMover(fonte,o)?mover:null} ocupado={gravando||!!erro}/></td>
            <td><button type="button" className={'pc-notes'+(o.totalObservacoes?' has-notes':'')} onClick={()=>abrir(o.id)}
              aria-label={'Observações da O.S. '+o.numero+' ('+o.totalObservacoes+')'} aria-haspopup="dialog">
              <MessageSquare size={15} aria-hidden="true"/>{o.totalObservacoes||<Plus size={12} aria-hidden="true"/>}
            </button></td>
          </tr>)}</tbody>
        </table>
        {!recorte.total&&<div className="pc-empty"><SearchX size={24} aria-hidden="true"/>
          <strong>Nenhuma O.S. encontrada</strong>
          <button type="button" onClick={()=>aplicar(INICIAL)}>Ver todas em aberto</button></div>}
        <Paginacao recorte={recorte} alterar={pagina=>aplicar({pagina})}/>
      </>}
    </div>
    {ordem&&<Historico key={ordem.id} ordem={ordem} consultar={consultar} podeAnotar={permiteAnotar(fonte,ordem)}
      salvar={salvar} bloquear={bloquear} fechar={()=>abrir(null)} gravando={gravando}/>}
  </div>;
}
