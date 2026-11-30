import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {BookOpen,Download,Plus,Pencil,Users,FolderOpen,CalendarDays,RefreshCw} from 'lucide-react';
import {chamarVirada} from '../services/virada.js';
import EditorDiario from './EditorDiario.jsx';
import {baixarMaterial,baixarKit,baixarPainel,montarPainel} from './diario-arquivos.js';
import './diario-de-bordo.css';

export default function DiarioDeBordo(){
  const [dados,setDados]=useState(null),[id,selecionar]=useState(''),[editor,editar]=useState(null);
  const [cadastros,setCadastros]=useState([]),[busy,ocupar]=useState(false),[status,avisar]=useState(''),[aba,abrir]=useState('rotina');
  const trava=useRef(false);
  const carregar=useCallback(async()=>{
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('');
    try{setDados(await chamarVirada('diarioListar'));}catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  },[]);
  useEffect(()=>{carregar();},[carregar]);
  const perfis=dados?.pessoas||[],pessoa=perfis.find(p=>p.id===id)||perfis[0];
  const html=useMemo(()=>pessoa?montarPainel([pessoa]):'',[pessoa]);
  async function abrirEditor(novo){
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('');
    try{const r=await chamarVirada('pessoas');setCadastros(r.pessoas);editar({pessoa:novo?null:pessoa,versao:dados.versao});}
    catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  }
  async function salvar(form){
    if(trava.current)return;
    trava.current=true;ocupar(true);
    try{
      const r=await chamarVirada('diarioSalvar',{...form,idCiclo:dados.idCiclo,versao:editor.versao});
      const alvo=form.id||r.pessoas.find(p=>!perfis.some(atual=>atual.id===p.id))?.id;
      setDados(r);selecionar(alvo||'');editar(null);abrir('rotina');avisar('Rotina salva.');
    }finally{trava.current=false;ocupar(false);}
  }
  async function baixarItem(funcao,nome){
    if(trava.current)return;
    trava.current=true;ocupar(true);avisar('Preparando '+nome+'…');
    try{await funcao();avisar('Download preparado.');}catch(e){avisar(e.message);}finally{trava.current=false;ocupar(false);}
  }
  return <section className="db-shell">
    <header className="db-head"><div><div className="db-kicker">PAINEL DE GESTÃO</div><h1>Diário de Bordo</h1></div>
      <div className="db-actions">{dados?.direcao&&!editor&&<button className="db-primary" disabled={busy} onClick={()=>abrirEditor(true)}><Plus size={17}/> Adicionar pessoa</button>}
      {!editor&&<button aria-label="Atualizar diário" title="Atualizar diário" disabled={busy} onClick={carregar}><RefreshCw size={16}/></button>}</div>
    </header>
    {status&&<p role="status" className="db-status">{status}</p>}
    {!dados&&!status&&<p role="status">Carregando o diário…</p>}
    {editor?<EditorDiario key={editor.pessoa?.id||'nova'} pessoa={editor.pessoa} cadastros={cadastros} perfis={perfis} busy={busy} salvar={salvar} cancelar={()=>editar(null)}/>:dados&&<>
      <nav aria-label="Seções do diário" className="db-tabs"><button aria-pressed={aba==='rotina'} onClick={()=>abrir('rotina')}><CalendarDays size={17}/> Rotina semanal</button>
      <button aria-pressed={aba==='materiais'} onClick={()=>abrir('materiais')}><FolderOpen size={17}/> Materiais da Virada</button></nav>
      {aba==='rotina'?<>
        <div className="db-bar">{dados.direcao&&perfis.length>0&&<label><Users size={17}/><select aria-label="Pessoa" value={pessoa?.id||''} onChange={e=>selecionar(e.target.value)}>{perfis.map(p=><option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
          {pessoa&&dados.direcao&&<button disabled={busy} onClick={()=>abrirEditor(false)}><Pencil size={15}/> Editar rotina</button>}
          {pessoa&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarPainel([pessoa]),'o painel individual')}><Download size={16}/> Baixar painel individual</button>}
        </div>
        {dados.direcao&&pessoa&&!pessoa.rhId&&<p className="db-status">Rascunho exclusivo da direção. Vincule um cadastro do RH para dar acesso à pessoa.</p>}
        {pessoa?<iframe className="db-frame" title={'Rotina semanal de '+pessoa.nome} sandbox="allow-scripts allow-modals" srcDoc={html}/>:<p className="db-empty">Sua rotina ainda não foi cadastrada.</p>}
      </>:<section className="db-material"><h2>Arquivos do encontro</h2>
        <div className="db-files">{dados.materiais.map(m=><article key={m.codigo}><BookOpen size={22}/><h3>{m.titulo}</h3><small>{m.arquivo.split('.').pop().toUpperCase()} · {(m.tamanho/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB</small>
        {m.disponivel?<button disabled={busy} onClick={()=>baixarItem(()=>baixarMaterial(m),m.titulo)}><Download size={15}/> Baixar arquivo</button>:<small>Aguardando liberação do arquivo</small>}</article>)}</div>
        {!dados.materiais.length&&<p>Os materiais do encontro aparecerão aqui quando estiverem disponíveis para seu perfil.</p>}
        <div className="db-actions">{dados.materiais.some(m=>m.disponivel)&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarKit(dados.materiais.filter(m=>m.disponivel),perfis),'o kit disponível')}><Download size={16}/> Baixar kit disponível</button>}
        {dados.direcao&&perfis.length>0&&<button disabled={busy} onClick={()=>baixarItem(()=>baixarPainel(perfis),'o painel da equipe')}><Download size={16}/> Baixar painel da equipe</button>}</div>
      </section>}
    </>}
  </section>;
}
