import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {
  ArrowLeft,Bold,Check,ChevronDown,Cloud,Download,FileText,ImagePlus,
  Italic,Link2,List,ListOrdered,Minus,Paperclip,PenLine,Send,Sparkles,
  Trash2,TriangleAlert,Triangle,Underline,UploadCloud,X
} from 'lucide-react';
import {baixarAnexo} from '../../lib/calc/canaisComerciais.js';
import {LIMITE_ANEXOS,MAX_ANEXOS,nomeAnexoValido} from '../../../supabase/functions/_shared/pedido-email.mjs';
import {
  MAX_HTML,bytes,htmlEditor,htmlTexto,lerArquivo,linkValido,normal,pareceFaltarAnexo,
  prepararEnvio,reduzirImagem,soma,tamanho,tipoPreview
} from './editorEmail.js';
import './editor-email.css';

function Botao({titulo,children,acao,marcado,classe='',...attrs}){
  return <button type="button" className={'ime-op '+classe} title={titulo} aria-label={titulo}
    aria-pressed={marcado} onClick={acao} {...attrs}>{children}</button>;
}

function Enderecos({nome,valor='',contatos,onChange}){
  const id=useId();
  const prefixo=valor.slice(0,Math.max(valor.lastIndexOf(','),valor.lastIndexOf(';'))+1).trim();
  const q=normal(valor.slice(prefixo.length).trim());
  const usados=new Set(normal(prefixo).split(/[;,]/).map(e=>e.trim()));
  const opcoes=[];
  for(const c of contatos){
    if(!c.email||!(c.busca??normal(c.nome+' '+c.email)).includes(q)||usados.has(normal(c.email)))continue;
    opcoes.push(c);
    if(opcoes.length===12)break;
  }
  return <div className="ime-endereco">
    <label htmlFor={id}>{nome}</label>
    <input id={id} aria-label={nome} spellCheck={false} inputMode="email" autoComplete="off" autoCapitalize="none"
      list={id+'-contatos'} value={valor} onChange={e=>onChange(e.target.value)}
      placeholder={nome==='Para'?'Busque um contato ou digite o e-mail':'Separe endereços com vírgulas'}/>
    <datalist id={id+'-contatos'}>{opcoes.map(c=><option key={c.email} value={(prefixo?prefixo+' ':'')+c.email}>{c.nome}</option>)}</datalist>
  </div>;
}

function Visualizar({anexo,fechar}){
  const dialog=useRef(null);
  const [url,setUrl]=useState('');
  const tipo=tipoPreview(anexo);
  useEffect(()=>{
    const janela=dialog.current;
    const dados=Uint8Array.from(atob(anexo.base64),c=>c.charCodeAt(0));
    const caminho=URL.createObjectURL(new Blob([dados],{type:tipo}));
    setUrl(caminho);
    janela.showModal();
    return ()=>{janela.close();URL.revokeObjectURL(caminho);};
  },[anexo,tipo]);
  return <dialog ref={dialog} className="ime-modal" aria-label="Prévia do anexo" onCancel={fechar}>
    <div className="ime-barra"><b>{anexo.nome}</b>
      <Botao titulo="Baixar arquivo" acao={()=>baixarAnexo(anexo)}><Download size={17}/></Botao>
      <Botao titulo="Fechar prévia" acao={fechar}><X size={18}/></Botao>
    </div>
    {url&&tipo==='application/pdf'?<>
      <iframe title={'PDF '+anexo.nome} src={url}/>
      <a className="ime-link" href={url} target="_blank" rel="noopener noreferrer">Abrir PDF em nova aba</a>
    </>:url&&<img src={'data:'+tipo+';base64,'+anexo.base64} alt={anexo.nome}/>}
  </dialog>;
}

function Arquivos({anexos,remover,visualizar}){
  if(!anexos.length)return null;
  return <div className="ime-arquivos">
    {anexos.map((a,i)=>{
      const mime=tipoPreview(a);
      return <div key={i} className="ime-arquivo">
        <button type="button" aria-label={(mime?'Visualizar ':'Baixar ')+a.nome} title={a.nome}
          onClick={()=>mime?visualizar(a):baixarAnexo(a)}>
          {mime.startsWith('image/')?<img src={'data:'+mime+';base64,'+a.base64} alt=""/>:<FileText size={18}/>}
          <span><b>{a.nome}</b><small>{tamanho(bytes(a))} · {mime?'Visualizar':'Baixar'}</small></span>
        </button>
        {remover&&<Botao titulo={'Remover '+a.nome} acao={()=>remover(i)}><X size={15}/></Botao>}
      </div>;
    })}
    <small>{anexos.length} de {MAX_ANEXOS} arquivos · {tamanho(soma(anexos))} de 4 MB</small>
  </div>;
}

