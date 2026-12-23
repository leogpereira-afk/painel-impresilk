import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {
  ArrowLeft,ChevronDown,ChevronLeft,ChevronRight,CircleAlert,CircleCheck,
  ChartNoAxesCombined,Clock3,Factory,GripVertical,History,MessageCircle,MessageSquare,PackageCheck,Plus,RefreshCw,
  BriefcaseBusiness,PenTool,RotateCcw,Search,SearchX,Users,Wrench,X,
} from 'lucide-react';
import {useFiltroCentral} from '../hooks/useFiltroCentral.js';
import {
  ABAS_PCP,ETAPAS_PCP,MOVIVEIS,contatoPcp,corEtapa,momentoPcp,nomeVendedor,permiteAnotar,permiteMover,recortePcp,
} from '../lib/pcp-comercial.js';
import './PcpComercial.css';
import {useArrastePcp} from './useArrastePcp.js';
import {AtribuirResponsavel,FormularioRetrabalho,PainelRetrabalho} from './PcpRetrabalho.jsx';
import {MetricasPcp,TemposDaOrdem} from './PcpMetricas.jsx';
import {BotaoFotos,FotosPcp} from './PcpFotos.jsx';

const ICONES={aguardando:BriefcaseBusiness,designer:PenTool,producao:Factory,instalacao:Wrench,
  pronto:PackageCheck,retrabalho:RotateCcw,finalizado:CircleCheck};
const JANELA_FINALIZADAS='Últimos 3 dias';
const INICIAL={aba:null,busca:'',vendedor:'',meus:false,pagina:1,somenteBaixa:false,tamanho:0};
const semAcesso=e=>e?.status===401||e?.status===403;
const tituloEtapa=etapa=>ETAPAS_PCP[etapa]||ETAPAS_PCP.conferir;
function descreverEvento(item){
  if(typeof item.aguardaAprovacao==='boolean'){
    return item.aguardaAprovacao?'Aguardando aprovação da arte':'Espera pela aprovação da arte encerrada';
  }
  return [item.de&&tituloEtapa(item.de),tituloEtapa(item.para)].filter(Boolean).join(' → ');
}

