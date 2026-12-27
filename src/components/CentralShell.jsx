import {useEffect,useRef,useState} from 'react';
import {Link,NavLink,useLocation,useMatch} from 'react-router-dom';
import {Box,Menu,X,LogOut,ChevronRight,ArrowUpRight,Settings,ArrowLeft,Network,ReceiptText,ShoppingBag} from 'lucide-react';
import {podeAbrir,ehDirecao} from '../lib/sessao.js';
import {SISTEMAS,ENDERECO_DIRETO} from '../lib/sistemas.js';
import {destinoPatrimonio} from '../lib/calc/navegacao-patrimonio.js';
import {MODULOS} from '../lib/modulos.js';
import {destinoCentralComercial,ehRotaComercial} from '../lib/calc/navegacao-comercial.js';
import { confirmarEquipe } from '../services/financeiro.js';
import Silk from './Silk.jsx';
import './central-shell.css';

const EMOJIS_MODULOS = {financeiro:'💳',virada:'🚀','ferramenta-ia':'🧠',compromissos:'📅',agenda:'🗓️','calendario-empresa':'📅','contas-atrasadas':'💰',orcamentos:'📋',bancos:'🏦',marketing:'📣',licitacoes:'⚖️',glossario:'📖',manutencoes:'🛠️',patrimonio:'🏠',permutas:'🤝',campanhas:'🎯',documentos:'📁'};
const EMOJIS_SISTEMAS = {rh:'👥',pcp:'🏭',brief:'📏',dre:'📊',compras:'🛒',pops:'📚',vof:'🧭',domo:'🏗️',bosques:'🌳',central:'👤',diamond:'💎',minaslab:'🔬'};

