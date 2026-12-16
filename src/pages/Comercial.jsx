import {useEffect,useMemo,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Plus,RefreshCw,ArrowUpRight,Target,Search,Settings,ChevronRight,Grid2X2,CalendarDays,CalendarCheck,Lightbulb,TrendingUp,FileText,Clock,AlertCircle,SlidersHorizontal,WalletCards} from 'lucide-react';
import {BotaoPDF} from '../components/ui.jsx';
import {chamarComercial} from '../services/comercial.js';
import {ymdLocal} from '../lib/format.js';
import {podeAbrir} from '../lib/sessao.js';
import {doSistema,nomeCompletoSis} from '../lib/sistemas.js';
import {iconeDoSistema} from '../components/iconesDosSistemas.js';
import ConsultaClientes from '../components/ConsultaClientes.jsx';
import {clienteCorresponde} from '../../supabase/functions/_shared/consulta-clientes.mjs';
import {resumoFinanceiroComercial} from '../lib/calc/financeiroComercial.js';
import ComercialDicas from '../components/ComercialDicas.jsx';
import AtalhosNf from '../components/comercial/AtalhosNf.jsx';
import Dialogo from '../components/comercial/DialogoComercial.jsx';
import AcaoForm from '../components/comercial/AcaoComercial.jsx';
import MetaResumo from '../components/comercial/MetaComercial.jsx';
import {ConfigForm,MetaForm} from '../components/comercial/FormulariosMetasComerciais.jsx';
import {ClienteComercial,PedidoComercial} from '../components/comercial/ConsultasComercial.jsx';
import ProdutosComerciais,{FichaProduto} from '../components/comercial/ProdutosComerciais.jsx';
import RelacionamentoComercial from '../components/comercial/RelacionamentoComercial.jsx';
import PosVendaComercial from '../components/comercial/PosVendaComercial.jsx';
import RotinaComercial from '../components/comercial/RotinaComercial.jsx';
import {buscarNegociacoes,filtrosNegociacao,detalharProposta,validadeOrcamento,diasSemContato,filtrarOrcamentos,FILTROS_ORCAMENTOS,filtrarFilaPrioridades} from '../lib/calc/apresentacaoComercial.js';
import {BRIEFING_CAMPOS,MOTIVOS_PERDA} from '../../supabase/functions/_shared/relacionamento-comercial.mjs';
import AtualizacaoComercial from '../components/comercial/AtualizacaoComercial.jsx';
import './comercial.css';
import '../components/comercial/comercial-relacionamento.css';
import './comercial-workspace.css';
const ABAS=[['painel','Meu painel'],['orcamentos','Orçamentos'],['prospeccao','Prospecção'],['pos_venda','Pós-venda'],['clientes','Meus clientes']];
const GRUPOS_COMERCIAL=[['painel','Meu dia',['painel']],['orcamentos','Negociações',['orcamentos','prospeccao']],['clientes','Clientes',['clientes']],['pos_venda','Pós-venda',['pos_venda']]];
const IconeBrief=iconeDoSistema(doSistema('brief'));
const brl=c=>c==null?'Não disponível':(c/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const valor=v=>v==null?null:Math.round(v*100);
const colunasPedidos=['O.S. / aprovação','Cliente / vendedora','Valor líquido','Sinal registrado','Recebido','Saldo conciliado','Andamento'];
const data=d=>d?d.slice(0,10).split('-').reverse().join('/'):'Não informado';
const hora=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?data(d):d?new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Não disponível';
const status=o=>o.situacaoLocal?`Encerrado como ${o.situacaoLocal==='ganho'?'ganho':'perdido'} no Painel`:({aberto:'Em aberto',ganho:o.statusErp&&o.statusErp.trim().toUpperCase()!=='APROVADO'?`Convertido em O.S. · ${o.statusErp}`:'Aprovado',perdido:'Perdido / cancelado',conferir:'A conferir no Mubisys'}[o.situacao]||o.statusErp||'A conferir');
function Lista({colunas,linhas,vazio='Nenhum registro neste recorte.'}){
 return linhas.length?<div className={`com-table-wrap ${colunas===colunasPedidos?'com-order-list':''}`}><table className="com-table"><thead><tr>{colunas.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{linhas.map((l,i)=><tr key={l.id||i}>{l.cells.map((c,j)=><td key={j} data-label={colunas===colunasPedidos?colunas[j]:undefined}>{c}</td>)}</tr>)}</tbody></table></div>:<div className="com-empty">{vazio}</div>;
}
export default function Comercial({sessao,integrada=false}){
 // Troca de pessoa, carteira ou permissão encerra consultas e formulários antigos.
 const chaveSessao=JSON.stringify([sessao?.usuario,sessao?.master,sessao?.permissoes||[],sessao?.vendedorId]);
 return <ComercialTela key={chaveSessao} sessao={sessao} integrada={integrada}/>;
}
function ComercialTela({sessao,integrada}){
 const [params,setParams]=useSearchParams(),hoje=ymdLocal(new Date());
 const fimMes=new Date(Number(hoje.slice(0,4)),Number(hoje.slice(5,7)),0).getDate();
 const filtro=useMemo(()=>({de:params.get('de')||hoje.slice(0,7)+'-01',ate:params.get('ate')||hoje.slice(0,7)+'-'+fimMes,vendedor:params.get('vendedor')||'',equipe:params.get('equipe')||'',comparacao:params.get('comparacao')||'equivalente'}),[params,hoje,fimMes]);
 const atalhos=useRef(null);
 useEffect(()=>{
   function fecharFora(e){
     const menu=atalhos.current;
     if(menu?.open&&!menu.contains(e.target))menu.open=false;
   }
   document.addEventListener('pointerdown',fecharFora);
   document.addEventListener('focusin',fecharFora);
   return ()=>{
     document.removeEventListener('pointerdown',fecharFora);
     document.removeEventListener('focusin',fecharFora);
   };
 },[]);
 const [filtrosAbertos,setFiltrosAbertos]=useState(false);
 const chave=JSON.stringify(filtro),abaSolicitada=params.get('aba'),aba=abaSolicitada==='relacionamento'?(params.get('relacao_tipo')==='pos_venda'||params.get('pos_venda')==='1'?'pos_venda':'prospeccao'):ABAS.some(a=>a[0]===abaSolicitada)?abaSolicitada:'painel';
 const [carga,setCarga]=useState(null),[erro,setErro]=useState(''),[carregando,setCarregando]=useState(true),[revisao,setRevisao]=useState(0),[modal,setModal]=useState(null);
 const dados=carga?.chave===chave?carga.dados:null,r=dados?.relatorio;
 const financeiro=useMemo(()=>resumoFinanceiroComercial(r?.vendas||[],dados?.financeiro,hoje),[r,dados,hoje]);
 const alterar=(patch,opcoes)=>{const p=new URLSearchParams(params);Object.entries(patch).forEach(([k,v])=>v?p.set(k,v):p.delete(k));setParams(p,opcoes);setModal(null);};
 useEffect(()=>{if(abaSolicitada==='relacionamento'){const p=new URLSearchParams(params);p.set('aba',aba);setParams(p,{replace:true});}},[abaSolicitada,aba,params,setParams]);
 useEffect(()=>{const ctl=new AbortController();setCarregando(true);setErro('');chamarComercial('painel',{filtro:JSON.parse(chave),projecao:'central-v1'},ctl.signal).then(d=>{if(!ctl.signal.aborted)setCarga({chave,dados:d});}).catch(e=>{if(ctl.signal.aborted)return;if([401,403].includes(e.status)){setCarga(null);setModal(null);}setErro(e.message);}).finally(()=>{if(!ctl.signal.aborted)setCarregando(false);});return()=>ctl.abort();},[chave,revisao]);
 const busca=params.get(`busca_${aba}`)||'';
 const {fase,situacao}=filtrosNegociacao(params.get('fase_orcamentos'),params.get('situacao_orcamentos'));
 function filtrarNegociacao(novaFase,novaSituacao,prioridade){
  const f=filtrosNegociacao(novaFase,novaSituacao,prioridade);
  alterar({fase_orcamentos:f.fase,situacao_orcamentos:f.situacao},{replace:prioridade==='situacao'});
 }
 const setBusca=v=>{const p=new URLSearchParams(params);v?p.set(`busca_${aba}`,v):p.delete(`busca_${aba}`);setParams(p,{replace:true});};

 function datasPeriodo(tipo){const d=new Date(hoje+'T12:00:00');if(tipo==='anterior')d.setMonth(d.getMonth()-1,1);const ano=d.getFullYear(),mes=String(d.getMonth()+1).padStart(2,'0');return {de:tipo==='ano'?`${ano}-01-01`:`${ano}-${mes}-01`,ate:tipo==='ano'?`${ano}-12-31`:`${ano}-${mes}-${new Date(ano,d.getMonth()+1,0).getDate()}`};}
 const periodo=tipo=>alterar(datasPeriodo(tipo));
 const periodoAtivo=tipo=>{const d=datasPeriodo(tipo);return d.de===filtro.de&&d.ate===filtro.ate;};
 const abrirAcao=a=>{const original=a?.id?dados?.base.acoes.find(x=>String(x.id)===String(a.id)):null;setModal({tipo:a?.origem==='mesa'?'legado':'acao',a:original?{...original,...a}:a});};
 const fecharModal=()=>{if(modal?.voltar){setModal(modal.voltar);return;}setModal(null);if(params.has('acao')||params.has('orcamento')){const p=new URLSearchParams(params);p.delete('acao');p.delete('orcamento');p.delete('contato');setParams(p,{replace:true});}};
 const renovar=()=>{fecharModal();setRevisao(n=>n+1);};
 const [erroVinculo,setErroVinculo]=useState('');
 const idAcao=params.get('acao'),idOrcamento=params.get('orcamento'),confirmarContato=params.get('contato')==='1';
 useEffect(()=>{
  setErroVinculo('');
  if(!dados)return;
  if(idAcao){
   const a=dados.base.acoes.find(x=>String(x.id)===idAcao);
   if(a)setModal({tipo:a.origem==='mesa'?'legado':'acao',a});
   else setErroVinculo('Atividade não localizada na carteira selecionada. Confira a vendedora e o vínculo original.');
  }else if(idOrcamento){
   const o=dados.base.orcamentos.find(x=>String(x.id)===idOrcamento);
   if(o){
    const a=dados.base.acoes.filter(x=>x.origem!=='mesa'&&String(x.orcamentoId)===idOrcamento&&String(x.clienteId)===String(o.clienteId)&&x.status!=='concluida').sort((a,b)=>String(a.data).localeCompare(String(b.data)))[0];
    setModal({tipo:'acao',a:{...a,orcamentoId:o.id,clienteId:o.clienteId,registroRapido:confirmarContato}});
   }else setErroVinculo('Orçamento não localizado na carteira autorizada.');
  }
 },[dados,idAcao,idOrcamento,confirmarContato]);
 const detalhe=(titulo,itens,tipo,periodo=filtro)=>setModal({tipo:'lista',titulo,itens,conteudo:tipo,periodo});

 function abrirPedido(p){setModal({tipo:'pedido',p});}
 function linhasOs(xs){return xs.map(o=>{const sinal=o.sinalPago==null||o.sinalPago===''?null:Number(o.sinalPago),f=financeiro[String(o.numero)];return {id:o.id,cells:[<div key="n"><button className="com-link" onClick={()=>abrirPedido(o)}>#{o.numero}</button><small>{data(o.data)}</small></div>,<div key="c"><button className="com-link" onClick={()=>abrirCliente(clientes.find(c=>String(c.id)===String(o.clienteId))||{id:o.clienteId,nome:o.cliente})}>{o.cliente}</button><small>{o.vendedor||'Responsável não informado'}</small></div>,brl(o.centavos??valor(o.valor)),<span key="s" className={`com-signal ${sinal>0?'is-paid':''}`}>{!Number.isFinite(sinal)||sinal==null?'Não informado':sinal===0?'Sem sinal':brl(valor(sinal))}</span>,f?brl(valor(f.recebido)):'A conferir',f?brl(valor(f.saldo)):'A conferir',<button key="a" className="com-link" onClick={()=>abrirPedido(o)}>Consultar pedido</button>]};});}
 function abrirCliente(c){setModal({tipo:'cliente',c});}
 function abrirOrc(o){setModal({tipo:'orcamento',o:detalharProposta(o,r?.propostasDisponiveis)});}
 function prepararOrcamento(o,abrirBriefing=false,registroRapido=false){
  const ids=o.orcamentoIds||[String(o.id)];
  const anteriores=dados.base.acoes.filter(a=>a.origem!=='mesa'&&String(a.clienteId)===String(o.clienteId)&&ids.includes(String(a.orcamentoId))).sort((a,b)=>String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
  const ativa=anteriores.find(a=>a.id===o.proximaAcao?.id&&a.status!=='concluida')||anteriores.find(a=>a.status!=='concluida'),brief=anteriores.find(a=>Object.keys(a.briefing||{}).length);
  abrirAcao({...ativa,clienteId:o.clienteId,orcamentoId:ativa?.orcamentoId||o.id,briefing:ativa?.briefing&&Object.keys(ativa.briefing).length?ativa.briefing:brief?.briefing||{},abrirBriefing,registroRapido});
 }
 function briefingOrcamento(o){return dados.base.acoes.filter(a=>String(a.clienteId)===String(o.clienteId)&&(o.orcamentoIds||[String(o.id)]).includes(String(a.orcamentoId))&&Object.keys(a.briefing||{}).length).sort((a,b)=>String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)))[0];}
 const clientes=r?.clientes||[];
 const calendario=['calendario-empresa','agenda','reunioes'].find(m=>podeAbrir(m,sessao));
 const retornoComercial={origemComercial:true,filtrosComercial:params.toString()};
 return <div className="comercial com-modern">
 <h1 className="com-titulo-pagina">{integrada?'Visão geral':'Comercial'}</h1>
 <div className="com-rotina-topo sem-impressao">
   <div className="com-rotina-acoes">
     <button className="btn-outline com-recarregar" aria-label="Atualizar" title="Atualizar" onClick={()=>setRevisao(n=>n+1)} disabled={carregando}><RefreshCw size={16} aria-hidden="true"/></button>
     <button className="btn-primary" onClick={()=>setModal({tipo:'novo'})}><Plus size={18} aria-hidden="true"/>Novo orçamento</button>
   </div>
   <AtalhosNf/>
   <details className="com-tools-drawer sem-impressao"
     ref={atalhos}
     onKeyDown={e=>{
       if(e.key==='Escape'&&e.currentTarget.open){
         e.currentTarget.open=false;
         e.currentTarget.querySelector('summary').focus();
       }
     }}>
     <summary><Grid2X2 size={16} aria-hidden="true"/>Mais atalhos <ChevronRight size={14} aria-hidden="true"/></summary><nav className="com-shortcuts sem-impressao" aria-label="Atalhos da rotina comercial"
       onClick={e=>{if(e.target.closest('a,button'))e.currentTarget.closest('details').open=false;}}>
 {calendario&&<Link className="com-shortcut com-shortcut-calendar" state={retornoComercial} to={`/${calendario}?mes=${filtro.de.slice(0,7)}`}><CalendarDays size={18} aria-hidden="true"/><span>Calendário</span><ChevronRight size={14} aria-hidden="true"/></Link>}
 {!integrada&&podeAbrir('compromissos',sessao)&&<Link className="com-shortcut com-shortcut-appointments" state={retornoComercial} to="/compromissos"><CalendarCheck size={18} aria-hidden="true"/><span>Compromissos</span><ChevronRight size={14} aria-hidden="true"/></Link>}
 {!integrada&&podeAbrir('contas-atrasadas',sessao)&&<Link className="com-shortcut com-shortcut-payments" state={retornoComercial} to="/contas-atrasadas"><WalletCards size={18} aria-hidden="true"/><span>Pagamentos atrasados</span><ChevronRight size={14} aria-hidden="true"/></Link>}
 {!integrada&&<Link className="com-shortcut com-shortcut-brief" to="/brief" aria-label={`${nomeCompletoSis('brief')}`}><IconeBrief size={18} aria-hidden="true"/><span>{nomeCompletoSis('brief')}</span><ArrowUpRight size={14} aria-hidden="true"/></Link>}
 <button className="com-shortcut com-shortcut-tips" onClick={()=>setModal({tipo:'dicas'})}><Lightbulb size={18} aria-hidden="true"/><span>Dicas de produtos</span><ChevronRight size={14} aria-hidden="true"/></button>
 </nav></details>
 </div>
 <div className="com-rotina-barra">
 <nav className="com-tabs sem-impressao" aria-label="Área Comercial">{GRUPOS_COMERCIAL.map(([id,nome,ids])=><button key={id} aria-current={ids.includes(aba)?'page':undefined} onClick={()=>alterar({aba:ids.includes(aba)?aba:id})}>{nome}</button>)}</nav>
 <details className="com-filter-panel sem-impressao" open={filtrosAbertos} onToggle={e=>setFiltrosAbertos(e.currentTarget.open)}><summary><SlidersHorizontal size={16} aria-hidden="true"/><b>{aba==='pos_venda'?'Carteira e filtros gerais':'Período e filtros'}</b><span>{aba==='pos_venda'?'Pós-venda usa recorte próprio':`${data(filtro.de)} a ${data(filtro.ate)}`}</span><ChevronRight size={15} aria-hidden="true"/></summary><section className="com-filters" aria-label="Filtros do Comercial"><div className="com-presets"><button aria-pressed={periodoAtivo('atual')} onClick={()=>periodo('atual')}>Mês atual</button><button aria-pressed={periodoAtivo('anterior')} onClick={()=>periodo('anterior')}>Mês anterior</button><button aria-pressed={periodoAtivo('ano')} onClick={()=>periodo('ano')}>Ano</button></div><label>De<input aria-label="Data inicial" type="date" value={filtro.de} onChange={e=>alterar({de:e.target.value})}/></label><label>Até<input aria-label="Data final" type="date" value={filtro.ate} onChange={e=>alterar({ate:e.target.value})}/></label>{dados?.escopo.gestor&&<><label>Vendedora<select value={filtro.vendedor} onChange={e=>alterar({vendedor:e.target.value})}><option value="">Toda a equipe</option>{dados.catalogo.vendedores.map(v=><option key={v.id} value={v.id}>{v.nome}</option>)}</select></label><label>Equipe<select value={filtro.equipe} onChange={e=>alterar({equipe:e.target.value})}><option value="">Todas</option>{(dados.config.equipes||[]).map(e=><option key={e.id} value={e.id}>{e.nome}</option>)}</select></label></>}<BotaoPDF titulo="Salvar esta visão e seus filtros em PDF"/></section></details>
 </div>
 {GRUPOS_COMERCIAL.find(g=>g[2].includes(aba))?.[2].length>1&&<nav className="com-subtabs sem-impressao" aria-label="Seções da área">{ABAS.filter(([id])=>GRUPOS_COMERCIAL.find(g=>g[2].includes(aba))[2].includes(id)).map(([id,nome])=><button key={id} aria-current={aba===id?'page':undefined} onClick={()=>alterar({aba:id})}>{nome}</button>)}</nav>}
 <div className="com-context com-rotina-contexto"><span><span className="com-somente-impressao">{data(filtro.de)} a {data(filtro.ate)} · </span>{dados?.catalogo.vendedores.find(v=>v.id===(filtro.vendedor||dados.escopo.vendedorId))?.nome||'Visão consolidada'}{filtro.equipe?` · ${dados?.config.equipes?.find(e=>e.id===filtro.equipe)?.nome||'Equipe selecionada'}`:''}</span><AtualizacaoComercial dados={dados}/></div>
 {erro&&<div role="alert" className="com-alert">{erro} {dados?'Últimos dados válidos mantidos abaixo.':''}
  <button onClick={()=>setRevisao(n=>n+1)}>Tentar novamente</button>
  {!dados&&(filtro.vendedor||filtro.equipe)&&<button onClick={()=>alterar({vendedor:'',equipe:'',acao:'',orcamento:'',contato:''},{replace:true})}>Voltar à minha carteira</button>}
 </div>}
 {erroVinculo&&<div role="alert" className="com-alert">{erroVinculo} <button onClick={()=>alterar({acao:'',orcamento:'',contato:''},{replace:true})}>Continuar sem este atalho</button></div>}
 {carregando&&<p role="status">Conferindo suas informações…</p>}
 {dados&&<>
 {!r.completo&&<div className="com-alert"><b>Apuração parcial.</b> {r.incompletas?`${r.incompletas} O.S. sem tipo ou valor confirmado ficaram fora do realizado.`:'A cobertura deste período ainda precisa ser confirmada.'} Os números abaixo representam somente os registros verificáveis.</div>}
 {r.valoresAConferir?.length>0&&<details className="com-card com-method">
  <summary>Conferir valores de O.S. no Mubisys ({r.valoresAConferir.length})</summary>
  <ul>{r.valoresAConferir.map(o=><li key={o.numero}>O.S. #{o.numero} · {o.motivo==='desconto_superior'?'Desconto maior que o bruto':'Líquido negativo'} · Bruto {brl(valor(o.bruto))} · Desconto {brl(valor(o.desconto))}</li>)}</ul>
 </details>}
 {!r.orcamentosCompletos&&aba==='orcamentos'&&params.get('visaoOrc')==='periodo'&&<div className="com-alert">O histórico de orçamentos não cobre todo este período. A lista mostra os registros disponíveis; o total de propostas fica indisponível.</div>}
 {aba==='painel'&&<>
 <div className="com-kpis">{[
 ['Vendas aprovadas',brl(r.valor),r.pedidos==null?'Quantidade a conferir':`${r.pedidos} pedidos · pela data de aprovação`,'sales',TrendingUp,()=>detalhe('Vendas que compõem o total',r.vendas,'vendas')],
 ['Sem próximo passo',filtrarFilaPrioridades(r,'sem_acao').length,'Propostas abertas sem retorno combinado','quotes',FileText,()=>alterar({rotina:'sem_acao'})],
 ['Retornos de hoje',filtrarFilaPrioridades(r,'hoje').length,'Oportunidades e atividades com retorno hoje','today',Clock,()=>alterar({rotina:'hoje'})],
 ['Retornos atrasados',filtrarFilaPrioridades(r,'atrasadas').length,filtrarFilaPrioridades(r,'atrasadas').length?'Oportunidades e atividades atrasadas':'Nenhum atraso registrado',filtrarFilaPrioridades(r,'atrasadas').length?'late':'clear',AlertCircle,()=>alterar({rotina:'atrasadas'})]
 ].map(([l,v,s,tom,Icone,fn])=><button key={l} className={`com-kpi com-kpi-${tom}`} onClick={fn}><span><Icone size={17} aria-hidden="true"/>{l}<ArrowUpRight size={14} aria-hidden="true"/></span><strong>{v}</strong><small>{s}</small></button>)}</div>
 {r.criterioVendas==='aprovacao'&&<div className="com-context"><span>O.S. normais + retrabalhos: <b>{brl(r.totalOS.valor)}</b> · {r.totalOS.pedidos==null?'Quantidade a conferir':r.totalOS.pedidos+' O.S.'}</span><button className="com-link" onClick={()=>detalhe('Retrabalhos no período',r.retrabalhos.registros,'vendas')}>Retrabalho: {brl(r.retrabalhos.valor)} · {r.retrabalhos.pedidos} O.S. · separado das vendas</button></div>}
 <div className="com-workspace">
 <RotinaComercial key={revisao} r={r} dados={dados} filtro={filtro} abrirAcao={abrirAcao} abrirOrc={abrirOrc} abrirCliente={abrirCliente} grupoInicial={params.get('rotina')||'todas'} aoGrupo={g=>alterar({rotina:g})}/>
 <aside className="com-workspace-side" aria-label="Meta e apoio à venda"><section className="com-card com-goal"><div className="com-section-head"><h2><Target size={19}/> Meta do período</h2><button className="com-link" onClick={()=>alterar({aba:'metas'})}>Ver meta <ChevronRight size={15}/></button></div><MetaResumo r={r} dados={dados} abrirVendas={xs=>detalhe('Pedidos consultados na meta',xs,'vendas')} cadastrar={dados.escopo.gestor?id=>setModal({tipo:'meta',vendedor:id}):null}/><div className="com-rhythm"><span>Ticket médio <b>{brl(r.ticket)}</b></span><button className="com-link" onClick={()=>alterar({aba:'vendas'})}>Ver comparativos <ArrowUpRight size={14}/></button></div></section>
 <ComercialDicas compacto onAbrir={()=>setModal({tipo:'dicas'})}/>
 </aside></div>
 </>}
 {aba==='prospeccao'&&<RelacionamentoComercial dados={dados} resumo={r} abrirCliente={abrirCliente} abrirAcao={abrirAcao}/>}
 {aba==='pos_venda'&&<PosVendaComercial filtro={filtro} abrirPedido={abrirPedido} abrirAcao={abrirAcao} dados={dados} revisao={revisao}/>}
 {aba==='orcamentos'&&<OrcamentosComerciais r={r} filtro={filtro} dados={dados} modo={params.get('visaoOrc')||'trabalho'} alterar={alterar} busca={busca} setBusca={setBusca} situacao={situacao} setSituacao={v=>filtrarNegociacao(fase,v,'situacao')} abrirOrc={abrirOrc} fase={fase} setFase={v=>filtrarNegociacao(v,situacao,'fase')}/>}
 {aba==='clientes'&&<><ConsultaClientes clientesAutorizados={clientes} abrirCliente={abrirCliente}/><CarteiraComercial abrirAcao={abrirAcao} clientes={clientes} cobertura={dados.base.coberturaHistorica} modo={params.get('carteira')||'historico'} alterar={alterar} busca={busca} setBusca={setBusca} abrirCliente={abrirCliente}/></>}
 <details className="com-card com-method"><summary>Fontes e critérios de cálculo</summary><p>{r.criterio}. Cada O.S. entra uma vez pelo ID; orçamentos aprovados e notas não são somados novamente às vendas.</p>{dados.avisos.map(a=><p key={a}>{a}</p>)}<ul>{Object.entries(dados.fontes).map(([nome,v])=><li key={nome}>{{orcamentos:'Orçamentos',ordens:'Pedidos recentes',crm_clientes:'Carteira de clientes',comercial_catalogo:'Vendedores e produtos',status:'Sincronização',historico_status:'Histórico de pedidos'}[nome]||nome}: {hora(v.atualizadoEm)}</li>)}</ul><p>Os registros de próxima ação ficam no Painel. A falta de resposta é um alerta, não uma confirmação de contato ou envio.</p>{dados.escopo.gestor&&<button className="btn-outline sem-impressao" onClick={()=>setModal({tipo:'config'})}><Settings size={16}/>Ajustar rotina e calendário</button>}</details>
 </>}
 {modal?.tipo==='acao'&&dados&&<AcaoForm key={JSON.stringify([modal.a?.id,modal.a?.clienteId,modal.a?.orcamentoId])} inicial={modal.a} dados={dados} filtro={filtro} salvo={renovar} fechar={fecharModal}/>}
 {modal?.tipo==='meta'&&dados&&<MetaForm dados={dados} filtro={{...filtro,vendedor:modal.vendedor||filtro.vendedor,de:modal.mes?modal.mes+'-01':filtro.de}} salvo={renovar} fechar={fecharModal}/>}
 {modal?.tipo==='config'&&dados&&<ConfigForm dados={dados} filtro={filtro} salvo={renovar} fechar={fecharModal}/>}
 {modal?.tipo==='legado'&&<Dialogo titulo="Retorno da mesa de orçamentos" fechar={fecharModal}><h3>{modal.a.cliente}</h3><p>{modal.a.descricao} · {data(modal.a.data)}</p><p>Este retorno já existe na mesa. Edite, reagende ou conclua no registro original para manter um único acompanhamento.</p><Link className="btn-primary" to={`/orcamentos/mesa?${new URLSearchParams({...filtro,aba:'agenda',vendedoraNome:modal.a.vendedorNome||''}).toString()}`}>Conferir retorno na mesa</Link></Dialogo>}
 {modal?.tipo==='novo'&&<Dialogo titulo="Novo orçamento no Mubisys" fechar={fecharModal}><p>A criação e a edição continuam no Mubisys. A API disponível permite consultar orçamentos, mas não gravá-los.</p><ol><li>Abra o Mubisys com seu acesso.</li><li>Entre em Orçamentos e escolha Novo.</li><li>Após salvar, o orçamento aparecerá aqui na próxima sincronização.</li></ol><a className="btn-primary" href="https://mubisys.com/" target="_blank" rel="noopener noreferrer">Abrir Mubisys <ArrowUpRight size={16}/></a></Dialogo>}
   {modal?.tipo==='lista'&&<Dialogo titulo={modal.titulo} fechar={fecharModal}><p className="com-muted">{modal.periodo?.semPeriodo?'Registros sem data de cadastro ou envio válida; o período de origem não está confirmado':modal.periodo?.rotina?`Pendências atuais até ${data(r?.hoje)} · inclui meses anteriores`:`${data(modal.periodo?.de||filtro.de)} a ${data(modal.periodo?.ate||filtro.ate)}`} · vendedora e equipe do indicador.</p>{modal.conteudo==='vendas'?<Lista colunas={colunasPedidos} linhas={linhasOs(modal.itens)}/>:modal.conteudo==='orcamentos'?<Lista colunas={['Orçamento','Cliente','Valor','']} linhas={modal.itens.map(o=>({id:o.id,cells:[o.numero,o.cliente,brl(valor(o.valor)),<button key="a" className="com-link" onClick={()=>abrirOrc(o)}>Abrir</button>]}))}/>:<Lista colunas={['Cliente','Próxima ação','Data','']} linhas={modal.itens.map(a=>({id:a.id,cells:[a.cliente,a.descricao,data(a.data),<button key="a" className="com-link" onClick={()=>abrirAcao(a)}>Editar / concluir</button>]}))}/>}</Dialogo>}
 {modal?.tipo==='orcamento'&&<Dialogo titulo={`Orçamento #${modal.o.numero}`} fechar={fecharModal}><div className="com-detail"><h3>{modal.o.cliente}</h3><p>{modal.o.trabalho}</p><b>{brl(valor(modal.o.valor))}</b>{modal.o.motivoValor&&<p className="com-alert">Confira o bruto e o desconto no Mubisys antes de usar este orçamento.</p>}<p>{status(modal.o)} · {modal.o.vendedorNome}</p><p>Cadastro: {data(modal.o.dataCadastro||modal.o.dataEnvio)} · Envio confirmado: {data(modal.o.envioConfirmadoEm)}</p><p>Validade: {modal.o.validade?`${modal.o.validade} dias a partir do cadastro`:'não informada'}</p><p>Último contato confirmado: {hora(modal.o.ultimoContato||modal.o.ultimaAcao?.contatoEm)} · Próxima ação: {data(modal.o.proximaAcao?.data||modal.o.acompanhamento?.proximoToque)}</p><p>{modal.o.proximaAcao?.descricao}</p><p>Previsão de decisão: {data(modal.o.ultimaAcao?.decisao)} · Pendências: {modal.o.ultimaAcao?.pendencias||'Não registradas'}</p><p>{modal.o.acompanhamento?.nota}</p><p>Motivo da perda: {modal.o.motivoErp||MOTIVOS_PERDA[modal.o.ultimaAcao?.motivoPerda]||'Não registrado'}</p>{(modal.o.revisoes||modal.o.versoes||[]).length>1&&<details className="com-form-details"><summary>Versões vinculadas da negociação</summary>{(modal.o.revisoes||modal.o.versoes).map(v=><p key={v.id}>#{v.numero||v.id} · revisão {v.revisao||'não informada'} · {brl(valor(v.valor))}</p>)}</details>}<p>Bruto {brl(valor(modal.o.valorBruto))} − desconto {brl(valor(modal.o.desconto))}</p><div className="com-detail-actions"><button className="btn-primary" onClick={()=>prepararOrcamento(modal.o)}>Combinar próximo passo</button><button className="btn-outline" onClick={()=>prepararOrcamento(modal.o,false,true)}>Registrar contato</button></div><button className="btn-outline" onClick={()=>prepararOrcamento(modal.o,true)}>Briefing do trabalho</button>{briefingOrcamento(modal.o)&&<details className="com-form-details"><summary>Consultar briefing registrado</summary><dl>{Object.entries(briefingOrcamento(modal.o).briefing).filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{BRIEFING_CAMPOS[k]||k}</dt><dd>{v}</dd></div>)}</dl></details>}<details className="com-form-details"><summary>Consultar produtos e orientações</summary><ProdutosComerciais dados={dados} busca={params.get('busca_ficha')||''} setBusca={v=>{const p=new URLSearchParams(params);v?p.set('busca_ficha',v):p.delete('busca_ficha');setParams(p,{replace:true});}} abrirProduto={p=>setModal({tipo:'produto',p,voltar:modal})}/><ComercialDicas buscaInicial={modal.o.trabalho} enxuto/></details><button className="btn-outline" disabled={!clientes.some(c=>c.id===modal.o.clienteId)} onClick={()=>abrirCliente(clientes.find(c=>c.id===modal.o.clienteId)||{...dados.base.clientes.find(c=>c.id===modal.o.clienteId),vendas:[],orcamentos:[],acoes:[]})}>Histórico do cliente</button><a href="https://mubisys.com/" target="_blank" rel="noopener noreferrer" className="com-link">Consultar / editar no Mubisys</a><p className="com-muted">Use o número acima na busca do ERP. A atualização depende da sincronização.</p></div></Dialogo>}
 {modal?.tipo==='cliente'&&<ClienteComercial key={modal.c.id} cliente={modal.c} propostas={r?.propostasDisponiveis} filtro={filtro} fechar={fecharModal} abrirAcao={abrirAcao} abrirOrc={abrirOrc} abrirPedido={abrirPedido}/>}
 {modal?.tipo==='pedido'&&<PedidoComercial key={modal.p.id} pedido={modal.p} dados={dados} filtro={filtro} fechar={fecharModal} abrirAcao={abrirAcao}/>}
 {modal?.tipo==='produto'&&dados&&<FichaProduto key={modal.p.id} produto={modal.p} dados={dados} filtro={filtro} fechar={fecharModal} atualizado={()=>{const voltar=modal.voltar;setRevisao(n=>n+1);setModal(voltar||null);}} abrirProduto={p=>setModal({tipo:'produto',p,voltar:modal.voltar||modal})}/>}
 {modal?.tipo==='dicas'&&<Dialogo titulo="Dicas de produtos" fechar={fecharModal}><ComercialDicas/></Dialogo>}
 {modal?.tipo==='checklist'&&<Dialogo titulo="O que confirmar antes de orçar" fechar={fecharModal}><p>Roteiro para a conversa; não altera o orçamento.</p><Checklist/></Dialogo>}
 </div>;
}
function Checklist(){const [tipo,setTipo]=useState('visual');const comum=['Medidas e quantidade, com unidade','Material e acabamento','Uso interno ou externo','Arte: pronta ou criação','Local, transporte e prazo desejado'];const extras={visual:['Instalação e acesso ao local','Estrutura de fixação','Iluminação e ponto elétrico'],impresso:['Formato, faces e cores','Tiragem e prova de aprovação'],servico:['Escopo e condições do local','Equipe e janela de execução']};return <div className="com-form"><label>Tipo de solução<select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="visual">Comunicação visual / instalação</option><option value="impresso">Material impresso</option><option value="servico">Serviço</option></select></label>{[...comum,...extras[tipo]].map(x=><label key={x}><input type="checkbox"/>{x}</label>)}</div>;}

function CarteiraComercial({clientes,cobertura,modo,alterar,busca,setBusca,abrirCliente,abrirAcao}){
 const visoes=[['historico','Já compraram',c=>c.temCompraHistorica],['atual','Carteira atual',c=>c.naCarteira],['negociacao','Com propostas abertas',c=>c.orcamentos.some(o=>o.situacao==='aberto')],['reativar','Para reativar',c=>c.reativacao?.sugerida===true],['sem_contato','Sem retorno',c=>!c.proximoContato],['todos','Todos autorizados',()=>true]];
 const selecionada=visoes.find(v=>v[0]===modo)||visoes[0];
 const lista=clientes.filter(selecionada[2]).filter(c=>clienteCorresponde(c,busca)).sort((a,b)=>String(b.ultimaCompra||'').localeCompare(String(a.ultimaCompra||''))||a.nome.localeCompare(b.nome,'pt-BR'));
 const [limite,setLimite]=useState(30);useEffect(()=>setLimite(30),[modo,busca,clientes]);
 return <section className="com-card"><div className="com-section-head"><div><p className="com-eyebrow">RELACIONAMENTOS QUE CONTINUAM</p><h2>Meus clientes</h2><p className="com-muted">Quem já comprou com a vendedora selecionada continua aqui, mesmo sem compra neste mês. O período filtra apenas o valor vendido.</p></div></div>
 <div className="com-priority-filters sem-impressao" role="group" aria-label="Origem dos clientes">{visoes.map(([id,nome,teste])=><button key={id} aria-pressed={selecionada[0]===id} onClick={()=>alterar({carteira:id})}>{nome}<span>{clientes.filter(teste).length}</span></button>)}</div>
 {cobertura&&!cobertura.completo&&<p className="com-coverage"><AlertCircle size={16}/><span>Histórico em conferência. {cobertura.ordensIncompletas?`${cobertura.ordensIncompletas} pedidos sem identificação suficiente ficaram fora da carteira histórica. `:''}A lista apresenta somente os vínculos confirmados na base disponível.</span></p>}
 <div className="com-search sem-impressao"><Search size={17}/><input aria-label="Filtrar minha carteira por nome ou documento" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Filtrar minha carteira por nome ou documento"/><span className="com-muted">{lista.length} clientes</span></div>
 <Lista vazio="Nenhum cliente neste filtro. Confira Carteira atual ou Todos autorizados." colunas={['Cliente','Responsável atual','Última compra','Compras no período','Em aberto','']} linhas={lista.slice(0,limite).map(c=>({id:c.id,cells:[<div key="c"><b>{c.nome}</b><small>{c.documento||'Documento não informado'}</small><small>{c.temCompraHistorica?'Já comprou com esta vendedora':c.naCarteira?'Carteira atual':'Proposta vinculada'}{c.cadastroCompleto===false?' · Cadastro a conferir':''}</small></div>,c.responsavel||'Não informado',<div key="u">{data(c.ultimaCompra)}<small>{c.perfil}</small>{modo==='reativar'&&<small>{c.reativacao?.motivo}</small>}<small>Próximo contato: {data(c.proximoContato)}</small></div>,brl(c.centavos),c.orcamentos.filter(o=>o.situacao==='aberto').length,<div key="a" className="com-row-actions"><button className="com-link" onClick={()=>abrirCliente(c)}>Histórico e contato</button><button className="com-link" onClick={()=>abrirAcao(c.acoes?.find(a=>a.id===c.reativacao?.acaoExistenteId)||{clienteId:c.id,cliente:c.nome,tipoAcao:modo==='reativar'?'reativacao':'relacionamento'})}>{modo==='reativar'?'Reativar cliente':'Planejar estratégia'}</button></div>]}))}/>
 {lista.length>limite&&<button className="btn-outline com-show-more sem-impressao" onClick={()=>setLimite(n=>n+30)}>Mostrar mais {Math.min(30,lista.length-limite)} clientes</button>}
 </section>;
}
function OrcamentosComerciais({r,filtro,dados,modo,alterar,busca,setBusca,situacao,setSituacao,abrirOrc,fase,setFase}){
 const porPeriodo=modo==='periodo';
 const fonte=porPeriodo?r.propostas:r.propostasDisponiveis.filter(o=>(['ganho','perdido'].includes(fase||situacao)?true:['aberto','conferir'].includes(o.situacao))&&(!o.dataCadastro||o.dataCadastro.slice(0,10)<=r.hoje));
 const lista=filtrarOrcamentos(buscarNegociacoes(fonte,busca).filter(o=>!situacao||o.situacao===situacao),{fase,hoje:r.hoje,diasVencimento:dados.config.diasVencimento}).sort((a,b)=>String(a.proximaAcao?.data||a.acompanhamento?.proximoToque||'9999').localeCompare(String(b.proximaAcao?.data||b.acompanhamento?.proximoToque||'9999'))||String(a.dataCadastro||'').localeCompare(String(b.dataCadastro||'')));
 const [limite,setLimite]=useState(30);useEffect(()=>setLimite(30),[modo,busca,situacao,fase,r]);
 const link=aba=>`/orcamentos/mesa?${new URLSearchParams({...filtro,aba,vendedoraNome:dados.catalogo.vendedores.find(v=>v.id===(filtro.vendedor||dados.escopo.vendedorId))?.nome||''}).toString()}`;
 return <section className="com-card"><div className="com-section-head"><div><p className="com-eyebrow">DO ORÇAMENTO AO PRÓXIMO PASSO</p><h2>Negociações para acompanhar</h2><p className="com-muted">{porPeriodo?'Orçamentos cadastrados no período selecionado.':['ganho','perdido'].includes(fase||situacao)?'Negociações encerradas em todos os meses disponíveis.':'Propostas em aberto de todos os meses disponíveis, sem perder os retornos combinados.'}</p></div><div className="com-header-actions sem-impressao"><Link className="btn-outline" to={link('mesa')}>Mesa de orçamentos</Link><Link className="btn-outline" to={link('crm')}>Funil do Mubisys <ArrowUpRight size={14}/></Link></div></div>
 <div className="com-priority-filters sem-impressao" role="group" aria-label="Visão dos orçamentos"><button aria-pressed={!porPeriodo} onClick={()=>{alterar({visaoOrc:'trabalho',situacao_orcamentos:''});}}>Em acompanhamento</button><button aria-pressed={porPeriodo} onClick={()=>{alterar({visaoOrc:'periodo',situacao_orcamentos:''});}}>Criados no período</button></div>
 <div className="com-quote-summary"><span><b>{r.abertasOperacionais.length}</b> propostas abertas disponíveis</span><span><b>{brl(r.valorAbertoOperacional)}</b> em oportunidades · não é venda realizada</span><span><b>{r.atrasadas.length}</b> retornos atrasados</span></div>
 <div className="com-search sem-impressao"><Search size={17}/><input aria-label="Pesquisar orçamento" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Cliente, número, responsável ou trabalho"/><select aria-label="Situação do orçamento" value={situacao} onChange={e=>setSituacao(e.target.value)}><option value="">Todas as situações desta visão</option><option value="aberto">Em aberto</option>{(porPeriodo||['ganho','perdido'].includes(situacao))&&<><option value="ganho">Aprovados</option><option value="perdido">Perdidos / cancelados</option></>}<option value="conferir">A conferir no Mubisys</option></select></div>
 <div className="com-priority-filters" role="group" aria-label="Filtros rápidos dos orçamentos">{FILTROS_ORCAMENTOS.map(([id,label])=><button key={id} aria-pressed={fase===id} onClick={()=>setFase(id)}>{label}</button>)}</div>
 <Lista colunas={['Orçamento / cliente','Responsável / cadastro','Líquido','Situação / validade','Acompanhamento / contato','']} linhas={lista.slice(0,limite).map(o=>({id:o.id,cells:[<div key="n"><b>#{o.numero} · {o.cliente}</b><small>{o.trabalho||'Trabalho não informado'}</small></div>,<div key="v">{o.vendedorNome}<small>Cadastro {data(o.dataCadastro)}</small><small>Envio {data(o.envioConfirmadoEm)}</small></div>,brl(valor(o.valor)),<div key="s"><span className={`com-status ${o.situacao==='conferir'?'attention':''}`}>{status(o)}</span><small>Validade {data(validadeOrcamento(o))}</small></div>,<div key="a"><b>{({aguardando_cliente:'Aguardando cliente',aguardando_equipe:'Providência interna',em_andamento:'Em negociação',planejada:'Planejada'})[o.proximaAcao?.fase||o.ultimaAcao?.fase]||'Etapa não registrada'}</b><small>{o.proximaAcao?.descricao||'Sem próximo passo'} · {data(o.proximaAcao?.data||o.acompanhamento?.proximoToque)}</small><small>{o.proximaAcao?.pendencias||o.ultimaAcao?.pendencias||'Sem pendência registrada'}</small><small>{diasSemContato(o,r.hoje)??'—'} dias desde {o.ultimoContato||o.ultimaAcao?.contatoEm?'contato confirmado':'cadastro / registro legado'}</small></div>,<button key="abrir" className="com-link" onClick={()=>abrirOrc(o)}>Abrir e acompanhar</button>]}))}/>
 {lista.length>limite&&<button className="btn-outline com-show-more sem-impressao" onClick={()=>setLimite(n=>n+30)}>Mostrar mais {Math.min(30,lista.length-limite)} orçamentos</button>}
 <p className="com-muted com-source-note">{lista.length} registros nesta visão. Etapas reais do CRM ficam no Funil do Mubisys; situação do orçamento e etapa do funil são informações distintas. Status desconhecido fica a conferir e não entra como venda aprovada.</p>
 </section>;
}
