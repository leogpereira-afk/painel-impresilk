import {useEffect,useRef,useState} from 'react';
import {Link,NavLink,useLocation,useMatch} from 'react-router-dom';
import {
  Wallet, Rocket, Brain, Megaphone, Scale, Warehouse, Files, ArrowLeftRight,
  Target, Sheet, Users, Factory, ChartColumn, ShoppingCart, BookOpenCheck, Folder,
  Box,Menu,X,LogOut,House,CalendarDays,BriefcaseBusiness,LayoutGrid,Ellipsis,UserRound,ChevronDown,Search,PanelLeftOpen,PanelLeftClose,BookOpen,ChevronRight,ArrowUpRight,Settings,ArrowLeft,Network,ReceiptText,ShoppingBag
} from 'lucide-react';
import {podeAbrir,ehDirecao} from '../lib/sessao.js';
import {SISTEMAS,ENDERECO_DIRETO} from '../lib/sistemas.js';
import {destinoPatrimonio} from '../lib/calc/navegacao-patrimonio.js';
import {MODULOS} from '../lib/modulos.js';
import {destinoCentralComercial,ehRotaComercial} from '../lib/calc/navegacao-comercial.js';
import { confirmarEquipe } from '../services/financeiro.js';
import logo from '../assets/brand/logo-color.png';
import logoClaro from '../assets/brand/logo-white.png';
import Silk from './Silk.jsx';
import './central-shell.css';

const icones = {
  financeiro:Wallet, virada:Rocket, 'ferramenta-ia':Brain, marketing:Megaphone,
  licitacoes:Scale, patrimonio:Warehouse, documentos:Files, permutas:ArrowLeftRight,
  campanhas:Target, planilhas:Sheet, rh:Users, pcp:Factory, dre:ChartColumn,
  compras:ShoppingCart, pops:BookOpenCheck, central:UserRound,
};

function IconeDoMenu({id}){
  const Icone=icones[id] || Folder;
  return <Icone size={17} aria-hidden="true"/>;
}

function normalizar(valor){
  return valor.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}

