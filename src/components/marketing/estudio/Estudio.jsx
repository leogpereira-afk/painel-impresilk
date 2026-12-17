import {useState,useRef,useEffect,useCallback,useMemo} from 'react';
import {useSearchParams} from 'react-router-dom';
import {CalendarDays, BookOpen, MessagesSquare, Target, ChartNoAxesCombined, LayoutDashboard, Handshake, RefreshCw, ListChecks, Plus, ChevronLeft, ChevronRight, Network} from 'lucide-react';
import {useMarketing} from '../contexto.js';
import {lerEstudio,salvarEstudio} from '../../../services/marketing.js';
import {indicadores} from '../../../../supabase/functions/_shared/mkt-comercial.mjs';
import {mesValido} from '../../../../supabase/functions/_shared/mkt-estudio.mjs';
import {mesRelativo} from './base.js';
import Catalogo from './Catalogo.jsx';
import Plano from './Plano.jsx';
import Respostas from './Respostas.jsx';
import Comercial from './Comercial.jsx';
import {Hoje,Resultados} from './Resultados.jsx';
import {Ads,Conexoes} from './Midia.jsx';
import './estudio.css';

const previa = import.meta.env.MODE==='review';
const abas=[
 ['hoje','Hoje',LayoutDashboard,Hoje],['comercial','Comercial',Handshake,Comercial],['plano','Plano mensal',CalendarDays,Plano],
 ['catalogo','Catálogo',BookOpen,Catalogo],['respostas','Respostas',MessagesSquare,Respostas],['ads','Google Ads',Target,Ads],
 ['resultados','Resultados',ChartNoAxesCombined,Resultados],['conexoes','Conexões',Network,Conexoes],
];
async function solicitar(painel,mes,patch,versoes){
 if(import.meta.env.MODE==='review'){
   const {simular}=await import('./piloto.js');
   return simular(painel,patch);
 }
 return patch?salvarEstudio(mes,patch,versoes):lerEstudio(mes);
}
export default function Estudio({children,pendencias}){
 const {painel,pessoas,hoje,podeGravar,abrir}=useMarketing();
 const [params,gravar]=useSearchParams();
 const [foco,setFoco]=useState('');
 const navRef=useRef(null), rotinasRef=useRef(null);
 const [estado,setEstado]=useState(null);
 const [erro,setErro]=useState('');
 const [aviso,setAviso]=useState('');
 const [ocupado,setOcupado]=useState(false);
 const [revisao,atualizar]=useState(0);
 const trava=useRef(false), avisoRef=useRef(null);
 const conta=[painel.idPessoa,painel.papel,painel.podeMigrar].join('-');
 const mes=mesValido(params.get('competencia'))?params.get('competencia'):previa?'2027-01':hoje.slice(0,7);
 const [aba,,,Tela]=abas.find(x=>x[0]===params.get('area'))||abas[0];
 const chave=conta+'/'+mes;
 const atual=estado?.chave===chave?estado:null;
 const navegar=useCallback((area,id='')=>{
   setFoco(id);setErro('');if(area!==aba)setAviso('');
   if(navRef.current?.getBoundingClientRect().top<0)navRef.current.scrollIntoView({block:'start'});
   gravar(p=>{const q=new URLSearchParams(p);q.set('area',area);return q;});
 },[gravar,aba]);
 const setMes=useCallback(m=>{
   if(!mesValido(m))return;
   setFoco('');setErro('');setAviso('');
   gravar(p=>{const q=new URLSearchParams(p);q.set('competencia',m);return q;});
 },[gravar]);
 useEffect(()=>{
   let sair=false;
   solicitar(painel,mes).then(r=>{
     if(!sair){
       setEstado(antes=>{
         if(!r.base&&r.comercial&&antes?.chave===chave&&antes.base){
           return {...antes,desatualizado:true,avisos:[...r.avisos,'Mantivemos a última leitura. Atualize para voltar a editar.']};
         }
         return {...r,chave,revisao};
       });
       setErro('');
     }
   }).catch(e=>{if(!sair)setErro(e.message||'A leitura não respondeu.');});
   return ()=>{sair=true;};
 },[chave,painel,mes,revisao]);
 useEffect(()=>{if(erro) avisoRef.current?.scrollIntoView?.({block:'nearest'});},[erro]);
 async function salvar(patch){
   if(!atual?.editar||atual.desatualizado||trava.current||atual.revisao!==revisao)return false;
   trava.current=true;setOcupado(true);setErro('');setAviso('');
   try {
     const v=await solicitar(painel,mes,patch,atual.versoes);
     setEstado(e=>e?.chave!==chave?e:{...e,dados:{...e.dados,...v.patch},versoes:{...e.versoes,...v.versoes},base:v.base||e.base});
     setAviso(previa?'Alteração simulada nesta prévia.':'Alteração registrada.');
     return true;
   }catch(e){setErro(e.message||'Confira a gravação antes de repetir.');return false;}
   finally{trava.current=false;setOcupado(false);}
 }
 useEffect(()=>{
   if(!aviso)return;
   const t=setTimeout(()=>setAviso(''),5000);
   return ()=>clearTimeout(t);
 },[aviso]);
 const leituraPendente=!!atual&&(atual.desatualizado||atual.revisao!==revisao);
 const k=useMemo(()=>atual?.base?indicadores(atual.dados.oportunidades,atual.base,mes):null,[atual,mes]);
 return <>
  <div className="mk27">
   <nav ref={navRef} aria-label="Gestão de marketing" className="mk-nav">
    {abas.map(([id,l,Icon])=><button key={id} disabled={ocupado} aria-current={aba===id?'page':undefined} onClick={()=>navegar(id)}><Icon size={16}/>{l}</button>)}
   </nav>
   <div className="mk-bar"><div><strong>Impresilk</strong><span> / {abas.find(a=>a[0]===aba)[1]}</span> {previa&&<span className="mk-tag">Simulação</span>}</div>
    {aba==='hoje'&&<div className="mk-row mk-atalhos">
     <button className="mk-quiet" onClick={()=>{rotinasRef.current?.focus({preventScroll:true});rotinasRef.current?.scrollIntoView({block:'start'});}}><ListChecks size={16}/>Rotinas e ações{pendencias>0?' · '+pendencias:''}</button>
     {podeGravar&&<button className="mk-primary" onClick={()=>abrir({tipo:'acao'})}><Plus size={16}/>Nova ação</button>}
    </div>}
    <div className="mk-period"><button aria-label="Mês anterior" disabled={ocupado} onClick={()=>setMes(mesRelativo(mes,-1))}><ChevronLeft size={16}/></button>
     <input type="month" aria-label="Mês de marketing" value={mes} onChange={e=>setMes(e.target.value)} disabled={ocupado}/>
     <button aria-label="Mês seguinte" disabled={ocupado} onClick={()=>setMes(mesRelativo(mes,1))}><ChevronRight size={16}/></button>
     <button aria-label="Atualizar planejamento" disabled={ocupado} onClick={()=>{setErro('');setAviso('');atualizar(n=>n+1);}}><RefreshCw size={15}/></button></div>
   </div>
   {erro&&<p ref={avisoRef} role="alert" className="mk-error">{erro} <button onClick={()=>atualizar(n=>n+1)}>Atualizar</button></p>}
   {aviso&&<p role="status" className="mk-ok">{aviso}</p>}
   {atual?.avisos?.map(t=><p className="mk-notice" key={t}>{t}</p>)}
   {atual?<Tela {...atual} editar={atual.editar&&!leituraPendente} key={chave+atual.revisao+aba+(['catalogo','respostas'].includes(aba)?'':foco)} painel={painel} mes={mes} hoje={previa?'2027-01-31':hoje} setMes={setMes} pessoas={pessoas} previa={previa} ocupado={ocupado} salvar={salvar} navegar={navegar} foco={foco} k={k}/>:!erro?<p role="status" className="mk-box">Conferindo o planejamento e a base comercial…</p>:null}
  </div>
  {aba==='hoje'&&<section ref={rotinasRef} tabIndex={-1} aria-label="Rotinas e ações dos canais" className="mk-rotinas">{children}</section>}
 </>;
}
