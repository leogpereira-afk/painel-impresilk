import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Archive,ArrowLeft,ArrowRight,Bell,ChevronDown,Clock3,FilePenLine,Folder,FolderPlus,Inbox,Mail,MailOpen,Maximize2,Megaphone,Minimize2,PanelLeft,Paperclip,PenLine,Plus,RefreshCw,Search,Send,Settings,ShieldAlert,SlidersHorizontal,Star,Trash2,UserRound,FileText,X} from 'lucide-react';
import {useEmailComercial} from '../../hooks/useEmailComercial.js';
import {solicitarEmail} from '../../services/emailComercial.js';
import {leituraComPrazo} from '../../services/leituraComPrazo.js';
import {PASTAS,VISOES,agrupar,chaveEmail,nomeDe,pessoa,indicadores,indexarContatos,completarModelos,corpoPedido,destinoAutomatico,emailDe,silkLocal} from '../../lib/calc/organizarEmail.js';
import EditorEmail from './EditorEmail.jsx';
import PreferenciasEmail,{assinaturaInicial,assinaturaPara,carregarMarca} from './PreferenciasEmail.jsx';
import LeitorEmail,{Avatar,horario} from './LeitorEmail.jsx';
import SeletorCaixa from './SeletorCaixa.jsx';
import ConferirRascunho from './ConferirRascunho.jsx';
import './caixa-email.css';

const previa=import.meta.env.MODE==='review';
const icones={entrada:Inbox,favoritos:Star,aguardando:Clock3,rascunhos:FilePenLine,enviados:Send,anexos:Paperclip,promocoes:Megaphone,notificacoes:Bell,spam:ShieldAlert,arquivados:Archive,lixeira:Trash2};
const indicadoresGerais=[['naolidos',Mail,'Não lidos'],['aguardando',Clock3,'Aguardando retorno']];
const indicadoresComerciais=[...indicadoresGerais,['orcamentos',FileText,'Orçamentos pendentes'],['clientes',UserRound,'Clientes sem resposta']];
const modelosGerais=[
  {nome:'Confirmar recebimento',assunto:'Recebimento confirmado',texto:'Olá!\n\nRecebi sua mensagem. Vou conferir as informações e retorno em seguida.'},
  {nome:'Pedir informações',assunto:'Informações complementares',texto:'Olá!\n\nPara dar andamento à solicitação, preciso confirmar os seguintes pontos:'},
  {nome:'Enviar documentos',assunto:'Envio de documentos',texto:'Olá!\n\nSeguem em anexo os documentos solicitados. Por favor, confirme o recebimento.'}
];
const erroDaCaixa=e=>e.codigo==='sem_vinculo'
  ?'Seu e-mail ainda não está vinculado ao Painel. Peça à administração para vincular sua conta da Impresilk e tente novamente.'
  :e.message;
const filtrosIniciais={busca:'',de:'',ate:'',comAnexo:false,naoLidas:false};
const ordem=['entrada','favoritos','aguardando','rascunhos','enviados','anexos','promocoes','notificacoes','spam','arquivados','lixeira'];
const semContatos=[];
const semMarcacoes={pendentes:[],origens:{},regras:[]};
const absoluta=m=>({pasta:m.pasta,id:m.id});
function buscarPasta(rota,pagina,filtros,pendentes){
  if(rota==='aguardando')return pendentes.length?{action:'pendencias',chaves:pendentes,pagina}:null;
  if(rota==='busca')return {action:'buscar',pagina,...filtros};
  if(rota==='favoritos')return {action:'buscar',pagina,estrela:true};
  if(rota==='anexos')return {action:'buscar',pagina,comAnexo:true};
  if(rota==='naolidos')return {action:'buscar',pagina,pasta:'entrada',naoLidas:true};
  if(['orcamentos','clientes'].includes(rota))return null;
  return {action:'listar',pasta:rota,pagina};
}
function mensagemSalva(r){
  if(r.parcial)return 'Envio parcial. Não reenvie ao grupo. Confira os destinatários recusados: '+(r.recusados||[]).join(', ');
  if(!r.copiaSalva)return 'Mensagem enviada. A cópia em Enviados falhou. Evite reenviar.';
  if(r.rascunhoPreservado)return 'Enviada. O rascunho anterior foi preservado.';
  return previa?'Simulação concluída. A mensagem está em Enviados.':'Mensagem enviada.';
}

export default function CaixaEmail(props){
  return <SessaoDeEmail key={props.usuario} {...props}/>;
}

