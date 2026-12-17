import {useMemo,useState} from 'react';
import {ArrowRight,ArrowUpRight, CalendarCheck2, CircleDollarSign, ClipboardCheck, Download, ListChecks, MousePointerClick, Printer, ScanLine, MessagesSquare, CalendarDays, BadgeCheck} from 'lucide-react';
import {indicadores} from '../../../../supabase/functions/_shared/mkt-comercial.mjs';
import {prazoResposta} from '../../../../supabase/functions/_shared/mkt-editorial.mjs';
import {canal,dataCurta,exportarCsv,mesRelativo,mesRotulo,numero,origem,reais} from './base.js';
import {propostaMensal} from './plano-modelo.js';

function comparativo(oportunidades,base,mes,filtros={}){
 if(!base?.hoje || base.hoje<mes+'-01')return null;
 const ant=mesRelativo(mes,-1);
 if(!oportunidades.some(o=>o.entrada?.startsWith(ant)||o.envioConfirmadoEm?.startsWith(ant))&&!base.ordens?.some(o=>o.data?.startsWith(ant)))return null;
 const dia=base.hoje.slice(-2);
 const corte=ant+'-'+dia;
 const valido=new Date(corte+'T12:00:00Z').toISOString().startsWith(ant);
 const parcial=base.hoje.startsWith(mes)&&new Date(Date.parse(base.hoje)+86400000).toISOString().startsWith(mes);
 if(parcial&&!valido)return null;
 return indicadores(oportunidades,parcial?{...base,hoje:corte}:base,ant,filtros);
}
function Indicadores({k,mes,base,dados,navegar,anterior}){
 const [selecionado,selecionar]=useState(-1);
 const meta=dados.planos[mes]?.meta;
 const cartoes=[
 ['Orçamentos qualificados',numero(k.qualificados),k.comOrigem+' com origem identificada',ClipboardCheck,
  'Um envio confirmado por negociação, após aceite comercial. Revisões não somam outro projeto.','qualificados',numero],
 ['Vendas identificadas',reais(k.valor),numero(k.vendas)+' O.S. com origem',CircleDollarSign,
  'Valor após descontos das ordens normais e aprovadas com origem identificada. Não representa recebimentos.','valor',reais],
 ['Custo por orçamento',reais(k.custo),'Google Ads · captação no mês',MousePointerClick,
  'Gasto de Google Ads dividido pelos projetos captados por essa mídia no mês que chegaram ao primeiro envio confirmado.','custo',reais],
 ['Cobertura da origem',k.cobertura==null?'Sem base':numero(k.cobertura)+'%',reais(k.semOrigem)+' a identificar',ScanLine,
  'O.S. com origem sobre todas as O.S. elegíveis, antes dos filtros de canal. Cada ordem entra uma vez.','cobertura',n=>numero(n)+'%'],
 ];
 return <div><div className="mk-kpis">{cartoes.map(([nome,v,sub,Icon,,id,fmt],i)=>
  <button key={nome} className={'mk-kpi t'+i} aria-expanded={selecionado===i} onClick={()=>selecionar(selecionado===i?-1:i)}>
    <span><Icon size={17}/>{nome}</span><strong>{v}</strong><small>{sub}</small>
    {anterior?.coberturaCompleta&&k.coberturaCompleta&&anterior[id]!=null&&<small>Até {dataCurta(anterior.ate)} · {fmt(anterior[id])}</small>}
  </button>)}</div>
  {selecionado>=0&&<section className="mk-box mk-list"><div className="mk-split"><h3 className="mk-title">{cartoes[selecionado][0]}</h3><button className="mk-quiet" onClick={()=>selecionar(-1)}>Fechar</button></div>
   <p>{cartoes[selecionado][4]}</p>
   <p className="mk-muted">Mubisys e registros comerciais · {mesRotulo(mes)} · {base.atualizadoEm?'Leitura de '+dataCurta(base.atualizadoEm):'Atualização sem horário informado'} · {meta==null?'Meta mensal a definir':'Meta do plano · '+numero(meta)}{k.parcial?' · Período parcial':''}</p>
   <div className="mk-row"><button className="mk-quiet" onClick={()=>navegar(selecionado===2?'ads':'comercial')}>Conferir registros <ArrowRight size={15}/></button></div>
  </section>}
 </div>;
}