export default function CentralShell({children,sessao,aoSair,controles,treinamento,avisoDados}) {
  const review = import.meta.env.MODE === 'review';
  const location = useLocation();
  const [menu,setMenu] = useState(false);
  const [conta,setConta] = useState(false);
  const [busca,setBusca] = useState('');
  const [desktop,setDesktop] = useState(false);
  const [fixar,setFixar] = useState(()=>{
    try {return localStorage.getItem('painel_lateral_recolhida')==='0';}
    catch {return false;}
  });
  const fixo=desktop && fixar && !sessao.trocarSenha;
  const lateralRef = useRef(null);
  const conteudoRef = useRef(null);
  const buscaRef = useRef(null);
  const contaRef = useRef(null);
  const perfilRef = useRef(null);
  const abrirRef = useRef(null);
  const termo = normalizar(busca);
  const filtrar = texto => !termo || normalizar(texto).includes(termo);
  const disponivel = !sessao.trocarSenha;
  const mostrarMenu = () => {
    setConta(false);
    if(fixo) buscaRef.current?.focus();
    else {setBusca('');setMenu(true);}
  };
  function alternarLateral(){
    setFixar(!fixar);
    try {localStorage.setItem('painel_lateral_recolhida',fixar?'1':'0');}
    catch { /* A escolha continua nesta sessão. */ }
    setMenu(false);
    setBusca('');
    requestAnimationFrame(()=>abrirRef.current?.focus());
  }
  const naCentral = ['/acessos','/minha-conta','/armazenamento','/backups','/configuracoes'].includes(location.pathname);
  // `documentos` agora e um modulo como os outros (src/lib/modulos.js): sai
  // do acrescimo a mao, que o punha no menu de TODA sessao, e entra no filtro.
  const [equipe, setEquipe] = useState(null);
  useEffect(() => {
    if (!podeAbrir('financeiro', sessao)) return;
    const controller = new AbortController();
    const verificar = () => confirmarEquipe(sessao, controller.signal)
      .then(() => { if (!controller.signal.aborted) setEquipe(sessao); })
      .catch(() => { if (!controller.signal.aborted) setEquipe(null); });
    verificar();
    window.addEventListener('focus', verificar);
    return () => { controller.abort(); window.removeEventListener('focus', verificar); };
  }, [sessao]);
  const modulos = MODULOS.filter(m=>!['orcamentos','bancos','glossario','contas-atrasadas','configuracoes','agenda','calendario-empresa','compromissos','reunioes','demandas','manutencoes','inventario-valores','seguranca','documentos-pessoais','financeiro-pessoas','financeiro-fiscal','financeiro-conferencia','financeiro-exportar','financeiro-documentos'].includes(m.id) && (m.id!=='financeiro'||equipe===sessao) && (m.id==='patrimonio' ? !!destinoPatrimonio((podeAbrir('patrimonio',sessao)||podeAbrir('inventario-valores',sessao)||podeAbrir('seguranca',sessao)),podeAbrir('manutencoes',sessao)) : podeAbrir(m.id,sessao)));
  const gruposAcesso = [
    {nome:'IMPRESILK', links:SISTEMAS.filter(s=>!['painel','brief'].includes(s.id) && !s.pessoal && s.url)},
    {nome:'CENTRAL DO LÉO', links:SISTEMAS.filter(s=>s.id==='central')},
  ].filter((g,i)=>i===0 || ehDirecao(sessao) || review);
  const noCalendario=['/agenda','/calendario-empresa','/reunioes','/demandas','/consultorias'].includes(location.pathname);
  const verCalendario=podeAbrir('calendario-empresa',sessao)||podeAbrir('agenda',sessao)||podeAbrir('reunioes',sessao)||podeAbrir('demandas',sessao);
  const calendarioDestino=podeAbrir('calendario-empresa',sessao)?'/calendario-empresa':podeAbrir('agenda',sessao)?'/agenda':podeAbrir('reunioes',sessao)?'/reunioes':'/demandas';
  const naComercial=ehRotaComercial(location.pathname);
  const comercialDestino=destinoCentralComercial(m=>podeAbrir(m,sessao));
  const podeVerFiscal = ehDirecao(sessao) && !sessao.trocarSenha;
  const titulo = useMatch('/fiscal') ? (podeVerFiscal ? 'Fiscal' : 'Acesso restrito')
    : location.pathname === '/layout' ? 'Layout'
    : location.pathname === '/minha-conta' || (location.pathname === '/acessos' && !ehDirecao(sessao)) ? 'Minha conta'
    : location.pathname === '/organograma' ? 'Organograma Vivo'
    : location.pathname === '/meu-email' ? 'Meu e-mail' : location.pathname === '/diario-de-bordo' ? 'Diário de Bordo' : naComercial ? 'Central Comercial' : location.pathname.startsWith('/patrimonio') ? 'Patrimônio' : noCalendario ? 'Calendário' : naCentral ? 'Sistemas e configurações' : MODULOS.find(m=>`/${m.id}`===location.pathname)?.nome || 'Início';
  const atalhos = [
    disponivel && {nome:'Início',icone:House,rota:'/',ativo:location.pathname==='/'},
    disponivel && verCalendario && {nome:'Calendário',icone:CalendarDays,rota:calendarioDestino,ativo:noCalendario},
    disponivel && comercialDestino && {nome:'Comercial',icone:BriefcaseBusiness,rota:comercialDestino,ativo:naComercial},
    disponivel && ehDirecao(sessao) ? {nome:'Sistemas',icone:LayoutGrid,rota:'/acessos',ativo:naCentral}
      : {nome:'Minha conta',icone:UserRound,rota:'/minha-conta',ativo:naCentral},
  ].filter(Boolean);
  const noMenu = !atalhos.some(a=>a.ativo);

  useEffect(()=>{
    const tela=window.matchMedia('(min-width: 1024px)');
    function ajustar(){setDesktop(tela.matches);setMenu(false);setConta(false);setBusca('');}
    ajustar();
    tela.addEventListener('change',ajustar);
    return ()=>tela.removeEventListener('change',ajustar);
  },[]);
  useEffect(()=>{
    document.getElementById('conteudo-painel')?.scrollTo({top:0,left:0,behavior:'instant'});
  },[location.pathname]);
  useEffect(()=>{
    setMenu(false);
    setConta(false);
    setBusca('');
  },[location.key,location.pathname,location.search,location.hash]);
  useEffect(()=>{
    if(!conta)return;
    const fora = e=>{if(!contaRef.current?.contains(e.target))setConta(false);};
    const sair = e=>{if(e.key==='Escape'){setConta(false);perfilRef.current?.focus();}};
    document.addEventListener('pointerdown',fora);
    document.addEventListener('focusin',fora);
    document.addEventListener('keydown',sair);
    return ()=>{
      document.removeEventListener('pointerdown',fora);
      document.removeEventListener('focusin',fora);
      document.removeEventListener('keydown',sair);
    };
  },[conta]);
  useEffect(()=>{
    if(!menu)return;
    const painel = lateralRef.current;
    const anterior = document.activeElement;
    const conteudo = conteudoRef.current;
    conteudo.inert = true;
    const alvos = () => [...painel.querySelectorAll('a[href],button,input,summary')].filter(el=>el.getClientRects().length);
    (desktop ? buscaRef.current : painel.querySelector('[aria-label="Fechar navegação"]'))?.focus();
    const teclado = e => {
      if(e.key==='Escape'){e.preventDefault();setMenu(false);}
      if(e.key==='Tab'){
        const itens=alvos(), primeiro=itens[0], ultimo=itens.at(-1);
        if(e.shiftKey && document.activeElement===primeiro){e.preventDefault();ultimo?.focus();}
        else if(!e.shiftKey && document.activeElement===ultimo){e.preventDefault();primeiro?.focus();}
      }
    };
    document.addEventListener('keydown',teclado);
    return ()=>{
      document.removeEventListener('keydown',teclado);
      conteudo.inert=false;
      anterior?.focus({preventScroll:true});
    };
  },[menu,desktop]);

  const nome=sessao.nome || 'Conta de demonstração';
  const iniciais=nome.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
  return <div className={`review-shell ${fixo?'com-lateral':''}`}>
    <a className="painel-skip" href="#conteudo-painel" onClick={e=>{e.preventDefault();document.getElementById("conteudo-painel")?.focus();}}>Ir para o conteúdo</a>
    {menu&&<div className="review-scrim sem-impressao" onClick={()=>setMenu(false)}/>}
    {disponivel&&<aside ref={lateralRef} id="menu-painel" aria-label="Menu do painel" role={menu?'dialog':undefined} aria-modal={menu||undefined}
      className={`review-sidebar sem-impressao ${menu?'open':''}`}
      onClick={e=>{if(e.target.closest('a')){setMenu(false);setBusca('');}}}>
      <div className="painel-titulo-menu">
        <Link to="/" className="review-brand silk-brand" aria-label="Impresilk · Início"><Silk portrait/></Link>
        <strong>Painel de Gestão</strong>
        {desktop&&<button type="button" onClick={alternarLateral} title={fixo?'Recolher lateral':'Fixar menu lateral'} aria-label={fixo?'Recolher lateral':'Fixar menu lateral'}>
          {fixo?<PanelLeftClose size={20}/>:<PanelLeftOpen size={20}/>}
        </button>}
        {menu&&<button type="button" onClick={()=>setMenu(false)} aria-label="Fechar navegação"><X size={21}/></button>}
      </div>
      <div className="painel-pesquisa">
        <Search size={18} aria-hidden="true"/>
        <input ref={buscaRef} aria-label="Buscar no menu" placeholder="Buscar no menu" enterKeyHint="go" value={busca}
          onChange={e=>setBusca(e.target.value)}
          onKeyDown={e=>{
            if(e.key==='Enter'&&busca.trim()){
              e.preventDefault();
              lateralRef.current.querySelector('nav a:not([hidden])')?.click();
            }
          }}/>
        {busca&&<button type="button" aria-label="Limpar busca" onClick={()=>{setBusca('');buscaRef.current.focus();}}><X size={17}/></button>}
      </div>
      <div className="review-sidebar-scroll" key={termo?'busca':'todos'}>
        <details className="review-gestao" open>
          <summary>PAINEL DE GESTÃO <ChevronRight size={15} aria-hidden="true"/></summary>
          <nav aria-label="Navegação principal">
            <NavLink end to="/" hidden={!filtrar('Início')} className={({isActive})=>isActive?'selected':''}><House size={17} aria-hidden="true"/>Início</NavLink>
            {verCalendario&&<Link to={calendarioDestino} hidden={!filtrar('Calendário')} className={noCalendario?'selected':''} aria-current={noCalendario?'page':undefined}><CalendarDays size={17} aria-hidden="true"/>Calendário</Link>}
            {podeAbrir('compromissos',sessao)&&<Link to="/comercial/compromissos" hidden={!filtrar('Compromissos')} className={location.pathname==='/comercial/compromissos'?'selected':''} aria-current={location.pathname==='/comercial/compromissos'?'page':undefined}><CalendarDays size={17} aria-hidden="true"/>Compromissos</Link>}
            {podeAbrir('virada',sessao)&&<NavLink end to="/diario-de-bordo" hidden={!filtrar('Diário de Bordo')} className={({isActive})=>isActive?'selected':''}><BookOpen size={17} aria-hidden="true"/>Diário de Bordo</NavLink>}
            {ehDirecao(sessao)&&<NavLink to="/organograma" hidden={!filtrar('Organograma Vivo')} className={({isActive})=>isActive?'selected':''}><Network size={17} aria-hidden="true"/><span>Organograma Vivo</span></NavLink>}
            {podeVerFiscal&&<NavLink to="/fiscal" hidden={!filtrar('Fiscal')} className={({isActive})=>isActive?'selected':''}><ReceiptText size={17} aria-hidden="true"/><span>Fiscal</span></NavLink>}
            {!review && ehDirecao(sessao) && !sessao.trocarSenha && <a href={`${import.meta.env.BASE_URL}ecommerce/`} hidden={!filtrar('E-commerce')}><ShoppingBag size={17} aria-hidden="true"/><span>E-commerce</span></a>}
          </nav>
        </details>
        <details key={`modulos-${location.pathname}`} open><summary>MÓDULOS DO PAINEL <ChevronRight size={15}/></summary>
          <nav aria-label="Módulos do painel">
            {comercialDestino&&<Link to={comercialDestino} hidden={!filtrar('Comercial')} className={naComercial?'selected':''} aria-current={naComercial?'page':undefined}><BriefcaseBusiness size={17} aria-hidden="true"/><span>Comercial</span></Link>}
            {modulos.map(m=>{return <NavLink key={m.id} hidden={!filtrar(m.nome)} to={m.id==='orcamentos'?'/comercial':m.id==='patrimonio'?destinoPatrimonio((podeAbrir('patrimonio',sessao)||podeAbrir('inventario-valores',sessao)||podeAbrir('seguranca',sessao)),podeAbrir('manutencoes',sessao)):`/${m.id}`} end={false} className={({isActive})=>(isActive || (m.id==='orcamentos'&&location.pathname.startsWith('/orcamentos')))?'selected':''}><IconeDoMenu id={m.id}/><span>{m.nome}</span></NavLink>;})}
            <NavLink to="/layout" hidden={!filtrar('Layout')}><LayoutGrid size={17} aria-hidden="true"/><span>Layout</span></NavLink>
          </nav>
        </details>
        {gruposAcesso.map(g=><details key={`${g.nome}-${location.pathname}`} open><summary>{g.nome}<ChevronRight size={15}/></summary><nav aria-label={`Acessos ${g.nome}`}>{g.links.map(s=>{return <a key={s.id} hidden={!filtrar(s.nomeCompleto || s.nome)} href={ENDERECO_DIRETO[s.id] || s.url} target="_blank" rel="noopener noreferrer"><IconeDoMenu id={s.id}/><span>{s.nomeCompleto || s.nome}</span><ArrowUpRight size={15} aria-hidden="true"/></a>;})}</nav></details>)}
        <p role="status" className="painel-sem-resultados">Nenhum atalho encontrado.</p>
      </div>
    </aside>}
    <div ref={conteudoRef} className="review-main">
      <header className="painel-cabecalho sem-impressao">
        {disponivel&&<button type="button" ref={abrirRef} className="painel-abrir" aria-controls="menu-painel" aria-expanded={menu||fixo}
          aria-label={fixo?'Recolher lateral':'Abrir navegação'} onClick={fixo?alternarLateral:mostrarMenu}>
          {fixo?<PanelLeftClose size={21}/>:<Menu size={22}/>}
        </button>}
        <div className={location.pathname==='/'?'painel-caminho painel-inicio':'painel-caminho'}>
          <Link to="/" aria-label="Painel de Gestão · Início">
            <img src={logo} alt="Impresilk" className="dark:hidden"/><img src={logoClaro} alt="Impresilk" className="hidden dark:block"/>
          </Link>
          <ChevronRight size={14} aria-hidden="true"/><span>{titulo}</span>
        </div>
        {(ehDirecao(sessao) || treinamento) && !sessao.trocarSenha && location.pathname !== '/fabrica-3d' &&
          <Link className="review-fabrica" to="/fabrica-3d"
            state={{origemFabrica: location.pathname + location.search + location.hash}}>
            <Box aria-hidden="true" size={19} strokeWidth={1.8}/>
            <span>Fábrica 3D</span>
          </Link>}
        {desktop&&<div className="painel-controles">{controles}</div>}
        <div className="painel-conta" ref={contaRef}>
          <button type="button" className="painel-perfil" data-aviso={!desktop && avisoDados || undefined}
            aria-label={`Conta e opções de ${nome}${!desktop && avisoDados ? ', '+avisoDados : ''}`} ref={perfilRef}
            aria-expanded={conta} aria-controls="painel-opcoes" onClick={()=>setConta(!conta)}>
            <span>{iniciais}</span><ChevronDown size={15} aria-hidden="true"/>
          </button>
          <div id="painel-opcoes" hidden={!conta}>
            <strong>{nome}</strong><small>{ehDirecao(sessao)?'Direção':'Acesso da equipe'}</small>
            {!desktop&&<div className="painel-controles">{controles}</div>}
            <Link to="/minha-conta"><UserRound size={18}/>Minha conta</Link>
            {disponivel&&<Link to="/acessos" aria-label="Sistemas e configurações"><Settings size={18}/>Sistemas e configurações</Link>}
            {review ? <Link to="/entrada"><LogOut size={18}/>Ver tela de entrada</Link> : <button onClick={aoSair}><LogOut size={18}/>Sair do Painel</button>}
          </div>
        </div>
      </header>
      <main id="conteudo-painel" tabIndex={-1} className="review-content">
        {location.state?.origemComercial===true&&podeAbrir('orcamentos',sessao)&&['/calendario-empresa','/agenda','/reunioes','/compromissos','/contas-atrasadas'].includes(location.pathname)&&<Link className="com-return sem-impressao" to={`/comercial?${new URLSearchParams(location.state.filtrosComercial||'').toString()}`}><ArrowLeft size={16} aria-hidden="true"/>Voltar ao Comercial</Link>}
        {children}
        {review && <footer className="review-footer sem-impressao">Prévia com dados fictícios. Alterações não são enviadas aos sistemas.</footer>}
      </main>
      <nav aria-label="Atalhos do painel" className="painel-abas sem-impressao">
        {atalhos.map(({nome,icone:Icone,rota,ativo})=>
          <Link key={rota} to={rota} aria-current={ativo?'page':undefined}
            onClick={e=>{
              if(ativo && location.pathname===rota && !e.ctrlKey && !e.metaKey && !e.shiftKey){
                e.preventDefault();
                document.getElementById('conteudo-painel')?.scrollTo({top:0});
              }
            }}>
            <Icone aria-hidden="true"/><span>{nome}</span>
          </Link>)}
        {disponivel&&<button type="button" aria-controls="menu-painel" aria-expanded={menu||fixo}
          className={noMenu?'atual':''} onClick={mostrarMenu}><Ellipsis aria-hidden="true"/><span>Mais</span></button>}
      </nav>
    </div>
  </div>;
}