function useOrdens(consultar){
  const [fonte,guardar]=useState(null);
  const [atualizando,carregar]=useState(true);
  const [gravando,gravar]=useState(false);
  const [erro,falhou]=useState('');
  const leitura=useRef(null);
  const envio=useRef(null);

  const bloquear=useCallback(()=>{
    leitura.current?.abort();
    guardar(null);
    carregar(false);
    falhou('Acesso indisponível. Confira a sua sessão.');
  },[]);

  const atualizar=useCallback(async ()=>{
    if(leitura.current||envio.current)return;
    const ctrl=new AbortController();
    leitura.current=ctrl;
    carregar(true);
    try{
      const d=await consultar({action:'listar'},ctrl.signal);
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(d?.ordens))throw Error('Consulta incompleta.');
      guardar(d);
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
      guardar(f=>f&&({...f,ordens:f.ordens.map(o=>o.id===body.id?
        {...d.ordem,totalFotos:d.ordem.totalFotos??o.totalFotos}:o)}));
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

function Historico({ordem,consultar,podeAnotar,podeMover,salvar,bloquear,fechar,gravando,verEtapas,verTempos,
  verFotos,atualizar,rascunhos,gestao}){
  const ref=useRef(null);
  const tentativa=useRef(null);
  const [detalhe,guardar]=useState(null);
  const [texto,escrever]=useState(()=>rascunhos.get(ordem.id)||'');
  const [erro,falhou]=useState('');
  const [etapas,trocar]=useState(verEtapas);
  const [rodada,repetir]=useState(0);
  const [enviando,setEnviando]=useState(false);
  const ocupado=gravando||enviando;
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
    if(!anotacao||!editavel||ocupado||!detalhe)return;
    falhou('');
    try{
      if(tentativa.current?.texto!==anotacao)tentativa.current={action:'observar',id,texto:anotacao,chave:crypto.randomUUID()};
      const d=await salvar(tentativa.current);
      visto.current=d.ordem;
      guardar(d);
      rascunhos.delete(id);
      escrever('');
      tentativa.current=null;
    }catch{
      falhou('Não foi possível confirmar a anotação. Confira o histórico e tente salvar o mesmo texto novamente.');
    }
  }
  async function atribuir(campos){
    const d=await salvar({action:'atribuir',id,versao:detalhe.ordem.versao,chave:crypto.randomUUID(),...campos});
    visto.current=d.ordem;
    guardar(d);
  }
  async function mudarAprovacao(e){
    if(ocupado||!detalhe||!podeMover||detalhe.ordem.etapa!=='designer')return;
    falhou('');
    try{
      const d=await salvar({action:'aprovacao',id,versao:detalhe.ordem.versao,chave:crypto.randomUUID(),
        aguardaAprovacao:e.target.checked});
      visto.current=d.ordem;
      guardar(d);
    }catch(erro){
      falhou(erro?.status===409?'A O.S. mudou. Confira a situação da arte antes de tentar novamente.':
        'Não foi possível confirmar a situação da arte. Atualize o histórico.');
    }
  }
  const eventos=detalhe&&(etapas?detalhe.movimentacoes:detalhe.observacoes);
  const atual=detalhe?{...detalhe.ordem,totalFotos:ordem.totalFotos??detalhe.ordem.totalFotos}:ordem;
  const sair=()=>{
    if(ocupado)return;
    if(texto.trim())rascunhos.set(id,texto);
    else rascunhos.delete(id);
    fechar();
  };
  return <dialog ref={ref} className="pc-drawer" aria-labelledby="pc-ordem"
    onCancel={e=>{e.preventDefault();sair();}} onClick={e=>{if(e.target===e.currentTarget&&e.clientX<ref.current.getBoundingClientRect().left)sair();}}>
    <div className="pc-drawer-head">
      <h2 id="pc-ordem"><MessageSquare size={19} aria-hidden="true"/>O.S. {numero}</h2>
      <button className="pc-icon" type="button" disabled={ocupado} onClick={sair} aria-label="Fechar histórico"><X size={16}/></button>
    </div>
    <h3>{atual.cliente}</h3>
    <div className="pc-info"><Vendedor ordem={atual}/><Telefone ordem={atual}/></div>
    {atual.etapa&&<Situacao ordem={atual}/>}
    {atual.etapa==='designer'&&<label className="pc-approval">
      <input type="checkbox" checked={!!atual.aguardaAprovacao} onChange={mudarAprovacao}
        disabled={ocupado||!detalhe||!podeMover||atual.podeMover===false}/>
      Aguardando aprovação da arte
    </label>}
    {atual.pendencia&&<p className="pc-muted">{atual.pendencia}</p>}
    {gestao&&<TemposDaOrdem iniciarAberto={verTempos} consultar={consultar} id={id} revisao={atual.versao} aoErroSessao={bloquear}/>}
    <FotosPcp ordem={atual} consultar={consultar} aoErroSessao={bloquear} aoAtualizar={atualizar}
      iniciarAberto={verFotos} aoEnviar={setEnviando}/>
    <div className="pc-log-tabs" role="group" aria-label="Histórico da ordem">
      <button type="button" aria-pressed={!etapas} onClick={()=>trocar(false)}>Observações ({detalhe?.observacoes.length??totalObservacoes})</button>
      <button type="button" aria-pressed={etapas} onClick={()=>trocar(true)}>Histórico de etapas</button>
    </div>
    {erro&&<Aviso erro>{erro} <button type="button" disabled={ocupado} onClick={()=>{visto.current=null;guardar(null);falhou('');repetir(n=>n+1);}}>Atualizar histórico</button></Aviso>}
    {!detalhe&&!erro&&<p role="status">Consultando histórico…</p>}
    {!etapas&&editavel&&<form onSubmit={enviar}>
      <textarea rows={3} maxLength={1000} required value={texto} disabled={ocupado} aria-label="Nova observação"
        placeholder="Escreva uma observação…" onChange={e=>escrever(e.target.value)}/>
      <div className="pc-editor"><span>{texto.length}/1000</span>
        <button type="submit" disabled={!detalhe||!texto.trim()||ocupado}><Plus size={15} aria-hidden="true"/>{gravando?'Salvando…':'Salvar observação'}</button>
      </div>
    </form>}
    {eventos&&<div aria-live="polite">{eventos.length?<ol className="pc-log">
      {eventos.map((item,i)=><li key={item.em+'-'+i}>
        {etapas?<span className="pc-avatar" data-cor="2"><History size={14} aria-hidden="true"/></span>:<Avatar nome={item.autor||'Equipe'}/>}
        <div><header><b>{item.autor}</b><time dateTime={item.em}>{momentoPcp(item.em)}</time></header>
        <p>{etapas?descreverEvento(item):item.texto}</p>
        {item.desfeita&&<strong>Movimentação desfeita</strong>}
        {item.desfaz&&<strong>Etapa anterior restaurada</strong>}
        {item.motivo&&<p><b>{item.setor} · {item.tipoFalha}</b><br/>{item.motivo}</p>}
        {gestao&&item.motivo&&!item.desfeita&&!item.desfaz&&<>
          <p><strong>Responsável pela falha</strong> · {item.responsavel?item.responsavel.nome+' · Ficha '+item.responsavel.id:'Em apuração'}</p>
          {item.eventoId&&<AtribuirResponsavel movimento={item} consultar={consultar} aoErroSessao={bloquear}
            salvando={ocupado} aoConfirmar={atribuir}/>}
        </>}</div>
      </li>)}
    </ol>:<p className="pc-empty">{etapas?'Nenhuma mudança de etapa registrada.':'Nenhuma observação nesta O.S.'}</p>}</div>}
  </dialog>;
}

function Paginacao({recorte,alterar,tamanho,redimensionar}){
  const {atual,paginas,total,inicio,linhas}=recorte;
  const primeira=Math.max(1,Math.min(paginas-2,atual-1));
  return <div className="pc-footer">
    <span aria-live="polite">{total? (inicio+1)+'–'+(inicio+linhas.length)+' de ':''}{total} {total===1?'ordem':'ordens'}</span>
    {total>15&&<select aria-label="Ordens por página" value={tamanho} onChange={e=>redimensionar(Number(e.target.value))}>
      {[15,25,50,100].map(n=><option value={n} key={n}>{n} por página</option>)}
    </select>}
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
  const rascunhos=useRef(new Map());
  const [compacto,compactar]=useState(false);
  const [filtro,filtrar]=useFiltroCentral('pcp',INICIAL);
  const [selecao,abrir]=useState(null);
  const [visao,exibir]=useState('fila');
  const [formulario,registrar]=useState(null);
  const [aviso,avisar]=useState(null);
  const {fonte,atualizando,gravando,erro,atualizar,salvar,bloquear}=useOrdens(consultar);
  const gestao=fonte?.gestao??fonte?.geral;
  const painel=!!(gestao&&visao!=='fila');
  const {busca,meus,somenteBaixa}=filtro;
  const aba=Object.hasOwn(ETAPAS_PCP,filtro.aba)?filtro.aba:'aguardando';
  const finais=aba==='finalizado';
  const vendedor=fonte?.geral?(meus&&fonte.meuVendedor?fonte.meuVendedor:filtro.vendedor):'';
  const ordem=selecao&&fonte&&(fonte.ordens.find(o=>o.id===selecao.id)||(painel&&selecao.registro));
  const vendedores=useMemo(()=>[...new Set(fonte?.ordens.map(nomeVendedor))].sort((a,b)=>a.localeCompare(b,'pt-BR')),[fonte]);
  const tamanho=filtro.tamanho||(compacto?15:25);
  const recorte=useMemo(()=>recortePcp(fonte?.ordens||[],{...filtro,aba,vendedor},tamanho),[fonte,filtro,aba,vendedor,tamanho]);
  const candidatas=useMemo(()=>fonte?.ordens.filter(o=>permiteMover(fonte,o)&&o.etapa!=='retrabalho')||[],[fonte]);
  const travado=gravando||!!erro||!!formulario||!!ordem;
  const {linha}=useArrastePcp({raiz,mover,desabilitado:travado||painel,ordens:fonte?.ordens});
  const alternativas=ABAS_PCP.filter(k=>k!==aba&&recorte.totais[k]);
  useEffect(()=>{
    // Escolher uma etapa só na entrada. Ao esvaziar uma aba com o arraste,
    // manter a etapa selecionada e a posição do usuário.
    if(fonte&&(!Object.hasOwn(ETAPAS_PCP,filtro.aba)||aba==='conferir'&&!recorte.conferir)){
      const primeira=MOVIVEIS.find(k=>recorte.carteira[k])||(recorte.conferir?'conferir':'aguardando');
      filtrar(f=>({...f,aba:primeira,pagina:1}));
    }
  },[fonte,aba,filtro.aba,recorte,filtrar]);
  useEffect(()=>{
    const observer=new ResizeObserver(([e])=>compactar(e.contentRect.width<=685));
    observer.observe(raiz.current);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(selecao&&!ordem)abrir(null);
    if(!fonte?.podeMover)registrar(null);
    if(!fonte){
      avisar(null);
      rascunhos.current.clear();
    }
  },[selecao,ordem,fonte]);

  function paginar(valores){
    aplicar(valores);
    if(raiz.current?.getBoundingClientRect().top<0)raiz.current.scrollIntoView({block:'start'});
  }

  function aplicar(valores){
    filtrar(f=>({...f,pagina:1,...valores}));
  }
  function mover(o,etapa){
    if(travado||!permiteMover(fonte,o)||!MOVIVEIS.includes(etapa)||etapa===o.etapa)return;
    if(etapa==='retrabalho')registrar({ordem:o});
    else mudar(o,etapa);
  }
  async function mudar(o,etapa,campos={}){
    if(gravando)return;
    const atual=fonte.ordens.find(item=>item.id===o.id);
    const problema=texto=>{
      if(formulario)registrar(f=>f&&({...f,erro:texto}));
      else avisar({erro:true,texto});
    };
    if(!atual||!permiteMover(fonte,atual)||atual.versao!==o.versao||erro){
      problema('A fila mudou. Confira a O.S. antes de tentar novamente.');
      return;
    }
    const chave=crypto.randomUUID();
    avisar(null);
    if(formulario)registrar(f=>({...f,erro:''}));
    try{
      const d=await salvar({action:'mover',id:o.id,etapa,versao:o.versao,chave,...campos});
      registrar(null);
      if(d.ordem.etapa!==etapa){
        avisar({erro:true,texto:'A etapa mudou durante a gravação. Confira a O.S. '+o.numero+'.'});
        return;
      }
      avisar({texto:'O.S. '+o.numero+' · '+tituloEtapa(o.etapa)+' → '+tituloEtapa(etapa),
        desfazer:campos.desfazerDe?null:{ordem:d.ordem,anterior:o.etapa,chave}});
    }catch(e){
      if(!semAcesso(e))problema(e?.status===409?'A O.S. mudou. Confira a etapa atual antes de tentar novamente.':
        e?.status===400?e.message:'Não foi possível confirmar a mudança de etapa. Confira a atualização.');
    }
  }
  const alteracao=aviso?.desfazer;
  const undo=alteracao&&fonte?.ordens.some(o=>o.id===alteracao.ordem.id&&o.versao===alteracao.ordem.versao&&permiteMover(fonte,o))
    ?alteracao:null;
  const sincronizacao=fonte?.atualizadoEm||fonte?.consultadoEm;
  const rotuloHora=fonte?.atualizadoEm?'Atualizado às ':'Consulta às ';
  return <div ref={raiz} className="pcpcom" data-individual={fonte?.geral===false||undefined}>
    <div className="pc-heading">
      {gestao&&<div className="pc-views" role="group" aria-label="Visões do PCP">
        <button type="button" aria-pressed={!painel} onClick={()=>exibir('fila')}>
          <Factory size={16} aria-hidden="true"/>Ordens de serviço</button>
        <button type="button" aria-pressed={visao==='metricas'} onClick={()=>exibir('metricas')}>
          <Clock3 size={16} aria-hidden="true"/>Métricas</button>
        <button type="button" aria-pressed={visao==='retrabalho'} onClick={()=>exibir('retrabalho')}>
          <ChartNoAxesCombined size={16} aria-hidden="true"/><span><span className="pc-full">Painel de </span>retrabalho</span></button>
      </div>}
      {!painel&&fonte&&<span className="pc-total" title={vendedor?'O.S. abertas de '+vendedor:'O.S. abertas da sua carteira'}>Total de O.S. <b>{recorte.carteira.abertas}</b></span>}
      {!painel&&fonte&&<span className="pc-tip">{finais?'Baixa automática · últimas 72 h':
        fonte.podeMover?<><GripVertical size={15} aria-hidden="true"/>Arraste até a etapa de destino</>:null}</span>}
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
    {fonte&&painel?<>{visao==='metricas'?<MetricasPcp consultar={consultar} revisao={fonte.ordens}
      aoErroSessao={bloquear} abrirOrdem={registro=>abrir({id:registro.id,registro,verEtapas:true})}/>
      :<PainelRetrabalho consultar={consultar} revisao={fonte.ordens}
      abrirOrdem={(id,registro)=>abrir({id,registro,verEtapas:true})}
      registrar={candidatas.length&&!erro?()=>registrar({ordem:null}):null} aoErroSessao={bloquear}/>}
      {erro&&<Aviso erro>{erro}</Aviso>}</>:<>
    <h1 className="pc-sr">Ordens de serviço</h1>
    {fonte&&<div className="pc-tools" role="search" aria-label="Filtrar ordens de serviço">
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
      {fonte.geral&&fonte.meuVendedor&&<label className="pc-mine" title={fonte.meuVendedor}>
        <input type="checkbox" role="switch" checked={meus} onChange={e=>aplicar({meus:e.target.checked})}/>
        Meus pedidos
      </label>}
      {finais&&<span className="pc-date pc-period" title="A O.S. sai da lista 72 horas após a conclusão.">
        <Clock3 size={15} aria-hidden="true"/>{JANELA_FINALIZADAS}
      </span>}
    </div>}
    {fonte&&<div className="pc-tabs" role="group" aria-label="Etapas das ordens de serviço">
      {ABAS_PCP.map(etapa=>{
        const Icone=ICONES[etapa];
        return <button type="button" key={etapa} aria-pressed={aba===etapa} data-cor={corEtapa(etapa)} data-etapa={etapa}
          title={etapa==='finalizado'?JANELA_FINALIZADAS:undefined}
          onClick={()=>paginar({aba:etapa,somenteBaixa:false})}>
          <b><Icone size={17} aria-hidden="true"/>{recorte.carteira[etapa]}</b>
          <span>{ETAPAS_PCP[etapa]}{etapa==='finalizado'?' · 72 h':''}</span>
        </button>;
      })}
    </div>}
    <div className="pc-sheet">
      {!fonte&&!erro&&<div className="pc-empty" role="status">Consultando ordens de serviço…</div>}
      {erro&&<Aviso erro>{erro} {fonte&&'Exibindo a última consulta. '}
        <button type="button" disabled={atualizando||gravando} onClick={()=>atualizar()}>Tentar novamente</button></Aviso>}
      {fonte&&<>
        {fonte.aviso&&<Aviso>{fonte.aviso}</Aviso>}
        <div className="pc-results">
          {recorte.conferir>0&&<button type="button" aria-pressed={aba==='conferir'}
            onClick={()=>aplicar({aba:'conferir',somenteBaixa:false})}>Conferir vínculo · {recorte.conferir}</button>}
          {!finais&&(recorte.baixas>0||somenteBaixa)&&<button type="button" aria-pressed={somenteBaixa}
            onClick={()=>aplicar({somenteBaixa:!somenteBaixa})}><CircleAlert size={14}/>Conferir baixa · {recorte.baixas}</button>}
          {(busca||filtro.vendedor||meus||somenteBaixa)&&<button type="button" onClick={()=>aplicar({...INICIAL,aba,tamanho})}>Limpar filtros</button>}
          {(busca||somenteBaixa)&&<span aria-live="polite">{recorte.total} de {aba==='conferir'?recorte.conferir:recorte.carteira[aba]} {finais?'finalizadas':'na etapa'}</span>}
        </div>
        <table className="pc-table" aria-label="Ordens de serviço" aria-busy={atualizando}>
          <thead><tr>{['O.S.','Cliente','Telefone','Vendedor',finais?'Conclusão':'Situação','Fotos e notas'].map(s=>
            <th key={s} scope="col">{s}</th>)}</tr></thead>
          <tbody>{recorte.linhas.map(o=><tr key={o.id} {...(permiteMover(fonte,o)?linha(o):{})}>
            <td>{permiteMover(fonte,o)&&<span className="pc-grip" aria-hidden="true"><GripVertical size={16}/></span>}
              <button className="pc-number" type="button" aria-haspopup="dialog" aria-label={'Detalhes da O.S. '+o.numero} onClick={()=>abrir({id:o.id,verEtapas:o.etapa==='retrabalho'})}>{o.numero}</button></td>
            <td>{o.cliente||'Cliente não informado'}
              {o.etapa==='designer'&&o.aguardaAprovacao&&<small className="pc-flag pc-await">Aguardando aprovação</small>}
              {o.baixaLocal&&<small className="pc-flag" title={o.pendencia}>Conferir baixa local</small>}
              {o.setor&&<small className="pc-flag">{o.setor}{aba==='retrabalho'?' · '+o.motivo:''}</small>}
              {rascunhos.current.has(o.id)&&<small className="pc-flag">Rascunho</small>}
            </td>
            <td><Telefone ordem={o}/></td>
            <td><Vendedor ordem={o}/></td>
            <td><Situacao ordem={o} mover={permiteMover(fonte,o)?mover:null} ocupado={gravando||!!erro}/></td>
            <td><div className="pc-actions">
              <BotaoFotos ordem={o} abrir={()=>abrir({id:o.id,verFotos:true})}/>
              <button type="button" className={'pc-notes'+(o.totalObservacoes?' has-notes':'')} onClick={()=>abrir({id:o.id})}
                aria-label={'Observações da O.S. '+o.numero+' ('+o.totalObservacoes+')'} aria-haspopup="dialog">
                <MessageSquare size={15} aria-hidden="true"/>{o.totalObservacoes||<Plus size={12} aria-hidden="true"/>}
              </button>
            </div></td>
          </tr>)}</tbody>
        </table>
        {!recorte.total&&<div className="pc-empty"><SearchX size={24} aria-hidden="true"/>
          {somenteBaixa?<button type="button" onClick={()=>aplicar({somenteBaixa:false})}>Remover filtro de baixa</button>:
            alternativas.length?<><strong>{busca?'Encontramos em outra etapa':'Nenhuma O.S. nesta etapa'}</strong>
              {alternativas.map(k=><button key={k} type="button" onClick={()=>paginar({aba:k})}>{ETAPAS_PCP[k]} ({recorte.totais[k]})</button>)}</>:
            <><strong>Nenhuma O.S. encontrada</strong>
              {(busca||vendedor)&&<button type="button" onClick={()=>paginar(INICIAL)}>Limpar busca e filtros</button>}</>}</div>}
        <Paginacao recorte={recorte} tamanho={tamanho} alterar={pagina=>paginar({pagina})} redimensionar={n=>paginar({tamanho:n})}/>
      </>}
    </div>
    </>}
    {fonte&&!formulario&&!ordem&&((aviso&&(!alteracao||undo))||gravando)&&<div className="pc-feedback">
      {gravando?<Aviso>Salvando etapa…</Aviso>:<Aviso erro={aviso.erro} fechar={()=>avisar(null)}>
        {aviso.texto}
        {undo?.ordem.etapa==='retrabalho'&&<button type="button" onClick={()=>abrir({id:undo.ordem.id,verFotos:true})}>Anexar fotos</button>}
        {undo?.ordem.etapa==='retrabalho'&&gestao&&!painel&&<button type="button" onClick={()=>exibir('retrabalho')}>Ver no painel</button>}
        {undo&&<button type="button" disabled={!!erro} onClick={()=>mudar(undo.ordem,undo.anterior,{desfazerDe:undo.chave})}>
          <RotateCcw size={14} aria-hidden="true"/>Desfazer</button>}
      </Aviso>}
    </div>}
    {fonte?.podeMover&&formulario&&<FormularioRetrabalho gestao={gestao} ordem={formulario.ordem} ordens={candidatas} consultar={consultar} aoErroSessao={bloquear}
      aoCancelar={()=>registrar(null)} aoConfirmar={(campos,o)=>mudar(o,'retrabalho',campos)}
      salvando={gravando} erro={formulario.erro||erro}/>}
    {ordem&&<Historico key={[ordem.id,fonte.geral,gestao,fonte.podeMover].join('|')} ordem={ordem} consultar={consultar} podeAnotar={permiteAnotar(fonte,ordem)}
      verFotos={!!selecao.verFotos} atualizar={atualizar} podeMover={permiteMover(fonte,ordem)}
      verEtapas={!!selecao.verEtapas} verTempos={visao==='metricas'} rascunhos={rascunhos.current} gestao={gestao}
      salvar={salvar} bloquear={bloquear} fechar={()=>abrir(null)} gravando={gravando}/>}
  </div>;
}
