import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,BriefcaseBusiness,CalendarClock,CalendarPlus,ChevronDown,ClipboardCheck,ContactRound,FilePlus2,FileText,History,MessageCircle,X} from 'lucide-react';
import {chamarComercial} from '../../services/comercial.js';
import {salvarCompromisso} from '../../services/compromissos.js';
import {getSessao,podeAbrir} from '../../lib/sessao.js';
import {ymdLocal} from '../../lib/format.js';
import {numeroWhatsApp} from '../../lib/calc/agendaCompromissos.js';
import AcaoComercial from './AcaoComercial.jsx';
import {conferirFicha,contatosCarteira,emailContato,moeda,propostasDoCliente,resumoPDF} from './emailCliente.mjs';
import '../../pages/comercial.css';
import '../../pages/comercial-workspace.css';
import './comercial-relacionamento.css';
import './email-cliente.css';

const previa=import.meta.env.MODE==='review';
const dataBR=data=>data?String(data).slice(0,10).split('-').reverse().join('/'):'Data não informada';
function sessaoAtual(usuario){
  const s=getSessao();
  return s&&s.usuario===usuario&&podeAbrir('orcamentos',s)?s:null;
}
async function carteira(usuario,signal){
  if(!sessaoAtual(usuario))throw Error('Reabra o Comercial com seu acesso.');
  const hoje=ymdLocal(new Date());
  const filtro={de:hoje.slice(0,7)+'-01',ate:hoje,vendedor:'',equipe:'',comparacao:'equivalente'};
  const dados=await chamarComercial('painel',{filtro,...(previa?{origemEmail:true}:{})},signal);
  if(!sessaoAtual(usuario)||signal?.aborted)throw Error('Sessão alterada.');
  return {contatos:contatosCarteira(dados.base?.clientes||[]),dados,filtro};
}

export async function contatosDoEmail(usuario,signal){
  return (await carteira(usuario,signal)).contatos;
}

async function consultar(usuario,contato,filtro,pagina,signal){
  if(!sessaoAtual(usuario))throw Error('Reabra o Comercial com seu acesso.');
  const ficha=await chamarComercial('contextoRelacionamento',{filtro,clienteId:contato.id,pagina,tamanho:20},signal);
  if(!conferirFicha(ficha,contato)||!sessaoAtual(usuario))throw Error('Não foi possível confirmar o vínculo entre a carteira e este e-mail.');
  return ficha;
}

function Agendamento({retorno,contato,cliente,usuario,concluido,cancelar}){
  const id=useRef(null);
  const [ocupado,setOcupado]=useState(false);
  const [erro,setErro]=useState('');
  const bloqueio=useRef(false);
  async function salvar(e){
    e.preventDefault();
    if(bloqueio.current)return;
    const s=sessaoAtual(usuario);
    if(!s||!podeAbrir('compromissos',s))return setErro('Sua conta não tem acesso à agenda.');
    const campos=new FormData(e.currentTarget);
    const titulo=campos.get('titulo').trim();
    if(!titulo)return setErro('Informe o que deve ser feito.');
    bloqueio.current=true;setOcupado(true);setErro('');
    try{
      id.current ||= crypto.randomUUID();
      const mapa=await salvarCompromisso(id.current,{
        titulo,tipo:retorno?'retorno':campos.get('tipo'),cliente:cliente.nome,telefone:cliente.celular||cliente.telefone||'',
        data:campos.get('data'),hora:campos.get('hora'),obs:'',criadoEm:new Date().toISOString(),feito:false,feitoEm:'',
      });
      if(!mapa[id.current])throw Error('Não houve confirmação da agenda. Confira seus compromissos.');
      concluido(retorno?'Retorno agendado.':'Compromisso salvo.');
    }catch(falha){setErro(falha.message);}
    finally{bloqueio.current=false;setOcupado(false);}
  }
  return <form className="ec-form" onSubmit={salvar}>
    <label>Título<input required name="titulo" maxLength={150} defaultValue={((retorno?'Retorno':'Contato')+' · '+contato.empresa).slice(0,150)}/></label>
    {!retorno&&<label>Tipo<select name="tipo"><option value="medicao">Medição</option><option value="visita">Visita</option><option value="instalacao">Instalação</option><option value="entrega">Entrega</option><option value="outro">Outro</option></select></label>}
    <div className="ec-pair">
      <label>Data<input type="date" name="data" required defaultValue={ymdLocal(new Date())}/></label>
      <label>Hora<input type="time" name="hora" required/></label>
    </div>
    {erro&&<span role="alert">{erro}</span>}
    <div className="ec-tools">
      <button type="submit" disabled={ocupado} className="ec-primary">{ocupado?'Salvando…':'Salvar na agenda'}</button>
      <button type="button" disabled={ocupado} onClick={cancelar}>Cancelar</button>
    </div>
  </form>;
}