function Graficos({k,mes}){
 const teto=Math.max(...k.semanas.map(s=>(s.identificado||0)+(s.semOrigem||0)),1);
 return <div className="mk-duo">
  <section className="mk-box"><div className="mk-split"><h3 className="mk-title">Da conversa à venda</h3><span className="mk-tag">Projetos</span></div>
    <p className="mk-muted">Primeiro contato em {mesRotulo(mes)}</p>
    <div className="mk-funnel">{['Conversas','Pedidos aceitos','Qualificados','Convertidos'].map((nome,i)=><div className="mk-step" key={nome}><span>{nome}</span>
      <div><i style={{width:(k.funil[i]*100/Math.max(...k.funil,1))+'%'}}/></div><strong>{k.funil[i]}</strong></div>)}</div>
    <div className="mk-foot">{k.abertos} em andamento · {k.perdas} perdas · {k.ganhos} ganhos</div>
  </section>
  <section className="mk-box"><h3 className="mk-title">Vendas por semana</h3><p className="mk-muted">Valor líquido pela data da aprovação {k.parcial?'· Parcial':''}</p>
    <div className="mk-columns">{k.semanas.map(s=><div key={s.rotulo} title={'Com origem '+reais(s.identificado)+' · Sem origem '+reais(s.semOrigem)}>
      <strong>{s.identificado==null&&s.semOrigem==null?'—':reais((s.identificado||0)+(s.semOrigem||0)).replace(',00','')}</strong>
      <div className="mk-stick"><i style={{height:((s.semOrigem||0)*100/teto)+'%'}}/><b style={{height:((s.identificado||0)*100/teto)+'%'}}/></div>
      <small>{s.rotulo}</small></div>)}</div>
    <div className="mk-foot"><i className="mk-dot"/> Identificada <i className="mk-dot mk-gold"/> A identificar</div>
  </section>
 </div>;
}

function Alertas({base,k}){
 return <>{k?.pendencias>0&&<p className="mk-notice">{k.pendencias} vínculos precisam de conferência. Confira os dados antes de comparar os resultados.</p>}
 {base?.avisos?.length>0&&<details className="mk-notice"><summary>Dados com ressalvas · {base.avisos.length}</summary>{base.avisos.map(a=><p key={a}>{a}</p>)}</details>}</>;
}

export function Hoje(props){
 const {dados,k,mes,hoje,navegar,base,previa}=props;
 const plano=dados.planos[mes]||propostaMensal(mes);
 const anterior=useMemo(()=>comparativo(dados.oportunidades,base,mes),[base,dados,mes]);
 const pecas=dados.pecas.filter(p=>p.data?.startsWith(mes));
 const pendentes=dados.respostas.filter(r=>r.status!=='Resolvido'&&r.status!=='Aceito pelo Comercial').sort((a,b)=>(prazoResposta(a)??Infinity)-(prazoResposta(b)??Infinity));
 const atencao=pecas.filter(p=>p.status==='Aprovação'||[p.instagram,p.facebook].some(e=>['Falhou','A conferir'].includes(e?.status)));
 const instante=previa?Date.parse(hoje+'T12:00:00-03:00'):Date.now();
 const atrasadas=pendentes.filter(r=>prazoResposta(r)&&prazoResposta(r)<instante).length;
 const semDono=pendentes.filter(r=>!r.responsavel);
 const semOrigem=(dados.oportunidades||[]).filter(o=>o.envioConfirmadoEm?.startsWith(mes)&&origem(o)==='desconhecida');
 const fila=[
  [MessagesSquare,'Respostas em aberto',atrasadas?atrasadas+' com prazo vencido':'Ver fila de atendimento',pendentes.length,'respostas',pendentes[0]?.id],
  ...(semDono.length?[[MessagesSquare,'Sem responsável','Atribuir o próximo atendimento',semDono.length,'respostas',semDono[0].id]]:[]),
  ...(semOrigem.length?[[ClipboardCheck,'Orçamentos sem origem','Conferir o primeiro envio',semOrigem.length,'comercial',semOrigem[0].id]]:[]),
  [BadgeCheck,'Peças para conferir','Aprovações ou entregas pendentes',atencao.length,'catalogo',atencao[0]?.id],
  ...(k?[[CalendarCheck2,'Aceitos sem envio','Pedidos da captação deste mês',k.pendentes,'comercial','pendentes'],
   [ListChecks,'Vendas sem origem','Conferir a atribuição no Comercial',k.totalVendas==null?'—':k.totalVendas-k.totalIdentificadas,'comercial','origem']]:[])];
 return <div className="mk-list">
  {k&&<Indicadores {...props} anterior={anterior}/>}
  <Alertas base={base} k={k}/>
  {k&&!dados.oportunidades.length&&<aside className="mk-box mk-split">
    <div><b>Comece pela origem dos pedidos</b><p className="mk-muted">As vendas vêm do Comercial. A atribuição começa quando a equipe confirma a origem e vincula o projeto à O.S.</p></div>
    <button className="mk-quiet" onClick={()=>navegar('comercial','origem')}>Conferir ordens <ArrowRight size={15}/></button>
  </aside>}
  <div className="mk-duo">
   <section className="mk-box"><div className="mk-split"><h2 className="mk-title">Prioridades da equipe</h2><span className="mk-muted">{dataCurta(hoje)}</span></div>
    <div className="mk-priorities">{fila.map(([Icon,t,s,n,a,id])=><button key={t} onClick={()=>navegar(a,id)}>
      <Icon size={18}/><span><strong>{t}</strong><small>{s}</small></span><b>{n}</b><ArrowUpRight size={16}/></button>)}</div>
   </section>
   <section className="mk-plan"><div className="mk-split"><span><CalendarDays size={15}/>{mesRotulo(mes)}</span><span>{dados.planos[mes]?'Plano do mês':'Sugestão'}</span></div>
    <h2>{plano.produto||'Planejar o próximo ciclo'}</h2><p>{plano.objetivo}</p>
    <div className="mk-brief">
     <p><b>Público</b> {plano.publico||'A definir'}</p>
     <p><b>Próximo passo</b> {plano.oferta||'A combinar com o Comercial'}</p>
     {plano.meta!=null&&<p><b>Meta mensal</b> {k?k.qualificados+' de ':''}{numero(plano.meta)} orçamentos qualificados</p>}
    </div>
    <div className="mk-progress"><i style={{width:100*pecas.filter(p=>p.status==='Publicada').length/Math.max(1,pecas.length)+'%'}}/></div>
    <small>{pecas.filter(p=>p.status==='Publicada').length} de {pecas.length} peças publicadas · {plano.pcp?'PCP conferido':'Capacidade a confirmar'}</small>
    <div className="mk-row"><button onClick={()=>navegar('plano')}>Abrir plano <ArrowRight size={15}/></button><button onClick={()=>navegar('catalogo')}>Ver catálogo</button></div>
   </section>
  </div>
  {k&&<Graficos k={k} mes={mes}/>}
 </div>;
}

