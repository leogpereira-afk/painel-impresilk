import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {Link,Navigate,useLocation,useNavigate} from 'react-router-dom';
import {LayoutDashboard,CalendarCheck,Landmark,BookOpen,Clock3,ClipboardList,ShoppingCart,ChartNoAxesCombined,LockKeyhole} from 'lucide-react';
import {podeAbrir} from '../lib/sessao.js';
import {consultarPcpComercial} from '../services/pcp-comercial.js';
import {podeVerCobrancas,secoesComerciais,secaoComercialAtual,destinoSecaoComercial,destinoComercialLegado} from '../lib/calc/navegacao-comercial.js';
import GuardaDeRota from '../components/GuardaDeRota.jsx';
import {AtalhosNfContext} from '../hooks/atalhosNfContext.js';
import {FiltrosCentralContext} from '../hooks/useFiltroCentral.js';
import './central-comercial.css';
import './comercial-acentos.css';
import CanaisComerciais from '../components/comercial/CanaisComerciais.jsx';
import './comercial-atendimento.css';
import {EmailComercialContext,useRascunhoEmail} from '../hooks/useEmailComercial.js';

const CaixaEmail=lazy(()=>import('../components/comercial/CaixaEmail.jsx'));

const Comercial=lazy(()=>import('./Comercial.jsx'));
const Compromissos=lazy(()=>import('./Compromissos.jsx'));
const Bancos=lazy(()=>import('./Bancos.jsx'));
const GlossarioComercial=lazy(()=>import('./GlossarioComercial.jsx'));
const CobrancasComercial=lazy(()=>import('./CobrancasComercial.jsx'));
const PcpComercial=lazy(()=>import('./PcpComercial.jsx'));
const ContasAtrasadas=lazy(()=>import('./ContasAtrasadas.jsx'));
const FerramentaBrief=lazy(()=>import('./FerramentaBrief.jsx'));
const DashboardComercial=lazy(()=>import('./DashboardComercial.jsx'));
const ACENTOS={visao:'roxo',compromissos:'azul',bancos:'ciano',glossario:'azul',contas:'alerta',brief:'ciano',compras:'ciano',dashboard:'roxo'};
const ICONES={visao:LayoutDashboard,compromissos:CalendarCheck,bancos:Landmark,glossario:BookOpen,contas:Clock3,brief:ClipboardList,compras:ShoppingCart,dashboard:ChartNoAxesCombined};

function TelaAtiva({secao,sessao}) {
  const navegar=useNavigate();
  const voltar=useCallback(()=>navegar('/comercial'),[navegar]);
  switch(secao.id){
    case 'email':return <CaixaEmail comercial usuario={sessao.usuario} nomeUsuario={sessao.nome}/>;
    case 'visao-geral':return <Comercial sessao={sessao} integrada/>;
    case 'compromissos':return <Compromissos/>;
    case 'bancos':return <Bancos/>;
    case 'glossario':return <GlossarioComercial sessao={sessao}/>;
    case 'cobrancas':return <CobrancasComercial/>;
    case 'pcp':return <PcpComercial consultar={consultarPcpComercial} onVoltar={voltar}/>;
    case 'contas-atrasadas':return <ContasAtrasadas/>;
    case 'brief':return <FerramentaBrief tipo="brief" integrada/>;
    case 'dashboard':return <DashboardComercial sessao={sessao}/>;
    default:return null;
  }
}

export default function CentralComercial({sessao}) {
  // Ao trocar pessoa, carteira ou acesso, descarta os filtros da sessão anterior.
  const chave=JSON.stringify([sessao?.usuario,sessao?.master,sessao?.vendedorId,sessao?.permissoes||[]]);
  return <CentralComercialTela key={chave} sessao={sessao}/>;
}