function OrcamentoPDF({contato,usuario,ficha,filtro,onCompor}){
  const propostas=propostasDoCliente(ficha,contato);
  const [id,setId]=useState('');
  const [erro,setErro]=useState('');
  const [ocupado,setOcupado]=useState(false);
  const ativo=useRef(null);
  useEffect(()=>()=>ativo.current?.abort(),[]);
  const o=propostas.find(item=>String(item.id)===id)||propostas[0];
  if(!o)return <p>Nenhum orçamento aberto com descrição e valor confirmado para este cliente.</p>;
  async function preparar(){
    if(ativo.current)return;
    const ctl=ativo.current=new AbortController();
    try{
      setOcupado(true);setErro('');
      const atual=await consultar(usuario,contato,filtro,1,ctl.signal);
      if(ctl.signal.aborted)return;
      const confirmado=propostasDoCliente(atual,contato).find(p=>String(p.id)===String(o.id));
      if(!confirmado||confirmado.valor!==o.valor||confirmado.trabalho!==o.trabalho||confirmado.numero!==o.numero)
        throw Error('Este orçamento foi alterado. Reabra as ações comerciais antes de anexar.');
      const pdf=resumoPDF(atual,contato,o.id,previa);
      onCompor({para:contato.email,assunto:'Orçamento #'+o.numero+' · Impresilk',
        texto:'Olá, '+contato.nome+'!\n\nSegue em anexo o resumo do orçamento #'+o.numero+' para '+o.trabalho+'.\n\nFico à disposição para esclarecer dúvidas.',
        anexos:[pdf]});
    }catch(falha){if(!ctl.signal.aborted)setErro(falha.message);}
    finally{ativo.current=null;if(!ctl.signal.aborted)setOcupado(false);}
  }
  return <div className="ec-form">
    <label>Orçamento confirmado<select value={o.id} onChange={e=>setId(e.target.value)} disabled={ocupado}>
      {propostas.map(item=><option key={item.id} value={item.id}>#{item.numero} · {moeda(item.valor)}</option>)}
    </select></label>
    <b>{o.trabalho}</b>
    <span>O resumo em PDF será anexado a um novo rascunho para {contato.email}. Confira os dados antes de enviar.</span>
    {erro&&<span role="alert">{erro}</span>}
    <div className="ec-tools"><button type="button" className="ec-primary" onClick={preparar} disabled={ocupado}>{ocupado?'Conferindo…':'Anexar PDF ao rascunho'}</button></div>
  </div>;
}

function Historico({contato,usuario,filtro,ficha}){
  const [pagina,setPagina]=useState(1);
  const [hist,setHist]=useState(ficha);
  const [erro,setErro]=useState('');
  useEffect(()=>{
    if(pagina===1){setHist(ficha);setErro('');return;}
    const ctl=new AbortController();
    setHist(null);setErro('');
    consultar(usuario,contato,filtro,pagina,ctl.signal)
      .then(r=>{if(!ctl.signal.aborted)setHist(r);})
      .catch(falha=>{if(!ctl.signal.aborted)setErro(falha.message);});
    return ()=>ctl.abort();
  },[contato,usuario,filtro,pagina,ficha]);
  const vendas=hist?.vendasCliente||hist?.vendas||[];
  return <>
    {erro?<p role="alert">{erro}</p>:!hist?<p role="status">Consultando compras…</p>:!vendas.length?<p>Nenhuma compra disponível para este cliente.</p>:
    <ul className="ec-hist">{vendas.map(v=><li key={v.id}><b>O.S. {v.numero} · {dataBR(v.dataAprovacao||v.data)}</b><span>{v.trabalho}</span><strong>{moeda(v.valor)}</strong></li>)}</ul>}
    {(pagina>1||hist?.paginacao?.temMais)&&<div className="ec-tools">
      <button type="button" disabled={pagina<=1} onClick={()=>setPagina(p=>p-1)}>Anterior</button>
      <span>Página {pagina}</span>
      <button type="button" disabled={!hist?.paginacao?.temMais} onClick={()=>setPagina(p=>p+1)}>Próxima</button>
    </div>}
  </>;
}

function Acoes({usuario,contexto,contato,onCompor}){
  const [ficha,setFicha]=useState(null),[erro,setErro]=useState('');
  const [tela,setTela]=useState(''),[aviso,setAviso]=useState('');
  const {dados,filtro}=contexto;
  const s=sessaoAtual(usuario);
  const agenda=s&&podeAbrir('compromissos',s);
  useEffect(()=>{
    const ctl=new AbortController();
    consultar(usuario,contato,filtro,1,ctl.signal)
      .then(c=>{if(!ctl.signal.aborted)setFicha(c);})
      .catch(falha=>{if(!ctl.signal.aborted)setErro(falha.message);});
    return ()=>ctl.abort();
  },[usuario,contato,filtro]);
  if(!s||erro)return <p role="alert">{erro||'Acesso indisponível.'}</p>;
  if(!ficha)return <p role="status">Conferindo o cliente na carteira…</p>;
  const cliente=ficha.cliente;
  const numero=numeroWhatsApp(cliente.celular||cliente.telefone);
  const linkWhats=!previa&&/^55\d{10,11}$/.test(numero)?'https://wa.me/'+numero:'https://web.whatsapp.com/';
  const fechar=()=>setTela('');
  const concluir=texto=>{setAviso(texto);fechar();};
  const items=[
    ['cliente','Ver cliente',ContactRound],['historico','Histórico de compras',History],
    ['orcamento','Criar orçamento',FilePlus2],['pdf','Enviar orçamento em PDF',FileText],
    ['crm','Registrar atendimento no CRM',ClipboardCheck],
    ...(agenda?[['retorno','Agendar retorno',CalendarClock],['compromisso','Criar compromisso',CalendarPlus]]:[]),
  ];
  return <>
    <p className="ec-titulo"><strong>{cliente.nome}</strong> · {contato.email}</p>
    {!tela&&<div className="ec-menu">
      {items.map(([id,nome,Icone])=><button key={id} type="button" onClick={()=>{setTela(id);setAviso('');}}><Icone size={16} aria-hidden="true"/>{nome}</button>)}
      <a href={linkWhats} target="_blank" rel="noopener noreferrer" title={linkWhats.endsWith('.com/')?'Abrir WhatsApp Web':'Abrir a conversa com o contato'}><MessageCircle size={16} aria-hidden="true"/>Abrir WhatsApp<ArrowUpRight size={13} aria-hidden="true"/></a>
    </div>}
    {aviso&&<span role="status">{aviso}{previa?' Registro de demonstração.':''}</span>}
    {tela==='crm'?<div className="comercial com-modern">
      <AcaoComercial inicial={{clienteId:cliente.id,cliente:cliente.nome,registroRapido:true,canal:'email',tipoAcao:'acompanhamento'}} dados={dados} filtro={filtro} fechar={fechar} salvo={()=>concluir('Atendimento registrado.')}/>
    </div>:tela&&<div className="ec-tela">
      <div className="ec-subtitulo"><b>{items.find(item=>item[0]===tela)?.[1]}</b>
        <button type="button" aria-label="Voltar às ações comerciais" onClick={fechar}><X size={16}/></button>
      </div>
      {tela==='cliente'&&<dl className="ec-perfil">
        <div><dt>Contato</dt><dd>{contato.nome}</dd></div>
        <div><dt>Telefone</dt><dd>{cliente.celular||cliente.telefone||'Não informado'}</dd></div>
        <div><dt>Carteira</dt><dd>{cliente.responsavel||'Não informada'}</dd></div>
        <div><dt>Orçamentos</dt><dd>{ficha.orcamentos?.length||0}</dd></div>
      </dl>}
      {tela==='historico'&&<Historico {...{usuario,ficha,contato,filtro}}/>}
      {tela==='pdf'&&<OrcamentoPDF {...{usuario,ficha,contato,filtro,onCompor}}/>}
      {(tela==='retorno'||tela==='compromisso')&&agenda&&<Agendamento retorno={tela==='retorno'} contato={contato} cliente={cliente} usuario={usuario} concluido={concluir} cancelar={fechar}/>}
      {tela==='orcamento'&&<><p>Selecione Orçamentos e depois Novo no Mubisys. Após a sincronização, o orçamento ficará disponível aqui para envio.</p>
        <div className="ec-tools"><a href="https://mubisys.com/" target="_blank" rel="noopener noreferrer">Abrir Mubisys <ArrowUpRight size={14}/></a></div></>}
    </div>}
  </>;
}

function Vinculo({usuario,email,onCompor}){
  const [dados,setDados]=useState(null),[erro,setErro]=useState('');
  const [id,setId]=useState('');
  useEffect(()=>{
    if(!email)return;
    const ctl=new AbortController();
    carteira(usuario,ctl.signal)
      .then(r=>{if(!ctl.signal.aborted)setDados(r);})
      .catch(falha=>{if(!ctl.signal.aborted)setErro(falha.message);});
    return ()=>ctl.abort();
  },[usuario,email]);
  if(!email)return <p>É preciso um contato com endereço único para consultar o CRM.</p>;
  if(erro)return <p role="alert">{erro}</p>;
  if(!dados)return <p role="status">Consultando a carteira…</p>;
  const opcoes=dados.contatos.filter(c=>c.email===email);
  if(!opcoes.length)return <p>Este e-mail ainda não está associado a um cliente da sua carteira.</p>;
  const contato=opcoes.length===1?opcoes[0]:opcoes.find(c=>c.id===id);
  return <>
    {opcoes.length>1&&<div className="ec-form"><label>Este e-mail aparece em mais de um cadastro. Escolha o cliente.
      <select value={id} onChange={e=>setId(e.target.value)}><option value="">Escolha um cadastro</option>
        {opcoes.map(c=><option value={c.id} key={c.id}>{c.empresa}</option>)}</select>
    </label></div>}
    {contato&&<Acoes key={contato.id} usuario={usuario} contexto={dados} contato={contato} onCompor={onCompor}/>}
  </>;
}

function Painel({usuario,email,onCompor}){
  const [aberto,setAberto]=useState(false);
  return <section className="email-cliente sem-impressao" aria-label="Cliente da mensagem">
    <button type="button" className="ec-toggle" aria-expanded={aberto} onClick={()=>setAberto(a=>!a)}>
      <BriefcaseBusiness size={16} aria-hidden="true"/>Ações comerciais<ChevronDown size={15} aria-hidden="true"/>
    </button>
    {aberto&&<div className="ec-corpo"><Vinculo {...{usuario,email,onCompor}}/></div>}
  </section>;
}

export default function EmailCliente({mensagem,usuario,onCompor}){
  const email=emailContato(mensagem);
  return <Painel key={JSON.stringify([usuario,mensagem.pasta,mensagem.id,email])} usuario={usuario} email={email} onCompor={onCompor}/>;
}
