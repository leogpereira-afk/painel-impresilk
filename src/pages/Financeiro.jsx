import {areaDoPainel} from '../lib/rolagem-painel.js';
import React,{useEffect,useState,useMemo,useRef} from 'react';
import {LayoutDashboard,ArrowUpRight,ArrowDownLeft,CreditCard,BookOpen,Files,FolderOpen,Search,Printer,X,RefreshCw,ChevronDown,ShieldCheck,CheckCheck,Users,UserRound,Truck,Landmark,Scale,Ellipsis} from 'lucide-react';
import {chaveAcesso,confirmarEquipe,consultarFinanceiro,obterArquivo} from '../services/financeiro.js';
import {hojeBrasilia,periodoDe,carteira,em,data,contem,brl} from '../lib/financeiro/operacao.js';
import {buscarRegras,perguntaBusca} from '../lib/financeiro/classificacao.js';
import {resumoCartoes} from '../lib/financeiro/cartoes.js';
import {filaFiscal} from '../lib/financeiro/fiscal.js';
import {avisosDocumentos,documentosFinanceiros} from '../lib/financeiro/documentos.js';
import Panorama,{Fechamento} from '../components/financeiro/Panorama.jsx';
import {Modal,Titulo,ListaTitulos,Contas,Meios,Parceiros,Pessoas,Protestos} from '../components/financeiro/Contas.jsx';
import Cartoes from '../components/financeiro/Cartoes.jsx';
import Fiscal from '../components/financeiro/Fiscal.jsx';
import Documentos from '../components/financeiro/Documentos.jsx';
import Classificacao from '../components/financeiro/Classificacao.jsx';
import Guia from '../components/financeiro/Guia.jsx';
import '../components/financeiro/financeiro.css';

const secoes=[
 ['inicio','Visão geral',LayoutDashboard,Panorama],['pagar','A pagar',ArrowUpRight,Contas],['receber','A receber',ArrowDownLeft,Contas],
 ['protestos','Protestos',Scale,Protestos],['cartoes','Cartões',CreditCard,Cartoes,'conferencia'],['classificacao','Onde aplicar',BookOpen,Classificacao],
 ['fiscal','Fiscal',Files,Fiscal,'fiscal'],['documentos','Documentos',FolderOpen,Documentos,'documentos'],
 ['meios','Formas de pagamento',Landmark,Meios],['clientes','Clientes ABC',Users,Parceiros],['fornecedores','Fornecedores',Truck,Parceiros],['pessoas','Funcionários',UserRound,Pessoas],['fechamento','Fechamento',CheckCheck,Fechamento]
];