export default function CentralShell({children,sessao,aoSair,controles,treinamento}) {
  const review = import.meta.env.MODE === 'review';
  const location = useLocation();
  const [menu,setMenu] = useState(false);
  const [recolhida,setRecolhida] = useState(()=>{try{return localStorage.getItem('painel_lateral_recolhida')==='1';}catch{return false;}});
  useEffect(()=>{try{localStorage.setItem('painel_lateral_recolhida',recolhida?'1':'0');}catch{/* Preferência visual não impede navegação. */}},[recolhida]);
  const abrirRef = useRef(null);
  const lateralRef = useRef(null);
  const conteudoRef = useRef(null);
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
  const calendarioDestino=podeAbrir('calendario-empresa',sessao)?'/calendario-empresa':podeAbrir('agenda',sessao)?'/agenda':podeAbrir('reunioes',sessao)?'/reunioes':'/demandas';
  const naComercial=ehRotaComercial(location.pathname);
  const comercialDestino=destinoCentralComercial(m=>podeAbrir(m,sessao));
  const podeVerFiscal = ehDirecao(sessao) && !sessao.trocarSenha;
  const titulo = useMatch('/fiscal') ? (podeVerFiscal ? 'Fiscal' : 'Acesso restrito')
    : location.pathname === '/organograma' ? 'Organograma Vivo' : location.pathname === '/meu-email' ? 'Meu e-mail' : location.pathname === '/diario-de-bordo' ? 'Diário de Bordo' : naComercial ? 'Central Comercial' : location.pathname.startsWith('/patrimonio') ? 'Patrimônio' : noCalendario ? 'Calendário' : naCentral ? 'Sistemas e configurações' : MODULOS.find(m=>`/${m.id}`===location.pathname)?.nome || 'Início';
  useEffect(()=>setMenu(false),[location.pathname,location.search]);
  useEffect(()=>{
    if(!menu)return;
    const painel = lateralRef.current;
    const anterior = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const conteudo = conteudoRef.current;
    conteudo.inert = true;
    const alvos = () => [...painel.querySelectorAll('a[href],button,summary')].filter(el=>el.getClientRects().length);
    alvos()[0]?.focus();
    const teclado = e => {
      if(e.key==='Escape'){e.preventDefault();setMenu(false);}
      if(e.key==='Tab'){
        const itens=alvos(), primeiro=itens[0], ultimo=itens.at(-1);
        if(e.shiftKey && document.activeElement===primeiro){e.preventDefault();ultimo?.focus();}
        else if(!e.shiftKey && document.activeElement===ultimo){e.preventDefault();primeiro?.focus();}
      }
    };
    document.addEventListener('keydown',teclado);
    return ()=>{document.removeEventListener('keydown',teclado);document.body.style.overflow=overflow;conteudo.inert=false;anterior?.focus();};
  },[menu]);
  return <div className={`review-shell ${recolhida?'lateral-recolhida':''}`}>
    <a className="painel-skip" href="#conteudo-painel" onClick={e=>{e.preventDefault();document.getElementById("conteudo-painel")?.focus();}}>Ir para o conteúdo</a>
    {menu&&<button aria-label="Fechar menu" className="review-scrim sem-impressao" onClick={()=>setMenu(false)}/>}
    <aside ref={lateralRef} id="menu-painel" className={`review-sidebar sem-impressao ${menu?'open':''}`}>
      {menu && <button className="btn-ghost" onClick={()=>setMenu(false)} aria-label="Fechar navegação"><X size={22}/></button>}
      <Link to="/" className="review-brand silk-brand" aria-label="Impresilk · Início"><Silk portrait/></Link>
      <details className="review-gestao" open>
        <summary>PAINEL DE GESTÃO <ChevronRight size={15} aria-hidden="true"/></summary>
      <nav aria-label="Navegação principal">
        <NavLink end to="/" className={({isActive})=>isActive?'selected':''}><span className="review-link-emoji" aria-hidden="true">🏠</span>Início</NavLink>
        {(podeAbrir('calendario-empresa',sessao)||podeAbrir('agenda',sessao)||podeAbrir('reunioes',sessao)||podeAbrir('demandas',sessao))&&<Link to={calendarioDestino} className={noCalendario?'selected':''} aria-current={noCalendario?'page':undefined}><span className="review-link-emoji" aria-hidden="true">📅</span>Calendário</Link>}
        {podeAbrir('compromissos',sessao)&&<Link to="/comercial/compromissos" className={location.pathname==='/comercial/compromissos'?'selected':''} aria-current={location.pathname==='/comercial/compromissos'?'page':undefined}><span className="review-link-emoji" aria-hidden="true">📅</span>Compromissos</Link>}
        {podeAbrir('virada',sessao)&&<NavLink end to="/diario-de-bordo" className={({isActive})=>isActive?'selected':''}><span className="review-link-emoji" aria-hidden="true">📓</span>Diário de Bordo</NavLink>}
        {ehDirecao(sessao)&&<NavLink to="/organograma" className={({isActive})=>isActive?'selected':''}><Network size={17} aria-hidden="true"/><span>Organograma Vivo</span></NavLink>}
        {podeVerFiscal&&<NavLink to="/fiscal" className={({isActive})=>isActive?'selected':''}><ReceiptText size={17} aria-hidden="true"/><span>Fiscal</span></NavLink>}
        {!review && ehDirecao(sessao) && !sessao.trocarSenha && <a href={`${import.meta.env.BASE_URL}ecommerce/`}><ShoppingBag size={17} aria-hidden="true"/><span>E-commerce</span></a>}
      </nav>
      </details>
      <div className="review-sidebar-scroll">
        <details key={`modulos-${location.pathname}`} open><summary>MÓDULOS DO PAINEL <ChevronRight size={15}/></summary>
          <nav aria-label="Módulos do painel">
            {comercialDestino&&<Link to={comercialDestino} className={naComercial?'selected':''} aria-current={naComercial?'page':undefined}><span className="review-link-emoji" aria-hidden="true">📋</span><span>Comercial</span></Link>}
            {modulos.map(m=>{return <NavLink key={m.id} to={m.id==='orcamentos'?'/comercial':m.id==='patrimonio'?destinoPatrimonio((podeAbrir('patrimonio',sessao)||podeAbrir('inventario-valores',sessao)||podeAbrir('seguranca',sessao)),podeAbrir('manutencoes',sessao)):`/${m.id}`} end={false} className={({isActive})=>(isActive || (m.id==='orcamentos'&&location.pathname.startsWith('/orcamentos')))?'selected':''}><span className="review-link-emoji" aria-hidden="true">{EMOJIS_MODULOS[m.id]||"📁"}</span><span>{m.nome}</span></NavLink>;})}
            <NavLink to="/layout"><span className="review-link-emoji" aria-hidden="true">🗂️</span><span>Layout</span></NavLink>
          </nav>
        </details>
        {gruposAcesso.map(g=><details key={`${g.nome}-${location.pathname}`} open><summary>{g.nome}<ChevronRight size={15}/></summary><nav aria-label={`Acessos ${g.nome}`}>{g.links.map(s=>{return <a key={s.id} href={ENDERECO_DIRETO[s.id] || s.url} target="_blank" rel="noopener noreferrer"><span className="review-link-emoji" aria-hidden="true">{EMOJIS_SISTEMAS[s.id]||"💻"}</span><span>{s.nomeCompleto || s.nome}</span><ArrowUpRight size={15} aria-hidden="true"/></a>;})}</nav></details>)}
      </div>

    </aside>
    <div ref={conteudoRef} className="review-main">
      <header className="review-top sem-impressao"><div><button type="button" className="review-desktop-toggle" aria-label={recolhida?'Expandir lateral':'Recolher lateral'} title={recolhida?'Expandir lateral':'Recolher lateral'} aria-expanded={!recolhida} aria-controls="menu-painel" onClick={()=>setRecolhida(v=>!v)}><Menu size={20}/></button><button ref={abrirRef} className="review-menu-toggle" aria-expanded={menu} aria-controls="menu-painel" aria-label={menu?'Fechar navegação':'Abrir navegação'} onClick={()=>setMenu(!menu)}>{menu?<X size={22}/>:<Menu size={22}/>}</button><Link to="/">Painel de Gestão</Link><ChevronRight size={12}/><span>{titulo}</span></div>
        {(ehDirecao(sessao) || treinamento) && !sessao.trocarSenha && location.pathname !== '/fabrica-3d' &&
          <Link className="review-fabrica" to="/fabrica-3d"
            state={{origemFabrica: location.pathname + location.search + location.hash}}>
            <Box aria-hidden="true" size={19} strokeWidth={1.8}/>
            <span>Fábrica 3D</span>
          </Link>}
        <div className="review-controls">{review && <b>Prévia local · dados fictícios</b>}{controles}<div className="review-account"><Link to="/acessos" className={`review-settings ${naCentral?'selected':''}`} aria-current={naCentral?'page':undefined} aria-label="Sistemas e configurações" title="Sistemas e configurações"><Settings size={18} aria-hidden="true"/><span>Sistemas e configurações</span></Link><Link to="/minha-conta" className="review-user"><span className="review-avatar">{(sessao?.nome || 'DE').slice(0,2).toUpperCase()}</span><div>{sessao?.nome || 'Conta de demonstração'}<small>{ehDirecao(sessao)?'Direção':'Acesso da equipe'}</small></div></Link>
      {review ? <Link className="review-logout" to="/entrada"><LogOut size={17}/>Ver tela de entrada</Link> : <button className="review-logout" onClick={aoSair}><LogOut size={17}/>Sair do Painel</button>}</div></div></header>
      <main id="conteudo-painel" tabIndex={-1} className="review-content">
        {location.state?.origemComercial===true&&podeAbrir('orcamentos',sessao)&&['/calendario-empresa','/agenda','/reunioes','/compromissos','/contas-atrasadas'].includes(location.pathname)&&<Link className="com-return sem-impressao" to={`/comercial?${new URLSearchParams(location.state.filtrosComercial||'').toString()}`}><ArrowLeft size={16} aria-hidden="true"/>Voltar ao Comercial</Link>}
        {children}
        {review && <footer className="review-footer sem-impressao">Prévia com dados fictícios. Alterações não são enviadas aos sistemas.</footer>}
      </main>
    </div>
  </div>;
}
