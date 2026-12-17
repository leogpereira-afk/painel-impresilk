import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, CircleDollarSign, Clock3, Crosshair, FileCheck2, ListFilter, Monitor, RefreshCw, Search, Trophy, X, TrendingUp} from 'lucide-react';
import {listarAtivos} from '../../services/ativos.js';
import {listarCadastrosLicitacoes} from '../../services/licitacoes-cadastros.js';
import {agoraBrasilia, ETAPAS, FASES, dataBR, reais, filtrarCarteira, indicadores, montarCarteira} from '../../lib/licitacoes-comando.mjs';
import {situacaoCadastro} from '../../lib/licitacoes-cadastros.mjs';
import Silk from '../Silk.jsx';
import FichaComando, {LinkSeguro} from './FichaComando.jsx';
import RadarSilk from './RadarSilk.jsx';
import ExportarComando from './ExportarComando.jsx';
import MercadoSilk from './MercadoSilk.jsx';
import AssistenteSilk from './AssistenteSilk.jsx';
import DinheiroLicitacoes from './DinheiroLicitacoes.jsx';
import './comando.css';

const padrao={periodo:'tudo',ordem:'prioridade',busca:'',etapa:'',de:'',ate:'',base:'auto',responsavel:'',escopo:''};
const periodos={tudo:'Todo o histórico',mes:'Este mês',semestre:'Este semestre',ano:'Este ano',intervalo:'Outras datas',semData:'Sem data'};
const bases={auto:'Data da ficha',proposta:'Envio previsto',resultado:'Resultado',captacao:'Captação'};
const escopos={preparo:'Em preparação',envio:'Envios comprovados',ganhas:'Ganhas informadas',decididas:'Disputas decididas',perdidas:'Perdidas',parado:'Com dinheiro parado'};
const opcoes=o=>Object.entries(o).map(([v,t])=><option key={v} value={v}>{t}</option>);
const listaSecoes=['Hoje','Funil','Carteira','Radar','Mercado','Silk'];
const listaGanhas=['Execução','Ordens e caixa','Mercado','Silk'];
const taxa=r=>r.taxa==null?'—':r.taxa.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const idLinha=l=>[l.processo,l.comando.item&&'Item '+l.comando.item,l.comando.lote&&'Lote '+l.comando.lote].filter(Boolean).join(' · ');
const breve=v=>v?.length>=10?v.slice(8,10)+'/'+v.slice(5,7)+(v.length>10?' às '+v.slice(11):''):'Sem data';
function Metrica({icon:Icon,titulo,valor,info,acao,ativa,tom}){
 const Tag=acao?'button':'div';
 return <Tag className="lc-kpi" data-tone={tom} onClick={acao} aria-pressed={acao?!!ativa:undefined}>
  <span><Icon size={16}/>{titulo}{acao&&<ArrowUpRight className="lc-right" size={14}/>}</span>
  <strong>{valor}</strong><small>{info}</small>
 </Tag>;
}
function Indicadores({r,ganhas,f,filtrar,aoGanhas}){
 const agrupar=escopo=>()=>filtrar({escopo:f.escopo===escopo?'':escopo,urgente:false});
 if(ganhas)return <div className="lc-kpis">
  <Metrica icon={Trophy} titulo="Homologado" valor={reais(r.homologado.valor)} info={r.homologado.n+' de '+r.ganhas+' com valor comprovado'} tom="navy"/>
  <Metrica icon={FileCheck2} titulo="Contratado" valor={reais(r.contratado.valor)} info={r.contratado.n+' instrumentos identificados'}/>
  <Metrica icon={TrendingUp} titulo="Faturado" valor={reais(r.faturado.valor)} info={r.faturado.n+' fichas com informação'}/>
  <Metrica icon={CheckCircle2} titulo="Recebido" valor={reais(r.recebido.valor)} info={r.recebido.n+' fichas com informação'} tom="green"/>
  <Metrica icon={CircleDollarSign} titulo="Dinheiro parado" valor={reais(r.parado.valor)} info="A faturar + vencido" tom="amber" acao={agrupar('parado')} ativa={f.escopo==='parado'}/>
 </div>;
 return <div className="lc-kpis">
  <Metrica icon={Crosshair} titulo="Em preparação" valor={r.ativas} info={r.processos+' processos no recorte'} tom="navy" acao={agrupar('preparo')} ativa={f.escopo==='preparo'}/>
  <Metrica icon={Clock3} titulo="Ação imediata" valor={r.urgentes} info="Bloqueio, atraso ou hoje" tom="amber" acao={()=>filtrar({urgente:!f.urgente,escopo:''})} ativa={f.urgente}/>
  <Metrica icon={FileCheck2} titulo="Envios" valor={r.envios} info="Com comprovante" acao={agrupar('envio')} ativa={f.escopo==='envio'}/>
  <Metrica icon={Trophy} titulo="Ganhas" valor={r.ganhas} info={r.vitorias+' vitórias comprovadas'} tom="green" acao={aoGanhas}/>
  <Metrica icon={TrendingUp} titulo="Taxa de vitória" valor={taxa(r)} info={r.decididas?r.vitorias+' de '+r.decididas+' decisões':'Sem disputas decididas'} acao={agrupar('decididas')} ativa={f.escopo==='decididas'}/>
 </div>;
}
function Filtros({f,setF,linhas}){
 const [expandido,exibir]=useState(false);
 const options=k=>({value:f[k]||'',onChange:e=>setF({...f,[k]:e.target.value})});
 const limpar=()=>{setF(padrao);exibir(false)};
 return <section className="lc-filtros" aria-label="Filtros da carteira">
  <div className="lc-actions">
   <label className="lc-search"><Search size={16}/><input type="search" aria-label="Buscar na carteira" placeholder="Órgão, produto, item ou cidade" {...options('busca')}/></label>
   <select aria-label="Período" {...options('periodo')}>{opcoes(periodos)}</select>
   <select aria-label="Etapa da carteira" {...options('etapa')}><option value="">Todas as etapas</option>{opcoes(ETAPAS)}</select>
   <button className="lc-btn" aria-expanded={expandido} onClick={()=>exibir(!expandido)}><ListFilter size={16}/> Filtros</button>
   {JSON.stringify(f)!==JSON.stringify(padrao)&&<button className="lc-btn" onClick={limpar}>Limpar</button>}
  </div>
  {(expandido||f.periodo==='intervalo')&&<div className="lc-grid">
   <label>Considerar<select {...options('base')}>{opcoes(bases)}</select></label>
   {f.periodo==='intervalo'&&<><label>De<input type="date" {...options('de')}/></label><label>Até<input type="date" {...options('ate')}/></label></>}
   <label>Responsável<select {...options('responsavel')}><option value="">Toda a equipe</option>{[...new Set(linhas.map(l=>l.item.responsavel||'A definir'))].sort().map(s=><option key={s}>{s}</option>)}</select></label>
   <label>Ordenar por<select {...options('ordem')}>{opcoes({prioridade:'Prioridade',prazo:'Prazo mais próximo',novas:'Mais recentes',nota:'Nota Silk',preco:'Maior referência'})}</select></label>
   <label>Recorte<select {...options('escopo')}><option value="">Todos os itens</option>{opcoes(escopos)}</select></label>
   <label className="lc-check"><input type="checkbox" checked={!!f.risco} onChange={e=>setF({...f,risco:e.target.checked})}/> Só com pendências</label>
   <label className="lc-check"><input type="checkbox" checked={!!f.urgente} onChange={e=>setF({...f,urgente:e.target.checked})}/> Ação imediata</label>
  </div>}
  {f.periodo==='intervalo'&&f.de&&f.ate&&f.de>f.ate&&<p className="lc-error">O início precisa ser anterior ao fim do intervalo.</p>}
 </section>;
}
function Lista({linhas,abrir,ganhas=false,publica=false}){
 const [limite,mais]=useState(20);
 return <div className="lc-queue">{linhas.slice(0,limite).map(l=>{
   const {item:i,comando:c,financeiro:v}=l;
   const urgente=['Urgente','Hoje'].includes(l.prioridade);
   const motivo=l.bloqueios[0]||l.pendencias[0];
   return <article className="lc-row" key={i.id} data-alert={urgente}>
    <div><span className="lc-badge" data-risk={urgente}>{l.prioridade}</span>
     <strong className="lc-due">{l.tipoPrazo||'Prazo pendente'}</strong><small>{breve(l.prazo)}</small>
    </div>
    <div><small className="lc-blue">{l.orgao}</small><h4>{l.produto}</h4>
     <small>{idLinha(l)||'Identificar item'} · {l.rotulo}</small>
     {!publica&&<p className="lc-next">{i.responsavel||'A definir'} · {l.proximaAcao}</p>}
     {motivo&&publica&&<span className="lc-badge">{l.bloqueios.length+l.pendencias.length} pontos de atenção</span>}
     {motivo&&!publica&&<details><summary>{motivo}</summary>
      {!publica&&<ul>{[...l.bloqueios,...l.pendencias].map(m=><li key={m}>{m}</li>)}</ul>}
     </details>}
    </div>
    {!publica&&<div className="lc-rightcol">
     {c.situacaoResultado==='anulado'||l.duplicada?<strong>{l.duplicada?'Duplicidade a resolver':'Anulado'} · fora da soma</strong>:ganhas?<><small>Recebido</small><strong>{reais(v.recebido)}</strong><small>Contrato · {reais(l.contratado)}</small></>:
      <><small>Referência do item</small><strong>{reais(l.referencia)}</strong>
       {l.preparo&&<button className="lc-score" onClick={()=>abrir(i,3)}>Silk · {Number.isFinite(l.silk.nota)?l.silk.nota+'/100':'Avaliar'}</button>}</>}
     <div className="lc-links"><LinkSeguro href={c.fonteEdital}>Edital</LinkSeguro><LinkSeguro href={c.portalUrl}>Sala</LinkSeguro></div>
    </div>}
    {!publica&&<button className="lc-btn lc-open" onClick={()=>abrir(i,ganhas?5:0)} aria-label={'Abrir ficha de '+l.produto}>Abrir <ArrowRight size={15}/></button>}
   </article>;
  })}
  {linhas.length>limite&&<button className="lc-btn" onClick={()=>mais(n=>n+20)}>Ver mais {Math.min(20,linhas.length-limite)} de {linhas.length-limite} restantes</button>}
 </div>;
}
function Agenda({linhas,abrir,hoje}){
 const todos=linhas.flatMap(l=>l.eventos.filter(e=>e.v.slice(0,10)>=hoje).map(e=>({...e,l}))).sort((a,b)=>a.limite.localeCompare(b.limite));
 const [ver,setVer]=useState(false);
 return <section className="lc-box lc-calendar"><h3><CalendarClock size={18}/> Próximos prazos</h3>
  <small>Horário de Brasília · por compromisso</small>
  {todos.slice(0,ver?60:5).map(({tipo,v,l},i)=><button type="button" key={l.item.id+i} onClick={()=>abrir(l.item,1)}>
   <span>{breve(v)} · {tipo}</span><strong>{l.orgao}</strong><small>{idLinha(l)}</small>
  </button>)}
  {!todos.length&&<p className="lc-muted">Sem próximos prazos informados no recorte. Confira o edital e a data da ação interna.</p>}
  {todos.length>5&&<button className="lc-link" onClick={()=>setVer(!ver)}>{ver?'Recolher':'Ver próximos '+Math.min(todos.length,60)}</button>}
 </section>;
}
function Funil({linhas,abrir}){
 return <section className="lc-box"><h3>Carteira por fase</h3><p className="lc-muted">Cada ficha aparece na etapa atual. Abra um item para registrar a mudança e a decisão da equipe.</p>
 <div className="lc-funnel">{Object.entries(FASES).map(([nome,etapas])=>{
   const grupo=linhas.filter(l=>etapas.includes(l.etapa));
   return <section key={nome}><h4>{nome}<span>{grupo.length}</span></h4>
    <div className="lc-meter"><span style={{width:(100*grupo.length/Math.max(1,linhas.length))+'%'}}/></div>
    {grupo.map(l=><button className="lc-cell" key={l.item.id} onClick={()=>abrir(l.item)}><span className="lc-blue">{l.rotulo}</span><strong>{l.produto}</strong>
      <small>{l.orgao} · {breve(l.prazo)}</small><small>{l.item.responsavel||'Definir responsável'}</small></button>)}
    {!grupo.length&&<small>Sem itens</small>}</section>;
 })}</div></section>;
}
function Caixa({r}){
 return <section className="lc-box"><h3>Da ordem ao recebimento</h3><p className="lc-muted">Saldos manuais por ficha. A cobertura aparece abaixo de cada etapa. Um mesmo valor pode passar por várias etapas.</p>
  <div className="lc-flow">{Object.entries({ata:'Teto em ata',solicitado:'Solicitado',executado:'Executado',aFaturar:'A faturar',aReceber:'A receber',vencido:'Vencido'}).map(([k,t])=>
   <div key={k}><small>{t}</small><strong>{reais(r[k].valor)}</strong><small>{r[k].n} de {r.ganhas} fichas</small></div>)}</div></section>;
}
function Reuniao({linhas,r,agora,fechar}){
 const ref=useRef(null);
 useEffect(()=>{const d=ref.current;d.showModal();return()=>d.close()},[]);
 return <dialog className="lc-reuniao" ref={ref} aria-label="Resumo para reunião" onCancel={e=>{e.preventDefault();fechar()}}>
  <div className="lc-actions"><Silk decorative portrait/><h2>Licitações · reunião</h2><button className="lc-btn lc-right" onClick={fechar}><X size={16}/> Sair da reunião</button></div>
  <p>{r.processos} processos identificados · {r.itens} fichas sem repetição · {r.urgentes} em atenção · {dataBR(agora)} BRT</p>
  <ExportarComando linhas={linhas} agora={agora} modoReuniao/>
  <Lista linhas={linhas} publica/>
 </dialog>;
}
export default function CentralLicitacoes({ganhas,itens,setItens,erro,limparErro,sessao,acervo,aoDocumentos,editar,aoVer,aoCadastrar,
  pesquisa,aoPesquisa,mudarVisao,fichaInicial,limparFicha}){
 const secoes=ganhas?listaGanhas:listaSecoes;
 const [secao,mudar]=useState(secoes[0]),[f,setF]=useState(padrao);
 const [agora,relogio]=useState(agoraBrasilia),[aberta,setAberta]=useState(null),[reuniao,tela]=useState(false);
 const [aviso,informar]=useState(''),[consulta,setConsulta]=useState(''),[falha,setFalha]=useState('');
 const [cadastros,setCadastros]=useState(null),[lendo,setLendo]=useState(false);
 const geracao=useRef(0),ativo=useRef(true),abriu=useRef(false);
 const lerPortais=useCallback(async signal=>{
   try{const resp=await listarCadastrosLicitacoes(signal);if(!signal.aborted)setCadastros(resp.itens||[])}
   catch{if(!signal.aborted)setCadastros(null)}
 },[]);
 const [tentativa,repetir]=useState(0);
 useEffect(()=>{
   ativo.current=true;const ab=new AbortController();void lerPortais(ab.signal);
   const tick=()=>relogio(agoraBrasilia()),timer=setInterval(tick,15000);
   window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);
   return()=>{ab.abort();ativo.current=false;clearInterval(timer);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick)};
 },[lerPortais,tentativa]);
 const hoje=agora.slice(0,10);
 const todas=useMemo(()=>montarCarteira(itens||[],{agora,acervo:{base:acervo.base,permitido:acervo.permitido},cadastros}),[itens,agora,acervo.base,acervo.permitido,cadastros]);
 const base=useMemo(()=>ganhas?todas.filter(l=>l.ganha):todas,[ganhas,todas]);
 const linhas=useMemo(()=>filtrarCarteira(base,f,hoje),[base,f,hoje]);
 const r=useMemo(()=>indicadores(linhas),[linhas]);
 const abrir=(i,aba=0)=>{if(lendo){geracao.current++;setLendo(false)}informar('');setAberta({id:i.id,aba:typeof aba==='number'?aba:0})};
 const linha=todas.find(l=>l.item.id===aberta?.id);
 useEffect(()=>{
   if(!fichaInicial){abriu.current=false;return}if(abriu.current||!itens)return;
   abriu.current=true;
   if(itens.some(i=>i.id===fichaInicial))setAberta({id:fichaInicial,aba:0});
   else informar('A ficha solicitada não está disponível neste acesso.');
   limparFicha();
 },[fichaInicial,itens,limparFicha]);
 async function atualizar(){
   if(lendo||aberta)return;
   const n=++geracao.current;setLendo(true);setFalha('');repetir(v=>v+1);acervo.atualizar();
   try{
    const lista=await listarAtivos();
    if(!ativo.current||geracao.current!==n)return;
    setItens(lista.filter(i=>i.tipo==='licitacao'));limparErro();setConsulta(agoraBrasilia().slice(11));informar('');
   }catch(e){if(ativo.current&&geracao.current===n)setFalha(e.message||'Consulta indisponível.')}
   finally{if(ativo.current&&geracao.current===n)setLendo(false)}
 }
 function salvo(item,mensagem){
   geracao.current++;setItens(xs=>[...xs.filter(x=>x.id!==item.id),item]);setAberta(null);
   informar(mensagem||'Ficha salva. '+(ganhas&&item.status!=='ganha'?'A ficha saiu do recorte de ganhas.':'A carteira foi recalculada.'));
 }
 const portalPendente=cadastros?.filter(p=>situacaoCadastro(p,hoje).grupo==='pendente').length;
 const filtros=[periodos[f.periodo],bases[f.base],f.periodo==='intervalo'?[f.de||'Início',f.ate||'Hoje'].join(' a '):'',f.busca,f.responsavel,ETAPAS[f.etapa],escopos[f.escopo],f.risco&&'Pendências',f.urgente&&'Imediatas'].filter(Boolean).join(' · ');
 const navegar=s=>{mudar(s);informar('')};
 const hojeLista=linhas.filter(l=>l.prioridade!=='Encerrada');
 const titulo=ganhas?'Licitações ganhas':'Ganhar licitações';
 const alerta=r.repetidas?r.repetidas+' fichas com identificação repetida ficaram fora dos totais.':'';
 const trocar=patch=>{setF({...f,...patch});navegar(ganhas?'Execução':'Carteira')};
 const escopo=ganhas?'Execução':'Hoje';
 const resumo=secao==='Hoje'||secao==='Execução'||secao==='Carteira';
 const disponivel=itens!==null&&!erro;
 if(reuniao)return <Reuniao linhas={linhas} r={r} agora={agora} fechar={()=>tela(false)}/>;
 return <div className="lc-shell">
  <div className="lc-banner">
   <Silk decorative portrait/><div className="lc-banner-text"><small>IMPRESILK &nbsp; / &nbsp; {ganhas?'CONTRATOS E RECEBIMENTOS':'DECISÃO COMERCIAL'}</small>
    <h2>{titulo}</h2><p>{ganhas?'Acompanhe cada ordem até o recebimento.':'Escolha onde disputar, por qual preço e quem cuida do próximo passo.'}</p></div>
   <div className="lc-banner-side"><button className="lc-btn" disabled={lendo||!!aberta||(!itens&&!erro)} onClick={atualizar}><RefreshCw size={15}/>{lendo?'Consultando…':'Atualizar carteira'}</button>
    <small>{consulta?'Leitura às '+consulta:'Relógio · '+agora.slice(11)} BRT</small></div>
  </div>
  <nav className="lc-subnav" aria-label="Painel de comando">{secoes.map(s=><button key={s} aria-pressed={secao===s} onClick={()=>navegar(s)}>{s}</button>)}</nav>
  {aviso&&<p className="lc-note" role="status">{aviso}</p>}
  {(erro||falha)&&<p role="alert" className="lc-error">{erro||falha} {disponivel?'Os dados anteriores foram mantidos.':''} Use Atualizar carteira.</p>}
  {secao==='Radar'?<>
    {pesquisa.erro&&<p role="alert" className="lc-error">Falha na leitura da pesquisa. {pesquisa.erro}</p>}
    {pesquisa.carregando&&<p role="status">Consultando o relatório…</p>}
    <RadarSilk pesquisa={pesquisa.dados} agora={agora} aoVer={aoVer} aoPesquisar={aoPesquisa} aoCadastrar={aoCadastrar}/>
   </>:!disponivel?!erro&&<p className="lc-empty" role="status">Consultando a carteira compartilhada…</p>:<>
    <Filtros f={f} setF={setF} linhas={base}/>
    <Indicadores r={r} ganhas={ganhas} f={f} filtrar={trocar} aoGanhas={()=>mudarVisao('ganhas')}/>
    <div className="lc-toolbar"><div><strong>{linhas.length} de {base.length} fichas</strong>
     <details><summary>{filtros}</summary><p>A data da ficha usa, em ordem, resultado, limite da proposta, credenciamento, sessão, captação ou agenda. Os valores de execução representam o saldo integral das fichas selecionadas. O período não recorta o fluxo de caixa por mês.</p>
     <p>Taxa por item ou lote com fonte, identificação e data da homologação. Credenciamentos, desistências e resultados sem comprovação ficam fora. Referências e atas são potenciais. O traço indica ausência de informação.</p></details></div>
     <div className="lc-actions"><button className="lc-btn" onClick={()=>tela(true)} disabled={!linhas.length}><Monitor size={16}/> Reunião</button>
     <ExportarComando linhas={linhas} agora={agora} filtros={filtros} titulo={titulo} modoReuniao={false}/></div>
    </div>
    {alerta&&<p className="lc-warn">{alerta}</p>}
    {!linhas.length?<div className="lc-empty"><Trophy size={27}/><h3>{base.length?'Sem fichas neste filtro':ganhas?'Nenhuma vitória registrada':'A carteira ainda está vazia'}</h3>
     <p>{base.length?'Tente outro período ou limpe os filtros.':ganhas?'Registre o resultado no item acompanhado. As ordens e os recebimentos aparecerão aqui.':'Encontre uma oportunidade no radar ou use Nova licitação.'}</p>
     <button className="lc-btn" onClick={()=>base.length?setF(padrao):ganhas?mudarVisao('ganhar'):navegar('Radar')}>{base.length?'Limpar filtros':ganhas?'Ver carteira':'Abrir radar'}</button></div>:<>
     {ganhas&&resumo&&<Caixa r={r}/>}
     {resumo&&<div className={'lc-columns'+(secao!==escopo?' lc-single':'')}>
      <section className="lc-box"><div className="lc-toolbar"><h3>{ganhas?'Contratos e atas':secao==='Hoje'?'Próximas ações':'Todos os itens'}</h3>
       {secao==='Hoje'&&<button className="lc-link" onClick={()=>navegar('Carteira')}>Ver carteira <ArrowRight size={14}/></button>}</div>
       {secao==='Hoje'&&!hojeLista.length&&<p className="lc-empty">Nenhuma ação em aberto neste recorte. Veja os registros encerrados na Carteira.</p>}
       <Lista linhas={secao==='Hoje'?hojeLista:linhas} abrir={abrir} ganhas={ganhas}/>
      </section>
      {secao===escopo&&<aside><Agenda linhas={linhas} hoje={hoje} abrir={abrir}/>
       {!ganhas&&<section className="lc-box"><h3>Antes da disputa</h3>
        <p className="lc-muted">{r.referencia.n} de {r.ativas} fichas em preparação com referência identificada</p><strong className="lc-money">{reais(r.referencia.valor)}</strong>
        <small>Referência dos itens · demanda incerta</small>
        <button className="lc-shortcut" onClick={()=>mudarVisao('cadastros')}>{portalPendente==null?'Consultar cadastros':portalPendente+' cadastros com pendência'} <ArrowRight size={14}/></button>
        {aoDocumentos&&<button className="lc-shortcut" onClick={()=>aoDocumentos()}>Documentos e kits <ArrowRight size={14}/></button>}
        <button className="lc-shortcut" onClick={()=>navegar('Radar')}>Buscar no PNCP <ArrowRight size={14}/></button></section>}
       </aside>}
     </div>}
     {secao==='Funil'&&<Funil linhas={linhas} abrir={abrir}/>}
     {secao==='Ordens e caixa'&&<DinheiroLicitacoes itens={itens} selecionados={linhas.filter(l=>!l.duplicada&&l.comando.situacaoResultado!=='anulado').map(l=>l.item)} sessao={sessao} hoje={hoje} aoAbrir={i=>abrir(i,5)}/>}
     {secao==='Mercado'&&<MercadoSilk linhas={linhas} todas={todas} hoje={hoje} aoAbrir={abrir}/>}
     {secao==='Silk'&&<AssistenteSilk linhas={linhas} todas={todas} hoje={hoje} aoAbrir={abrir}/>}
    </>}
    {linha&&<FichaComando key={linha.item.id} linha={linha} itens={itens} acervo={acervo} sessao={sessao} agora={agora} cadastros={cadastros} aoFechar={()=>setAberta(null)} aoSalvar={salvo} aoDocumentos={aoDocumentos} aoEditar={item=>{setAberta(null);editar(item)}} secaoInicial={aberta.aba}/>}

   </>}
 </div>;
}
