import {useEffect,useRef,useState} from 'react';
import {copiaDoRascunho} from '../../lib/calc/revisaoRascunho.js';

const assunto=v=>v?.trim()||'(Sem assunto)';
const quando=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('pt-BR'):'Sem data';

export default function ConferirRascunho({falha,consultar,email,retomar}){
  const [lista,mostrar]=useState(null),[copia,vincular]=useState(null);
  const [ocupado,ocupar]=useState(false),[aviso,avisar]=useState('');
  const leitura=useRef(null);
  useEffect(()=>()=>leitura.current?.abort(),[]);
  async function verificar(pagina=1,id){
    if(leitura.current)return;
    const ctl=new AbortController();
    leitura.current=ctl;ocupar(true);avisar('');vincular(null);
    try{
      if(id){
        const {mensagem}=await consultar({action:'ler',pasta:'rascunhos',id},ctl.signal);
        if(ctl.signal.aborted)return;
        if(copiaDoRascunho(falha.dados,mensagem,id,email))vincular({id,data:mensagem.data});
        else avisar('A cópia é diferente. Confira outro rascunho ou salve uma nova cópia.');
      }else{
        mostrar(null);
        const r=await consultar({action:'listar',pasta:'rascunhos',pagina},ctl.signal);
        if(ctl.signal.aborted)return;
        if(!email||r.email!==email||!Array.isArray(r.mensagens))throw Error();
        const itens=r.mensagens.filter(m=>m.pasta==='rascunhos');
        mostrar({pagina,mais:r.mais,anterior:itens.some(m=>m.id===falha.id),
          candidatas:itens.filter(m=>assunto(m.assunto)===assunto(falha.dados.assunto))});
      }
    }catch{
      if(!ctl.signal.aborted)avisar('Não foi possível conferir a cópia. Verifique sua conexão e tente novamente.');
    }finally{
      leitura.current=null;
      if(!ctl.signal.aborted)ocupar(false);
    }
  }
  function repetir(){
    const aviso=lista.anterior?'Atualizar o rascunho anterior com o conteúdo desta tela?':'Salvar o conteúdo desta tela como nova cópia?';
    if(window.confirm(aviso+' Se a primeira gravação chegou ao servidor, pode haver duas cópias.'))retomar(falha,null,lista.anterior);
  }
  return <section className="ime-conferencia" aria-label="Recuperação do rascunho">
    <strong>Salvamento automático pausado</strong>
    <p>O servidor pode ter recebido a última alteração. Seu texto e seus arquivos continuam nesta tela.</p>
    <button className="ime-btn" type="button" disabled={ocupado} onClick={()=>verificar()}>Conferir Rascunhos</button>
    {ocupado&&<p role="status">Consultando sua caixa…</p>}
    {aviso&&<p role="alert">{aviso}</p>}
    {lista&&!ocupado&&!copia&&<>
      <p role="status">{lista.candidatas.length?'Confira as cópias com o mesmo assunto':'Nenhuma cópia com esse assunto nesta página'} · Página {lista.pagina}</p>
      {!!lista.candidatas.length&&<ul>{lista.candidatas.map(m=><li key={m.id}>
        <span>{assunto(m.assunto)} · {quando(m.data)}</span>
        <button className="ime-btn" type="button" onClick={()=>verificar(lista.pagina,m.id)}>Comparar cópia</button>
      </li>)}</ul>}
      {lista.pagina>1&&<button className="ime-btn" type="button" onClick={()=>verificar(lista.pagina-1)}>Página anterior</button>}
      {lista.mais&&<button className="ime-btn" type="button" onClick={()=>verificar(lista.pagina+1)}>Próxima página</button>}
      <button className="ime-btn" type="button" onClick={repetir}>{lista.anterior?'Tentar salvar novamente':'Salvar nova cópia'}</button>
    </>}
    {copia&&<>
      <p role="status">A cópia de {quando(copia.data)} coincide com a última tentativa. As alterações posteriores serão salvas nela.</p>
      <button className="ime-btn ime-primario" type="button" onClick={()=>retomar(falha,copia.id)}>Usar cópia verificada</button>
    </>}
  </section>;
}