const horario=s=>s && Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(s)):'Sem coleta';
function Fontes({dados}){
  const falhas=dados.fontes.filter(f=>f.situacao!=='ok');
  return <details className="fin-fontes"><summary><i className={falhas.length?'partial':''}/>{falhas.length?'Dados parciais':'Fontes atualizadas'} <ChevronDown size={14}/></summary>
    <div>{dados.fontes.map((f,i)=><p key={i}><b>{f.nome}</b> · {horario(f.atualizadoEm)}<small>{f.situacao} · {f.detalhe}</small></p>)}</div></details>;
}
function Busca({busca,dados,titulos,abrir,ir,empresa,hoje,fechar}){
  const regras=buscarRegras(busca,dados.regras,{empresa,hoje});
  const registros=titulos.filter(t=>contem(busca,t.texto));
  const notas=filaFiscal(dados,empresa,{},busca);
  const documentos=documentosFinanceiros(dados,hoje,empresa).documentos.filter(d=>contem(busca,d.nome,d.categoria,d.estabelecimento,d.identificacao,d.id));
  return <aside className="fin-box fin-results"><button aria-label="Fechar resultados" className="fin-icon" onClick={fechar}><X size={16}/></button>
    <div><h3>Onde aplicar</h3><p className="fin-muted">{perguntaBusca(busca)||'Confirme a situação e o documento antes de classificar.'}</p>
      {regras.slice(0,4).map(r=><button key={r.id} onClick={()=>ir('classificacao',r.id,busca)}><b>{r.situacao}</b><small>{r.codigo||'Conferir'} · {r.validada?'Classificação validada':'Validar na origem'}</small></button>)}
      {!regras.length&&<p className="fin-muted">Confira o termo ou pesquise por MDF, Stone, Cemig ou instalação.</p>}</div>
    <div><h3>Registros encontrados · {registros.length+notas.length+documentos.length}</h3><p className="fin-muted">Carteira consultada e operações fiscais autorizadas</p>
      {registros.slice(0,4).map(t=><button key={t.uid} onClick={()=>abrir(t)}><b>{t.nome} · {t.id}</b><small>{em(t.empresa)} · Saldo {brl(t.saldo)}</small></button>)}
      {notas.slice(0,3).map(n=><button key={n.id} onClick={()=>ir('fiscal',n.id,busca)}>{n.cliente} · O.S. {n.os}</button>)}
      {documentos.slice(0,4).map(d=><button key={'d'+d.id} onClick={()=>ir('documentos',d.id)}><b>{d.nome||d.categoria}</b><small>{em(d.empresa)} · {d.identificacao||d.estabelecimento} · {d.texto}</small></button>)}
      {!registros.length&&!notas.length&&!documentos.length&&<p className="fin-muted">Nenhum documento localizado.</p>}</div>
  </aside>;
}
function Painel({dados,empresa,mudarEmpresa,atualizar,abrirArquivo,hoje,navegacao}){
  const [aba,mudar]=navegacao.aba, [foco,focar]=useState(null), [mais,expandir]=useState(false);
  const [busca,digitar]=useState(''), [resultados,buscar]=useState(false);
  const [tempo,escolher]=navegacao.tempo, [custom,datas]=navegacao.custom,[banco,selecionar]=useState('todos');
  const [ficha,ver]=useState(null),[lista,listar]=useState(null),[meus,alterarMeus]=useState(false);
  const [filtros,filtrar]=useState(false);
  const periodo=periodoDe(hoje,tempo,custom);
  const titulos=useMemo(()=>carteira(dados,hoje,empresa,banco),[dados,hoje,empresa,banco]);
  const bancos=useMemo(()=>[...new Set([...dados.titulos,...(dados.cartoes||[]),...dados.titulos.flatMap(t=>t.baixas||[])].map(x=>x.banco).filter(Boolean))].sort(),[dados]);
  const notas=filaFiscal(dados,empresa,periodo);
  const avisos=avisosDocumentos(dados,hoje,empresa);
  const cartoes=resumoCartoes(dados.acesso.conferencia?dados.cartoes||[]:[],{banco,periodo,empresa});
  function ir(id,alvo=null,pesquisa=''){
    mudar(id);focar(alvo);expandir(false);buscar(false);digitar(pesquisa);ver(null);listar(null);areaDoPainel().scrollTo({top:0,behavior:'instant'});
  }
  const abrir=t=>ver(t);
  const mostrar=(titulo,itens)=>listar({titulo,itens});
  function limpar(){selecionar('todos');escolher('Hoje');alterarMeus(false);focar(null);digitar('');buscar(false);mudarEmpresa('todas');}
  const props={aba,titulos,hoje,periodo,foco,banco,empresa,dados,busca,abrirArquivo,abrir,mostrar,ir,meus,alterarMeus,notas,avisos,cartoes,onBusca:v=>{buscar(false);digitar(v);}};
  const [,titulo,,Tela,permissao]=secoes.find(s=>s[0]===aba);
  function botao([id,nome,Icon,,perm]){
    if(perm&&!dados.acesso[perm])return null;
    return <button key={id} aria-pressed={aba===id} onClick={()=>ir(id)}><Icon size={16}/>{nome}{id==='documentos'&&avisos.length>0&&<small>{avisos.length}</small>}</button>;
  }
  return <>
    <header className="fin-bar"><div className="grow"><div className="fin-row"><h1>Financeiro</h1><Fontes dados={dados}/></div>
      <div className="fin-row fin-muted"><span>{empresa==='todas'?'Impresilk + Universo':em(empresa)} · {data(hoje)}{dados.corte && dados.corte!==hoje?' · ERP até '+data(dados.corte):''}</span><span className="fin-origin">{dados.fontes.filter(f=>['Mubisys','Bancos','RH','Fiscal'].includes(f.nome)).map(f=><span key={f.nome}>{f.nome} {f.atualizadoEm?horario(f.atualizadoEm).split(' ').at(-1):'a conferir'}</span>)}</span></div></div>
      <button type="button" className="fin-btn fin-mobile" onClick={()=>filtrar(!filtros)}>Filtros <ChevronDown size={14}/></button>
      <button className="fin-btn" onClick={()=>window.print()}><Printer size={15}/>Imprimir guia rápido</button>
      <button className="fin-btn" title="Atualizar consulta" aria-label="Atualizar consulta" onClick={atualizar}><RefreshCw size={15}/></button>
    </header>
    <div className={'fin-filters '+(filtros?'open':'')}>
      <div className="fin-segment">{['Hoje','7 dias','Mês','Personalizado'].map(t=><button key={t} aria-pressed={t===tempo} onClick={()=>escolher(t)}>{t}</button>)}</div>
      {tempo==='Personalizado'&&['inicio','fim'].map(k=><input type="date" key={k} aria-label={k==='inicio'?'Data inicial':'Data final'} value={custom[k]} onChange={e=>datas({...custom,[k]:e.target.value})}/>)}
      <select aria-label="Empresa" value={empresa} onChange={e=>{selecionar('todos');mudarEmpresa(e.target.value);}}><option value="todas">Todas as empresas</option><option value="impresilk">Impresilk</option><option value="universo">Universo</option></select>
      <select aria-label="Banco" disabled={!bancos.length} value={banco} onChange={e=>selecionar(e.target.value)}><option value="todos">{bancos.length?'Todos os bancos':'Sem vínculo por banco'}</option>{bancos.map(b=><option key={b}>{b}</option>)}</select>
      <button className="fin-link" onClick={limpar}>Limpar filtros</button>
    </div>
    <nav className="fin-nav" aria-label="Consultas do Financeiro">
      {secoes.slice(0,8).map(botao)}<button aria-expanded={mais} aria-pressed={secoes.slice(8).some(x=>x[0]===aba)} onClick={()=>expandir(!mais)}><Ellipsis size={16}/>{secoes.slice(8).some(x=>x[0]===aba)?titulo:'Mais'} <ChevronDown size={13}/></button>
      {mais&&<div>{secoes.slice(8).map(botao)}</div>}
    </nav>
    <div className="fin-search" onKeyDown={e=>{if(e.key==='Escape')buscar(false);if(e.key==='Enter'&&busca.trim())ir('classificacao',null,busca)}}>
      <Search size={18}/><input aria-label="Pesquisar lançamento" placeholder="Digite o gasto ou fornecedor para saber onde lançar" value={busca} onChange={e=>{digitar(e.target.value);buscar(true);}} onFocus={()=>buscar(true)}/>
      {busca?<button aria-label="Limpar busca" onClick={()=>digitar('')}><X size={17}/></button>:<div>{['Stone','MDF 6 mm','Cemig'].map(q=><button key={q} onClick={()=>{digitar(q);buscar(true)}}>{q}</button>)}</div>}
    </div>
    {busca.trim()&&resultados&&<Busca {...props} fechar={()=>buscar(false)}/>}
    {(!periodo.inicio||!periodo.fim||periodo.inicio>periodo.fim)?<p role="alert" className="fin-note">Confira as datas inicial e final.</p>:permissao&&!dados.acesso[permissao]?<p className="fin-note">Consulta restrita. Falta a permissão específica para {titulo}.</p>:<>
    {banco!=='todos'&&['documentos','fiscal','classificacao','inicio'].includes(aba)&&<p className="fin-muted">O banco filtra a carteira e os cartões. Documentos, notas e regras seguem a empresa selecionada.</p>}
    <Tela key={aba+':'+(foco||'')} {...props}/></>}
    {lista&&<Modal titulo={lista.titulo} subtitulo="Composição · títulos de origem" sair={()=>listar(null)}><ListaTitulos lista={lista.itens} abrir={abrir}/></Modal>}
    {ficha&&<Modal titulo={ficha.nome} subtitulo={'A '+ficha.tipo+' · '+ficha.id} sair={()=>ver(null)}><Titulo {...props} t={ficha}/></Modal>}
    <Guia/>
  </>;
}
export default function Financeiro({sessao}){
  const [empresa,mudarEmpresa]=useState('todas'),[versao,reler]=useState(0),[consulta,estado]=useState({}),[aviso,avisar]=useState('');
  const [hoje,marcarDia]=useState(hojeBrasilia);
  const navegacao={aba:useState('inicio'),tempo:useState('Hoje'),custom:useState({inicio:hoje,fim:hoje})};
  const sessaoAtiva=useRef();
  useEffect(()=>{
    const ctrl=new AbortController();
    const {signal}=ctrl;
    sessaoAtiva.current=ctrl;
    const bloquear=()=>{ctrl.abort();estado({erro:true});};
    const suspender=()=>{ if(!signal.aborted) bloquear(); };
    let escopo=null;
    const temp=setTimeout(bloquear,45000);
    consultarFinanceiro(sessao,empresa,signal).then(dados=>{
      if(signal.aborted)return;
      escopo=chaveAcesso(dados.acesso);estado({empresa,dados});
    }).catch(()=>{if(!signal.aborted)bloquear()}).finally(()=>clearTimeout(temp));
    async function revalidar(){
      if(signal.aborted||document.hidden||!escopo)return;
      try{
        const a=await confirmarEquipe(sessao,signal);
        if(!signal.aborted&&chaveAcesso(a)!==escopo)bloquear();
        marcarDia(hojeBrasilia());
      }catch{if(!signal.aborted)bloquear()}
    }
    const t=setInterval(revalidar,60000);
    window.addEventListener('pagehide',suspender);
    window.addEventListener('focus',revalidar);
    document.addEventListener('visibilitychange',revalidar);
    return ()=>{clearTimeout(temp);clearInterval(t);ctrl.abort();window.removeEventListener('pagehide',suspender);window.removeEventListener('focus',revalidar);document.removeEventListener('visibilitychange',revalidar)};
  },[empresa,sessao,versao,hoje]);
  function atualizar(){estado({});reler(v=>v+1);}
  async function abrirArquivo(id,baixar=false){
    const {signal}=sessaoAtiva.current;
    const alvo=baixar?null:window.open('about:blank','_blank');
    if(alvo)alvo.opener=null;
    try{
      const arquivo=await obterArquivo(sessao,empresa,id,baixar,signal);
      if(signal.aborted){alvo?.close();return;}
      const url=typeof arquivo==='string'?arquivo:URL.createObjectURL(arquivo);
      if(baixar){
        const link=document.createElement('a');link.href=url;link.download='Documento.pdf';link.click();
      }else if(alvo) alvo.location.replace(url);
      else throw Error('Janela bloqueada');
      if(arquivo instanceof Blob)setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(e){
      alvo?.close();
      if(signal.aborted)return;
      if(e.status===403||e.status===401){estado({erro:true});return;}
      avisar('Cópia indisponível. Confira o vínculo e a permissão de abertura de janelas.');
    }
  }
  return <div className="fin">{consulta.erro?<section className="fin-box" role="alert"><ShieldCheck size={24}/><h2>Consulta financeira indisponível</h2><p>Confira o vínculo ativo com a equipe e a permissão nominal. A fonte também pode estar temporariamente indisponível.</p><button className="fin-btn" onClick={atualizar}>Tentar novamente</button></section>:
    consulta.empresa!==empresa?<p role="status">Conferindo o acesso ao Financeiro…</p>:<Painel navegacao={navegacao} hoje={hoje} empresa={empresa} dados={consulta.dados} mudarEmpresa={mudarEmpresa} atualizar={atualizar} abrirArquivo={abrirArquivo}/>}
    {aviso&&<button className="fin-note" role="alert" onClick={()=>avisar('')}>{aviso} ×</button>}
  </div>;
}
