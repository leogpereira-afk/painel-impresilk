import {Link,useLocation,useNavigate} from 'react-router-dom';
import Computadores from './Computadores.jsx';
import InternetInfra from './InternetInfra.jsx';
import EletricaInfra from './EletricaInfra.jsx';
import EstruturaLegada from './EstruturaLegada.jsx';
import './estrutura-infra.css';

const SECOES = [
  ['outros','Itens'],
  ['hidraulica','Hidráulica'],
  ['internet','Internet'],
  ['computadores','Computadores e servidores'],
  ['eletrica','Parte elétrica'],
];
function SeletorSecao({secao,destino}) {
  const navegar=useNavigate();
  return <select className="input infra-seletor" aria-label="Divisões da Estrutura" value={secao} onChange={e=>navegar(destino(e.target.value))}>
    {SECOES.map(([id,nome])=><option key={id} value={id}>{nome}</option>)}
  </select>;
}

export default function EstruturaPatrimonio({fichasIniciais,bensSemFicha,bens=[],setores=[],aoVerBem,aoMudarVinculo,secaoInicial='outros'}) {
  const local=useLocation();
  const query=new URLSearchParams(local.search);
  const secao=SECOES.some(([id])=>id===query.get('estrutura'))?query.get('estrutura'):secaoInicial;
  const destino=id=>{const q=new URLSearchParams(local.search);q.delete('item');q.set('aba','estrutura');q.set('estrutura',id);return `${local.pathname}?${q}`;};
  return <section className="infra-shell" aria-label="Estrutura">
    <div className="infra-topo sem-impressao">
      <h2>Estrutura</h2>
      <nav className="infra-secoes" aria-label="Divisões da Estrutura">{SECOES.map(([id,nome])=><Link key={id} to={destino(id)} aria-current={secao===id?'page':undefined} className={secao===id?'is-current':''}>{nome}</Link>)}</nav>
      <SeletorSecao secao={secao} destino={destino}/>
    </div>
    {secao!=='outros'&&bensSemFicha}
    {secao==='internet'&&<InternetInfra/>}
    {secao==='computadores'&&<Computadores bens={bens} setores={setores} aoVerBem={aoVerBem} aoMudarVinculo={aoMudarVinculo}/>}
    {secao==='eletrica'&&<EletricaInfra bens={bens} setores={setores} aoVerBem={aoVerBem} aoMudarVinculo={aoMudarVinculo}/>}
    {['outros','hidraulica'].includes(secao)&&<EstruturaLegada fichasIniciais={fichasIniciais} key={secao} modo={secao} bensSemFicha={secao==='outros'?bensSemFicha:null} bens={bens} setores={setores} aoVerBem={aoVerBem} aoMudarVinculo={aoMudarVinculo}/>}
  </section>;
}