function CentralComercialTela({sessao}) {
  const location=useLocation();
  const secoes=secoesComerciais(m=>podeAbrir(m,sessao));
  const secao=secaoComercialAtual(location.pathname);
  const podeAtendimento=Boolean(sessao?.usuario&&podeAbrir('orcamentos',sessao));
  const podeCobrancas=podeVerCobrancas(m=>podeAbrir(m,sessao));
  const permitida=secao?.id==='cobrancas'?podeCobrancas:
    ['email','pcp'].includes(secao?.id)?podeAtendimento:secao&&secoes.some(s=>s.id===secao.id);
  const navegar=useNavigate();
  const editor=useRascunhoEmail(sessao?.usuario);
  const {rascunho}=editor;
  const [enviando,setEnviando]=useState(false);
  const [avisoEmail,setAvisoEmail]=useState('');
  const [retomarNoTopo,setRetomarNoTopo]=useState(null);
  async function escrever(para='',fechar){
    if(!podeAtendimento||enviando)return;
    if(!rascunho||rascunho.para!==para){
      try{await editor.salvarRascunho();}catch{window.alert('Salve o rascunho atual antes de abrir outra mensagem.');return;}
      editor.abrirRascunho({para});
    }
    setAvisoEmail('');fechar?.();navegar('/comercial/email');
  }
  const memoria=useRef({});
  const atalhosNf=useRef(null);
  const filtros=useRef(new Map());
  const foco=useRef(null);
  const ultimaSecao=useRef(secao?.id);
  const destinoLegado=destinoComercialLegado(location.pathname,location.search,location.hash);
  useEffect(()=>{
    if(!permitida||destinoLegado)return;
    memoria.current[secao.id]={search:location.search,hash:location.hash};
    if(ultimaSecao.current!==secao.id)foco.current?.focus({preventScroll:true});
    ultimaSecao.current=secao.id;
  },[secao,permitida,destinoLegado,location.search,location.hash]);

  useEffect(()=>{
    const item=foco.current?.parentElement?.querySelector('.central-comercial__nav [aria-current="page"]');
    const nav=item?.parentElement;
    if(nav && nav.scrollWidth>nav.clientWidth){
      const inicio=item.getBoundingClientRect().left-nav.getBoundingClientRect().left;
      if(inicio<0||inicio+item.offsetWidth>nav.clientWidth)nav.scrollLeft+=inicio-(nav.clientWidth-item.offsetWidth)/2;
    }
  },[secao,permitida]);
  if(destinoLegado)return <Navigate to={destinoLegado} state={location.state} replace/>;
  // Uma pessoa só com Bancos entra diretamente em Bancos; não ganha Orçamentos.
  if(secao?.id==='visao-geral'&&!permitida)return <Navigate to={secoes[0]?.caminho||'/'} replace/>;
  return <div className="central-comercial">
    {permitida&&podeAtendimento&&<CanaisComerciais podeCobrancas={podeCobrancas} cobrancasAtivas={secao.id==='cobrancas'} pcpAtivo={secao.id==='pcp'} usuario={sessao.usuario} emailAtivo={secao.id==='email'} rascunho={!!rascunho} retomar={retomarNoTopo}/>}
    <nav className="central-comercial__nav sem-impressao" aria-label="Central Comercial">
      {secoes.map(s=>{const Icone=ICONES[s.icone];return <Link key={s.id} to={s.id===secao?.id?`${s.caminho}${location.search}${location.hash}`:destinoSecaoComercial(s,memoria.current)}
        className={`central-comercial__link central-comercial__link--${s.id}`}
        target={s.externo?'_blank':undefined} rel={s.externo?'noopener noreferrer':undefined}
        title={s.externo?'Abrir acompanhamento de compras em nova aba':undefined}
        data-acento={ACENTOS[s.icone]} aria-current={secao?.id===s.id?'page':undefined}><span className="central-comercial__icone" aria-hidden="true"><Icone size={17} aria-hidden="true"/></span><span>{s.nome}</span></Link>;})}
    </nav>
    <section ref={foco} tabIndex={-1} aria-label={secao?.nome||'Área não encontrada'}
      className={`central-comercial__conteudo ${secao?.id==='brief'?'central-comercial__conteudo--brief':''}`}>
      {!secao?<div className="cc-empty"><h1>Área não encontrada</h1><p>Escolha uma das áreas da Central Comercial acima.</p></div>
        :!permitida?<div className="cc-empty"><LockKeyhole size={24} aria-hidden="true"/><h1>Acesso não liberado</h1><p>Sua conta não tem acesso a {secao.nome}. As outras áreas autorizadas continuam disponíveis acima.</p></div>
        :<EmailComercialContext.Provider value={podeAtendimento?{escrever,...editor,enviando,setEnviando,avisoEmail,setAvisoEmail,setRetomarNoTopo}:null}><FiltrosCentralContext.Provider value={filtros.current}><GuardaDeRota chave={secao.id}><Suspense fallback={<div className="central-comercial__carregando" role="status"><span aria-hidden="true"/><p>Abrindo {secao.nome}…</p></div>}><AtalhosNfContext.Provider value={atalhosNf}><TelaAtiva secao={secao} sessao={sessao}/></AtalhosNfContext.Provider></Suspense></GuardaDeRota></FiltrosCentralContext.Provider></EmailComercialContext.Provider>}
    </section>
  </div>;
}
