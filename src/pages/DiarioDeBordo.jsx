import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {BookOpen,Download,Plus,FolderOpen,CalendarDays,RefreshCw,ChevronRight,ArrowLeft} from 'lucide-react';
import {chamarVirada} from '../services/virada.js';
import EditorDiario from './EditorDiario.jsx';
import RotinasDiario from './RotinasDiario.jsx';
import {baixarMaterial,baixarKit,baixarPainel} from './diario-arquivos.js';
import {listarPastaMateriais} from '../lib/diario-materiais.mjs';
import logoImpresilk from '../assets/brand/logo-color.png';
import './diario-de-bordo.css';

export default function DiarioDeBordo(){
  const [dados,setDados]=useState(null),[id,selecionar]=useState(''),[editor,editar]=useState(null);
  const [cadastros,setCadastros]=useState([]),[busy,ocupar]=useState(false),[status,avisar]=useState(''),[aba,abrir]=useState('rotina');
  const [pasta,abrirPasta]=useState([]);
  const tituloPasta=useRef(null);
  const trava=useRef(false);
  const carregar=useCallback(async()=>{
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('');
    try{setDados(await chamarVirada('diarioListar'));}catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  },[]);
  useEffect(()=>{carregar();},[carregar]);
  const perfis=dados?.pessoas||[];
  const conteudoPasta=useMemo(()=>listarPastaMateriais(dados?.materiais||[],pasta),[dados,pasta]);
  useEffect(()=>{if(aba==='materiais')tituloPasta.current?.focus();},[pasta,aba]);
  async function abrirEditor(pessoa=null){
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('');
    try{const r=await chamarVirada('pessoas');setCadastros(r.pessoas);editar({pessoa});}
    catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  }
  function concluir(r,id,mensagem){
    setDados(r);selecionar(id||'');editar(null);abrir('rotina');avisar(mensagem);
  }
  async function conferir(){
    if(trava.current)return;
    trava.current=true;ocupar(true);
    try{return await chamarVirada('diarioListar');}
    finally{trava.current=false;ocupar(false);}
  }
  async function salvar(form,base){
    if(trava.current)return;
    trava.current=true;ocupar(true);
    try{
      const r=await chamarVirada('diarioSalvar',{...form,idCiclo:dados.idCiclo,versao:base.versao});
      const alvo=form.id||r.pessoas.find(p=>!base.pessoas.some(atual=>atual.id===p.id))?.id;
      if(!alvo||!r.direcao||r.idCiclo!==dados.idCiclo||r.versao!==base.versao+1||!r.pessoas.some(p=>p.id===alvo)){
        throw Error('Não foi possível confirmar a versão salva.');
      }
      concluir(r,alvo,'Rotina salva.');
    }finally{trava.current=false;ocupar(false);}
  }
  async function baixarItem(funcao,nome){
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('Preparando '+nome+'…');
    try{await funcao();avisar('Download preparado.');}catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  }
  return <section className="db-shell">
    <header className="db-head"><div className="db-identidade">
      <div className="db-logo"><img src={logoImpresilk} width="760" height="381" alt="Impresilk Soluções Visuais"/></div>
      <div><div className="db-kicker">Painel de gestão</div><h1>Diário de Bordo</h1></div></div>
      <div className="db-actions">{dados?.direcao&&!editor&&<button className="db-primary" disabled={busy} onClick={()=>abrirEditor()}><Plus size={17}/> Adicionar pessoa</button>}
      {!editor&&<button aria-label="Atualizar diário" title="Atualizar diário" disabled={busy} onClick={carregar}><RefreshCw size={16}/></button>}</div>
    </header>
    {status&&<p role="status" className="db-status">{status}</p>}
    {!dados&&!status&&<p role="status">Carregando o diário…</p>}
    {editor?<EditorDiario key={editor.pessoa?.id||'nova'} pessoa={editor.pessoa} cadastros={cadastros} dados={dados} busy={busy} salvar={salvar} conferir={conferir} concluir={concluir} cancelar={()=>editar(null)}/>:dados&&<>
      <nav aria-label="Seções do diário" className="db-tabs"><button aria-pressed={aba==='rotina'} onClick={()=>abrir('rotina')}><CalendarDays size={17}/> Rotinas</button>
      <button aria-pressed={aba==='materiais'} onClick={()=>abrir('materiais')}><FolderOpen size={17}/> Materiais da Virada</button></nav>
      {aba==='rotina'?<RotinasDiario dados={dados} id={id} selecionar={selecionar} busy={busy} editar={abrirEditor} baixarItem={baixarItem}/>:<section className="db-material">
        <nav className="db-breadcrumb" aria-label="Pastas dos materiais"><ol>
          <li><button disabled={busy} aria-current={!pasta.length?'page':undefined} onClick={()=>abrirPasta([])}>Todas as pastas</button></li>
          {pasta.map((nome,i)=><li key={JSON.stringify(pasta.slice(0,i+1))}><ChevronRight size={14} aria-hidden="true"/><button disabled={busy} aria-current={i===pasta.length-1?'page':undefined} onClick={()=>abrirPasta(pasta.slice(0,i+1))}>{nome}</button></li>)}
        </ol></nav>
        <div className="db-section-head db-folder-head"><h2 ref={tituloPasta} tabIndex={-1}>{pasta.at(-1)||'Materiais da Virada'}</h2>
          {!!pasta.length&&<button disabled={busy} onClick={()=>abrirPasta(pasta.slice(0,-1))}><ArrowLeft size={16} aria-hidden="true"/> Voltar</button>}
        </div>
        {!pasta.length&&<p className="db-folder-hint">Abra uma pasta para encontrar os arquivos disponíveis para seu perfil.</p>}
        {!!conteudoPasta.pastas.length&&<div className="db-folders">{conteudoPasta.pastas.map(p=><button className="db-folder" key={p.nome} disabled={busy} onClick={()=>abrirPasta(p.caminho)}>
          <FolderOpen size={26} aria-hidden="true"/><span><strong>{p.nome}</strong><small>{p.quantidade} {p.quantidade===1?'arquivo':'arquivos'}</small></span><ChevronRight size={18} aria-hidden="true"/>
        </button>)}</div>}
        {!!conteudoPasta.arquivos.length&&<div className="db-files">{conteudoPasta.arquivos.map(({material:m,nome})=><article key={m.codigo}><BookOpen size={22} aria-hidden="true"/><h3>{nome}</h3><small>{m.arquivo.split('.').pop().toUpperCase()} · {(m.tamanho/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB</small>
        {m.disponivel?<button disabled={busy} onClick={()=>baixarItem(()=>baixarMaterial(m),nome)}><Download size={15}/> Baixar arquivo</button>:<small>Aguardando liberação do arquivo</small>}</article>)}</div>}
        {!dados.materiais.length&&<p>Os materiais do encontro aparecerão aqui quando estiverem disponíveis para seu perfil.</p>}
        {!!dados.materiais.length&&!conteudoPasta.pastas.length&&!conteudoPasta.arquivos.length&&<p className="db-empty">Esta pasta não tem arquivos disponíveis para seu perfil. Volte para escolher outra pasta.</p>}
        <div className="db-actions">{dados.materiais.some(m=>m.disponivel)&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarKit(dados.materiais.filter(m=>m.disponivel),perfis),'o kit disponível')}><Download size={16}/> Baixar kit disponível</button>}
        {dados.direcao&&perfis.length>0&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarPainel(perfis),'o painel da equipe')}><Download size={16}/> Baixar painel da equipe</button>}</div>
      </section>}
    </>}
  </section>;
}
