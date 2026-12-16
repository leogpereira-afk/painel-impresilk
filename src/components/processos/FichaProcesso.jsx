import {useState} from 'react';
import {LayoutDashboard,BriefcaseBusiness,ListChecks,Layers,FolderOpen,UsersRound,GraduationCap,ClipboardCheck,SlidersHorizontal,FileBarChart} from 'lucide-react';
import {SITUACOES,SETORES,PRIORIDADES} from '../../../supabase/functions/_shared/processos.mjs';
import {Campo} from './EditorProcesso.jsx';
import {chamarProcesso,anexarProcesso} from '../../services/processos.js';
import TrabalhoConsultoria from './TrabalhoConsultoria.jsx';
import AcessoConsultoria from './AcessoConsultoria.jsx';
import AcoesProcesso from './AcoesProcesso.jsx';
import PlanoEtapas from './PlanoEtapas.jsx';
import ResumoProcesso from './ResumoProcesso.jsx';
import {linkConsultoria} from '../../lib/calc/consultoria-link.js';
import './processos.css';
import './demanda-ficha.css';
import './consultoria-chips.css';
import { Rascunhos, permitirSaida } from './desenvolvimento/rascunhos.js';
import CabecalhoConsultoria from './desenvolvimento/CabecalhoConsultoria.jsx';
import { CarregarConsultoria, SecoesDesenvolvimento } from './desenvolvimento/SecoesDesenvolvimento.jsx';
const data=v=>v?v.slice(0,10).split('-').reverse().join('/'):'Sem prazo';
const quando=v=>new Date(v).toLocaleString('pt-BR');
function CabecalhoDemanda({item}){
 const responsavel=item.envolvidos?.find(p=>p.rhId===item.responsavelRhId);
 return <header className="demanda-cabecalho">
  <div className="demanda-cabecalho-titulo"><div><p className="demanda-identificacao">Demanda{item.setor?' · '+SETORES[item.setor]:''}</p><h2>{item.titulo}</h2></div><span className={'demanda-situacao situacao-'+item.situacao}>{SITUACOES[item.situacao]}</span></div>
  <dl className="demanda-dados-principais"><div><dt>Responsável</dt><dd>{responsavel?.nome||'Não informado'}</dd></div><div><dt>Prazo</dt><dd>{data(item.prazo)}</dd></div>{item.prioridade&&<div><dt>Prioridade</dt><dd className={'demanda-prioridade prioridade-'+item.prioridade}>{PRIORIDADES[item.prioridade]}</dd></div>}</dl>
  <details className="demanda-objetivo"><summary>Objetivo e detalhes</summary><p>{item.objetivo||'Objetivo não informado.'}</p>{item.empresa&&<p><strong>Empresa:</strong> {item.empresa}</p>}{item.especialidade&&<p><strong>Especialidade:</strong> {item.especialidade}</p>}</details>
 </header>;
}
export default function FichaProcesso({item,aoAtualizar,aoVoltar,aoEditar,convite='',abaInicial,aoMudarAba}){
 const demanda=item.tipo==='demanda';
 const externo=!!convite,[ocupado,setOcupado]=useState(false),[erro,setErro]=useState(''),[aviso,setAviso]=useState(''),[abaLocal,setAbaLocal]=useState(externo?'acoes':'resumo'),[link,setLink]=useState('');
 const [destino,apontar]=useState({}),[reuniao,apresentar]=useState(false);
 const [rascunhos]=useState(()=>new Map());
 const permissoes=!demanda&&item.permissoesDesenvolvimento;
 if(!demanda&&!externo&&item.precisaDetalhe)return <CarregarConsultoria id={item.id} atualizar={aoAtualizar} voltar={aoVoltar}/>;
 const novas=permissoes?[
  ['desenvolvimento','Desenvolvimento',GraduationCap],
  ['ferramentas','Ferramentas',ClipboardCheck,item.desenvolvimento?.ferramentas?.length||0],
  ...(permissoes.gerir?[['gestao','Gestão',SlidersHorizontal]]:[]),
  ['relatorios','Relatórios',FileBarChart],
 ]:[];
 const abasPermitidas=['resumo','acoes','etapas','arquivos',...novas.map(([k])=>k),...(item.tipo==='consultoria'?['trabalho']:[]),...(item.podeAdministrarConsultoria&&item.tipo==='consultoria'?['acesso']:[])];
 const aba=abasPermitidas.includes(abaInicial)?abaInicial:aoMudarAba?'resumo':abasPermitidas.includes(abaLocal)?abaLocal:'resumo';
 const setAba=(n,id='')=>{
  if(ocupado)return false;
  if(n==='desenvolvimento'&&destino[n]!==id&&!permitirSaida(rascunhos,true))return false;
  setAviso('');
  apontar(atual=>({...atual,[n]:id}));
  setAbaLocal(n);
  if(n!==aba)aoMudarAba?.(n);
  return true;
 };
 const concluidas=item.etapas.filter(e=>e.situacao==='concluida').length;
 async function executar(action,dados={},opcoes={}){setOcupado(true);setErro('');setAviso('');try{const r=await chamarProcesso(action,{...dados,id:item.id,versao:opcoes.versao??item.versao},convite);if(r.item)aoAtualizar(r.item);if(r.convite)setLink(linkConsultoria(r.convite,{origin:window.location.origin,base:import.meta.env.BASE_URL,pathname:window.location.pathname,review:import.meta.env.MODE==='review'}));setAviso('Atualização salva.');return true;}catch(e){setErro(e.message);return false;}finally{setOcupado(false);}}
 async function upload(arquivo){if(!arquivo)return;setOcupado(true);setErro('');try{const r=await anexarProcesso(item,arquivo,convite);aoAtualizar(r.item);setAviso('Arquivo anexado.');}catch(e){setErro(e.message);}finally{setOcupado(false);}}
 async function abrir(a){setOcupado(true);setErro('');try{const {url}=await chamarProcesso('arquivo',{id:item.id,arquivoId:a.id},convite);const el=document.createElement('a');el.href=url;el.rel='noreferrer noopener';el.target='_blank';el.click();}catch(e){setErro(e.message);}finally{setOcupado(false);}}
 const abas=[['resumo','Resumo',LayoutDashboard],...novas,...(item.tipo==='consultoria'?[['trabalho','Trabalho',BriefcaseBusiness]]:[]),['acoes','Ações',ListChecks,item.registros.length],['etapas','Etapas',Layers,item.etapas.length],['arquivos','Arquivos',FolderOpen,item.anexos.length],...(item.podeAdministrarConsultoria&&item.tipo==='consultoria'?[['acesso','Pessoas e acessos',UsersRound]]:[])];
 return <div className={'processo-ficha space-y-3'+(demanda?' demanda-ficha':' consultoria-ficha cs-viva')}>
 <div className="cs-comandos flex flex-wrap items-center justify-between gap-2"><div className="flex gap-2">{aoVoltar&&<button className="btn-outline" onClick={()=>{if(permitirSaida(rascunhos))aoVoltar();}} disabled={ocupado}>{demanda ? '← Voltar à lista' : <>← Voltar<span> à lista</span></>}</button>}<button className="btn-outline" disabled={ocupado} onClick={()=>executar('obter')}>{demanda ? 'Atualizar ficha' : <>Atualizar<span> ficha</span></>}</button></div>{item.podeGerir&&aoEditar&&<button className="btn-primary" disabled={ocupado} onClick={()=>{if(permitirSaida(rascunhos))aoEditar();}}>{demanda ? 'Editar ficha e etapas' : <>Editar<span> ficha e etapas</span></>}</button>}</div>
 {erro&&<div role="alert" className="cs-erro rounded-xl bg-red-50 border border-red-200 p-3 text-red-800">{erro}</div>}{aviso&&<p role="status" className="text-sm text-emerald-700">{aviso}</p>}
 {demanda?<CabecalhoDemanda item={item}/>:<CabecalhoConsultoria
   item={item} ir={setAba} ocupado={ocupado} concluidas={concluidas} reuniao={()=>apresentar(true)}/>}
 {!demanda&&<label className="cs-seletor">
  <span>Seção</span>
  <select value={aba} disabled={ocupado} onChange={e=>setAba(e.target.value,destino[e.target.value])}>
   {abas.map(([id,n,,total])=><option key={id} value={id}>{n}{total!==undefined?' ('+total+')':''}</option>)}
  </select>
 </label>}
 <nav className="processo-abas" aria-label={item.tipo==='consultoria'?'Seções da consultoria':'Seções da demanda'}>{abas.map(([id,n,Icone,contagem])=><button key={id} type="button" aria-pressed={aba===id} disabled={ocupado} className={aba===id?'selecionada':''} onClick={()=>{setAba(id,destino[id]);setAviso('');}}>{demanda?<>{n}{contagem!==undefined?' · '+contagem:''}</>:<><span className={'consultoria-aba-icone icone-'+id} aria-hidden="true"><Icone size={18} strokeWidth={1.8}/></span><span className="consultoria-aba-rotulo">{n}</span>{contagem!==undefined?<span className="consultoria-aba-contagem"><span className="sr-only"> · </span>{contagem}</span>:null}</>}</button>)}</nav>
 {aba==='trabalho'&&<TrabalhoConsultoria item={item} ocupado={ocupado} executar={executar}/>}
 {permissoes&&<Rascunhos.Provider value={rascunhos}><SecoesDesenvolvimento item={item} aba={aba} destino={destino} executar={executar}
  ocupado={ocupado} ir={setAba} editar={aoEditar && (modelo=>{if(permitirSaida(rascunhos))aoEditar(modelo);})} abrir={abrir} reuniao={reuniao} fecharReuniao={()=>apresentar(false)}/></Rascunhos.Provider>}
 {aba==='resumo'&&!permissoes&&<ResumoProcesso item={item} ir={setAba}/>}
 <div hidden={aba!=='acoes'}><AcoesProcesso item={item} externo={externo} ocupado={ocupado} executar={executar} irArquivos={()=>setAba('arquivos')}/></div>

 {aba==='resumo'&&!externo&&!permissoes&&<details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Pessoas envolvidas ({item.envolvidos.length})</summary><ul className="mt-3 grid sm:grid-cols-2 gap-2">{item.envolvidos.map(p=><li key={p.rhId} className="text-sm">{p.nome}{p.rhId===item.responsavelRhId?' · Responsável':''}<small className="block text-slate-500">{p.area} · ID RH: {p.rhId}</small></li>)}</ul></details>}
 {aba==='resumo'&&(!externo&&item.analise||item.solucao)&&<details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Estudo e decisões</summary><div className="mt-3 space-y-3">{!externo&&item.analise&&<div><h3 className="font-medium">Análise interna</h3><p className="whitespace-pre-wrap text-sm">{item.analise}</p></div>}{item.solucao&&<div><h3 className="font-medium">Solução e decisões</h3><p className="whitespace-pre-wrap text-sm">{item.solucao}</p></div>}</div></details>}
 <div hidden={aba!=='etapas'}><PlanoEtapas selecionado={!demanda&&aba==='etapas'?destino.etapas:''} abrir={abrir} item={item} externo={externo} ocupado={ocupado} executar={executar}/></div>
 {aba==='arquivos'&&<section className="rounded-2xl border bg-white p-4 space-y-3"><h2 className="font-semibold text-lg">Arquivos ({item.anexos.length})</h2><p className="text-xs text-slate-500">PDF, JPG, PNG, WEBP, DOCX, XLSX ou PPTX. Até 5 MB por arquivo e 20 arquivos por processo.</p>{item.podeContribuir!==false&&<Campo nome="Anexar arquivo"><input type="file" className="block w-full text-sm" accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx" disabled={ocupado||item.anexos.length>=20} onChange={e=>{const f=e.target.files?.[0];e.target.value='';upload(f);}}/></Campo>}{!externo&&item.tipo==='consultoria'&&<p className="text-xs text-slate-500">Novos anexos internos só aparecem no link após o gestor liberar.</p>}<ul className="space-y-3">{item.anexos.map(a=><li key={a.id} className="border-t pt-2"><button className="text-indigo-700 underline break-all text-left" disabled={ocupado} onClick={()=>abrir(a)}>{a.nome}</button><p className="text-xs text-slate-500">{a.nomeAutor} · {quando(a.em)}</p>{item.podeGerir&&item.tipo==='consultoria'&&<label className="flex gap-2 text-sm mt-1"><input type="checkbox" checked={a.compartilhado===true} disabled={ocupado} onChange={e=>executar('compartilhar',{arquivoId:a.id,compartilhado:e.target.checked})}/>Visível no link da consultoria</label>}</li>)}</ul></section>}
 {aba==='acesso'&&item.podeAdministrarConsultoria&&item.tipo==='consultoria'&&<AcessoConsultoria externo={externo} item={item} ocupado={ocupado} executar={executar} link={link} limparLink={()=>setLink('')}/>}
 {aba==='resumo'&&!externo&&<details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">Histórico do processo</summary><ol className="mt-3 max-h-64 overflow-auto space-y-2">{[...item.historico].reverse().map(h=><li className="text-sm" key={h.id}>{h.acao}<small className="block text-slate-500">{h.nome} · {quando(h.em)}</small></li>)}</ol></details>}
 </div>;
}
