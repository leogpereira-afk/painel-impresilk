import {useEffect,useRef,useState} from 'react';
import {MessageSquarePlus,MessagesSquare,X} from 'lucide-react';
import {data,momento,real,referencia} from './visaoCobrancas.js';

export function MotivoTitulo({linha,obs}){
  if(!obs.notas)return <small>{obs.erro?'Indisponível':'Carregando…'}</small>;
  const lista=obs.notas.get(linha.id);
  if(!lista)return <small>Título a conferir</small>;
  const ultima=lista[0];
  return <button type="button" className="rc-motivo" aria-haspopup="dialog"
    aria-label={(ultima?'Histórico de observações ('+lista.length+')':'Anotar motivo do atraso')+' · Título '+linha.id}
    onClick={()=>obs.anotar(linha)}>
    {ultima?<span>
      <b><MessagesSquare size={14} aria-hidden="true"/> Histórico ({lista.length})</b>
      <span>{ultima.texto}</span>
      <small>{ultima.autor} · {momento(ultima.em)}</small>
    </span>:<><MessageSquarePlus size={15} aria-hidden="true"/>Anotar</>}
  </button>;
}

export function ObservacoesTitulo({obs}){
  const dialogo=useRef(null);
  const envio=useRef(null);
  const [texto,escrever]=useState('');
  const [erro,falhou]=useState('');
  const [salvando,aguardar]=useState(false);
  const l=obs.linha;
  const notas=obs.valida?obs.notas.get(l.id):[];
  useEffect(()=>{
    const d=dialogo.current;
    d.showModal();
    return ()=>d.close();
  },[]);
  async function enviar(e){
    e.preventDefault();
    const motivo=texto.trim();
    if(!obs.valida||!motivo||salvando)return;
    aguardar(true);
    falhou('');
    try{
      // Uma nova tentativa após perda de conexão reutiliza a mesma chave.
      if(envio.current?.motivo!==motivo)envio.current={motivo,id:crypto.randomUUID()};
      await obs.salvar(envio.current.id,motivo);
    }catch(e){
      falhou(e.mensagem||'Não foi possível confirmar a gravação. Tente salvar o mesmo texto novamente.');
    }finally{aguardar(false);}
  }
  return <dialog className="rc-dialogo" ref={dialogo} aria-labelledby="rc-obs-titulo"
    onCancel={e=>{e.preventDefault();if(!salvando)obs.fechar();}}>
    <div className="rc-cabecalho">
      <h2 id="rc-obs-titulo">Motivo do atraso</h2>
      <button type="button" aria-label="Fechar" onClick={obs.fechar} disabled={salvando}><X size={17}/></button>
    </div>
    <div className="rc-identificacao">
      <b>{l.cliente}</b>
      <span>{['Título '+l.id,l.empresa,referencia(l)].filter(c=>c&&c!=='—').join(' · ')}</span>
      <span>Vencimento em {data(l.data)} · Saldo de <b>{real(l.centavos)}</b></span>
    </div>
    <form onSubmit={enviar}>
      <label>Observação da cobrança
        <textarea required rows={3} maxLength={800} value={texto} disabled={salvando}
          placeholder="Ex. Cliente aguarda a segunda via da nota. Retomar na sexta."
          onChange={e=>{escrever(e.target.value);falhou('');}}/>
      </label>
      <div className="rc-rodape"><small>Seu nome e o horário de Brasília ficam registrados. Uso interno, fora do PDF.</small><small>{texto.length}/800</small></div>
      {!obs.valida&&<p role="status">{obs.notas?'Título indisponível ou alterado. Atualize a carteira.':obs.erro?'Histórico indisponível.':'Atualizando o histórico…'}</p>}
      {erro&&<p role="alert" className="rc-aviso">{erro}</p>}
      <div className="rc-acoes">
        <button type="button" disabled={salvando} onClick={obs.fechar}>Cancelar</button>
        <button type="submit" disabled={!obs.valida||!texto.trim()||salvando}>{salvando?'Salvando…':'Salvar observação'}</button>
      </div>
    </form>
    {!!notas.length&&<section aria-label="Histórico de observações">
      <h3>Histórico ({notas.length})</h3>
      {notas.map(n=><article key={n.id}>
        <b>{n.autor}</b> <small>· <time dateTime={n.em}>{momento(n.em)} BRT</time></small>
        <p>{n.texto}</p>
      </article>)}
    </section>}
  </dialog>;
}