const comandos=[
  ['bold','Negrito',Bold],['italic','Itálico',Italic],['underline','Sublinhado',Underline],
  ['insertUnorderedList','Lista com marcadores',List],['insertOrderedList','Lista numerada',ListOrdered]
];

export default function EditorEmail({
  rascunho,onChange,onEnviar,onDescartar,onMinimizar,salvamento,enviando,previa,conferencia,
  contatos=[],modelos=[],assinatura,preparandoMarca=false,onConfigurar,onSilk,silkLocal=previa
}){
  const r=rascunho;
  const anexos=r.anexos||[];
  const [copias,setCopias]=useState({cc:!!r.cc,cco:!!r.cco});
  const [painel,setPainel]=useState('');
  const [url,setUrl]=useState(''),[rotulo,setRotulo]=useState('');
  const [erro,setErro]=useState(''),[progresso,setProgresso]=useState(null);
  const [arrastando,setArrastando]=useState(false),[previsualizar,setPrevisualizar]=useState(null);
  const [sugestao,setSugestao]=useState(''),[consultando,setConsultando]=useState(false);
  const [revisao,setRevisao]=useState(null),[semAnexo,setSemAnexo]=useState(false);
  const [ativos,setAtivos]=useState({});
  const corpo=useRef(null),fileImagem=useRef(null),selecao=useRef(null),ultimo=useRef(null);
  const atualizado=useRef(r),montado=useRef(true),trava=useRef(false),ocupado=useRef(false);
  const alvo=useRef(null);
  atualizado.current=r;
  const rodape=useMemo(()=>htmlEditor(assinatura?.html||htmlTexto(assinatura?.texto)),[assinatura?.html,assinatura?.texto]);
  const bloqueado=enviando||progresso!==null||consultando;
  const mostrarAviso=revisao&&pareceFaltarAnexo(r);
  const titulo=r.tipo==='encaminhar'?'Encaminhar mensagem':r.tipo==='resposta'||r.respostaId?'Responder':'Novo e-mail';

  useEffect(()=>{montado.current=true;return ()=>{montado.current=false;};},[]);
  useLayoutEffect(()=>{
    if(!corpo.current)return;
    const valor=r.html||htmlTexto(r.texto);
    if(ultimo.current===valor)return;
    corpo.current.innerHTML=htmlEditor(valor);
    ultimo.current=valor;
    selecao.current=null;
  },[r.html,r.texto]);
  useEffect(()=>{
    if(revisao)alvo.current?.focus();
  },[revisao]);
  function alterar(dados){
    const novo={...atualizado.current,...dados};
    atualizado.current=novo;
    setErro('');
    onChange(novo);
  }
  function guardarSelecao(){
    const sel=window.getSelection();
    if(sel?.rangeCount&&corpo.current?.contains(sel.getRangeAt(0).commonAncestorContainer)){
      selecao.current=sel.getRangeAt(0).cloneRange();
      setAtivos(Object.fromEntries(comandos.map(([cmd])=>[cmd,document.queryCommandState(cmd)])));
    }
  }
  function gravar(){
    if(!corpo.current)return;
    const html=htmlEditor(corpo.current.innerHTML);
    ultimo.current=html;
    const texto=corpo.current.innerText.replace(/\u00a0/g,' ');
    if(atualizado.current.html!==html||atualizado.current.texto!==texto)alterar({texto,html});
    guardarSelecao();
  }
  function comando(cmd,valor=''){
    if(enviando||revisao||!corpo.current)return;
    const sel=window.getSelection();
    corpo.current.focus();
    let range=selecao.current;
    if(!range||!corpo.current.contains(range.commonAncestorContainer)){
      range=document.createRange();
      range.selectNodeContents(corpo.current);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand(cmd,false,valor);
    gravar();
  }
  function abrirPainel(nome){
    setPainel(painel===nome?'':nome);
    setSugestao('');setErro('');setUrl('');
    setRotulo(selecao.current?.toString().trim().slice(0,120)||'');
  }
  function inserirLink(){
    const link=linkValido(url,painel==='drive');
    if(!link){setErro(painel==='drive'?'Cole o link de compartilhamento do Drive ou do Google Docs.':'Use um endereço seguro iniciado por https://');return;}
    const a=document.createElement('a');
    a.href=link;a.textContent=rotulo.trim()||link;
    const anterior=selecao.current;
    const antes=anterior?.startContainer.nodeType===3?anterior.startContainer.textContent.slice(0,anterior.startOffset):'';
    const espaco=(!anterior?r.texto:antes)?.match(/\S$/)?'&nbsp;':'';
    comando('insertHTML',espaco+a.outerHTML+'&nbsp;');
    setPainel('');setErro('');
  }
  async function imagem(file){
    if(!file||bloqueado||ocupado.current)return;
    ocupado.current=true;setProgresso(10);setErro('');
    try{
      const {src,largura}=await reduzirImagem(file);
      if(!montado.current)return;
      if((atualizado.current.html?.length||0)+src.length+rodape.length+150>MAX_HTML)throw Error('Não há espaço no texto. Envie a imagem como anexo.');
      comando('insertHTML','<br><img alt="Imagem" src="'+src+'" width="'+largura+'"><br>');
    }catch(e){setErro(e.name==='InvalidStateError'?'Não foi possível ler essa imagem.':e.message);}
    finally{ocupado.current=false;setProgresso(null);}
  }
  async function anexar(arquivos){
    if(!arquivos.length||bloqueado||revisao||ocupado.current)return;
    ocupado.current=true;setProgresso(0);setErro('');
    try{
      if(arquivos.length+anexos.length>MAX_ANEXOS)throw Error('Use no máximo cinco arquivos.');
      if(arquivos.some(f=>!f.size||!nomeAnexoValido(f.name)))throw Error('Anexe PDF, imagens, arquivos de texto, CSV, DOCX, XLSX ou PPTX válidos.');
      const total=arquivos.reduce((n,f)=>n+f.size,0);
      if(total+soma(anexos)>LIMITE_ANEXOS)throw Error('Os anexos ultrapassam 4 MB. Use o botão Drive para inserir um link.');
      const novos=[];
      let lido=0;
      for(const f of arquivos){
        novos.push(await lerArquivo(f,n=>setProgresso(Math.round((lido+n)*100/total))));
        lido+=f.size;
      }
      if(montado.current)alterar({anexos:[...(atualizado.current.anexos||[]),...novos]});
    }catch(e){setErro(e.message);}
    finally{ocupado.current=false;setProgresso(null);}
  }
  function colar(e){
    e.preventDefault();
    const foto=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));
    if(foto)return imagem(foto);
    if(e.clipboardData.files.length)return anexar([...e.clipboardData.files]);
    comando('insertText',e.clipboardData.getData('text/plain'));
  }
  async function sugerir(acao){
    if(!r.texto?.trim()){setErro('Escreva uma mensagem antes de pedir uma sugestão.');return;}
    setConsultando(true);setErro('');setSugestao('');
    try{
      const s=await onSilk(acao,r.texto);
      if(s)setSugestao(s);
      else setErro('O Silk não retornou uma sugestão.');
    }catch{setErro('O Silk não conseguiu revisar o texto. Seu rascunho foi preservado.');}
    finally{setConsultando(false);}
  }
  function aplicarSugestao(){
    const temFormato=/<(?:img|a |u>|b>|strong|ol|ul|span)/i.test(r.html||'');
    if(temFormato&&!window.confirm('Substituir a mensagem por texto simples? Os links formatados, estilos e imagens no corpo serão removidos. Os anexos permanecem.'))return;
    alterar({texto:sugestao,html:htmlTexto(sugestao)});setPainel('');setSugestao('');
  }
  function revisar(){
    if(bloqueado||preparandoMarca)return;
    try{
      const final=prepararEnvio(atualizado.current,assinatura);
      setPainel('');setRevisao(final);setErro('');setSemAnexo(false);
    }catch(e){setErro(e.message);}
  }
  async function enviar(){
    if(!revisao||trava.current||enviando||(mostrarAviso&&!semAnexo))return;
    trava.current=true;
    try{await onEnviar(revisao);}
    catch{setErro('Confira a pasta Enviados antes de tentar de novo.');}
    finally{trava.current=false;setRevisao(null);}
  }
  const alternar=k=>setCopias(v=>({...v,[k]:!v[k]}));
  const arrastar=e=>{e.preventDefault();if(!bloqueado&&!revisao&&e.dataTransfer.types.includes('Files'))setArrastando(true);};
  return <section className="im-editor-raiz" aria-label="Editor de e-mail"
    onDragOver={arrastar} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setArrastando(false);}}
    onDrop={e=>{e.preventDefault();setArrastando(false);anexar([...e.dataTransfer.files]);}}>
    <header className="ime-barra">
      <span className="ime-ic"><PenLine size={17}/></span><h2>{revisao?'Revisar mensagem':titulo}</h2>
      <small role="status"><Cloud size={15}/>{salvamento||'Rascunho'}</small>
      <Botao titulo="Minimizar rascunho" acao={()=>onMinimizar()} disabled={bloqueado||!!conferencia}><Minus size={18}/></Botao>
    </header>
    {conferencia}
    <div hidden={!!revisao}>
      <div className="ime-linha">
        <Enderecos nome="Para" valor={r.para} contatos={contatos} onChange={para=>alterar({para})}/>
        {['cc','cco'].map(c=><Botao key={c} titulo={c==='cc'?'Cc':'Cco'} marcado={copias[c]} disabled={!!r[c]} acao={()=>alternar(c)}>{c==='cc'?'Cc':'Cco'}</Botao>)}
      </div>
      {['cc','cco'].map(c=>(copias[c]||r[c])&&<div className="ime-linha" key={c}>
        <Enderecos nome={c==='cc'?'Cc':'Cco'} valor={r[c]} contatos={contatos} onChange={valor=>alterar({[c]:valor})}/>
      </div>)}
      <label className="ime-linha ime-assunto"><span>Assunto</span><input value={r.assunto||''} maxLength={200} onChange={e=>alterar({assunto:e.target.value})} placeholder="Sobre o que é a mensagem?"/></label>
      <div className="ime-toolbar" role="group" aria-label="Formatação e escrita">
        <div className="ime-grupo">
          {comandos.map(([cmd,label,Icon])=><Botao key={cmd} titulo={label} marcado={!!ativos[cmd]} onMouseDown={e=>e.preventDefault()} acao={()=>comando(cmd)}><Icon size={16}/></Botao>)}
          <label className="ime-op ime-cor" title="Cor do texto"><span>A</span><input aria-label="Cor do texto" type="color" defaultValue="#4945ca" onChange={e=>comando('foreColor',e.target.value)}/></label>
        </div>
        <div className="ime-grupo">
          <Botao titulo="Inserir link" marcado={painel==='link'} acao={()=>abrirPainel('link')}><Link2 size={16}/></Botao>
          <Botao titulo="Inserir imagem" acao={()=>fileImagem.current.click()} disabled={bloqueado}><ImagePlus size={17}/></Botao>
          <input hidden type="file" accept="image/jpeg,image/webp,image/png" ref={fileImagem} onChange={e=>{imagem(e.target.files[0]);e.target.value='';}}/>
        </div>
        <div className="ime-grupo ime-opcoes">
          <Botao titulo="Modelos" marcado={painel==='modelos'} acao={()=>abrirPainel('modelos')}><FileText size={15}/>Modelos<ChevronDown size={13}/></Botao>
          {onSilk&&<Botao titulo="Silk" classe="ime-silk" marcado={painel==='silk'} acao={()=>abrirPainel('silk')}><Sparkles size={15}/>Silk</Botao>}
        </div>
      </div>
      {painel&&<div className="ime-painel">
        <div className="ime-painel-titulo">
          <b>{{drive:'Inserir link do Google Drive',link:'Inserir link',modelos:'Escolha um modelo',silk:'Revisão com o Silk'}[painel]}</b>
          <Botao titulo="Fechar opções" acao={()=>abrirPainel('')}><X size={16}/></Botao>
        </div>
        {painel==='modelos'&&<div className="ime-wrap">
          {modelos.map((m,i)=><button type="button" className="ime-btn" key={i} onClick={()=>{
            comando('insertText',m.texto);
            if(!r.assunto&&m.assunto)alterar({assunto:m.assunto.slice(0,200)});
            setPainel('');
          }}>{m.nome}</button>)}
          {!modelos.length&&<small>Não há modelos disponíveis.</small>}
        </div>}
        {painel==='silk'&&<>
          <div className="ime-wrap">
            <button type="button" className="ime-btn" disabled={consultando} onClick={()=>sugerir('melhorar')}>Melhorar texto</button>
            <button type="button" className="ime-btn" disabled={consultando} onClick={()=>sugerir('corrigir')}>Corrigir português</button>
            <small role="status">{consultando?'Analisando o texto…':silkLocal
              ?'O Silk usa regras locais. Revise a sugestão antes de aplicar.'
              :'Revise a sugestão antes de aplicar.'}</small>
          </div>
          {sugestao&&<><p className="ime-sugestao">{sugestao}</p><button type="button" className="ime-btn ime-primario" onClick={aplicarSugestao}>Aplicar sugestão</button></>}
        </>}
        {['drive','link'].includes(painel)&&<>
          <div className="ime-wrap ime-url">
            <input type="url" value={url} placeholder="https://" aria-label="Endereço do link" onChange={e=>setUrl(e.target.value)}/>
            <input value={rotulo} placeholder="Texto do link (opcional)" maxLength={120} aria-label="Texto do link" onChange={e=>setRotulo(e.target.value)}/>
            <button type="button" className="ime-btn" onClick={inserirLink}>Inserir</button>
          </div>
          {painel==='drive'&&<small>Confirme no Drive se os destinatários têm acesso ao arquivo. O Painel preserva as permissões atuais.</small>}
        </>}
      </div>}
      <div className="ime-corpo" role="textbox" contentEditable={!enviando} aria-multiline="true" aria-label="Mensagem"
        spellCheck lang="pt-BR" data-placeholder="Escreva sua mensagem ou escolha um modelo…" ref={corpo}
        onClick={e=>{if(e.target.closest('a'))e.preventDefault();guardarSelecao();}}
        onInput={gravar} onPaste={colar} onMouseUp={guardarSelecao} onKeyUp={guardarSelecao} onBlur={guardarSelecao}/>
      <div className="ime-assinatura">
        {preparandoMarca&&<small role="status">Preparando assinatura…</small>}
        {rodape&&<div className="ime-visual" onClick={e=>e.preventDefault()} dangerouslySetInnerHTML={{__html:rodape}}/>}
        {onConfigurar&&<button type="button" className="ime-link" onClick={()=>onConfigurar()}><PenLine size={13}/>{rodape?'Editar assinatura':'Configurar assinatura'}</button>}
      </div>
      <div className="ime-anexar ime-wrap">
        <label className="ime-btn cx-file"><Paperclip size={16}/>Anexar<input type="file" multiple disabled={bloqueado}
          aria-label="Anexar arquivos" accept=".pdf,.txt,.csv,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx"
          onChange={e=>{anexar([...e.target.files]);e.target.value='';}}/></label>
        <Botao titulo="Drive" classe="ime-btn" marcado={painel==='drive'} acao={()=>abrirPainel('drive')}><Triangle size={15}/>Drive</Botao>
        {progresso===null?<small>Arraste até 5 arquivos · 4 MB no total</small>:<progress aria-label="Preparando arquivos" max={100} value={progresso}/>}
      </div>
    </div>
    {revisao&&<div className="ime-revisao" tabIndex={-1} ref={alvo}>
      {['para','cc','cco','assunto'].map((k,i)=>revisao[k]&&<p key={k}><b>{['Para','Cc','Cco','Assunto'][i]}</b>{revisao[k]}</p>)}
      <div className="ime-visual" onClick={e=>e.preventDefault()} dangerouslySetInnerHTML={{__html:revisao.html}}/>
      {mostrarAviso&&<div className="ime-alerta"><TriangleAlert size={17}/><div><strong>A mensagem menciona um anexo, mas não há arquivos.</strong>
        <label><input type="checkbox" checked={semAnexo} onChange={e=>setSemAnexo(e.target.checked)}/>Enviar sem anexo</label></div></div>}
      {previa&&<small>Simulação local. Nenhuma mensagem será enviada a um endereço real.</small>}
    </div>}
    <Arquivos anexos={anexos} visualizar={setPrevisualizar} remover={revisao?null:i=>alterar({anexos:anexos.filter((_,n)=>n!==i)})}/>
    {previsualizar&&<Visualizar anexo={previsualizar} fechar={()=>setPrevisualizar(null)}/>}
    {erro&&<div role="alert" className="ime-alerta"><TriangleAlert size={16}/>{erro}</div>}
    <footer className="ime-wrap">
      {revisao?<><button type="button" className="ime-btn ime-primario" disabled={bloqueado||!!conferencia||(mostrarAviso&&!semAnexo)} onClick={enviar}>
        <Send size={16}/>{enviando?'Enviando…':previa?'Simular envio':'Confirmar envio'}</button>
        <button type="button" className="ime-btn" disabled={enviando} onClick={()=>setRevisao(null)}><ArrowLeft size={16}/>Voltar à edição</button></>:
        <><button type="button" className="ime-btn ime-primario" disabled={bloqueado||!!conferencia||preparandoMarca} onClick={revisar}><Check size={17}/>Revisar envio</button>
        <Botao titulo="Descartar" classe="ime-excluir" acao={()=>onDescartar()} disabled={bloqueado}><Trash2 size={16}/>Descartar</Botao></>}
    </footer>
    {arrastando&&<div className="ime-arrastar"><UploadCloud size={30}/>Solte para anexar</div>}
  </section>;
}