function SessaoDeEmail({usuario,nomeUsuario,comercial=false}){
  const [caixas,setCaixas]=useState([]);
  const [selecionada,escolher]=useState(null);
  const [max,setMax]=useState(false);
  const [retorno,setRetorno]=useState(false);
  useEffect(()=>{
    const ctl=new AbortController();
    // Não abrir uma segunda consulta no ciclo de montagem do StrictMode.
    queueMicrotask(async()=>{
      if(ctl.signal.aborted)return;
      try{
        const {caixas}=await leituraComPrazo(s=>solicitarEmail(usuario,{action:'caixas'},s),{signal:ctl.signal});
        if(ctl.signal.aborted||!Array.isArray(caixas))return;
        const validas=caixas.filter(c=>c?.id&&c.email&&typeof c.propria==='boolean');
        if(validas.some(c=>c.propria)&&validas.some(c=>!c.propria))setCaixas(validas);
      }catch{ /* Mantém a própria caixa se o diretório estiver indisponível. */ }
    });
    return ()=>ctl.abort();
  },[usuario]);

  // A troca desmonta a leitura e a lista. O rascunho pessoal fica no provedor da sessão.
  return <CaixaAberta key={selecionada?.id||'propria'} usuario={usuario} nomeUsuario={nomeUsuario}
    comercial={comercial&&!selecionada} caixas={caixas} caixa={selecionada} max={max} setMax={setMax}
    retorno={retorno} escolher={proxima=>{setRetorno(true);escolher(proxima);}}/>;
}