export function Resultados(props){
 const {dados,base,mes,painel,hoje,navegar}=props;
 const [f,setF]=useState(props.foco==='google_ads'?{canal:'google_ads'}:{});
 const itens=dados.oportunidades||[];
 const k=useMemo(()=>base?indicadores(dados.oportunidades,base,mes,f):null,[base,dados,mes,f]);
 const ant=useMemo(()=>comparativo(dados.oportunidades,base,mes,f),[base,dados,mes,f]);
 if(!k)return <div className="mk-box mk-list"><h2 className="mk-title">Resultados dos canais</h2><p>A composição de vendas é restrita à Direção. As métricas dos canais continuam disponíveis na fileira acima.</p><button className="mk-quiet" onClick={()=>navegar('catalogo')}>Ver andamento das pautas</button></div>;
 const mudar=(campo,valor)=>setF(atual=>({...atual,[campo]:valor}));
 const nome=(campo,v)=>campo==='canal'?canal(v):campo==='pecaId'?dados.pecas.find(p=>p.id===v)?.titulo||v:campo==='campanhaId'?dados.edicoes.find(p=>p.id===v)?.nome||v:v;
 const lancamentos=painel.acoes.filter(a=>a.prazo?.startsWith(mes)&&a.investimento!=null);
 const gastoManual=lancamentos.length?lancamentos.reduce((s,x)=>s+(Number(x.investimento)||0),0):null;
 const filtrado=Object.values(f).some(Boolean);
 const escopo=Object.entries(f).filter(([,v])=>v).map(([campo,valor])=>nome(campo,valor)).join(' · ');
 const respostas=dados.respostas.filter(r=>r.entrada?.startsWith(mes)&&(!f.pecaId||f.pecaId===r.pecaId)&&(!f.canal||f.canal===r.canal));
 const tempos=respostas.filter(r=>r.respondidaEm).map(r=>(Date.parse(r.respondidaEm)-Date.parse(r.entrada))/60000);
 return <div className="mk-list mk-report">
  <div className="mk-box mk-list"><div className="mk-split"><div><h2 className="mk-title">Resultados de {mesRotulo(mes)}</h2>{props.previa&&<small>Impresilk · Simulação com valores fictícios</small>}<p className="mk-muted">Corte em {dataCurta(k.ate)} · {k.parcial?'Dados parciais':'Aprovações cobertas'} · Base de {dataCurta(base.atualizadoEm||hoje)}</p></div>
   <div className="mk-row"><button className="mk-quiet" onClick={()=>exportarCsv(k.linhas,mes)}><Download size={16}/> CSV</button><button className="mk-primary" onClick={()=>window.print()}><Printer size={16}/> Imprimir / PDF</button></div></div>
   <div className="mk-filters">{Object.entries({canal:'Origem',produto:'Produto',cidade:'Cidade',pecaId:'Peça',campanhaId:'Edição',campanhaAdsId:'Campanha de mídia',responsavel:'Responsável',origem:'Evidência'}).map(([campo,t])=>
    <label key={campo}>{t}<select value={f[campo]||''} onChange={e=>mudar(campo,e.target.value)}><option value="">Todos</option>
     {[...new Set(itens.map(x=>campo==='canal'?origem(x):x[campo]).filter(Boolean))].sort().map(v=><option key={v} value={v}>{nome(campo,v)}</option>)}</select></label>)}
   </div>{filtrado&&<div className="mk-row"><button className="mk-quiet" onClick={()=>setF({})}>Limpar filtros</button><p className="mk-muted">{escopo} · A cobertura continua considerando toda a carteira.</p></div>}
  </div>
  <Alertas base={base} k={k}/><Indicadores {...props} k={k} anterior={ant}/><Graficos k={k} mes={mes}/>
  <div className="mk-box mk-list"><h3 className="mk-title">Resultado por origem</h3><p className="mk-muted">Conversas e pedidos pelo mês de entrada. Envios e vendas pelo mês do evento.</p>
   <div className="mk-scroll"><table><thead><tr>{['Origem','Gasto','Conversas','Aceitos','Envios','O.S.','Valor líquido','Custo / orçamento','Retorno','Apoios'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{k.linhas.map(l=><tr key={l.canal}><th><button onClick={()=>mudar('canal',l.canal)}>{canal(l.canal)}</button></th>{[l.gasto==null?'—':reais(l.gasto),l.conversas,l.pedidos,l.qualificados,numero(l.vendas),reais(l.valor),l.custo==null?'—':reais(l.custo),l.roas==null?'—':numero(l.roas)+'×',l.assistencias].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody>
   </table>{!k.linhas.length&&<p>Nenhuma origem com dados neste período.</p>}</div>
   <p className="mk-muted">O custo e o retorno usam a captação da mesma mídia e período. Traço indica indisponibilidade ou métrica não aplicável. Apoios não somam vendas.</p>
   <p><b>Carteira completa</b> · {reais(k.total)} líquidos em {numero(k.totalVendas)} O.S. · {reais(k.semOrigem)} sem origem.</p>
   <p><b>Investimento manual de todas as ações por prazo</b> · {reais(gastoManual)}. Conferir separadamente do custo da plataforma.</p>
   <p><b>Atendimento por rede e peça</b> · {respostas.length} recebidos · {tempos.length?numero(Math.round(tempos.reduce((a,b)=>a+b,0)/tempos.length))+' min até a primeira resposta, em média':'Tempo ainda sem medição'}.</p>
   <div className="mk-scroll"><table><thead><tr>{['Origem','Cliques','Custo por clique','Taxa de cliques','Pendentes','Ganhos','Perdas','Ganho nas encerradas'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{k.linhas.map(l=><tr key={l.canal}><th>{canal(l.canal)}</th>{[numero(l.cliques),reais(l.cpc),l.ctr==null?'—':numero(l.ctr)+'%',l.pendentes,l.ganhos,l.perdas,l.taxaEncerradas==null?'—':numero(l.taxaEncerradas)+'%'].map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
   <p className="mk-muted">Taxa de cliques sobre impressões. Ganhos sobre a soma de ganhos e perdas da captação. O retorno atribuído compara vendas com o investimento e não mede lucro.</p>
   <p><b>Revisão mensal</b> · {dados.planos[mes]?.revisao||'Defina no plano o que repetir, ajustar ou interromper.'}</p>
   {dados.recomendacoes.filter(r=>r.mes===mes).map(r=><article key={r.id} className="mk-box">
    <strong>{r.titulo} · {r.status==='aprovada'?'Aprovada internamente':r.status==='arquivar'?'Arquivada':'Em análise'}</strong>
    <p>{r.evidencia} · {r.risco}</p><small>{r.responsavel} · {dataCurta(r.prazo)} · {r.resultado||'Verificar resultado'}</small>
   </article>)}
   <div className="mk-row"><button className="mk-quiet" onClick={()=>navegar('plano')}>Revisar plano</button><button className="mk-quiet" onClick={()=>navegar('comercial')}>Conferir projetos</button></div>
  </div>
 </div>;
}
