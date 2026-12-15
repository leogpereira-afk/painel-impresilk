import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Archive,Download,Forward,Mail,MailOpen,Reply,ReplyAll,ShieldAlert,ShieldCheck,Star,Trash2,Undo2,ChevronDown,FolderInput,Clock3,Paperclip} from 'lucide-react';
import {nomeAnexoValido} from '../../../supabase/functions/_shared/pedido-email.mjs';
import {baixarAnexo} from '../../lib/calc/canaisComerciais.js';
import {prepararResposta,nomeDe,emailDe,pessoa,assuntoBase,normal,chaveEmail} from '../../lib/calc/organizarEmail.js';
import {tamanho,tipoPreview} from './editorEmail.js';
import silk from '../../assets/brand/silk/silk-compacto.webp';

const EmailCliente=lazy(()=>import('./EmailCliente.jsx'));

export function Avatar({nome}){
  const partes=nomeDe(nome).split(/[ .@]/).filter(Boolean);
  const iniciais=partes.slice(0,2).map(p=>p[0]).join('').toUpperCase();
  return <span aria-hidden="true" className={'em-avatar tom-'+(iniciais.charCodeAt(0)%6)}>{iniciais}</span>;
}
export function horario(iso,completo=false){
  const d=new Date(iso);
  if(!Number.isFinite(+d))return '';
  return d.toLocaleString('pt-BR',completo?{dateStyle:'short',timeStyle:'short'}:d.toDateString()===new Date().toDateString()?{timeStyle:'short'}:{day:'2-digit',month:'short'});
}
function Arquivo({a}){
  const [abrir,setAbrir]=useState(false);
  const [href,setHref]=useState('');
  const tipo=tipoPreview(a);
  useEffect(()=>{
    if(!abrir||!tipo)return;
    const u=URL.createObjectURL(new Blob([Uint8Array.from(atob(a.base64),v=>v.charCodeAt(0))],{type:tipo}));
    setHref(u);return ()=>URL.revokeObjectURL(u);
  },[abrir,tipo,a.base64]);
  if(!nomeAnexoValido(a.nome)||!a.base64)return <small>Arquivo indisponível no painel · {a.nome}</small>;
  return <div className="em-arquivo">
    <button className="em-btn" aria-label={a.nome} onClick={()=>baixarAnexo(a)}><Download size={15}/>{a.nome}<small>{tamanho(Math.floor(a.base64.length*.75))}</small></button>
    {tipo&&<button className="em-link" onClick={()=>setAbrir(!abrir)}>{abrir?'Fechar':'Visualizar'}</button>}
    {abrir&&href&&(tipo==='application/pdf'?<iframe title={a.nome} src={href}/>:<img alt={a.nome} src={href}/>)}
  </div>;
}
function Conversa({m,consultar,selecionar}){
  const [anteriores,setAnteriores]=useState(null);
  const [buscando,setBuscando]=useState(false),[erro,setErro]=useState(false);
  const ativa=useRef(null);
  useEffect(()=>()=>ativa.current?.abort(),[]);
  const assunto=assuntoBase(m.assunto),endereco=emailDe(pessoa(m));
  if(!assunto||!endereco||['spam','lixeira'].includes(m.pasta))return null;
  async function buscar(){
    if(ativa.current)return;
    const ctl=ativa.current=new AbortController();
    setBuscando(true);setErro(false);
    try{
      const r=await consultar({action:'buscar',busca:assunto.slice(0,180),pagina:1},ctl.signal);
      if(!ctl.signal.aborted)setAnteriores(r.mensagens.filter(o=>!['spam','lixeira','rascunhos'].includes(o.pasta)&&
        chaveEmail(o)!==chaveEmail(m)&&normal(assuntoBase(o.assunto))===normal(assunto)&&emailDe(pessoa(o))===endereco));
    }catch{if(!ctl.signal.aborted)setErro(true);}
    finally{ativa.current=null;if(!ctl.signal.aborted)setBuscando(false);}
  }
  return <div className="em-conversa">
    {!anteriores?<button disabled={buscando} onClick={buscar}>{buscando?'Buscando conversa…':erro?'Falha ao buscar. Tentar novamente':'Ver conversa'}</button>:
    anteriores.length?<><h3>Na mesma conversa</h3>{anteriores.map(a=><button key={chaveEmail(a)} onClick={()=>selecionar(a)}>{nomeDe(a.de)} · {a.assunto}<small>{horario(a.data,true)}</small></button>)}</>:
    <small role="status">Nenhuma outra mensagem encontrada nesta conversa.</small>}
  </div>;
}
export default function LeitorEmail({somenteLeitura=false,comercial,carteira,m,usuario,email,voltar,compor,marcar,mover,erro,pendencia,pendente,pastas,aplicarRegra,silkLocal,perguntar,consultar,restaurar,selecionar}){
  const [silkTexto,setSilk]=useState(''),[resposta,setResposta]=useState(false);
  const [destino,setDestino]=useState(''),[sempre,setSempre]=useState(false);
  const [processando,setProcessando]=useState(false);
  const [pastaAberta,setPastaAberta]=useState(false);
  async function ajuda(tipo){
    setProcessando(true);setResposta(false);
    try{const s=await perguntar(tipo,m.texto);setSilk(s);setResposta(tipo==='responder'&&!!s);}catch(e){setSilk(e.message);}finally{setProcessando(false);}
  }
  const spam=m?.pasta==='spam',lixo=m?.pasta==='lixeira';
  const remetente=emailDe(m?.de);
  return <article className="em-leitor">
    <div className="em-tools em-leitor-tools">
      <button className="em-ico" onClick={voltar} aria-label="Voltar à lista" title="Voltar à lista"><ArrowLeft size={18}/></button>
      {m&&!somenteLeitura&&<>
        <button className="em-ico" onClick={()=>marcar(m,{estrela:!m.estrela})} aria-label="Favoritar mensagem" title="Favoritar" aria-pressed={m.estrela}><Star size={17} fill={m.estrela?'currentColor':'none'}/></button>
        {!spam&&!lixo&&<button className="em-ico" aria-label="Aguardando retorno" title="Aguardando retorno" aria-pressed={pendente} onClick={()=>pendencia(m)}><Clock3 size={17}/></button>}
        <button className="em-ico" aria-label={m.lida?'Marcar como não lida':'Marcar como lida'} title={m.lida?'Marcar como não lida':'Marcar como lida'} onClick={()=>marcar(m,{lida:!m.lida})}>{m.lida?<Mail size={17}/>:<MailOpen size={17}/>}</button>
        {lixo||spam||m.pasta==='arquivados'?<button className="em-btn" onClick={()=>restaurar(m)}>{spam?<ShieldCheck size={15}/>:<Undo2 size={15}/>}{spam?'Não é spam':'Restaurar'}</button>:
        <button className="em-ico" title="Arquivar" aria-label="Arquivar" onClick={()=>mover(m,'arquivados')}><Archive size={17}/></button>}
        {!lixo&&<button className="em-ico" title="Mover para a lixeira" aria-label="Mover para a lixeira" onClick={()=>mover(m,'lixeira')}><Trash2 size={16}/></button>}
        <button className="em-ico" onClick={()=>setPastaAberta(!pastaAberta)} title="Mover ou filtrar" aria-label="Mover ou filtrar" aria-expanded={pastaAberta}><FolderInput size={17}/></button>
      </>}
    </div>
    {erro?<p className="em-estado" role="alert">{erro}</p>:!m?<p className="em-estado" role="status">Abrindo mensagem…</p>:<>
      {!somenteLeitura&&pastaAberta&&<div className="em-mover">
        <div className="em-tools"><select aria-label="Mover para" value={destino} onChange={e=>setDestino(e.target.value)}><option value="">Escolha a pasta</option>
          {Object.entries(pastas).filter(([k])=>k!==m.pasta&&!['enviados','rascunhos','lixeira'].includes(k)).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>
          <button className="em-btn prim" disabled={!destino} onClick={()=>sempre?aplicarRegra(m,destino):mover(m,destino)}>Mover</button></div>
        {remetente&&remetente!==email&&<><label className="em-check"><input type="checkbox" checked={sempre} onChange={e=>setSempre(e.target.checked)}/>Sempre mover deste remetente</label>
        <button className="em-link" onClick={()=>{if(confirm('Enviar as próximas mensagens de '+remetente+' para Spam?'))aplicarRegra(m,'spam');}}><ShieldAlert size={15}/>Bloquear remetente</button></>}
      </div>}
      <h2>{m.assunto||'(Sem assunto)'}</h2>
      <div className="em-info"><Avatar nome={m.de}/><div><strong>{nomeDe(m.de)}</strong><small>{emailDe(m.de)}</small></div><time>{horario(m.data,true)}</time></div>
      <details className="em-para"><summary>Para {m.para}<ChevronDown size={13}/></summary><p>De {m.de}</p>{m.cc&&<p>Cc {m.cc}</p>}{m.responderPara&&<p>Responder a {m.responderPara}</p>}</details>
      {spam&&<p className="em-alerta">Esta mensagem está no Spam. Confira o remetente antes de abrir os anexos.</p>}
      <div className="em-texto">{m.texto||'Sem conteúdo em texto.'}</div>
      {m.anexos?.length>0&&<div className="em-arquivos">
        <div className="em-tools"><b><Paperclip size={14}/> {m.anexos.length===1?'Anexo':m.anexos.length+' anexos'}</b>
        {m.anexos.length>1&&<button className="em-link" onClick={()=>m.anexos.filter(a=>a.base64&&nomeAnexoValido(a.nome)).forEach(baixarAnexo)}>Baixar todos</button>}</div>
        {m.anexos.map((a,i)=><Arquivo key={i} a={a}/>)}
      </div>}
      {!somenteLeitura&&!spam&&!lixo&&<>
      <div className="em-tools em-respostas">
        {m.responderPara&&<button className="em-btn prim" onClick={()=>compor(prepararResposta(m,'resposta',email))}><Reply size={15}/>Responder</button>}
        {m.responderPara&&m.pasta!=='enviados'&&<button className="em-btn" onClick={()=>compor(prepararResposta(m,'todos',email))}><ReplyAll size={15}/>Responder a todos</button>}
        <button className="em-btn" onClick={()=>compor(prepararResposta(m,'encaminhar',email))}><Forward size={15}/>Encaminhar</button>
      </div>
      {comercial&&<Suspense fallback={null}><EmailCliente mensagem={m} usuario={usuario} carteira={carteira} onCompor={compor}/></Suspense>}
      <div className="em-silk"><div className="em-tools"><img alt="" src={silk}/><strong>Silk{silkLocal?' · sugestões locais':''}</strong>
        {[['resumir','Resumo'],['prazos','Prazos e próximos passos'],['responder','Sugerir resposta']].map(([k,t])=><button key={k} disabled={processando} className="em-link" onClick={()=>ajuda(k)}>{t}</button>)}</div>
        {processando?<p>Preparando sugestão…</p>:silkTexto&&<div><p>{silkTexto}</p>{resposta&&<button className="em-link" onClick={()=>compor({...prepararResposta(m,'resposta',email),texto:silkTexto})}>Usar no rascunho <ArrowRight size={15}/></button>}</div>}
      </div></>}
      <Conversa m={m} consultar={consultar} selecionar={selecionar}/>
    </>}
  </article>;
}
