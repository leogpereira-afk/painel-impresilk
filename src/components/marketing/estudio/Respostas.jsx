import { useRef, useState, useEffect } from 'react';
import { ArrowLeft, Plus, ArrowUpRight, Clock3, Facebook, Instagram } from 'lucide-react';
import { REDES, NOMES, SEGUIMENTO, TIPOS, INTENCOES, COMERCIAIS, validarEditorial, prazoResposta, passosResposta } from '../../../../supabase/functions/_shared/mkt-editorial.mjs';
import { Campo, Marca, Trilha, agoraLocal, quando, unicos } from './editorial-ui.jsx';

const temas={
  'Candidatura':'Oriente a usar o canal oficial do RH. Não copie currículos ou dados pessoais para esta ficha.',
  'Reclamação':'Acolha a solicitação e oriente o atendimento no privado. Evite expor detalhes do pedido.',
  'Spam':'Sinalize para avaliação da equipe. Não responda nem remova conteúdo automaticamente.',
  'Elogio':'Agradeça o retorno sem identificar o cliente. Peça autorização antes de divulgar o relato.',
  'Pós-venda':'Oriente a conversar no privado e preserve a pessoa responsável pela carteira.',
};
function tempo(r,agora) {
  const inicio=Date.parse(r.entrada+':00-03:00');
  const idade=Math.floor((agora-inicio)/3600000);
  const prazo=prazoResposta(r);
  if(r.status==='Resolvido') return 'Resolvido';
  if(prazo && prazo<=agora) return 'Atrasado';
  if(idade<0) return 'Previsto';
  return idade<24?'Menos de 24 h':'24 h ou mais';
}
function Atendimento({item,props,voltar}) {
  const { dados,editar,salvar,ocupado,previa,navegar,hoje,comercial,pessoas,gestao }=props;
  const possiveis=dados.pecas.filter(p=>REDES.some(c=>p[c].status==='Confirmada'));
  const novo=!item.id;
  const [r,setR]=useState(()=>{
    if(!novo) return item;
    const p=possiveis.find(x=>x.id===item.pecaId) || possiveis[0];
    return {
      id:crypto.randomUUID(), pecaId:p?.id||'', canal:REDES.find(c=>p?.[c].status==='Confirmada')||'', remoto:'',
      tipo:'Comentário',intencao:'Pedido de orçamento',status:'Novo',responsavel:'',entrada:previa?hoje+'T10:00':agoraLocal(),
    };
  });
  const topo=useRef(null), trava=useRef(false);
  const [erro,setErro]=useState(''), [reabrindo,setReabrindo]=useState(false);
  useEffect(()=>{topo.current?.focus();},[]);
  const p=dados.pecas.find(x=>x.id===r.pecaId), rede=p?.[r.canal];
  const escolha=(k,v)=>setR({...r,[k]:v});
  const redeOpcoes=REDES.filter(c=>p?.[c].status==='Confirmada').map(c=>({value:c,label:NOMES[c]}));
  const avancos=passosResposta(item).filter(s=>s!=='Aceito pelo Comercial');
  const comercialPermitido=COMERCIAIS.includes(r.intencao)&&r.tipo!=='Reação';
  const mudou=novo||JSON.stringify(r)!==JSON.stringify(item);
  async function gravar(status) {
    if (!editar || ocupado || trava.current) return;
    const alvo={...r,status};
    const lista=novo?[...dados.respostas,alvo]:dados.respostas.map(x=>x.id===r.id?alvo:x);
    try {
      trava.current=true; setErro('');
      validarEditorial('respostas',lista,dados.respostas,{pecas:dados.pecas,gestao,comercial});
      if(await salvar({respostas:lista})) voltar(r.id);
      else setErro('O painel não confirmou a gravação. Confira o aviso acima.');
    } catch(e) { setErro(e.message); } finally { trava.current=false; }
  }
  const pode=editar&&!ocupado;
  const fechado=item.status==='Resolvido'&&!reabrindo;
  return <section className="mk-box mk-list ed-root">
    <div className="mk-row">
      <button className="mk-quiet" onClick={()=>voltar()} disabled={ocupado}><ArrowLeft size={16}/> Fila de respostas</button>
      <Marca valor={r.status}/>{r.conta&&<small>{NOMES[r.canal]} · Conta {r.conta}</small>}
    </div>
    <h2 tabIndex={-1} ref={topo} className="mk-title">{novo?'Registrar interação':p?.titulo || 'Atendimento'}</h2>
    <p className="ed-aviso">Converse no aplicativo oficial. Guarde aqui apenas a classificação e os IDs. Não copie mensagens, nomes, telefones ou documentos de clientes.</p>
    {p?<><fieldset disabled={!pode||!novo} className="mk-fields">
      <Campo nome="Publicação de origem" valor={r.pecaId} alterar={v=>setR({...r,pecaId:v,canal:REDES.find(c=>possiveis.find(x=>x.id===v)?.[c].status==='Confirmada')})}
        opcoes={possiveis.map(x=>({value:x.id,label:x.titulo}))}/>
      <Campo nome="Rede" valor={r.canal} alterar={v=>escolha('canal',v)} opcoes={redeOpcoes}/>
      <Campo nome="Tipo" valor={r.tipo} alterar={v=>escolha('tipo',v)} opcoes={TIPOS.filter(t=>gestao||t!=='Mensagem privada')}/>
      <Campo nome="ID da conversa ou comentário" valor={r.remoto} alterar={v=>escolha('remoto',v)} maxLength={120}/>
    </fieldset>
    <div className="mk-row">
      <button className="mk-quiet" onClick={()=>navegar('catalogo',p.id)}>Ver pauta</button>
      {!previa&&rede?.url&&<a className="mk-quiet" href={rede.url} target="_blank" rel="noreferrer">Abrir no canal <ArrowUpRight size={15}/></a>}
      <small>{previa?'Simulação local · ':''}Publicação {rede?.remoto} · Conta {rede?.conta}</small>
    </div>
    <fieldset disabled={!pode||fechado} className="mk-fields">
      <Campo nome="Intenção" valor={r.intencao} alterar={v=>escolha('intencao',v)} opcoes={INTENCOES}/>
      <Campo nome="Responsável interno" valor={r.responsavel} alterar={v=>escolha('responsavel',v)} list="ed-atendentes" maxLength={100}/>
      <datalist id="ed-atendentes">{(pessoas||[]).map(x=><option key={x.idPessoa} value={x.nome}/>)}</datalist>
      <Campo nome="Recebido em · Brasília" tipo="datetime-local" valor={r.entrada} alterar={v=>escolha('entrada',v)} disabled={!novo&&!reabrindo}/>
      {(novo||reabrindo)&&<Campo nome={'ID da manifestação'+(novo?' · se diferente':'')} valor={r.evento} alterar={v=>escolha('evento',v)} maxLength={120}/>}
      {!reabrindo&&<Campo nome="Resposta humana no canal · hora real" tipo="datetime-local" valor={r.respondidaEm} alterar={v=>escolha('respondidaEm',v)} disabled={!!item.respondidaEm}/>}
      <Campo nome="Próximo retorno · Brasília" tipo="datetime-local" valor={r.retorno} alterar={v=>escolha('retorno',v)}/>
    </fieldset>
    <div className="ed-dupla">
      <div className="ed-rede"><b>{temas[r.intencao]?'Orientação':'Rascunho para revisão'}</b>
        <p>{temas[r.intencao] || p.sugestao || 'Podemos conversar no privado sobre o projeto?'}</p>
        <small>Antes de responder, confira se alguém da equipe já atendeu pelo aplicativo.</small>
      </div>
      <div className="ed-rede">
        <b>{comercialPermitido?'Em particular':'Encaminhamento'}</b>
        <p>{comercialPermitido ? p.privado || 'Combine as informações necessárias com a equipe comercial.' : r.intencao==='Candidatura'?'Somente RH.':'Equipe responsável no canal.'}</p>
        <small>{r.primeiraResposta?'Primeira resposta · '+quando(r.primeiraResposta):r.canal==='facebook'?'Primeira resposta em até 24 h.':'Conferir diariamente.'}</small>
      </div>
    </div>
    {erro&&<p className="ed-aviso" role="alert">{erro}</p>}
    {pode&&<div className="mk-row">
      {!fechado&&mudou&&<button className="mk-primary" onClick={()=>gravar(r.status)}>{reabrindo?'Registrar e reabrir':novo?'Registrar interação':'Salvar atendimento'}</button>}
      {!novo&&!reabrindo&&avancos.map(s=><button className="mk-quiet" key={s} onClick={()=>gravar(s)}>{s==='Encaminhado'?'Encaminhar para '+(comercialPermitido?'Comercial':r.intencao==='Candidatura'?'RH':'equipe'):s}</button>)}
      {!mudou&&['Encaminhado','Aceito pelo Comercial'].includes(r.status)&&comercialPermitido&&comercial&&<button className="mk-primary" onClick={()=>navegar('comercial',r.id)}>Abrir no Comercial</button>}
      {!novo&&!reabrindo&&<button className="mk-quiet" onClick={()=>{
        setR({...r,status:'Novo',evento:'',entrada:previa?hoje+'T13:00':agoraLocal(),respondidaEm:'',retorno:''});setReabrindo(true);setErro('');
      }}>Nova manifestação</button>}
      {mudou&&!novo&&<button className="mk-quiet" onClick={()=>{setR(item);setReabrindo(false);setErro('');}}>Descartar alterações</button>}
    </div>}
    {!novo&&<Trilha item={item}/>}</>:<p>Confirme uma publicação no catálogo antes de vincular uma interação.</p>}
  </section>;
}
export default function Respostas(props) {
  const {dados,editar,previa,hoje,foco,navegar,mes}=props;
  const [f,setF]=useState({}), [local,setLocal]=useState(0);
  const abrir=id=>{setLocal(x=>x+1);navegar('respostas', id||'');};
  const nova=foco==='novo'||foco?.startsWith('peca:');
  const item=nova?{pecaId:foco.slice(5)}:dados.respostas.find(r=>r.id===foco);
  if(item) return <Atendimento item={item} key={foco+'-'+local} props={props} voltar={abrir}/>;
  const agora=previa?Date.parse(hoje+'T12:00:00-03:00'):Date.now();
  const publicacoes=dados.pecas.filter(p=>REDES.some(c=>p[c].status==='Confirmada'));
  const porId=new Map(publicacoes.map(p=>[p.id,p]));
  const lista=dados.respostas.filter(r=>(r.data.startsWith(mes)||(!f.doMes&&r.status!=='Resolvido'&&r.data<mes))
    &&['canal','pecaId','status','intencao','responsavel'].every(k=>!f[k]||r[k]===f[k])
    &&(!f.tempo||tempo(r,agora)===f.tempo)).sort((a,b)=>Number(a.status==='Resolvido')-Number(b.status==='Resolvido')||
      (prazoResposta(a)??Infinity)-(prazoResposta(b)??Infinity)||a.entrada.localeCompare(b.entrada));
  const filtro=(k,nome,opcoes)=><Campo nome={nome} valor={f[k]} alterar={v=>setF({...f,[k]:v})} vazio="Todos" opcoes={opcoes}/>;
  return <section className="mk-box mk-list ed-root">
    <div className="mk-row"><h2 className="mk-title">Fila de respostas</h2><span className="mk-tag">{lista.length} registros</span>
      {editar&&<button className="mk-primary" disabled={!publicacoes.length} onClick={()=>abrir('novo')}><Plus size={16}/> Registrar interação</button>}
    </div>
    <p className="ed-aviso">Acompanhamento manual. A caixa de mensagens não é sincronizada. Confira os dois aplicativos diariamente e registre a primeira resposta humana.</p>
    <div className="ed-filtros ed-seis">
      {filtro('canal','Rede',REDES.map(c=>({value:c,label:NOMES[c]})))}
      {filtro('pecaId','Publicação',publicacoes.map(p=>({value:p.id,label:p.titulo})))}
      {filtro('intencao','Intenção',INTENCOES)}
      {filtro('status','Situação',SEGUIMENTO)}
      {filtro('responsavel','Responsável',unicos(dados.respostas.map(r=>r.responsavel)))}
      {filtro('tempo','Em aberto',['Atrasado','Menos de 24 h','24 h ou mais'])}
    </div>
    <div className="mk-row"><label className="ed-check"><input type="checkbox" checked={!f.doMes} onChange={e=>setF({...f,doMes:!e.target.checked})}/> Incluir pendências de meses anteriores</label>
      {Object.values(f).some(Boolean)&&<button className="mk-quiet" onClick={()=>setF({})}>Limpar filtros</button>}
    </div>
    {lista.map(r=>{
      const Icone=r.canal==='instagram'?Instagram:Facebook;
      const prazo=prazoResposta(r);
      return <button key={r.id} className="ed-linha" onClick={()=>abrir(r.id)}>
        <div className="mk-list"><div className="mk-row"><Icone size={17}/><b>{NOMES[r.canal]} · {r.tipo}</b><Marca valor={r.status}/></div>
          <strong>{r.intencao} · {porId.get(r.pecaId)?.titulo}</strong><small>{r.responsavel||'Sem responsável'} · {quando(r.entrada)} · Conta {r.conta}</small></div>
        <div className="mk-row"><Clock3 size={16}/>{prazo? <span>{prazo<=agora?'Atrasado · ':'Até '}{quando(new Date(prazo).toISOString())}</span>:tempo(r,agora)}<ArrowUpRight size={17}/></div>
      </button>;
    })}
    {!lista.length&&<p className="mk-muted">Nenhum acompanhamento registrado neste recorte. Confira o canal oficial.</p>}
  </section>;
}