function CaixaAberta({usuario,nomeUsuario,comercial,caixas,caixa,max,setMax,retorno,escolher}){
  const somenteLeitura=!!caixa;
  const [avisoLocal,setAvisoLocal]=useState('');
  const kpis=comercial?indicadoresComerciais:indicadoresGerais;
  const {rascunho:rascunhoProprio,abrirRascunho,salvarRascunho,fecharRascunho,alterarRascunho,descartar,salvamento,pendenciaRascunho,retomarRascunho,enviando,setEnviando,avisoEmail:avisoProprio,setAvisoEmail,setRetomarNoTopo}=useEmailComercial();
  const rascunho=somenteLeitura?null:rascunhoProprio;
  const avisoEmail=somenteLeitura?avisoLocal:avisoProprio;
  const aviso=somenteLeitura?setAvisoLocal:setAvisoEmail;
  const [rota,setRota]=useState('entrada'),[pagina,setPagina]=useState(1),[revisao,atualizar]=useState(0);
  const [consulta,repetir]=useState(0);
  const [config,setConfig]=useState(null),[compacto,setCompacto]=useState(false),[menu,setMenu]=useState(false);
  const [dados,setDados]=useState(null),[erro,setErro]=useState(''),[carregando,carregar]=useState(true);
  const [mensagens,setLista]=useState([]),[mais,setMais]=useState(false),[parcial,setParcial]=useState(false);
  const [carteira,setCarteira]=useState(null),[tentativa,setTentativa]=useState(0);
  const [logo,setLogo]=useState(null),[pref,setPref]=useState(null),[erroPref,setErroPref]=useState('');
  const [tentativaPref,repetirPref]=useState(0);
  const contatos=useMemo(()=>indexarContatos(carteira?.contatos||semContatos),[carteira]);
  const sugestoes=useMemo(()=>Array.from(contatos.values()),[contatos]);
  const [triagemPendente,setTriagemPendente]=useState(false),[movendo,setMovendo]=useState([]);
  const ultimaRevisao=useRef(null),triagem=useRef(null);
  const [filtros,filtrar]=useState(filtrosIniciais),[aplicados,aplicar]=useState(filtrosIniciais),[painelFiltro,setPainelFiltro]=useState(false);
  const [novaPasta,setNovaPasta]=useState(null),[selecionada,setSelecao]=useState(null),[leitura,setLeitura]=useState(null),[falha,setFalha]=useState('');
  const [editor,setEditor]=useState(!retorno&&!!rascunho),[ocupado,setOcupado]=useState(false);
  const [base,setBase]=useState([]);
  const trava=useRef(false),prevConfig=useRef(null),refLista=useRef(null),seq=useRef(0);
  const leituraEmCurso=useRef(null),titulo=useRef(null);
  useEffect(()=>{
    if(retorno)titulo.current?.focus({preventScroll:true});
  },[retorno]);
  useEffect(()=>()=>{leituraEmCurso.current?.abort();triagem.current?.abort();},[]);
  const consultar=useCallback(async(b,signal)=>{
    // Preferências usam a mesma ação para consulta e gravação. Não impor
    // o limite a gravações nem reenviar uma operação de resultado incerto.
    const leitura=['pastas','listar','buscar','pendencias','ler'].includes(b.action)||
      (b.action==='preferencias'&&!Object.hasOwn(b,'valor'));
    const executar=s=>solicitarEmail(usuario,b,s,caixa?.id);
    const r=await (leitura?leituraComPrazo(executar,{signal}):executar(signal));
    if(caixa&&['pastas','listar','buscar'].includes(b.action)&&r.email!==caixa.email)
      throw Error('A caixa mudou. Reabra o e-mail para atualizar seus acessos.');
    return r;
  },[usuario,caixa]);
  const prefs=pref?.valor||semMarcacoes;
  const email=caixa?.email||dados?.email||'';
  const padrao=assinaturaInicial(email,nomeUsuario,comercial);
  const modelos=prefs.modelos??(comercial?undefined:modelosGerais);
  const pastas={...PASTAS,...Object.fromEntries((dados?.pastas||[]).map(p=>[p.id,PASTAS[p.id]||p.nome]))};
  const metrics=useMemo(()=>comercial?indicadores(base,prefs,contatos):null,[comercial,base,prefs,contatos]);
  const soNaoLidas=rota==='naolidos'||(rota==='busca'&&aplicados.naoLidas);
  const lista=soNaoLidas?mensagens.filter(m=>!m.lida):
    comercial&&['orcamentos','clientes'].includes(rota)?metrics[rota]:mensagens;
  const refresh=()=>atualizar(x=>x+1);
  const nomes={...VISOES,...pastas};
  const mudanca=useCallback(async (campos)=>{
    const antes=prevConfig.current;
    if(!antes)throw Error('Preferências indisponíveis. Tente atualizar a caixa.');
    const valor={...antes.valor,...campos};
    const r=await consultar({action:'preferencias',valor,versao:antes.versao});
    if(r.conflito)throw Error('As preferências foram alteradas em outra aba. Reabra o e-mail antes de editar.');
    const nova={...antes,valor,versao:r.versao};prevConfig.current=nova;setPref(nova);
  },[consultar]);
  useEffect(()=>{
    if(somenteLeitura)return;
    const ctl=new AbortController();
    queueMicrotask(async()=>{
      if(ctl.signal.aborted)return;
      try{
        const p=await consultar({action:'preferencias'},ctl.signal);
        if(ctl.signal.aborted)return;
        if(!p?.valor||typeof p.valor!=='object'||Array.isArray(p.valor))throw Error('Não foi possível conferir as preferências.');
        prevConfig.current=p;setPref(p);
      }catch(e){if(!ctl.signal.aborted)setErroPref(erroDaCaixa(e));}
    });
    return ()=>ctl.abort();
  },[consultar,somenteLeitura,tentativaPref]);
  useEffect(()=>{
    // O acesso individual e a consulta da Direção não importam o CRM.
    if(!comercial||somenteLeitura)return;
    const ctl=new AbortController();
    import('./contatosEmail.js').then(async modulo=>{
      if(ctl.signal.aborted)return;
      const c=await modulo.contatosDoEmail(usuario,ctl.signal);
      if(!ctl.signal.aborted)setCarteira(c);
    }).catch(()=>{if(!ctl.signal.aborted)setCarteira({erro:true});});
    return ()=>ctl.abort();
  },[comercial,somenteLeitura,usuario,tentativa]);
  const pronto=somenteLeitura||!!pref;
  const prepararMarca=!somenteLeitura&&!!(config||editor&&rascunho)&&logo===null;
  useEffect(()=>{
    if(!prepararMarca)return;
    let ativo=true;
    carregarMarca().then(v=>{if(ativo)setLogo(v);}).catch(()=>{
      if(ativo){setLogo('');aviso('A logomarca não carregou. Confira a assinatura antes de enviar.');}
    });
    return ()=>{ativo=false;};
  },[prepararMarca,aviso]);
  useEffect(()=>{
    const ctl=new AbortController(),signal=ctl.signal;
    const api=b=>consultar(b,signal);
    async function carregarCaixa(){
      if(signal.aborted)return;
      carregar(true);setErro('');setTriagemPendente(false);
      const pedido=buscarPasta(rota,pagina,aplicados,prevConfig.current?.valor?.pendentes||[]);
      // Só renovamos as contagens e a base dos indicadores ao atualizar a caixa.
      // Ao mudar de pasta ou página consultamos apenas a seleção solicitada.
      const renovar=ultimaRevisao.current!==revisao;
      const entrada=rota==='entrada'&&pagina===1;
      const [pastas,resultado,resumo]=await Promise.all([
        renovar?api({action:'pastas'}):null,
        pedido?api(pedido):null,
        renovar&&!entrada&&comercial?api({action:'listar',pasta:'entrada',pagina:1}):null,
      ]);
      if(signal.aborted)return;
      if(renovar){
        ultimaRevisao.current=revisao;setDados(pastas);
      }
      if(comercial&&(entrada||resumo))setBase((entrada?resultado:resumo).mensagens);
      setLista(resultado?.mensagens||[]);
      setMais(!!resultado?.mais);setParcial(!!resultado?.parcial);
      setTriagemPendente(!somenteLeitura&&rota==='entrada');
    }
    queueMicrotask(()=>carregarCaixa().catch(e=>{
      if(!signal.aborted){setErro(erroDaCaixa(e));setLista([]);setLeitura(null);setSelecao(null);}
    }).finally(()=>{if(!signal.aborted)carregar(false);}));
    return ()=>ctl.abort();
  },[consultar,rota,pagina,revisao,consulta,aplicados,comercial,somenteLeitura]);
  useEffect(()=>{
    // Nunca interpretar uma carteira pendente ou indisponível como uma lista vazia.
    if(somenteLeitura||!pref||comercial&&!carteira?.contatos||!triagemPendente||rota!=='entrada'||
       carregando||selecionada||config||editor||ocupado||movendo.length)return;
    const valor=pref.valor;
    const fila=mensagens.flatMap(m=>{
      if(valor.pendentes?.includes(chaveEmail(m)))return [];
      const destino=destinoAutomatico(m,valor,contatos);
      return destino&&(['promocoes','notificacoes','spam','arquivados'].includes(destino)||destino.startsWith('p-'))?[{m,destino}]:[];
    });
    setTriagemPendente(false);
    if(!fila.length)return;
    const ctl=triagem.current=new AbortController();
    setMovendo(fila.map(({m})=>chaveEmail(m)));
    async function filtrarEntrada(){
      for(const {m,destino} of fila){
        if(ctl.signal.aborted||prevConfig.current!==pref)break;
        try{
          const r=await consultar({action:'mover',...absoluta(m),destino},ctl.signal);
          if(!r.movido)throw Error('Movimento não confirmado.');
          if(ctl.signal.aborted)return;
          const retirar=lista=>lista.filter(o=>chaveEmail(o)!==chaveEmail(m));
          setLista(retirar);setBase(retirar);
          setDados(d=>({...d,pastas:d.pastas.map(p=>{
            const ajuste=p.id===destino?1:p.id===m.pasta?-1:0;
            return !ajuste?p:{...p,total:Math.max(0,(p.total||0)+ajuste),naoLidas:Math.max(0,(p.naoLidas||0)+(m.lida?0:ajuste))};
          })}));
        }catch{if(!ctl.signal.aborted)aviso('Algumas mensagens não puderam ser filtradas. Confira a pasta Entrada.');}
      }
      if(!ctl.signal.aborted)setMovendo([]);
    }
    filtrarEntrada();
  },[somenteLeitura,pref,comercial,carteira,triagemPendente,rota,carregando,selecionada,config,editor,ocupado,movendo,mensagens,contatos,consultar,aviso]);
  useEffect(()=>{
    if(editor||config||selecionada||ocupado||movendo.length||carregando||erroPref||erro)return;
    const timer=setInterval(()=>{if(!document.hidden)atualizar(n=>n+1);},120000);
    return ()=>clearInterval(timer);
  },[editor,config,selecionada,ocupado,movendo,carregando,erroPref,erro]);
  function tentarNovamente(){
    if(erroPref){setErroPref('');repetirPref(x=>x+1);}
    if(erro)refresh();
  }
  useEffect(()=>{
    if(!max)return;
    const sair=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))setMax(false);};
    window.addEventListener('keydown',sair);return ()=>window.removeEventListener('keydown',sair);
  },[max,setMax]);
  const sairLeitura=useCallback(()=>{
    leituraEmCurso.current?.abort();seq.current++;setSelecao(null);setFalha('');setLeitura(null);
  },[]);
  const retomar=useCallback(()=>{
    sairLeitura();setMenu(false);setPainelFiltro(false);setEditor(true);
  },[sairLeitura]);
  const podeRetomar=!!rascunho&&!editor&&!config&&!enviando&&!ocupado&&pronto&&!!dados&&!erro;
  useEffect(()=>{
    // Só a caixa própria pode oferecer o rascunho pessoal no cabeçalho.
    if(!setRetomarNoTopo||!podeRetomar)return;
    setRetomarNoTopo(()=>retomar);
    return ()=>setRetomarNoTopo(null);
  },[setRetomarNoTopo,podeRetomar,retomar]);
  function mudar(destino,n=1){
    // Não exibir nem permitir ações na pasta anterior enquanto a próxima carrega.
    setLista([]);setMais(false);setParcial(false);carregar(true);
    sairLeitura();setRota(destino);setPagina(n);setEditor(false);setConfig(null);setMenu(false);setPainelFiltro(false);
    if(destino!=='busca')filtrar(filtrosIniciais);
    if(rota===destino&&pagina===n)repetir(x=>x+1);
  }
  async function tarefa(fn){
    if(trava.current)return;
    trava.current=true;setOcupado(true);aviso('');
    try{await fn();}catch(e){aviso(e.message);}finally{trava.current=false;setOcupado(false);}
  }
  function compor(campos={}){
    return tarefa(async()=>{
      if(enviando)return;
      if(rascunho)await salvarRascunho();
      abrirRascunho(campos);setEditor(true);setMenu(false);sairLeitura();
    });
  }
  async function selecionar(item){
    if(ocupado||editor)return;
    // O grupo fica em negrito se qualquer mensagem estiver por ler. O
    // contador deve seguir somente a mensagem realmente aberta.
    const m=item.grupo?.[0]||item;
    leituraEmCurso.current?.abort();
    const ctl=new AbortController();leituraEmCurso.current=ctl;
    const numero=++seq.current;
    if(avisoEmail?.startsWith('Simulação concluída.')||avisoEmail==='Mensagem enviada.')aviso('');
    setSelecao(m);setFalha('');setLeitura(null);
    try{
      const {mensagem:lida}=await consultar({action:'ler',...absoluta(m)},ctl.signal);
      if(ctl.signal.aborted||seq.current!==numero)return;
      if(lida.id!==m.id)throw Error('Mensagem indisponível.');
      if(!somenteLeitura&&m.pasta==='rascunhos'){
        const tipo=lida.respostaId?'resposta':/^(enc|fw|fwd)\s*:/i.test(lida.assunto)?'encaminhar':'novo';
        await compor({...lida,tipo});return;
      }
      setLeitura({...lida,pasta:m.pasta});
      if(!somenteLeitura)atualizarItem(m,{lida:lida.lida});
      if(window.innerWidth<1000)refLista.current?.scrollIntoView({block:'start'});
    }catch(e){if(!ctl.signal.aborted&&seq.current===numero)setFalha(e.message);}
  }
  function atualizarItem(m,campos){
    const trocar=ant=>ant.map(o=>chaveEmail(o)===chaveEmail(m)?{...o,...campos}:o);
    setLista(trocar);setBase(trocar);
    if(campos.lida!==undefined&&!!m.lida!==campos.lida)setDados(d=>({...d,pastas:d.pastas.map(p=>p.id===m.pasta?{...p,naoLidas:Math.max(0,(p.naoLidas||0)+(campos.lida?-1:1))}:p)}));
  }
  function marcar(m,campos){
    return tarefa(async()=>{
      await consultar({action:'marcar',...absoluta(m),...campos});
      atualizarItem(m,campos);
      if(leitura&&chaveEmail(m)===chaveEmail(leitura))setLeitura({...leitura,...campos});
      if(rota==='favoritos'&&campos.estrela===false||rota==='naolidos'&&campos.lida){sairLeitura();repetir(x=>x+1);}
    });
  }
  async function transferir(m,destino,regra=false){
    const k=chaveEmail(m);
    const regras=regra?[{tipo:'email',valor:emailDe(m.de),destino},...(prefs.regras||[]).filter(r=>r.tipo!=='email'||r.valor!==emailDe(m.de))]:null;
    const r=destino===m.pasta?{id:m.id}:await consultar({action:'mover',...absoluta(m),destino});
    const origens={...prefs.origens};
    const mantidas=(prefs.mantidas||[]).filter(x=>x!==k);
    if(destino!==m.pasta){
      delete origens[k];
      if(r.id&&['spam','arquivados','lixeira'].includes(destino))origens[destino+'/'+r.id]=m.pasta;
      if(r.id&&destino==='entrada'&&!regra)mantidas.unshift('entrada/'+r.id);
    }
    const pendentes=(prefs.pendentes||[]).filter(x=>x!==k);
    if((prefs.pendentes||[]).includes(k)&&r.id&&!['spam','lixeira'].includes(destino))pendentes.push(destino+'/'+r.id);
    sairLeitura();
    try{
      await mudanca({origens,pendentes,mantidas:mantidas.slice(0,200),...(regras?{regras}:{})});
      aviso((regras?'Regra salva. ':'')+'Mensagem em '+pastas[destino]+'.');
    }finally{refresh();}
  }
  function restaurar(m){
    const original=prefs.origens?.[chaveEmail(m)];
    const destino=m.pasta!=='spam'&&original&&pastas[original]&&!['lixeira','enviados','rascunhos','spam'].includes(original)?original:'entrada';
    return tarefa(()=>transferir(m,destino,m.pasta==='spam'&&!!emailDe(m.de)&&emailDe(m.de)!==email));
  }
  function pendencia(m){
    return tarefa(async()=>{
      const k=chaveEmail(m),antes=prefs.pendentes||[];
      await mudanca({pendentes:antes.includes(k)?antes.filter(i=>i!==k):[k,...antes]});
      if(rota==='aguardando')repetir(x=>x+1);
    });
  }
  async function enviar(final){
    if(enviando||trava.current)return;
    setEnviando(true);trava.current=true;aviso('');
    try{
      let id;
      try{id=await salvarRascunho();}
      catch{aviso('A mensagem não foi enviada. Salve o rascunho antes de enviar.');return;}
      const r=await consultar({action:'enviar',...corpoPedido(final),...(id?{rascunhoId:id}:{})});
      if(!r.enviado)throw Error('Envio não confirmado. Confira a pasta Enviados.');
      fecharRascunho();mudar('enviados');refresh();aviso(mensagemSalva(r));
    }finally{trava.current=false;setEnviando(false);}
  }
  async function perguntar(tipo,txt){
    if(!txt?.trim())return 'Mensagem sem conteúdo para analisar.';
    if(!pref.silk)return silkLocal(tipo,txt);
    if(!window.confirm('Compartilhar somente o texto desta mensagem com o serviço do Silk configurado pela empresa?'))return '';
    const r=await consultar({action:'silk',tipo,texto:txt.slice(0,12000)});
    return r.sugestao||silkLocal(tipo,txt);
  }
  function pesquisar(e){
    e?.preventDefault();
    if(filtros.de&&filtros.ate&&filtros.de>filtros.ate){aviso('Confira o período da busca.');return;}
    aplicar(filtros);mudar('busca');
  }
  const assinatura={...padrao,...prefs.assinatura,email};
  const pendentes=prefs.pendentes||[];
  const grupos=agrupar(lista);
  const badges=Object.fromEntries((dados?.pastas||[]).map(p=>[p.id,p.id==='rascunhos'?p.total:p.naoLidas]));
  badges.aguardando=pendentes.length;
  const telaEditor=editor&&!!rascunho;
  const mostrarMenu=pronto&&!!dados&&!erro&&!config&&!telaEditor;
  const totalIndicador=k=>k==='naolidos'?badges.entrada??base.filter(m=>!m.lida).length:k==='aguardando'?pendentes.length:metrics[k].length;
  return <section aria-label="E-mail individual" className={'em-mail'+(comercial?'':' em-individual')+(max?' em-max':'')+(compacto?' em-mini':'')+(menu?' em-mobile':'')}>
    {caixas.length>0&&<SeletorCaixa caixas={caixas} selecionada={caixa} escolher={escolher}
      bloqueado={!!(telaEditor||config||enviando||ocupado||movendo.length)}/>}
    <div className="em-cab">
      {mostrarMenu&&<button className="em-ico em-esconder" title="Mostrar ou recolher pastas" aria-label="Mostrar ou recolher pastas" onClick={()=>window.innerWidth<=900?setMenu(!menu):setCompacto(!compacto)}><PanelLeft size={18}/></button>}
      <div className="em-titulo" aria-live="polite"><h1 tabIndex={-1} ref={titulo}>{caixa?.nome||'Meu e-mail'}</h1><small>{email||'Locaweb'}</small></div>
      {mostrarMenu&&<form onSubmit={pesquisar} className="em-pesquisa">
        <Search size={17}/><input type="search" aria-label="Buscar em todas as pastas" placeholder="Buscar por pessoa, e-mail ou assunto" value={filtros.busca}
          onChange={e=>{filtrar({...filtros,busca:e.target.value});}} maxLength={180}/>
        <button type="button" aria-label="Filtros da busca" title="Filtros da busca" className="em-ico" onClick={()=>setPainelFiltro(!painelFiltro)} aria-pressed={painelFiltro}><SlidersHorizontal size={16}/></button>
        <button type="submit" className="em-ico" title="Buscar" aria-label="Buscar"><ArrowRight size={16}/></button>
      </form>}
      <div className="em-acoes">
        {mostrarMenu&&<button type="button" className="em-ico" disabled={carregando||!!movendo.length} onClick={refresh} aria-label="Atualizar caixa" title="Atualizar caixa"><RefreshCw size={17}/></button>}
        {!somenteLeitura&&pronto&&dados&&!erro&&!config&&<button type="button" className="em-ico" title="Configurações do e-mail" aria-label="Configurações do e-mail" onClick={()=>setConfig('assinatura')}><Settings size={18}/></button>}
        <button type="button" className="em-ico" title={max?'Sair da tela cheia':'Tela cheia'} aria-label={max?'Sair da tela cheia':'Tela cheia'} onClick={()=>setMax(!max)}>{max?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>
        {!somenteLeitura&&mostrarMenu&&<button type="button" disabled={!email||enviando||ocupado} className="em-btn prim em-novo" onClick={()=>compor()}><PenLine size={16}/>Novo e-mail</button>}
      </div>
    </div>
    {painelFiltro&&mostrarMenu&&<div className="em-filtros">
      <label>De<input type="date" value={filtros.de} onChange={e=>filtrar({...filtros,de:e.target.value})}/></label>
      <label>Até<input type="date" value={filtros.ate} onChange={e=>filtrar({...filtros,ate:e.target.value})}/></label>
      <label className="em-check"><input type="checkbox" checked={filtros.comAnexo} onChange={e=>filtrar({...filtros,comAnexo:e.target.checked})}/>Com anexo</label>
      <label className="em-check"><input type="checkbox" checked={filtros.naoLidas} onChange={e=>filtrar({...filtros,naoLidas:e.target.checked})}/>Não lidas</label>
      <button className="em-btn" onClick={()=>mudar('entrada')}>Limpar</button><button className="em-btn prim" onClick={()=>pesquisar()}>Aplicar</button>
    </div>}
    {avisoEmail&&<div className="em-alerta" role="status"><span>{avisoEmail}</span><button className="em-ico" onClick={()=>aviso('')} aria-label="Fechar aviso de e-mail"><X size={15}/></button></div>}
    {erroPref||erro?<div className="em-estado" role="alert"><p>{erroPref||erro}</p><button className="em-btn" onClick={tentarNovamente}>Tentar novamente</button></div>:
    !dados||!pronto?<div className="em-estado" role="status">{somenteLeitura?'Consultando a caixa…':'Consultando sua caixa…'}</div>:
    config?<PreferenciasEmail comercial={comercial} aba={config} logo={logo} valor={{...prefs,modelos}} padrao={padrao} pastas={pastas} voltar={()=>setConfig(null)}
      salvar={async v=>{await mudanca(v);aviso('Preferências salvas.');if(rota==='entrada')setTriagemPendente(true);}}/>:
    telaEditor?<EditorEmail preparandoMarca={prepararMarca} rascunho={rascunho} onChange={alterarRascunho} onEnviar={enviar} enviando={enviando} previa={previa}
      conferencia={pendenciaRascunho&&<ConferirRascunho falha={pendenciaRascunho} consultar={consultar} email={email} retomar={retomarRascunho}/>}
      onMinimizar={()=>tarefa(async()=>{await salvarRascunho();setEditor(false);refresh();})}
      onDescartar={()=>{if(confirm(pendenciaRascunho?'Descartar as alterações desta tela? As cópias da caixa serão mantidas.':'Descartar a mensagem e mover o rascunho salvo para a Lixeira?'))tarefa(async()=>{await descartar();setEditor(false);refresh();});}}
      contatos={sugestoes} modelos={completarModelos(modelos,contatos,rascunho.para,assinatura.nome)} assinatura={assinaturaPara(assinatura,logo,rascunho.tipo)}
      silkLocal={!pref.silk} onSilk={perguntar} onConfigurar={()=>setConfig('assinatura')} salvamento={salvamento}/>:
    <>
      {carteira?.erro&&<p className="em-alerta" role="status">Carteira indisponível. A classificação automática está pausada para proteger as mensagens de clientes.
        <button className="em-link" onClick={()=>{setCarteira(null);setTentativa(n=>n+1);}}>Consultar carteira novamente</button></p>}
      {!somenteLeitura&&!selecionada&&<div className="em-metricas">{kpis.map(([k,I,t])=><button key={k} aria-pressed={rota===k} disabled={k==='clientes'&&!carteira?.contatos} onClick={()=>mudar(k)}
        title={k==='orcamentos'?'Pedidos recentes sem resposta, identificados pelo assunto':k==='clientes'?'Contatos da carteira entre as 20 mensagens mais recentes da entrada':t}>
        <i><I size={17}/></i><span>{t}</span><b>{k==='clientes'&&!carteira?.contatos?carteira?.erro?'—':'…':totalIndicador(k)}</b>
      </button>)}</div>}
      <div className={'em-layout'+(selecionada?' em-lendo':'')} ref={refLista}>
        <nav className="em-nav" aria-label="Pastas do e-mail">
          {ordem.filter(k=>!somenteLeitura||k!=='aguardando').map(k=>{
            const I=icones[k];
            return <button key={k} aria-current={rota===k?'page':undefined} aria-label={nomes[k]} title={nomes[k]} onClick={()=>mudar(k)}><I size={16}/><span>{nomes[k]}</span>{badges[k]>0&&<b>{badges[k]}</b>}</button>;
          })}
          {(!somenteLeitura||Object.keys(pastas).some(k=>!PASTAS[k]))&&<div className="em-subnav">{somenteLeitura?'Outras pastas':'Minhas pastas'}</div>}
          {Object.keys(pastas).filter(k=>!PASTAS[k]).map(k=><button key={k} aria-current={rota===k?'page':undefined} title={pastas[k]} onClick={()=>mudar(k)}><Folder size={16}/><span>{pastas[k]}</span></button>)}
          {!somenteLeitura&&<>
          <button aria-label="Nova pasta" title="Nova pasta" onClick={()=>{setCompacto(false);setNovaPasta('');}}><FolderPlus size={16}/><span>Nova pasta</span></button>
          {novaPasta!==null&&<form className="em-criar" onSubmit={e=>{e.preventDefault();tarefa(async()=>{
            const r=await consultar({action:'criarPasta',nome:novaPasta});setNovaPasta(null);mudar(r.pasta.id);refresh();
          });}}><input required aria-label="Nome da pasta" placeholder="Nome da pasta" autoFocus maxLength={60} value={novaPasta} onChange={e=>setNovaPasta(e.target.value)}/><button className="em-ico" aria-label="Criar pasta"><Plus size={16}/></button></form>}
          <button aria-label="Configurações" title="Configurações" onClick={()=>setConfig('assinatura')}><Settings size={16}/><span>Configurações</span></button>
          </>}
        </nav>
        <div className="em-caixa">
          <div className="em-listatitulo"><button className="em-mobile-toggle" aria-expanded={menu} onClick={()=>setMenu(!menu)}>{nomes[rota]}<ChevronDown size={15}/></button><h2>{nomes[rota]}</h2>
            {rascunho&&<button className="em-link" disabled={!podeRetomar} onClick={retomar}>Retomar rascunho</button>}
            {rota==='entrada'&&<button className="em-link" onClick={()=>mudar('naolidos')}><MailOpen size={15}/>Não lidas</button>}
            {rota==='busca'&&<button className="em-link" onClick={()=>mudar('entrada')}>Limpar busca</button>}
          </div>
          {parcial&&<small className="em-nota">{rota==='aguardando'?'Há mensagens indisponíveis. Verifique se mudaram de pasta no webmail.':'Busca parcial. Refine o termo ou período.'}</small>}
          {['clientes','orcamentos'].includes(rota)&&<small className="em-nota">Estimativa das 20 últimas mensagens da Entrada. Confira a negociação no CRM.</small>}
          {rota==='anexos'&&<small className="em-nota">Mensagens com arquivos. Abra uma para visualizar e baixar.</small>}
          {grupos.map(m=><div className={'em-linha'+(!m.lida?' nova':'')+(selecionada&&chaveEmail(selecionada)===chaveEmail(m)?' selecionada':'')} key={chaveEmail(m)}>
            {somenteLeitura?<span className="em-estrela">{m.estrela&&<Star aria-label="Favorito" size={16} fill="currentColor"/>}</span>:
            <button aria-label={m.estrela?'Remover dos favoritos':'Adicionar aos favoritos'} title={m.estrela?'Remover dos favoritos':'Adicionar aos favoritos'} className="em-estrela" disabled={movendo.includes(chaveEmail(m))} aria-pressed={m.estrela} onClick={()=>marcar(m,{estrela:!m.estrela})}><Star size={16} fill={m.estrela?'currentColor':'none'}/></button>}
            <button className="cx-item em-item" disabled={movendo.includes(chaveEmail(m))} aria-label={(m.lida?'':'Não lida. ')+nomeDe(pessoa(m))+' · '+m.assunto} onClick={()=>selecionar(m)}>
              <Avatar nome={pessoa(m)}/><span className="em-pessoa">{nomeDe(pessoa(m))}</span>
              <span className="em-assunto">{m.assunto||'(Sem assunto)'}{m.grupo?.length>1?' ('+m.grupo.length+')':''}</span>
              <span className="em-extra">{m.anexos&&<Paperclip size={14}/>}{pendentes.includes(chaveEmail(m))&&<Clock3 size={14}/>}<time>{horario(m.data)}</time></span>
            </button>
          </div>)}
          {!grupos.length&&<div className="em-estado"><Inbox size={27}/>{carregando?'Atualizando…':'Nenhuma mensagem nesta seleção.'}</div>}
          <div className="em-paginacao"><span>{lista.length} {lista.length===1?'mensagem':'mensagens'} · Página {pagina}</span>
            <button className="em-ico" disabled={pagina<=1||carregando} onClick={()=>mudar(rota,pagina-1)} aria-label="Página anterior"><ArrowLeft size={15}/></button>
            <button className="em-ico" disabled={!mais||carregando} onClick={()=>mudar(rota,pagina+1)} aria-label="Próxima página"><ArrowRight size={15}/></button>
          </div>
        </div>
        {selecionada&&<LeitorEmail carteira={carteira} somenteLeitura={somenteLeitura} comercial={comercial} key={chaveEmail(selecionada)} m={leitura} usuario={usuario} email={email} voltar={sairLeitura} compor={compor} marcar={marcar} mover={(m,d)=>tarefa(()=>transferir(m,d))}
          erro={falha} pendencia={pendencia} pendente={pendentes.includes(chaveEmail(selecionada))} pastas={pastas} aplicarRegra={(m,d)=>tarefa(()=>transferir(m,d,true))} silkLocal={!pref?.silk} perguntar={perguntar} consultar={consultar} restaurar={restaurar} selecionar={selecionar}/>}
      </div>
    </>}
  </section>;
}
