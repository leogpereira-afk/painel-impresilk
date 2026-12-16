import {createContext, useContext, useState} from 'react';
import {BadgeCheck, CheckCircle2, CircleDashed, Clock3, FileSpreadsheet, LockKeyhole, Minus, Printer, Search, X} from 'lucide-react';
import {ESTADOS} from '../../lib/passaporte-industrial.mjs';
import {excelIndustrial, imprimirIndustrial} from '../../lib/industrial-exportar.mjs';

export const Industrial = createContext(null);
export const usePainel = () => useContext(Industrial);
const normalizar = v => v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const contem = (v,termo) => normalizar(v).includes(normalizar(termo));
export const moeda = v => v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function Selo({status,children}) {
  const Icone = {liberado:CheckCircle2, renovar:Clock3, bloqueado:LockKeyhole, pendente:CircleDashed, semCadastro:Minus,na:Minus}[status] || BadgeCheck;
  return <span className="ip-tag" data-tom={status}><Icone/>{children || ESTADOS[status]}</span>;
}
export function Pessoa({p,sub,grande=false}) {
  const [falha,semFoto]=useState(false);
  const iniciais=p.nome.split(' ').filter(Boolean);
  return <span className={'ip-id'+(grande?' ip-grande':'')}>
    <span className="ip-avatar" style={{'--h':Array.from(p.id).reduce((n,c)=>(n+c.charCodeAt(0)*53)%360,0)}}>
      {falha!==p.foto && p.foto ? <img src={p.foto} referrerPolicy="no-referrer" alt="" onError={()=>semFoto(p.foto)}/> : [iniciais[0]?.[0],iniciais.length>1&&iniciais.at(-1)[0]].filter(Boolean).join('').toUpperCase()}
    </span>
    <span><strong>{p.nome}</strong><small>{sub || p.cargo || p.setor || 'Função a conferir'}</small></span>
  </span>;
}
export function Exportar({titulo,linhas}) {
  const [erro,avisar]=useState('');
  function rodar(fn) {
    const largura=linhas.reduce((n,l)=>Math.max(n,l.length),0);
    const relatorio=linhas.map(l=>Array.from({length:largura},(_,i)=>l[i]??''));
    try {fn(titulo,relatorio);avisar('');} catch(e) {avisar(e.message);}
  }
  return <div className="ip-acoes"><button className="ip-btn" onClick={()=>rodar(imprimirIndustrial)} type="button"><Printer/>PDF</button>
    <button className="ip-btn" type="button" onClick={()=>rodar(excelIndustrial)}><FileSpreadsheet/>Excel</button>
    {erro&&<small role="alert">{erro}</small>}</div>;
}
export function Busca({value,onChange,placeholder='Buscar colaborador'}) {
  return <label className="ip-search"><Search/><input type="search" value={value} aria-label={placeholder} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>;
}
export function Bloco({titulo,sub,acoes,children}) {
  return <section className="ip-bloco"><div className="ip-topo"><div><h3>{titulo}</h3>{sub&&<small>{sub}</small>}</div>{acoes}</div>{children}</section>;
}
export function Vazio({children}) {return <div className="ip-vazio">{children}</div>;}
export function Campo({label,valor,mudar,opcoes,...props}) {
  const comum={value:valor??'',onChange:e=>mudar(e.target.value),...props};
  return <label className="ip-campo">{label}{opcoes?<select {...comum}>{Object.entries(opcoes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>:<input {...comum}/>}</label>;
}
export function Escolha({itens,valor,mudar,label}) {
  return <fieldset className="ip-checks"><legend>{label}</legend>{Object.entries(itens).map(([k,v])=>
    <label key={k}><input type="checkbox" checked={valor.includes(k)} onChange={()=>mudar(valor.includes(k)?valor.filter(v=>v!==k):[...valor,k])}/>{v}</label>)}</fieldset>;
}
export function Form({children,confirmar,titulo='Salvar alterações',invalido=false}) {
  const {gravando,podeEditar,fechar}=usePainel();
  return <form className="ip-stack" onSubmit={e=>{e.preventDefault();if(!invalido&&!gravando&&podeEditar)confirmar();}}>
    <fieldset className="ip-stack" disabled={gravando||!podeEditar}>{children}</fieldset>
    <div className="ip-acoes ip-salvar"><button className="ip-btn" type="button" disabled={gravando} onClick={fechar}><X/>Cancelar</button>
    <button className="ip-btn ip-primary" disabled={gravando||!podeEditar||invalido}>{gravando?'Salvando…':titulo}</button></div>
  </form>;
}
export function Prova({valor}) {
  if (!valor) return null;
  return /^https:\/\//i.test(valor)?<a href={valor} target="_blank" rel="noopener noreferrer">Ver comprovante</a>:<small>{valor}</small>;
}
