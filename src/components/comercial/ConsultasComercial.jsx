import {Link} from 'react-router-dom';
import {useEffect,useState} from 'react';
import {ArrowUpRight,Copy,Mail,RefreshCw} from 'lucide-react';
import {useEmailComercial} from '../../hooks/useEmailComercial.js';
import {emailDoCliente} from '../../lib/calc/ContatoCliente.js';
import {chamarComercial} from '../../services/comercial.js';
import {resumoFinanceiroComercial} from '../../lib/calc/financeiroComercial.js';
import {numeroWhatsApp,mensagemWhatsAppComercial} from '../../lib/calc/whatsAppComercial.js';
import {validarContextoCliente,detalharProposta} from '../../lib/calc/apresentacaoComercial.js';
import {nomeCompletoSis} from '../../lib/sistemas.js';
import {RESULTADOS_CONTATO} from '../../../supabase/functions/_shared/relacionamento-comercial.mjs';
import Dialogo from './DialogoComercial.jsx';
const brl=v=>v==null?'Não disponível':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const data=d=>d?String(d).slice(0,10).split('-').reverse().join('/'):'Não informada';
const hora=d=>d?new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não registrado';
function useConsulta(action,params){
 const chave=JSON.stringify(params),[carga,setCarga]=useState(null),[erro,setErro]=useState(''),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true);
 useEffect(()=>{
  const ctl=new AbortController(),entrada=JSON.parse(chave);
  setLoading(true);setErro('');
  chamarComercial(action,entrada,ctl.signal).then(d=>{
   if(ctl.signal.aborted)return;
   if(action==='contextoRelacionamento')validarContextoCliente(d,entrada.clienteId);
   if(action==='consultarPedido'&&(!d?.pedido?.id||String(d.pedido.id)!==entrada.ordemId)){
    throw new Error('Não foi possível confirmar a O.S. solicitada. Consulte novamente.');
   }
   setCarga({chave,d});
  }).catch(e=>{
   if(ctl.signal.aborted)return;
   if([401,403,404].includes(e.status))setCarga(null);
   setErro(e.message);
  }).finally(()=>{if(!ctl.signal.aborted)setLoading(false);});
  return()=>ctl.abort();
 },[action,chave,revision]);
 return {d:carga?.chave===chave?carga.d:null,erro,loading,atualizar:()=>setRevision(n=>n+1)};
}
function Estado({consulta}){return <>{consulta.loading&&<p role="status">Consultando o registro original…</p>}{consulta.erro&&<p role="alert" className="com-alert">{consulta.erro} {consulta.d?'Última consulta válida mantida.':''}<button onClick={consulta.atualizar}>Tentar novamente</button></p>}</>;}
function ContatoCliente({email,fechar}){
 const caixa=useEmailComercial();
 const [aviso,setAviso]=useState('');
 async function copiar(){
  try{
   await navigator.clipboard.writeText(email.endereco);
   setAviso('Endereço copiado.');
  }catch{
   setAviso('Selecione o endereço acima e use a opção Copiar do dispositivo.');
  }
 }
 return <>{email.endereco}
  <div className="com-detail-actions">
   {caixa&&<button type="button" className="btn-outline" disabled={caixa.enviando} onClick={()=>caixa.escrever(email.endereco,fechar)}><Mail size={15} aria-hidden="true"/> Escrever e-mail</button>}
   <button className="btn-outline" type="button" onClick={copiar}><Copy size={15} aria-hidden="true"/> Copiar endereço</button>
  </div>
  <small role="status">{aviso}</small>
 </>;
}
export function ClienteComercial({cliente,propostas,filtro,fechar,abrirAcao,abrirOrc,abrirPedido}){
 const [pagina,setPagina]=useState(1),q=useConsulta('contextoRelacionamento',{clienteId:String(cliente.id),filtro,pagina,tamanho:30}),d=q.d,c=d?.cliente||cliente;
 const vendas=d?.vendas||[],acoes=d?.acoes||[],contatos=d?.timelineContatos||acoes.flatMap(a=>(a.contatos||[]).map(ct=>({...ct,acaoId:a.id}))),ativas=acoes.filter(a=>a.status!=='concluida').sort((a,b)=>String(a.data).localeCompare(String(b.data))),ultima=contatos.slice().sort((a,b)=>String(b.em||b.contatoEm).localeCompare(String(a.em||a.contatoEm)))[0];
 const email=emailDoCliente(d,cliente.id);
 const indisponivel=!d?(q.loading?'Consultando…':'Indisponível'):!d.autorizado?'Acesso restrito':'';
 const fone=numeroWhatsApp(c.celular,c.telefone),mensagem=mensagemWhatsAppComercial({nome:c.nome});
 const abertos=(d?.orcamentos||[]).map(o=>detalharProposta(o,propostas)).filter(o=>o.situacao==='aberto');
 return <Dialogo titulo={c.nome||'Histórico do cliente'} fechar={fechar}><Estado consulta={q}/>
 <div className="com-detail-actions"><button className="btn-primary" disabled={!d?.autorizado} onClick={()=>abrirAcao({...ativas[0],clienteId:c.id,registroRapido:true})}>Registrar contato</button><button className="btn-outline" disabled={!d?.autorizado} onClick={()=>abrirAcao(ativas[0]||{clienteId:c.id})}>Agendar retorno</button><button className="btn-outline" disabled={q.loading} onClick={q.atualizar} aria-label="Atualizar histórico"><RefreshCw size={16}/></button></div>
 {d?.autorizado===false&&<p className="com-alert">Consulta cadastral. Histórico e contatos privados dependem da carteira autorizada.</p>}
 <dl className="com-detail-grid"><div><dt>Responsável pela carteira</dt><dd>{c.responsavel||'Não informado'}</dd></div><div><dt>Telefone / canal</dt><dd>{indisponivel||c.celular||c.telefone||'Não cadastrado'}</dd></div><div><dt>Última compra identificada</dt><dd>{indisponivel||data(cliente.ultimaCompra||vendas[0]?.data)}</dd></div>
  <div><dt>E-mail</dt><dd>{email?<ContatoCliente key={email.endereco} email={email} fechar={fechar}/>:indisponivel||'Sem e-mail válido'}</dd></div>
  <div><dt>Último contato confirmado</dt><dd>{indisponivel||hora(ultima?.em||ultima?.contatoEm)}</dd></div></dl>
 {fone&&d?.autorizado&&<details className="com-form-details"><summary>Preparar mensagem no WhatsApp</summary><p>{mensagem}</p><a href={`https://wa.me/${fone}?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer" className="btn-outline">Revisar no WhatsApp <ArrowUpRight size={15}/></a><p className="com-muted">A abertura não confirma atendimento. Registre o resultado depois da conversa.</p></details>}
 {d?.autorizado&&cliente.frequenciaCompra&&<section className="com-client-summary"><h3>Relacionamento e recompra</h3><p>{cliente.frequenciaCompra.mensagem}</p><p>{cliente.reativacao?.motivo}</p><small>{cliente.reativacao?.criterio} {cliente.reativacao?.coberturaCompleta===false?'Sugestão baseada no histórico disponível, cuja cobertura ainda precisa ser conferida.':''}</small></section>}
 <section className="com-client-summary"><h3>Próximo passo</h3>{indisponivel?<p>{indisponivel}</p>:ativas[0]?<p>{ativas[0].descricao} · {data(ativas[0].data)} · {ativas[0].vendedorNome||ativas[0].atualizadoPor}</p>:<p>Sem próximo passo registrado. Defina um retorno para manter o acompanhamento.</p>}{d?.autorizado&&c.observacao&&<p>{c.observacao}</p>}</section>
 {d?.autorizado&&<><h3>Histórico de compras autorizado</h3><p className="com-muted">{d.paginacao?.total??vendas.length} pedidos disponíveis · cobertura {data(d.coberturaHistorica?.desde)} a {data(d.coberturaHistorica?.ate)}. {d.coberturaHistorica?.completo===false?'Histórico parcial.':'Inclui compras fora do período de vendas selecionado.'}</p>
 <div className="com-history-orders">{vendas.map(o=><button key={o.id} onClick={()=>abrirPedido(o)}><b>O.S. #{o.numero}</b><span>{data(o.data)}</span><strong>{brl(o.valor)}</strong><small>{o.trabalho||(o.itens||[]).map(i=>i.produto).join(' · ')||'Itens não disponíveis'}</small><span className="com-status">{o.elegivelPosVenda?'Entrega concluída':'Consultar andamento'}</span></button>)}</div>{!vendas.length&&<p>Nenhuma compra identificada neste histórico autorizado.</p>}
 {d.paginacao?.paginas>1&&<div className="com-pagination"><button className="btn-outline" disabled={pagina<=1} onClick={()=>setPagina(n=>n-1)}>Anterior</button><span>Página {pagina} de {d.paginacao.paginas}</span><button className="btn-outline" disabled={!d.paginacao.temMais} onClick={()=>setPagina(n=>n+1)}>Próxima</button></div>}
 <h3>Orçamentos em aberto</h3>{!abertos.length&&<p>Nenhum orçamento em aberto neste histórico.</p>}{abertos.map(o=><p key={o.id}><button className="com-link" onClick={()=>abrirOrc(o)}>#{o.numero} · {o.trabalho} · {brl(o.valor)}</button></p>)}
 <details className="com-form-details"><summary>Histórico de contatos ({contatos.length})</summary>{contatos.map((ct,i)=><article className="com-history" key={ct.id||`${ct.acaoId}-${i}`}><b>{RESULTADOS_CONTATO[ct.resultadoContato||ct.resultado]||ct.resultadoContato||ct.resultado||'Contato confirmado'}</b><p>{ct.observacao||ct.nota}</p><small>{hora(ct.em||ct.contatoEm)} · {ct.autor||ct.contatoPor}</small></article>)}{!contatos.length&&<p>Sem contato confirmado no Painel. Edição de tarefas não conta como atendimento.</p>}</details>
 <details className="com-form-details"><summary>Acompanhamentos e observações ({acoes.length})</summary>{acoes.map(a=><article className="com-history" key={a.id}><b>{a.descricao}</b><p>{a.nota||a.estrategia}</p><small>{data(a.data)} · {a.status} · {a.vendedorNome||a.atualizadoPor}</small><button className="com-link" onClick={()=>abrirAcao(a)}>Abrir acompanhamento</button></article>)}</details>
 <p className="com-source-note">Mubisys e ações do Painel · consulta {hora(d.consultadoEm)} · cada pedido mantém seu ID original.</p></>}
 </Dialogo>;
}
export function PedidoComercial({pedido,dados,filtro,fechar,abrirAcao}){
 const q=useConsulta('consultarPedido',{ordemId:String(pedido.id),filtro}),d=q.d,p=d?.pedido||pedido,op=d?.operacao,financeiro=resumoFinanceiroComercial([p],d?.financeiro,new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}))[String(p.numero)];
 const anterior=(dados?.base.acoes||[]).filter(a=>String(a.ordemId)===String(pedido.id)&&a.status!=='concluida'&&a.tipoAcao===(op?.elegivelPosVenda?'pos_venda':'acompanhamento')).sort((a,b)=>String(a.data).localeCompare(String(b.data)))[0];
 return <Dialogo titulo={`O.S. #${p.numero||pedido.numero}`} fechar={fechar}><Estado consulta={q}/><h3>{p.cliente}</h3><p>{p.trabalho||(p.itens||[]).map(i=>i.produto).join(' · ')}</p><div className="com-detail-actions"><button className="btn-primary" disabled={!d} onClick={()=>abrirAcao(anterior||{tipoAcao:op?.elegivelPosVenda?'pos_venda':'acompanhamento',clienteId:String(p.clienteId),cliente:p.cliente,ordemId:String(p.id),vendedorId:p.vendedorId||p.vendedorErpId,vendedorNome:p.vendedorNome||p.vendedor,objetivo:op?.elegivelPosVenda?'Conferir satisfação após entrega':'Acompanhar andamento do pedido',descricao:op?.elegivelPosVenda?'Conferir satisfação e necessidade de ajustes':'Consultar pendências e retornar ao cliente'})}>{anterior?'Abrir acompanhamento existente':op?.elegivelPosVenda?'Programar pós-venda':'Acompanhar pedido'}</button></div>
 {p.motivoValor&&<p className="com-alert">Valor em conferência no Mubisys. Bruto {brl(p.valorBruto)} · Desconto {brl(p.desconto)}.</p>}
 <dl className="com-detail-grid"><div><dt>Venda líquida · cadastro</dt><dd>{brl(p.valor)} · {data(p.data)}</dd></div><div><dt>Situação da operação</dt><dd>{op?.rotuloStatus||(q.loading?'Consultando…':'Indisponível')}</dd></div>{op?.estado==='disponivel'&&<><div><dt>Previsão estimada</dt><dd>{data(op?.previsaoEstimada)}<small>Referência; precisa de confirmação.</small></dd></div><div><dt>Entrega / instalação confirmada</dt><dd>{data(op?.previsaoConfirmada)}<small>{op?.previsaoConfirmada?'Confirmada no fluxo operacional.':'Ainda não confirmada pela operação.'}</small></dd></div><div><dt>Conclusão efetiva</dt><dd>{data(op?.entregaRealEm)}{op?.encerradaERP&&!op?.entregaRealEm&&<small>Baixa ERP não comprova entrega.</small>}</dd></div><div><dt>Próxima providência</dt><dd>{op?.responsavelPCP||'Responsável não informado na fonte PCP'}</dd></div></>}</dl>
 {op?.estado==='sem_vinculo'&&<p className="com-coverage">Pedido sem vínculo por ID confirmado no PCP. Consulte a operação com o número da O.S.; nenhum prazo foi presumido.</p>}{op?.estado==='indisponivel'&&<p className="com-alert">Andamento indisponível. {op.erro||'Tente novamente ou confira o PCP.'}</p>}
 {op?.cancelada&&<p className="com-alert">Pedido cancelado no PCP. Confira a operação antes de comunicar prazo ou programar pós-venda.</p>}
 {op?.pendencias&&<section className="com-client-summary"><h3>Pendências operacionais</h3>{op.pendencias.estado==='nao_informado'?<p className="com-muted">{op.pendencias.motivo||'Pendências de arte, medição e aprovação não estão disponíveis nesta fonte. Consulte o PCP e o Brief.'}</p>:(op.pendencias.itens||[]).map((x,i)=><p key={i}>{x.descricao||x.nome} {x.responsavel&&`· ${x.responsavel}`}</p>)}</section>}
 <details className="com-form-details"><summary>Checklist de passagem para a operação</summary><p className="com-muted">Confira com o escopo e a versão aprovados. Este roteiro não libera produção nem confirma prazo.</p>{['Escopo aprovado e versão do orçamento','Medidas e quantidades conferidas','Materiais e acabamentos','Arte aprovada e responsável pela aprovação','Endereço e contato no local','Prazo validado pela operação'].map(s=><label className="com-check-row" key={s}><input type="checkbox"/>{s}</label>)}<Link className="com-link" to="/brief">Abrir {nomeCompletoSis('brief')} <ArrowUpRight size={14}/></Link><p className="com-muted">Use a O.S. #{p.numero} na consulta. O vínculo automático com o Brief ainda não está confirmado.</p></details>
 {d&&<section className="com-client-summary"><h3>Recebimento do pedido</h3>{financeiro?<p>Recebido {brl(financeiro.recebido)} · saldo {brl(financeiro.saldo)}</p>:<p className="com-muted">Conciliação a conferir. O valor vendido não comprova recebimento.</p>}</section>}
 {d?.financeiro?.estado==='indisponivel'&&<p className="com-alert">Financeiro indisponível: {d.financeiro.erro||'não foi possível conferir a fonte'}. Recebimento não é presumido pelo valor da venda.</p>}
 {d&&<p className="com-source-note">Fonte: {op?.fonte||'PCP'} · atualizado {hora(op?.atualizadoEm)} · consulta {hora(d?.consultadoEm)}. Andamento consultado pelo ID do pedido; financeiro usa títulos conciliados existentes.</p>}</Dialogo>;
}
