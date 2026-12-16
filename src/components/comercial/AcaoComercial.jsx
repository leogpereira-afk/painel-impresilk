import {useEffect,useRef,useState} from 'react';
import {Search,UserRound,ClipboardList,ChevronRight} from 'lucide-react';
import Dialogo from './DialogoComercial.jsx';
import {chamarComercial} from '../../services/comercial.js';
import {ymdLocal} from '../../lib/format.js';
import {numeroWhatsApp,mensagemWhatsAppComercial} from '../../lib/calc/whatsAppComercial.js';
import {validarContextoCliente} from '../../lib/calc/apresentacaoComercial.js';
import {TIPOS_ACAO,CANAIS,FASES_ACAO,BRIEFING_CAMPOS,RESULTADOS_CONTATO,MOTIVOS_PERDA,validarContato,elegivelPosVenda,vendedorOriginalPosVenda} from '../../../supabase/functions/_shared/relacionamento-comercial.mjs';
import {clienteCorresponde} from '../../../supabase/functions/_shared/consulta-clientes.mjs';
import ComercialDicas from '../ComercialDicas.jsx';
const dia=d=>d?String(d).slice(0,10).split('-').reverse().join('/'):'Sem data';
const normal=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function responsavel(inicial,dados,filtro){
 if(inicial?.tipoAcao==='pos_venda'){const original=vendedorOriginalPosVenda(inicial,dados.catalogo.vendedores);if(original)return original;}
 if(inicial?.vendedorId)return inicial.vendedorId;
 if(dados.escopo.vendedorId)return dados.escopo.vendedorId;
 const o=dados.base.orcamentos.find(o=>String(o.id)===String(inicial?.orcamentoId));
 const id=o?.vendedorErpId||o?.responsavelId;
 const encontrados=dados.catalogo.vendedores.filter(v=>id?String(v.id)===String(id):normal(v.nome)===normal(o?.vendedorNome||inicial?.vendedorNome));
 return encontrados.length===1?String(encontrados[0].id):filtro.vendedor||'';
}
function vendedorDaOrdem(id,vendas,vendedores){const venda=(vendas||[]).find(v=>String(v.id)===String(id));return venda?vendedorOriginalPosVenda(venda,vendedores)||'':'';}
const contatoVazio=()=>({resultado:'',nota:'',relatoAtendimento:'',resultadoContato:'',motivoPerda:'',observacaoPerda:''});
function planejamentoInicial(inicial,dados,filtro){
 return {
  clienteId:'',orcamentoId:'',ordemId:'',tipoAcao:'acompanhamento',descricao:'',data:ymdLocal(new Date()),
  pendencias:'',decisao:'',status:'pendente',objetivo:'',estrategia:'',canal:'outro',fase:'planejada',prioridade:'normal',
  briefing:{},esperaJustificada:false,justificativaEspera:'',revisaoEm:'',...inicial,
  resultado:inicial?.resultado||'',nota:inicial?.nota||'',relatoAtendimento:'',resultadoContato:'',
  vendedorId:responsavel(inicial,dados,filtro),id:inicial?.versao!=null?inicial.id:crypto.randomUUID()
 };
}
export default function AcaoComercial({inicial,dados,filtro,salvo,fechar}){
 const persistida=inicial?.versao!=null,posVendaVinculada=persistida&&inicial.tipoAcao==='pos_venda';
 const [registroRapido,setRegistroRapido]=useState(!!inicial?.registroRapido);
 // O contato exige um relato novo. Alternar o modo não pode editar a nota da ação.
 const [planejamento,setA]=useState(()=>planejamentoInicial(inicial,dados,filtro));
 const [contato,setContato]=useState(contatoVazio);
 const a=registroRapido?{...planejamento,...contato}:planejamento;
 const [busca,setBusca]=useState(''),[encontrados,setEncontrados]=useState(null),[buscando,setBuscando]=useState(false),[erroBusca,setErroBusca]=useState('');
 const [ctx,setCtx]=useState(null),[carregando,setCarregando]=useState(false),[erroContexto,setErroContexto]=useState(''),[tentativa,setTentativa]=useState(0);
 const [erro,setErro]=useState(''),[salvando,setSalvando]=useState(false),[mostrarGuias,setMostrarGuias]=useState(false);
 const [carregandoMais,setCarregandoMais]=useState(false),[erroMais,setErroMais]=useState('');
 const [rascunho,setRascunho]=useState(null);
 const buscaControle=useRef(null),maisControle=useRef(null),filtroChave=JSON.stringify(filtro);
 const vendedorOriginalId=vendedorDaOrdem(a.ordemId,ctx?.vendas,dados.catalogo.vendedores);
 function registrarContato(){if(!registroRapido)setContato(contatoVazio());setRegistroRapido(true);}
 function trocarCliente(){
  if(persistida)return;
  const preenchido=rascunho?.texto||Object.values(contato).some(Boolean)||Object.values(a.briefing||{}).some(Boolean)||
   ['orcamentoId','ordemId','objetivo','estrategia','descricao','pendencias','nota','resultado','justificativaEspera','decisao']
    .some(k=>planejamento[k])||a.data!==ymdLocal(new Date())||a.status!=='pendente';
  if(preenchido&&!globalThis.confirm('Ao trocar de cliente, os dados desta ação e o rascunho de WhatsApp serão descartados. Deseja continuar?'))return;
  maisControle.current?.abort();buscarValor('');setCtx(null);setErro('');setErroContexto('');
  setContato(contatoVazio());setRascunho(null);setMostrarGuias(false);
  setA(planejamentoInicial({tipoAcao:a.tipoAcao},dados,filtro));
 }
 function set(k,v){
  if(registroRapido&&Object.hasOwn(contato,k)){setContato(x=>({...x,[k]:v}));return;}
  if((posVendaVinculada&&['tipoAcao','clienteId','ordemId'].includes(k))||(persistida&&!posVendaVinculada&&k==='tipoAcao'&&v==='pos_venda'))return;
  if(a.tipoAcao==='pos_venda'&&k==='vendedorId')return;
  if((k==='status'&&v==='concluida'&&a.tipoAcao==='pos_venda')||(k==='tipoAcao'&&v==='pos_venda'&&a.status==='concluida'))registrarContato();
  setA(x=>{const atual={...x,[k]:v};if(!persistida&&atual.tipoAcao==='pos_venda'&&['tipoAcao','ordemId'].includes(k))atual.vendedorId=vendedorDaOrdem(atual.ordemId,ctx?.vendas,dados.catalogo.vendedores);return atual;});
 }
 useEffect(()=>()=>{buscaControle.current?.abort();maisControle.current?.abort();},[]);
 useEffect(()=>{
  maisControle.current?.abort();setCarregandoMais(false);setErroMais('');setCtx(null);setErroContexto('');if(!a.clienteId||a.prospecto){setCarregando(false);return;}
  const ctl=new AbortController();setCarregando(true);
  chamarComercial('contextoRelacionamento',{clienteId:a.clienteId,filtro:JSON.parse(filtroChave)},ctl.signal).then(r=>{if(!ctl.signal.aborted){setCtx(validarContextoCliente(r,a.clienteId));if(!persistida)setA(x=>{const id=vendedorDaOrdem(x.ordemId,r.vendas,dados.catalogo.vendedores);return x.tipoAcao==='pos_venda'&&String(x.clienteId)===String(a.clienteId)&&id?{...x,vendedorId:id}:x;});}}).catch(e=>{if(!ctl.signal.aborted)setErroContexto(e.message);}).finally(()=>{if(!ctl.signal.aborted)setCarregando(false);});
  return()=>ctl.abort();
 },[a.clienteId,a.prospecto,filtroChave,tentativa,persistida,dados.catalogo.vendedores]);
 const selecionado=ctx?.cliente||dados.base.clientes.find(c=>String(c.id)===String(a.clienteId))||(a.clienteId?{nome:a.cliente,documento:a.clienteDocumento,responsavel:a.responsavelCarteira}:null);
 const locais=[...new Map(dados.base.acoes.filter(x=>x.prospecto).map(x=>[x.prospecto.id,x.prospecto])).values()].filter(p=>clienteCorresponde(p,busca));
 function buscarValor(v){buscaControle.current?.abort();setBusca(v);setEncontrados(null);setErroBusca('');setBuscando(false);}
 async function buscar(){
  buscaControle.current?.abort();const ctl=new AbortController();buscaControle.current=ctl;setBuscando(true);setErroBusca('');setEncontrados(null);
  try{const r=await chamarComercial('consultarClientes',{busca:busca.trim(),filtro},ctl.signal);if(!ctl.signal.aborted)setEncontrados(r);}catch(e){if(!ctl.signal.aborted)setErroBusca(e.message);}finally{if(!ctl.signal.aborted)setBuscando(false);}
 }
 function escolher(c){setA(x=>({...x,clienteId:String(c.id),cliente:c.nome,clienteDocumento:c.documento,prospecto:null,orcamentoId:'',ordemId:''}));setEncontrados(null);setBusca('');}
 function prospecto(p={id:crypto.randomUUID(),nome:busca,documento:''}){setA(x=>({...x,clienteId:`prospecto:${p.id}`,cliente:p.nome,prospecto:p,orcamentoId:'',ordemId:'',tipoAcao:'prospeccao'}));setEncontrados(null);}
 async function maisVendas(){
  if(carregandoMais||!ctx?.paginacao?.temMais)return;
  const ctl=new AbortController();maisControle.current=ctl;setCarregandoMais(true);setErroMais('');
  try{const r=await chamarComercial('contextoRelacionamento',{clienteId:a.clienteId,filtro,pagina:ctx.paginacao.pagina+1},ctl.signal);if(ctl.signal.aborted)return;validarContextoCliente(r,a.clienteId);setCtx(x=>({...x,vendas:[...new Map([...(x?.vendas||[]),...r.vendas].map(v=>[String(v.id),v])).values()],paginacao:r.paginacao}));}catch(e){if(!ctl.signal.aborted)setErroMais(e.message);}finally{if(!ctl.signal.aborted)setCarregandoMais(false);}
 }
 async function enviar(e,finalizarPosVenda=false){
  e.preventDefault();if(salvando)return;setErro('');setSalvando(true);
  try{
   const mesmaConclusao=inicial?.versao!=null&&inicial.status==='concluida'&&inicial.tipoAcao==='pos_venda'&&String(inicial.clienteId)===String(a.clienteId)&&String(inicial.ordemId)===String(a.ordemId);
   const entrada={...a,status:finalizarPosVenda&&registroRapido&&a.tipoAcao==='pos_venda'?'concluida':a.status,confirmarContato:registroRapido};
   if(entrada.tipoAcao==='pos_venda'&&entrada.status==='concluida'&&!mesmaConclusao&&!registroRapido){registrarContato();throw new Error('Para concluir o pós-venda, informe o que você fez e confirme o resultado do contato.');}
   if(a.tipoAcao==='pos_venda'&&registroRapido&&!a.relatoAtendimento.trim())throw new Error('Informe o que você fez neste atendimento de pós-venda.');
   validarContato(entrada,inicial||{},'prévia',new Date().toISOString());await chamarComercial('salvarAcao',{acao:entrada,versao:inicial?.versao??null,filtro});salvo();
  }catch(e){setErro(e.message);}finally{setSalvando(false);}
 }
 const historicoCliente=ctx?.acoes||dados.base.acoes.filter(x=>String(x.clienteId)===String(a.clienteId));
 const clienteBase=dados.base.clientes.find(c=>String(c.id)===String(a.clienteId));
 const numeroWhats=ctx?.autorizado&&String(ctx.cliente.id)===String(a.clienteId)
  ?numeroWhatsApp(ctx.cliente.celular,ctx.cliente.telefone,clienteBase?.celular,clienteBase?.telefone,a.telefone):'';
 const chaveWhats=JSON.stringify([a.clienteId,numeroWhats,a.orcamentoId,a.ordemId]);
 const numeroOrcamento=ctx?.orcamentos.find(o=>String(o.id)===String(a.orcamentoId))?.numero;
 const mensagem=rascunho?.chave===chaveWhats?rascunho.texto:mensagemWhatsAppComercial({orcamento:numeroOrcamento});
 const vendasDisponiveis=(ctx?.vendas||[]).filter(v=>a.tipoAcao!=='pos_venda'||elegivelPosVenda(v));
 const contatos=historicoCliente.flatMap(x=>(x.contatos||[]).map(c=>({...c,acaoId:x.id})));
 return <Dialogo titulo={a.tipoAcao==='pos_venda'?(registroRapido?'Registrar atendimento de pós-venda':'Planejar pós-venda'):registroRapido?'Confirmar atendimento e próximo passo':inicial?.versao?'Ação e histórico do cliente':a.tipoAcao==='acompanhamento'?'Combinar o próximo passo':'Nova ação comercial'} fechar={()=>{if(!salvando)fechar();}}><form className="com-form com-action-form" onSubmit={enviar}>
  <div className="com-action-modes" role="group" aria-label="Modo do registro"><button type="button" aria-pressed={registroRapido} disabled={salvando} onClick={registrarContato}>Registrar contato</button><button type="button" aria-pressed={!registroRapido} disabled={salvando} onClick={()=>setRegistroRapido(false)}>Planejar / editar ação</button></div>
  <p className="com-muted">{registroRapido?'Confirme o resultado e combine o próximo passo ou a revisão da espera.':'Edição e reagendamento preservam o último contato confirmado.'}</p>
  <fieldset disabled={salvando}>
  <div className="com-form-grid"><label>Tipo de ação<select value={a.tipoAcao} disabled={posVendaVinculada} onChange={e=>set('tipoAcao',e.target.value)}>{Object.entries(TIPOS_ACAO).map(([v,l])=><option key={v} value={v} disabled={v==='pos_venda'&&persistida&&!posVendaVinculada}>{l}</option>)}</select></label><label>Responsável<select value={a.vendedorId} required disabled={!dados.escopo.gestor||a.tipoAcao==='pos_venda'} onChange={e=>set('vendedorId',e.target.value)}><option value="">Selecione</option>{a.tipoAcao==='pos_venda'?a.vendedorId&&<option value={a.vendedorId}>{dados.catalogo.vendedores.find(v=>String(v.id)===String(a.vendedorId))?.nome||inicial?.vendedorNome||'Vendedor da O.S.'}</option>:dados.catalogo.vendedores.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</select></label></div>
  {a.tipoAcao==='pos_venda'&&<p className="com-muted">O pós-venda acompanha o vendedor original da O.S. {posVendaVinculada&&dados.escopo.gestor&&vendedorOriginalId&&vendedorOriginalId!==String(a.vendedorId)&&<button type="button" className="com-link" onClick={()=>setA(x=>({...x,vendedorId:vendedorOriginalId}))}>Usar vendedor da O.S.</button>}</p>}
  {posVendaVinculada?<p className="com-muted">Vinculado à O.S. original; edite a ação e o prazo.</p>:persistida&&<p className="com-muted">Para pós-venda, crie a ação na aba Pós-venda.</p>}
  <section className="com-client-choice" aria-label="Cliente da ação">
   {a.clienteId&&!a.prospecto?<><div className="com-section-head"><div><small>CLIENTE SELECIONADO</small><strong>{selecionado?.nome||'Consultando cliente…'}</strong><span>{selecionado?.documento||'Documento não informado'}{selecionado?.responsavel?` · Carteira: ${selecionado.responsavel}`:''}</span></div>{!persistida&&<button type="button" className="com-link" onClick={trocarCliente}>Trocar cliente</button>}</div>{ctx&&!ctx.autorizado&&<p className="com-muted">A ação será sua. O responsável pela carteira permanece o mesmo e o histórico de outras consultoras não é liberado.</p>}</>:a.prospecto?<><div className="com-section-head"><strong>Prospecto local</strong><button type="button" className="com-link" onClick={()=>setA(x=>({...x,clienteId:'',prospecto:null}))}>{inicial?.versao?'Vincular ao cadastro do ERP':'Buscar cadastro existente'}</button></div><label>Nome da empresa<input required minLength={3} maxLength={180} value={a.prospecto.nome} onChange={e=>set('prospecto',{...a.prospecto,nome:e.target.value})}/></label><label>CNPJ do prospecto (opcional)<input autoCapitalize="characters" maxLength={18} value={a.prospecto.documento} onChange={e=>set('prospecto',{...a.prospecto,documento:e.target.value})}/></label><small>Este prospecto fica no Painel. Não cria nem altera um cadastro no ERP.</small></>:<><label>Buscar cliente por CNPJ ou nome<div className="com-picker-search"><input autoFocus value={busca} maxLength={160} onChange={e=>buscarValor(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();buscar();}}} placeholder="Nome da empresa ou CNPJ"/><button type="button" className="btn-primary" disabled={buscando||busca.trim().length<3} onClick={buscar}><Search size={16}/>{buscando?'Buscando…':'Buscar cliente'}</button></div></label>{erroBusca&&<p role="alert" className="com-alert">{erroBusca}</p>}
    {encontrados&&<div aria-live="polite" className="com-picker-results"><small>{encontrados.total} cadastro(s) encontrado(s){encontrados.total>encontrados.clientes.length?' · refine a busca para localizar a empresa':''}</small>{encontrados.clientes.map(c=><button type="button" key={c.id} onClick={()=>escolher(c)}><UserRound size={17}/><span><strong>{c.nome}</strong><small>{c.documento||'Sem documento'} · {c.responsavel||'Responsável a conferir'}</small></span><ChevronRight size={16}/></button>)}{encontrados.total===0&&<p>Não encontramos na base sincronizada. Confira o nome ou o CNPJ antes de criar um prospecto local.</p>}</div>}
    {busca.trim().length>=3&&locais.length>0&&<div className="com-picker-results"><small>Prospectos locais com ações autorizadas</small>{locais.slice(0,8).map(p=><button type="button" key={p.id} onClick={()=>prospecto(p)}>{p.nome} · {p.documento||'Sem CNPJ'}</button>)}</div>}
    {encontrados?.total===0&&<button type="button" className="btn-outline" onClick={()=>prospecto()}>Criar prospecto local</button>}
   </>}
  </section>
  {carregando&&<p role="status">Consultando vendas e histórico autorizados…</p>}
  {erroContexto&&<p role="alert" className="com-alert">{erroContexto} <button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></p>}
  {ctx&&<><details className="com-form-details" open={!registroRapido||a.tipoAcao==='pos_venda'||undefined}><summary>Vínculo com orçamento ou pedido{a.orcamentoId?' · orçamento selecionado':a.ordemId?' · pedido selecionado':''}</summary><div className="com-form-grid"><label>Orçamento relacionado (opcional)<select value={a.orcamentoId} onChange={e=>set('orcamentoId',e.target.value)}><option value="">Sem orçamento</option>{ctx.orcamentos.map(o=><option key={o.id} value={o.id}>#{o.numero} · {o.trabalho||'Orçamento'}</option>)}</select></label><label>Pedido / O.S. {a.tipoAcao==='pos_venda'?'com entrega comprovada (obrigatório)':'(opcional)'}<select required={a.tipoAcao==='pos_venda'} disabled={posVendaVinculada} value={a.ordemId} onChange={e=>set('ordemId',e.target.value)}><option value="">Selecione um pedido</option>{a.ordemId&&!vendasDisponiveis.some(v=>String(v.id)===String(a.ordemId))&&<option value={a.ordemId}>O.S. #{a.ordemNumero||a.ordemId} · pedido vinculado; entrega será conferida</option>}{vendasDisponiveis.map(o=><option key={o.id} value={o.id}>O.S. #{o.numero} · {dia(o.data)}{o.trabalho?` · ${o.trabalho}`:''}</option>)}</select></label></div><small className="com-muted">Histórico autorizado, independentemente do mês da tela.{ctx.coberturaHistorica?.completo===false?' O histórico disponível ainda está em conferência.':''}</small>{ctx.paginacao?.temMais&&<button type="button" className="com-link" disabled={carregandoMais} onClick={maisVendas}>{carregandoMais?'Consultando…':'Consultar pedidos anteriores'}</button>}{erroMais&&<p className="com-alert" role="alert">{erroMais} Os pedidos já consultados foram mantidos.</p>}</details>{a.tipoAcao==='pos_venda'&&<p className="com-muted">Pós-venda fica disponível após entrega ou instalação comprovada.{!vendasDisponiveis.length&&' Não há pedido elegível nesta consulta.'} {!posVendaVinculada&&<button className="com-link" type="button" onClick={()=>set('tipoAcao','acompanhamento')}>Acompanhar pedido em andamento</button>}</p>}</>}
  {a.tipoAcao!=='acompanhamento'&&<label>Objetivo com este cliente<input required maxLength={500} value={a.objetivo} onChange={e=>set('objetivo',e.target.value)} placeholder="Ex.: conquistar a comunicação visual da nova unidade"/></label>}
  {registroRapido&&<div className="com-contact-result">{a.tipoAcao==='pos_venda'&&<label>O que você fez?<textarea required maxLength={3000} rows={3} value={a.relatoAtendimento} onChange={e=>set('relatoAtendimento',e.target.value)} placeholder="Descreva o atendimento realizado e o que foi conferido com o cliente"/></label>}<label>Resultado confirmado<select required value={a.resultadoContato} onChange={e=>set('resultadoContato',e.target.value)}><option value="">Selecione o que aconteceu</option>{Object.entries(RESULTADOS_CONTATO).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Observação {a.resultadoContato==='outro'?'(obrigatória)':'(opcional)'}<textarea required={a.resultadoContato==='outro'&&!a.resultado.trim()} maxLength={3000} rows={2} value={a.nota} onChange={e=>set('nota',e.target.value)} placeholder="Resposta do cliente ou informação necessária para o próximo passo"/></label></div>}
  {registroRapido&&a.resultadoContato==='recusou'&&<div className="com-contact-result"><label>Motivo da recusa<select required value={a.motivoPerda||''} onChange={e=>set('motivoPerda',e.target.value)}><option value="">Selecione o motivo informado</option>{Object.entries(MOTIVOS_PERDA).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Observação da recusa {a.motivoPerda==='outro'?'(obrigatória)':'(opcional)'}<textarea required={a.motivoPerda==='outro'} rows={2} maxLength={1000} value={a.observacaoPerda||''} onChange={e=>set('observacaoPerda',e.target.value)}/></label><small>Registro no Painel. A situação do orçamento no ERP permanece conforme a origem; ausência de resposta não encerra a negociação.</small></div>}
  <label>Situação<select value={a.status} onChange={e=>set('status',e.target.value)}><option value="pendente">Aberta: combinar próximo passo</option><option value="concluida">Concluir com resultado</option></select></label>
  {a.status!=='concluida'&&<div className="com-next-choice" role="group" aria-label="O que acontece após o atendimento"><button type="button" aria-pressed={!a.esperaJustificada} onClick={()=>set('esperaJustificada',false)}>Próximo passo</button><button type="button" aria-pressed={a.esperaJustificada} onClick={()=>setA(x=>({...x,esperaJustificada:true,revisaoEm:x.revisaoEm||x.data,descricao:x.descricao||'Revisar a espera combinada'}))}>Espera justificada</button></div>}
  {a.esperaJustificada&&a.status!=='concluida'?<><label>Por que aguardar?<textarea required maxLength={1000} rows={2} value={a.justificativaEspera} onChange={e=>set('justificativaEspera',e.target.value)} placeholder="Informação que falta, de quem depende e condição para retomar"/></label><label>Data para revisar a espera<input type="date" required value={a.revisaoEm||''} onChange={e=>setA(x=>({...x,revisaoEm:e.target.value,data:e.target.value}))}/></label><label>O que conferir na revisão<input required maxLength={500} value={a.descricao} onChange={e=>set('descricao',e.target.value)}/></label></>:<><label>{a.status==='concluida'?'Ação realizada':'Próxima ação'}<input required maxLength={500} value={a.descricao} onChange={e=>set('descricao',e.target.value)} placeholder="Ex.: apresentar referências de fachada ao responsável"/></label><label>{a.status==='concluida'?'Data da ação':'Data do retorno'}<input type="date" required value={a.data} onChange={e=>set('data',e.target.value)}/></label></>}
  <div className="com-form-grid"><label>Canal<select value={a.canal} onChange={e=>set('canal',e.target.value)}>{Object.entries(CANAIS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Andamento<select value={a.fase} onChange={e=>set('fase',e.target.value)}>{Object.entries(FASES_ACAO).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
  <details className="com-form-details" open={a.status==='concluida'&&!registroRapido||undefined}><summary>Prioridade e descrição do resultado</summary><label>Prioridade<select value={a.prioridade} onChange={e=>set('prioridade',e.target.value)}><option value="normal">Normal</option><option value="alta">Alta</option></select></label><label>Resultado {a.status==='concluida'&&!registroRapido?'(obrigatório)':'em detalhes (opcional)'}<textarea required={a.status==='concluida'&&!registroRapido} maxLength={3000} rows={2} value={a.resultado} onChange={e=>set('resultado',e.target.value)} placeholder="Registre a resposta e o que foi combinado"/></label></details>
  <details open={!registroRapido&&(a.tipoAcao==='prospeccao'||a.tipoAcao==='relacionamento')||undefined} className="com-form-details"><summary>Estratégia e pendências</summary><label>Estratégia para o cliente<textarea maxLength={3000} value={a.estrategia} onChange={e=>set('estrategia',e.target.value)} placeholder="Oportunidade, pessoas a envolver, solução proposta e abordagem"/></label>{!registroRapido&&<label>Observação da ação<textarea maxLength={3000} value={a.nota} onChange={e=>set('nota',e.target.value)}/></label>}<label>O que falta resolver<textarea maxLength={1000} value={a.pendencias} onChange={e=>set('pendencias',e.target.value)}/></label><label>Previsão de decisão<input type="date" value={a.decisao||''} onChange={e=>set('decisao',e.target.value)}/></label></details>
  <details className="com-form-details" open={inicial?.abrirBriefing||undefined}><summary><ClipboardList size={16}/> Briefing e informações do trabalho</summary><p className="com-muted">Salvo com esta ação e vinculado ao orçamento selecionado. Prazo confirmado somente após validação da operação.</p>{Object.entries(BRIEFING_CAMPOS).map(([k,l])=><label key={k}>{l}<textarea rows={2} maxLength={1500} value={a.briefing?.[k]||''} onChange={e=>set('briefing',{...a.briefing,[k]:e.target.value})}/></label>)}</details>
  {numeroWhats&&<details className="com-form-details" key={chaveWhats}><summary>Preparar mensagem no WhatsApp</summary><label>Revise a mensagem<textarea maxLength={3000} rows={3} value={mensagem} onChange={e=>setRascunho({chave:chaveWhats,texto:e.target.value})}/></label><a className="btn-outline" href={`https://wa.me/${numeroWhats}?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer">Abrir WhatsApp com este rascunho</a><p className="com-muted">Abrir o canal não registra atendimento. Confirme o resultado após o contato.</p></details>}
  </fieldset>
  {erro&&<p role="alert" className="com-alert">{erro} Seus campos foram mantidos para conferência.</p>}
  <footer><button type="button" className="btn-outline" disabled={salvando} onClick={fechar}>Cancelar</button>{registroRapido&&a.tipoAcao==='pos_venda'?<>{a.status!=='concluida'&&<button type="submit" className="btn-outline" disabled={salvando||carregando||!!erroContexto||!a.clienteId}>{salvando?'Salvando…':'Registrar e continuar'}</button>}<button type="button" className="btn-primary" disabled={salvando||carregando||!!erroContexto||!a.clienteId} onClick={e=>enviar(e,true)}>{salvando?'Salvando…':'Registrar e finalizar'}</button></>:<button type="submit" className="btn-primary" disabled={salvando||carregando||!!erroContexto||!a.clienteId}>{salvando?'Salvando…':registroRapido?a.status==='concluida'?'Confirmar contato e concluir':'Confirmar contato e próximo passo':a.tipoAcao==='pos_venda'?'Salvar ação':a.status==='concluida'?'Salvar conclusão':'Salvar ação'}</button>}</footer>
  {!!contatos.length&&<details className="com-form-details"><summary>Contatos confirmados ({contatos.length})</summary>{[...contatos].sort((a,b)=>String(b.em||b.contatoEm).localeCompare(String(a.em||a.contatoEm))).map((c,i)=><article className="com-history" key={`${c.em||c.contatoEm}-${i}`}><b>{RESULTADOS_CONTATO[c.resultadoContato]||c.resultado}</b>{c.relatoAtendimento&&<p><strong>O que foi feito:</strong> {c.relatoAtendimento}</p>}<p>{c.resultado}{c.nota&&c.nota!==c.resultado?` · ${c.nota}`:''}</p><small>{c.autor||c.contatoPor} · {dia(c.em||c.contatoEm)}</small>{c.motivoPerda&&<p>Motivo: {MOTIVOS_PERDA[c.motivoPerda]||c.motivoPerda}{c.observacaoPerda?` · ${c.observacaoPerda}`:''}</p>}{c.proximoPasso&&<p>Próximo passo: {c.proximoPasso.descricao} · {dia(c.proximoPasso.data)}</p>}{c.espera&&<p>Espera: {c.espera.justificativa} · revisão {dia(c.espera.revisaoEm)}</p>}</article>)}</details>}
  <details className="com-form-details"><summary>Histórico deste cliente ({historicoCliente.length} ações)</summary>{historicoCliente.length?historicoCliente.map(x=><article key={x.id} className="com-history"><b>{x.descricao}</b><p>{TIPOS_ACAO[x.tipoAcao]||'Acompanhamento'} · {dia(x.data)} · {x.status==='concluida'?'Concluída':'Aberta'}</p>{x.relatoAtendimento&&<p><strong>O que foi feito:</strong> {x.relatoAtendimento}</p>}{x.resultado&&<p>Resultado: {x.resultado}</p>}{x.nota&&<p>{x.nota}</p>}<small>{x.atualizadoPor} · {dia(x.atualizadoEm)}</small></article>):<p>Ainda não há ações registradas neste acesso.</p>}</details>
  {!!inicial?.historico?.length&&<details className="com-form-details"><summary>Alterações desta ação ({inicial.historico.length})</summary>{[...inicial.historico].reverse().map((h,i)=><article className="com-history" key={`${h.em}-${i}`}><b>{h.descricao||h.anterior?.descricao}</b><p>{dia(h.em)} · {h.autor}</p><p>{h.anterior?.resultado||h.anterior?.nota||'Criação / atualização da ação'}</p></article>)}</details>}
  <button type="button" className="com-link" onClick={()=>setMostrarGuias(v=>!v)}>{mostrarGuias?'Recolher orientações':'Consultar orientações para esta venda'}</button>{mostrarGuias&&<ComercialDicas buscaInicial={ctx?.orcamentos.find(o=>String(o.id)===String(a.orcamentoId))?.trabalho||''}/>}
 </form></Dialogo>;
}
