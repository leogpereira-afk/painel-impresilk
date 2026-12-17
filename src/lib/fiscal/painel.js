import { Fiscal } from './calculo.mjs';
import study from './estudo.json';
import estilo from './estilo.css?raw';
import icones from './icones.svg?raw';

export function abrirFiscal(host, { docs, base, periodos, atualizacao }, revisao, atualizar) {
 const area=host.shadowRoot||host.attachShadow({mode:'open'});
 area.innerHTML='<style>'+estilo+'</style>'+icones+'<div id="fiscal"><div id="root"></div><dialog id="modal" aria-labelledby="dlgTitle"></dialog></div>';
 const escopo=area.querySelector('#fiscal');
 const disposables=new AbortController();
 const ouvir=(tipo,fn)=>escopo.addEventListener(tipo,fn,{signal:disposables.signal});
 let editado=false;
const $=q=>area.querySelector(q), root=$('#root'), modal=$('#modal');
const names=['Impresilk','Universo Comunicação','Consolidado'], annexes=['I','II','III','IV','V'];
const tabs=[['layout-dashboard','Visão mensal'],['landmark','Simples Nacional'],['calculator','Simulador'],['book-open','Reforma tributária']];
const months='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const norm=(n,d=2)=>n.toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const cash=n=>Number.isFinite(n)?'R$ '+norm(n):'Pendente', pct=(n,d=2)=>Number.isFinite(n)?norm(n,d)+'%':'Sem base';
const closeTo=n=>Math.round(n*100)/100, sum=list=>closeTo(list.reduce((s,n)=>s+n,0));
const offset=(p,k)=>new Date(Date.UTC(+p.slice(0,4),+p.slice(5)-1+k,1)).toISOString().slice(0,7);
const range=(p,n)=>Array.from({length:n},(_,i)=>offset(p,i)), valid=periodos;
const dateName=(p,short=false)=>short?months[+p.slice(5)-1].slice(0,3)+'/'+p.slice(2,4):months[+p.slice(5)-1]+' de '+p.slice(0,4);
const icon=(id,size=18)=>'<svg width="'+size+'" height="'+size+'" aria-hidden="true" class="icon"><use href="#i-'+id+'"></use></svg>';
const btn=(id,t,c='btn',attrs='')=>'<button type="button" class="'+c+'" data-a="'+id+'" '+attrs+'>'+t+'</button>';
const icoBtn=(id,i,t,attrs='')=>btn(id,icon(i),'ico','aria-label="'+t+'" title="'+t+'" '+attrs);
const seg=(id,labels,idx,aria,cls='')=>'<div class="seg '+cls+'" role="group" aria-label="'+aria+'">'+labels.map((l,j)=>btn(id+':'+j,l,'','aria-pressed="'+(idx===j)+'"')).join('')+'</div>';
const ext=(url,label='Fonte oficial')=>'<a rel="noopener noreferrer" target="_blank" href="'+url+'">'+label+' '+icon('arrow-up-right',14)+'</a>';
const note=(s,style='')=>'<div class="notice '+style+'">'+icon(style==='warn'?'circle-alert':'info',17)+'<div>'+s+'</div></div>';
const field=(id,l,v,unit='R$')=>'<label class="field" for="'+id+'"><span>'+l+'</span><span class="prefix">'+unit+'<input type="text" autocomplete="off" id="'+id+'" inputmode="decimal" value="'+(v==null?'':norm(v))+'"></span></label>';
const parse=v=>{const t=v.trim().replace(/^R\$\s*/,'').replace(/\s/g,'');return /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(t)?Number(t.replaceAll('.','').replace(',','.')):/^\d+\.\d{1,2}$/.test(t)?Number(t):NaN};
function read(id){const el=$('#'+id),v=parse(el.value),bad=!Number.isFinite(v)||v>99999999.99||v<0;el.setAttribute('aria-invalid',String(bad));return bad?NaN:v}
const invalidInput='Informe valores de R$ 0,00 a R$ 99.999.999,99 com até duas casas decimais. Use zero quando não houver movimento.';
const makeData=()=>structuredClone(base);
let data=makeData(),company=0,period=valid.at(-1),tab=0,metric=1,simU=false,chosen='II',era=1,checklists=[[],[]];
let add=[50000,25000],kind=['I','I'],expenses=[24000,13500],compareNums=[8500,6800,3200,1500,160,60],paid={};
const amountOf=a=>sum(Object.values(a));
function summarize(c,p,delta=0,type='I'){
 const yr=+p.slice(0,4), keys=Fiscal.windowKeys(p);
 const totalKeys=ks=>ks.length&&ks.every(m=>data[c][m])?sum(ks.map(m=>amountOf(data[c][m]))):null;
 const rbt=totalKeys(keys),rba=closeTo(totalKeys(range(yr+'-01',+p.slice(5)))+delta),prev=totalKeys(range((yr-1)+'-01',12));
 const {pendente,...amounts}=data[c][p];amounts[type]=closeTo(amounts[type]+delta);
 const total=closeTo(amountOf(amounts)+pendente),calc=Fiscal.calc({period:p,rbt,amounts});
 const why= !keys.length||rbt===null||prev===null?'Histórico disponível para consulta. Faltam meses anteriores ou tabela vigente para estimar o DAS desta competência.': (c===1&&!simU)?'O regime da Universo Comunicação ainda precisa de confirmação.': Math.max(rba,prev)>3600000?'Acumulado do ano ou do ano anterior acima do sublimite. O simulador não calcula essa situação. Confira os efeitos com a contabilidade.':calc.reason;
 const base={total,pendente,rbt,rba,prev,keys,amounts,c,p,band:Fiscal.rates.I.findIndex(x=>x[0]>=rbt)+1};
 if(why)return {...base,ok:false,reason:why,rows:[],tax:null,avg:null};
 return {...base,...calc,total,partial:pendente>0,covered:calc.total,avg:pendente?null:calc.avg};
}
function report(c=company,p=period){
 if(c<2)return summarize(c,p);
 const parts=[summarize(0,p),summarize(1,p)],ok=parts.every(d=>d.ok&&!d.partial),total=sum(parts.map(d=>d.total)),tax=ok?sum(parts.map(d=>d.tax)):null;
 return {ok,c,p,parts,total,tax,avg:ok&&total?tax*100/total:null,rba:sum(parts.map(d=>d.rba)),reason:parts.find(d=>!d.ok)?.reason||'Há receitas a classificar. Veja os valores de cada empresa.'};
}
const desc=(a,p=period)=>({I:p<'2027'?'Revenda':'Revenda e produção comum',II:p<'2027'?'Produção própria':'Produção com IPI mantido',III:'Serviços do Anexo III',IV:'Serviços do Anexo IV',V:'Serviços do Anexo V'})[a];
const descInput=a=>['I','II'].includes(a)?'Anexo '+a+' · '+desc(a):desc(a);
const interval=d=>!d.keys.length?'Histórico insuficiente':dateName(d.keys[0],true)+' a '+dateName(d.keys[11],true);
const chip=(s,cls='')=>'<span class="chip '+cls+'">'+s+'</span>';
const summ=(l,r)=>'<div class="pair"><span>'+l+'</span><b>'+r+'</b></div>';
const noteSim=()=>note('O Mubisys informa os valores das notas. O DAS é uma estimativa pelo Simples, sem retenções, benefícios ou tributos externos. Confira com o PGDAS-D. '+btn('help','Ver critérios e fontes','link'));
function extrato(d){
 const ids=company===2?[0,1]:[company];
 const itens=ids.map(c=>docs[c][period]);
 const total=k=>sum(itens.map(a=>a[k]));
 const valor=k=>cash(total(k)/100);
 const qtd=total('nfe')+total('nfse');
 const tem=total('outras')+total('servicos');
 const corte=itens[0].ate.split('-').reverse().join('/');
 const avisos=[];
 if(!qtd)avisos.push('Sem notas de venda aprovadas encontradas no Mubisys neste mês. Confira a cobertura do emissor antes de concluir que a receita foi zero.');
 if(tem)avisos.push('Notas mistas, especiais e serviços exigem classificação. Valores pendentes não entram no DAS parcial.');
 if(period>='2027-01'&&total('producao'))avisos.push('Confira a NCM e a incidência de IPI da produção própria antes de simular.');
 if(editado)avisos.push('Cenário alterado nesta tela. O extrato original abaixo foi preservado. '+btn('reset','Voltar à base importada','link'));
 return '<section class="card erp"><div class="row"><h2>'+(revisao?'Demonstração':'Mubisys')+' · notas emitidas</h2>'+chip('Até '+corte)+'</div>'+
 '<div class="erpGrid">'+[['Produção',valor('producao')],['Revenda',valor('revenda')],['Serviços',valor('servicos')],['Mistas ou especiais',valor('outras')]].map(([l,v])=>'<div><small>'+l+'</small><b>'+v+'</b></div>').join('')+'</div>'+
 '<p>'+total('nfe')+' NF-e e '+total('nfse')+' NFS-e consideradas · '+total('canceladas')+' canceladas ou em cancelamento · '+total('excluidas')+' demais excluídas · '+total('revisar')+' para conferir</p>'+
 (avisos.length?note(avisos.join(' '),'warn'):'')+'<details><summary>Critérios da consulta '+icon('chevron-down',15)+'</summary><p>Notas por CNPJ emitente e data de emissão. Consideramos o total da nota aprovada de venda ou de serviço. Valores de remessas, complementos, entradas, devoluções e documentos sem aprovação ficam fora desta soma. Devoluções não foram abatidas. O período fiscal e a escrituração podem divergir.</p>'+
 '<p>CFOP 5101 e 6101 sugerem produção. CFOP 5102 e 6102 sugerem revenda. Conferir notas com divergência entre itens e cabeçalho, diferença entre faturado e total, operações especiais, notas mistas ou serviços. Retenções indicadas em serviço de '+valor('retencoes')+'. Em '+total('competencia')+' NFS-e a competência diverge ou falta.</p></details></section>';
}
const blocked=d=>d.ok?(d.partial?note('<b>'+cash(d.pendente)+' a classificar.</b> As alíquotas por atividade usam a base completa dos 12 meses. O DAS parcial considera só '+cash(d.covered)+'. '+btn('edit','Simular classificação','link'),'warn'):''):note('<b>'+(d.c===2?'Consolidado parcial. ':'Cálculo pendente. ')+'</b>'+d.reason+' '+((!simU&&d.c!==0)?btn('toggleU','Testar Universo no Simples','link'):'Confira as bases por empresa.'),'warn');
const blockedPct=d=>!d.ok?'Pendente':d.partial?'Parcial':!d.total?'Sem base':pct(d.avg);
function header(){
 return '<header><div class="wrap head"><nav aria-label="Seções">'+tabs.map(([i,t],idx)=>btn('tab:'+idx,icon(i)+'<span class="tabFull">'+t+'</span><span class="tabShort">'+['Mensal','Simples','Simulador','Reforma'][idx]+'</span>','tab','aria-label="'+t+'" '+(idx===tab?'aria-current="page"':''))).join('')+'</nav><div class="tools">'+btn('help',icon('info',15)+(revisao?'Demonstração':'Critérios'),'badge')+icoBtn('refresh','rotate-ccw','Recarregar dados fiscais')+icoBtn('print','printer','Imprimir esta tela')+icoBtn('theme',host.dataset.theme==='dark'?'sun':'moon','Alternar tema')+'</div></div></header>';
}
const periodControl=()=>'<div class="datebox">'+icoBtn('prev','chevron-left','Mês anterior',period===valid[0]?'disabled':'')+'<label>'+icon('calendar-days',17)+'<select aria-label="Competência" id="period">'+valid.map(p=>'<option value="'+p+'" '+(period===p?'selected':'')+'>'+dateName(p)+'</option>').join('')+'</select></label>'+icoBtn('next','chevron-right','Próximo mês',period===valid.at(-1)?'disabled':'')+'</div>';
function filters(){
 let title=['Painel fiscal','Simples Nacional','Simular uma venda','Reforma tributária'][tab];
 let right=tab===3?btn('how',icon('scale')+'Comparar IBS e CBS','btn primary'):periodControl()+(company===2?'':btn('edit',icon('sliders-horizontal')+'Simular valores','btn primary'));
 let caption=tab===3?'<p class="lead">O que muda para a comunicação visual de 2026 a 2033</p>':'<p class="lead">'+(revisao?'Demonstração com dados fictícios':'Mubisys · atualização em '+atualizacao+' (Brasília)')+(editado?' · <b>Simulação alterada</b>':'')+'</p>';
 let which=tab===0?names:names.slice(0,2);
 let reg=company===0?'Simples Nacional · hipótese':simU?(company===1?'Simples hipotético · desativar':'Simples para ambos · desativar'):(company===1?'Regime a confirmar':'Universo a confirmar');
 return '<div class="heading"><div><h1>'+title+'</h1>'+caption+'</div><div class="controls hidePrint">'+right+'</div></div>'+(tab===3?'':'<div class="filterline"><div class="companies" role="group" aria-label="Empresa">'+which.map((n,k)=>btn('co:'+k,icon(k===2?'layers-3':'building-2',16)+n,'','aria-pressed="'+(k===company)+'"')).join('')+'</div><div class="context">'+(company===0?icon('flask-conical',16)+reg:btn('toggleU',icon('flask-conical',16)+reg+' '+icon('rotate-ccw',14),'contextbtn','aria-label="Alternar hipótese do Simples para Universo Comunicação"'))+'</div></div><div class="onlyPrint">'+names[company]+' · '+dateName(period)+' · '+reg+'</div>');
}
function render(top=false){
 let scrollX=$('nav')?.scrollLeft||0,cs=$('.companies')?.scrollLeft||0;
 const d=report();
 root.innerHTML=header()+'<main class="wrap">'+filters()+'<div id="view">'+[overview,simples,simulate,reform][tab](d)+'</div><footer><span>Impresilk · '+(revisao?'Demonstração':'Mubisys · '+atualizacao)+'</span><span>'+btn('help','Premissas e fontes','link')+btn('reset',icon('rotate-ccw',14)+'Restaurar base','link')+'</span></footer></main>';
 $('nav').scrollLeft=scrollX;if($('.companies'))$('.companies').scrollLeft=cs;
 if(top)host.scrollIntoView({block:'start'})
 if(tab===0)drawChart();if(tab===2&&d.ok)computeSale();
}
function deltaHint(d,prev,key){
 if((key!=='total'&&(!d.ok||!prev?.ok||d.partial||prev?.partial))||!prev?.[key]||d[key]==null)return 'Cenário da competência';
 const isAvg=key==='avg',change=isAvg?d.avg-prev.avg:100*(d[key]-prev[key])/prev[key];
 return '<span class="change">'+icon(change>0?'arrow-up-right':change<0?'arrow-down-right':'move-right',14)+(change>0?'+':change<0?'−':'')+norm(Math.abs(change),isAvg?2:1)+(isAvg?' p.p.':'%')+'</span> vs. '+dateName(prev.p,true);
}
function kpi(i,l,v,sub,act,primary=false){
 return btn(act,'<span class="khead">'+icon(i,18)+l+icon('arrow-up-right',15)+'</span><b class="'+(v.length>15?'sm':'')+'">'+v+'</b><span class="kfoot">'+sub+'</span>','card kpi'+(primary?' first':''));
}
function kpis(d){
 const prev=period===valid[0]?null:report(company,offset(period,-1)),group=company===2;
 const principal=(!group&&d.partial&&d.rows.length)?d.rows.slice().sort((a,b)=>b.base-a.base)[0]:null;
 return '<div class="kpis">'+kpi('percent',principal?'Efetiva · Anexo '+principal.annex:'Carga média do DAS',principal?pct(principal.effective):blockedPct(d),principal?'Sobre '+cash(principal.base):d.ok?deltaHint(d,prev,'avg'):'Apuração incompleta','memory',true)
 +kpi('receipt-text',d.partial?'DAS parcial estimado':'DAS estimado',cash(d.tax),d.partial?'Só valores classificados':d.ok?deltaHint(d,prev,'tax'):'Conferir apuração','reconcile')
 +kpi('wallet',editado?'Receita simulada':'Notas de venda e serviço',cash(d.total),deltaHint(d,prev,'total'),group?'memory':'edit')
 +(group?kpi('calendar-range','Receita no ano',cash(d.rba),'Somatório gerencial','memory'):kpi('calendar-range','Receita em 12 meses',cash(d.rbt),interval(d),'history'))+'</div>';
}
function meter(label,val,cap,color=''){
 let p=val*100/cap;
 return '<div class="meter '+color+'"><div><span>'+label+'</span><b>'+pct(p,1)+'</b></div><div class="track"><i style="width:'+Math.min(100,p)+'%"></i></div><small>'+(val<=cap?'Restam ':'Excesso de ')+cash(Math.abs(cap-val))+'</small></div>';
}
function annexRate(d){
 if(!d.ok)return '<p>Confirme o regime e as receitas antes de usar a alíquota por anexo.</p>';
 const rateOf=doc=>{
  if(!doc?.ok)return null;
  const line=Fiscal.rates[chosen][doc.band-1];
  return line[1]-line[2]*100/(doc.rbt||1);
 };
 const p=offset(period,1),nextDoc=valid.includes(p)?summarize(company,p):null;
 return '<div class="ratebox"><h3>Efetiva do Anexo '+chosen+'</h3>'+summ(dateName(period,true)+' · cenário atual',pct(rateOf(d),4))+(nextDoc?summ(dateName(p,true)+' · projeção',nextDoc.ok?pct(rateOf(nextDoc),4):'Revisar'):'')+'<small>Se a operação se enquadrar neste anexo, antes dos ajustes específicos.</small></div>';
}
function limits(d){
 const main=d.c===2?d.parts.map((a,j)=>meter(names[j],a.rba,4800000,j?'cyan':'')).join(''):meter('Simples · R$ 4,8 milhões',d.rba,4800000)+meter('Sublimite · R$ 3,6 milhões',d.rba,3600000,'cyan');
 return '<section class="card limits"><div class="row"><h2>'+(d.c===2?'Limites individuais':'Acumulado no ano')+'</h2>'+chip(period.slice(0,4))+'</div><strong class="big">'+cash(d.rba)+'</strong><div class="limittext">'+(d.c===2?'Receita conjunta · limite de R$ 4,8 mi por empresa':'Receita de janeiro a '+months[+period.slice(5)-1].toLowerCase())+'</div>'+main+(tab===1?annexRate(d):btn(d.c===2?'memory':'tab:1',d.c===2?'Ver por empresa '+icon('arrow-right',15):'Ver enquadramento '+icon('arrow-right',15),'link footlink'))+'</section>';
}
function overview(d){
 return kpis(d)+blocked(d)+'<div class="columns charts"><section class="card chart"><div class="row"><h2>Evolução mensal</h2>'+seg('metric',['Carga média','Receita','DAS'],metric,'Métrica do gráfico')+'</div><div id="plot"></div></section>'+limits(d)+'</div>'+extrato(d)+composition(d)+noteSim();
}
const legend=['var(--accent)','var(--cyan)','var(--magenta)','var(--gold)','var(--navy)'];
function checkDAS(d){
 if(!d.ok||d.c===2||d.partial)return '';
 const saved=paid[company+period];
 return '<div class="recon"><span>'+(saved?'Conferência simulada · Diferença do declarado para a estimativa de <b>'+cash(closeTo(saved[0]-d.tax))+'</b> · Saldo de <b>'+cash(closeTo(saved[0]-saved[1]))+'</b>':'Compare o valor principal com o extrato do PGDAS-D.')+'</span>'+btn('reconcile',icon('list-checks',16)+'Conferir DAS','link')+'</div>';
}
function composition(d){
 let group=d.c===2;
 const body=group?'<thead><tr><th>Empresa</th><th>Receita</th><th>Carga média</th><th>DAS</th><th></th></tr></thead><tbody>'+d.parts.map((a,j)=>'<tr><th>'+names[j]+'</th><td>'+cash(a.total)+'</td><td><b>'+blockedPct(a)+'</b></td><td>'+cash(a.tax)+'</td><td>'+btn('co:'+j,'Abrir '+icon('arrow-right',14),'link')+'</td></tr>').join('')+'</tbody>':
 '<thead><tr><th>Atividade</th><th>Anexo</th><th>Receita</th><th>Nominal</th><th>Efetiva</th><th>DAS estimado</th></tr></thead><tbody>'+d.rows.map(r=>'<tr><th><i class="dot" style="background:'+legend[annexes.indexOf(r.annex)]+'"></i>'+desc(r.annex)+'</th><td>'+chip(r.annex)+'</td><td>'+cash(r.base)+'</td><td>'+pct(r.nominal)+'</td><td><b class="accent">'+pct(r.effective)+'</b></td><td><b>'+cash(r.tax)+'</b></td></tr>').join('')+'</tbody>';
 return '<section class="card composition '+(group?'combined':'individual')+'"><div class="row"><h2>'+(group?'Resultado por empresa':'Composição do DAS')+'</h2><div class="tableBtns">'+btn('memory',icon('calculator',16)+'Ver cálculo','link')+icoBtn('csv','download','Baixar CSV')+'</div></div>'+(!group&&!d.rows.length?'<p>'+(d.ok?'Sem receitas classificadas nesta competência.':d.reason)+'</p>':'<div class="scroll"><table>'+body+'</table></div>')+'<div class="row bottom"><span>'+(group?'A média considera a participação de cada empresa na receita.':'A média combina os valores de cada atividade.')+'</span>'+btn(group?'memory':'tab:2',group?'Conferir totais':'Simular nova venda','link')+'</div>'+checkDAS(d)+'</section>';
}
function drawChart(){
 const plot=$('#plot');if(!plot)return;
 const key=['avg','total','tax'][metric],w=Math.max(220,Math.floor(plot.getBoundingClientRect().width)),mobile=w<500,h=239;
 const start=valid[Math.max(0,valid.indexOf(period)-11)],series=range(start,valid.indexOf(period)-valid.indexOf(start)+1).map(p=>report(company,p));
 const ys=series.map(d=>key==='tax'&&d.partial?null:d[key]).filter(Number.isFinite);
 if(!ys.length){plot.innerHTML='<div class="empty">'+icon('chart-no-axes-combined',32)+'<b>Não há base para este indicador.</b>'+btn('metric:1','Ver evolução da receita','link')+'</div>';return}
 const fmt=n=>metric===0?pct(n):cash(n),label=n=>!metric?norm(n,2)+'%':n>=1000000?norm(n/1e6,2)+' mi':n>=1000?norm(n/1e3,n%1000===0?0:1)+' mil':norm(n,2);
 const low=Math.min(...ys),high=Math.max(...ys),span=high-low;
 const raw=Math.max(span/3,Math.abs(high)*0.014,metric?0.01:0.05),step=Math.ceil(raw/(10**Math.floor(Math.log10(raw))))*10**Math.floor(Math.log10(raw));
 let min=Math.max(0,Math.floor(low/step)*step);if(low-min<step*0.15&&min>=step&&high-(min-step)<=4*step)min-=step;
 let max=min+4*step;
 if(max-high<step*0.05&&min+step<low){min+=step;max+=step}
 const left=mobile?58:65,right=mobile?15:27,top=25,bottom=h-32,dx=(w-left-right)/Math.max(series.length-1,1);
 const points=series.map((d,i)=>({x:series.length===1?(left+w-right)/2:left+i*dx,y:d[key]==null||(key==='tax'&&d.partial)?null:bottom-(d[key]-min)*(bottom-top)/(max-min),d}));
 let out='<svg width="100%" height="'+h+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true"><defs><linearGradient id="wash" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity=".18"/><stop offset="100%" stop-color="var(--accent)" stop-opacity=".01"/></linearGradient></defs>';
 for(let j=0;j<5;j++){let y=bottom-(bottom-top)*j/4;out+='<line x1="'+left+'" y1="'+y+'" x2="'+(w-right+4)+'" y2="'+y+'" stroke="var(--line)" stroke-dasharray="4 4"/><text x="'+(left-10)+'" y="'+(y+4)+'" text-anchor="end">'+label(min+j*step)+'</text>'}
 let lines=[],line=[];points.forEach(p=>{if(p.y===null){if(line.length)lines.push(line);line=[]}else line.push(p)});if(line.length)lines.push(line);
 for(const path of lines){
  let curve='M'+path[0].x+','+path[0].y;
  for(let i=1;i<path.length;i++){let a=path[i-1],b=path[i];curve+=' C'+(a.x+dx*.38)+' '+a.y+','+(b.x-dx*.38)+' '+b.y+','+b.x+' '+b.y}
  out+='<path d="'+curve+' L'+path.at(-1).x+','+bottom+' L'+path[0].x+','+bottom+'Z" fill="url(#wash)"/><path d="'+curve+'" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>';
 }
 let buttons='';
 points.forEach(({x,y,d},i)=>{
   const last=i===points.length-1,small=mobile&&points.length>6;
   if(!small||(points.length-1-i)%3===0)out+='<text x="'+x+'" y="'+(h-6)+'" text-anchor="middle" class="'+(last?'highlight':'')+'">'+(series.length<=5?dateName(d.p,true):dateName(d.p,true).slice(0,3))+'</text>';
   if(y===null)return;
   let border=last?5:3.4;
   if(last)out+='<circle cx="'+x+'" cy="'+y+'" r="10" fill="var(--accent)" opacity=".16"/>';
   out+='<circle cx="'+x+'" cy="'+y+'" r="'+border+'" fill="'+(last?'var(--accent)':'var(--surface)')+'" stroke="var(--accent)" stroke-width="2"/>';
   const tooltip=dateName(d.p,true)+' · '+fmt(d[key]);
   buttons+=btn('month:'+d.p,'<span style="left:'+Math.min(Math.max(77-x,0),w-x-77)+'px">'+tooltip+'</span>','hotspot','aria-label="'+tooltip+'" style="left:'+x+'px;top:'+y+'px;width:'+Math.min(42,dx)+'px"');
 });
 plot.innerHTML=out+'</svg>'+buttons;
}
let throttle;
let largura=0;const observer=new ResizeObserver(([entry])=>{if(largura!==entry.contentRect.width){largura=entry.contentRect.width;clearTimeout(throttle);throttle=setTimeout(drawChart,80)}});observer.observe(host);
function simples(d){
 const rates=Fiscal.rates[chosen];
 const active=d.band&&d.ok?d.band:null;
 const table='<div class="scroll"><table><thead><tr><th>Faixa</th><th>Teto da RBT12</th><th>Nominal</th><th>Dedução</th></tr></thead><tbody>'+rates.slice(0,5).map(([cap,a,pd],i)=>'<tr class="'+(active===i+1?'current':'')+'"><th>'+(i+1)+'ª '+(active===i+1?'· atual':'')+'</th><td>'+cash(cap)+'</td><td>'+pct(a)+'</td><td>'+cash(pd)+'</td></tr>').join('')+'</tbody></table></div>';
 const gap=active?rates[active-1][0]-d.rbt:null;
 return blocked(d)+'<div class="columns"><section class="card"><div class="row"><h2>Faixas do Simples</h2>'+seg('annex',annexes,annexes.indexOf(chosen),'Anexo')+'</div><p class="muted">'+descInput(chosen)+' · '+period.slice(0,4)+'</p>'+table+'<p>'+(active?'Com RBT12 de <b>'+cash(d.rbt)+'</b>, faltam <b>'+cash(gap)+'</b> para atingir o teto da '+active+'ª faixa. O valor muda quando um mês entra e outro sai do cálculo.':'Faixas de referência para estudo.')+'</p>'+btn('history',icon('calendar-range',16)+'Abrir os 12 meses','link')+'</section>'+limits(d)+'</div><div class="columns halves"><section class="card"><h2>O que conferir com a contabilidade</h2><p class="muted">Marque o que já revisou. Esta lista não comprova elegibilidade.</p>'+['Opção pelo Simples e vigência de cada regime','Sócios, administradores, outras empresas e vínculos','Receita do ano anterior e do ano corrente','Contratos, notas, anexos e retenções por atividade','Folha, encargos e extrato do PGDAS-D','Escolha de IBS e CBS para o semestre'].map((s,i)=>'<label class="check"><input type="checkbox" data-check="'+i+'" '+(checklists[company].includes(i)?'checked':'')+'>'+s+'</label>').join('')+'<p id="progress">'+checklists[company].length+' de 6 itens revisados</p></section><section class="card"><h2>Participações e receita global</h2><p>Empresas com sócios em comum podem precisar considerar outras receitas para manter o Simples. Analise os vínculos de cada sócio e a participação de pessoas jurídicas.</p>'+summ('Ano anterior · '+(+period.slice(0,4)-1),cash(d.prev))+summ('Ano atual · '+period.slice(0,4),cash(d.rba))+summ('Outra empresa · ano atual',cash(summarize(1-company,period).rba))+note('A soma gerencial das duas empresas é <b>'+cash(report(2).rba)+'</b>. A receita global legal depende dos vínculos pertinentes, inclusive com outras empresas. A faixa de cada empresa continua individual.')+ext('https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm','Ver art. 3º da LC 123')+'</section></div>'+note('O simulador cobre as cinco primeiras faixas em situações comuns. A 6ª faixa, a ultrapassagem dos limites, o início de atividade e tratamentos específicos exigem cálculos adicionais.')+composition(d);
}
function setKind(){
 const a=kind[company];
 return '<label class="field"><span>Classificação hipotética da venda</span><select id="kind">'+annexes.map(k=>'<option '+(a===k?'selected':'')+' value="'+k+'">'+descInput(k)+'</option>').join('')+'</select></label>';
}
function simulate(d){
 if(!d.ok)return blocked(d)+noteSim();
 return '<div class="columns sales"><section class="card inputs"><h2>Nova operação</h2><p>'+names[company]+' · '+dateName(period)+'</p>'+setKind()+field('additional','Valor da venda',add[company])+field('expenses','Custo direto da operação',expenses[company])+'<div id="extraHint"></div>'+btn('apply',icon('check')+'Aplicar à simulação','btn primary wide')+'<small>Não grava no ERP ou na apuração oficial.</small></section><section class="card" id="saleResult" aria-live="polite"></section></div>'+noteSim();
}
function computeSale(){
 const value=read('additional'),cost=read('expenses'),a=$('#kind').value,out=$('#saleResult'),action=$('[data-a=apply]');
 $('#extraHint').innerHTML='<small>'+(a==='IV'?'A contribuição previdenciária patronal fora do DAS não está incluída.':a==='III'||a==='V'?'Confirme o anexo. Serviços sujeitos ao fator R exigem cálculo prévio com a folha.':period>='2027'?'Em 2027, valide a NCM e o IPI mantido antes de escolher o anexo.':'Confira a natureza da operação e o destino da mercadoria antes de classificar.')+'</small>';
 action.disabled=true;
 if(!Number.isFinite(value+cost)){out.innerHTML=note(invalidInput,'warn');return}
 add[company]=value;expenses[company]=cost;kind[company]=a;
 const d=report(),after=summarize(company,period,value,a);
 if(!after.ok){out.innerHTML=blocked(after);return}
 action.disabled=!(value>0&&after.ok);
 const tax=closeTo(after.tax-d.tax),balance=closeTo(value-tax-cost),effective=after.rows.find(r=>r.annex===a)?.effective;
 const influences=offset(period,period>='2026-12'?2:1);
 let info='Esta venda entra na receita acumulada do ano agora. A primeira RBT12 que a inclui é a de <b>'+dateName(influences)+'</b>.';
 if(valid.includes(influences)&&d.keys.length){
  const then=summarize(company,influences),amt=closeTo(then.rbt+value);
  info+=' Mantidas as outras receitas, a RBT12 passaria de '+cash(then.rbt)+' para <b>'+cash(amt)+'</b>.';
 }
 out.innerHTML=blocked(d)+'<div class="row"><h2>Impacto na venda</h2>'+chip('Anexo '+a)+'</div><div class="bigresult"><div><small>DAS adicional</small><strong>'+cash(tax)+'</strong></div><div><small>Alíquota da operação</small><strong>'+pct(effective)+'</strong></div></div>'+summ('Receita após a venda',cash(after.total))+summ(d.partial?'DAS parcial antes':'DAS antes da venda',cash(d.tax))+summ(d.partial?'DAS parcial depois':'DAS após a venda',cash(after.tax))+summ('Carga média antes e depois',blockedPct(d)+' → '+blockedPct(after))+summ('Saldo após DAS e custo direto',cash(balance))+'<small>Não inclui despesas fixas ou outros tributos.</small>'+note(info);
}
function reform(){
 const a=study.timeline[era];
 return '<section class="card reform">'+seg('era',study.timeline.map(t=>t.period),era,'Etapa da reforma','years')+'<div class="reformbody"><div><h2>'+a.title+'</h2><p>'+a.body+'</p>'+ext(a.url)+'</div><div class="action"><b>'+icon('clipboard-list',18)+'Na prática</b><p>'+a.action+'</p></div></div></section><div class="columns reading"><section class="card"><div class="row"><h2>Dúvidas da operação</h2>'+chip('9 respostas')+'</div>'+study.questions.map((item,i)=>'<details><summary>'+item.q+icon('chevron-down',16)+'</summary><p>'+item.a+'</p>'+ext(item.url)+'</details>').join('')+'</section><section class="card deadlines"><h2>Prazos da transição</h2><p class="muted">Situações específicas de ingresso ou opção. Confira os prazos de cada CNPJ.</p>'+study.alerts.map((e,i)=>'<article>'+chip(icon('calendar-days',14)+e.date.split('-').reverse().join('/'),'amber')+'<h3>'+e.title+'</h3><p>'+e.body+'</p>'+ext(e.url,'Receita Federal')+'</article>').join('')+'</section></div>'+note('IBS é o Imposto sobre Bens e Serviços. CBS é a Contribuição sobre Bens e Serviços. O regime regular muda a forma de calcular débitos e créditos. '+btn('how','Comparar os dois cenários','link'));
}
function openDlg(title,body,context=names[company]+' · '+dateName(period)){
 modal.innerHTML='<div class="dialogtop"><div><span class="muted">'+context+'</span><h2 id="dlgTitle">'+title+'</h2></div>'+icoBtn('close','x','Fechar')+'</div><div class="dialogbody">'+body+'</div>';
 if(!modal.open)modal.showModal();$('.dialogbody').scrollTop=0;
}
const buttons=(action,title)=>'<div id="error" role="alert"></div><div class="actions">'+btn('close','Cancelar')+btn(action,title,'btn primary')+'</div>';
function edit(){
 openDlg('Simular receitas do mês',note('Base de notas de '+cash(amountOf(base[company][period]))+'. Mova valores pendentes para o anexo adequado somente para simular. Nenhuma nota será alterada.')+field('fP','Valor ainda sem classificação',data[company][period].pendente)+annexes.map(a=>field('f'+a,descInput(a),data[company][period][a])).join('')+'<div id="editTotal"></div>'+note('Serviços podem depender do fator R. No Anexo IV, a CPP externa não entra no valor do DAS. '+(period>='2027'?'Verifique as regras de IPI mantido antes de usar o Anexo II.':''))+buttons('save','Aplicar à simulação'));editResult();
}
function editResult(){
 let values=annexes.map(a=>read('f'+a)),pendente=read('fP'),ok=Number.isFinite(pendente)&&values.every(Number.isFinite);
 $('#editTotal').innerHTML=ok?summ('Receita total',cash(sum([...values,pendente])))+summ('Diferença para as notas',cash(closeTo(sum([...values,pendente])-amountOf(base[company][period])))):note(invalidInput,'warn');
 $('[data-a=save]').disabled=!ok;return ok?{pendente,...Object.fromEntries(annexes.map((a,i)=>[a,values[i]]))}:null;
}
function historyDialog(){
 const d=report(),ks=d.keys;if(!ks.length){openDlg('Histórico incompleto',note('O período selecionado não possui os 12 meses anteriores ou tabela de cálculo disponível.'));return}
 openDlg('Receita dos 12 meses','<p>'+(period<'2027'?'Em 2026, a janela termina no mês anterior à apuração.':'A partir de 2027, o mês anterior à apuração também fica de fora da janela.')+' Usamos um histórico completo por competência.</p><div class="historyFields">'+ks.map((k,i)=>field('hist'+i,dateName(k,true),amountOf(data[company][k]))).join('')+'</div><div id="histSum"></div>'+note('Editar um total redistribui o valor entre os anexos daquele mesmo mês, mantendo a proporção das categorias. Se o total era zero, usamos o Anexo I. A alteração afeta todos os meses relacionados neste cenário.')+buttons('saveHistory','Aplicar à simulação'));historyResult();
}
function historyResult(){
 const values=Array.from({length:12},(_,i)=>read('hist'+i)),ok=values.every(Number.isFinite);
 $('#histSum').innerHTML=ok?summ('RBT12',cash(sum(values))):note(invalidInput,'warn');
 $('[data-a=saveHistory]').disabled=!ok;return ok?values:null;
}
function scaleMonth(a,total){
 const was=amountOf(a);let oldSum=0,cur=0;
 return Object.fromEntries([...annexes,'pendente'].map((k,i)=>{oldSum=closeTo(oldSum+a[k]);let next=was?Math.round(oldSum/was*total*100):Math.round(total*100);let scaled=(next-cur)/100;cur=next;return [k,scaled]}));
}
function memory(){
 const d=report();
 if(company===2){
  openDlg('Média ponderada das empresas',blocked(d)+d.parts.map((p,i)=>'<h3>'+names[i]+'</h3>'+summ('Receita',cash(p.total))+summ('DAS',cash(p.tax))).join('')+summ('Receita total',cash(d.total))+summ('Soma dos documentos de arrecadação',cash(d.tax))+(d.ok&&d.total?note(cash(d.tax)+' ÷ '+cash(d.total)+' = <b>'+pct(d.avg,4)+'</b>'):'')+'<p>A soma serve ao planejamento financeiro. Cada empresa tem seu próprio cálculo e recolhimento.</p>');return;
 }
 openDlg('Como chegamos ao DAS',blocked(d)+'<p>Receita dos 12 meses de referência (RBT12) de <b>'+cash(d.rbt)+'</b> · '+interval(d)+'.</p>'+d.rows.map(r=>'<div class="formula"><h3>'+desc(r.annex)+' · Anexo '+r.annex+'</h3><span>'+r.band+'ª faixa · nominal de '+pct(r.nominal)+'</span><p>('+cash(d.rbt||1)+' × '+pct(r.nominal)+' − '+cash(r.pd)+') ÷ '+cash(d.rbt||1)+' = <b>'+pct(r.effective,4)+'</b></p>'+summ('DAS sobre '+cash(r.base),cash(r.tax))+'</div>').join('')+(d.ok?summ(d.partial?'DAS parcial estimado':'DAS estimado',cash(d.tax))+(d.partial?'Faltam valores a classificar.':d.total?note('Carga média do DAS = '+cash(d.tax)+' ÷ '+cash(d.total)+' = <b>'+pct(d.avg,4)+'</b>.'):'Sem receita no mês. A média não se aplica.'):'')+'<p>Percentuais exibidos com arredondamento. Aplicamos a fração completa antes de arredondar o tributo de cada anexo. '+(d.rbt===0?'Uma RBT12 comprovadamente zerada usa R$ 1,00 apenas para a alíquota.':'')+'</p>'+btn('history',icon('calendar-range',16)+'Conferir meses da RBT12','link'));
}
function reconcile(){
 const d=report();if(company===2||!d.ok||d.partial){memory();return}
 const values=paid[company+period]||[null,null];
 openDlg('Conferir o DAS',note('Preencha com o extrato e o comprovante da empresa. Os campos ficam somente nesta sessão.')+field('assessed','Principal declarado no PGDAS-D',values[0])+field('paid','Principal pago, sem multa ou juros',values[1])+'<div id="compared" aria-live="polite"></div><p>Este exercício não comprova declaração ou pagamento.</p>'+buttons('keep','Guardar nesta sessão'));compareDAS();
}
function compareDAS(){
 let d=report(),assessed=read('assessed'),real=read('paid'),ok=Number.isFinite(assessed+real);
 $('#compared').innerHTML=ok?summ('Estimativa da tela',cash(d.tax))+summ('Declarado menos estimado',cash(closeTo(assessed-d.tax)))+summ('Saldo do principal',cash(closeTo(assessed-real)))+(assessed!==d.tax?note('Confira os anexos, ajustes, documentos fiscais e arredondamentos antes de fechar.','warn'):''):note(invalidInput,'warn');
 $('[data-a=keep]').disabled=!ok;return ok?[assessed,real]:null;
}
function compareDlg(){
 const ls=['DAS completo','DAS sem IBS e CBS','Débitos de CBS','Créditos elegíveis de CBS','Débitos de IBS','Créditos elegíveis de IBS'];
 openDlg('IBS e CBS dentro ou fora do DAS','<p>Compare o mesmo volume de vendas. Os seis valores abaixo são exemplos independentes do painel mensal. Substitua pelos valores da simulação contábil.</p><div class="historyFields">'+ls.map((l,i)=>field('n'+i,l,compareNums[i])).join('')+'</div><div id="compare" aria-live="polite"></div>'+note('No regime regular, a empresa pode aproveitar créditos elegíveis. Com IBS e CBS no DAS, ela não aproveita esses créditos nas compras. O cliente elegível no regime regular pode se creditar do equivalente devido pelo Simples na operação.')+ext(study.questions[7].url,'LC 214, arts. 41 e 47'),'Exercício ilustrativo · cenário de 2027');doCompare();
}
function doCompare(){
 const arr=Array.from({length:6},(_,i)=>read('n'+i)),out=$('#compare');
 if(!arr.every(Number.isFinite)){out.innerHTML=note(invalidInput,'warn');return}
 const [full,part,cbs,ccbs,ibs,cibs]=arr;
 if(part>full){out.innerHTML=note('Confira a parcela residual. No mesmo cenário, o DAS sem IBS e CBS não pode superar o DAS completo.','warn');return}
 compareNums=arr;let c=closeTo(cbs-ccbs),i=closeTo(ibs-cibs),regular=closeTo(part+Math.max(0,c)+Math.max(0,i));
 out.innerHTML=summ('Dentro do DAS',cash(full))+summ('Fora · DAS residual + CBS + IBS',cash(regular))+summ('Diferença do regime regular',cash(closeTo(regular-full)))+((i<0||c<0)?'<p>Crédito remanescente de CBS de '+cash(Math.max(0,-c))+' e de IBS de '+cash(Math.max(0,-i))+'. Sem compensação cruzada.</p>':'')+'<p>O resultado considera o desembolso do mês, sem saldo anterior, restituições ou custo administrativo.</p>';
}
function help(){
 openDlg('Sobre os dados fiscais','<p>Selecione o mês e uma empresa. Clique em qualquer indicador para ver os detalhes. Edite o histórico ou leve uma venda ao simulador.</p>'+note('As notas do Mubisys são uma referência de faturamento. O regime e os anexos são hipóteses para conferência. A Universo Comunicação tem regime pendente e só entra na estimativa após você ativar a hipótese de Simples.')+'<h3>Escopo do cálculo</h3><p>Empresas já estabelecidas, com histórico completo, competência, mercado interno comum e os cinco primeiros intervalos de receita. Apenas DAS, sem retenções, substituição tributária, monofásicos, benefícios, tributos externos, regra de início de atividade ou ajustes de partilha. Em 2027, IBS e CBS dentro do DAS. Confira classificação, vínculo societário e fator R. O anexo da operação depende do contrato, do produto e da legislação.</p><p>Faixa e alíquota variam com a RBT12. Os limites anuais usam o acumulado no ano. O painel bloqueia a estimativa se a RBT12 ou o acumulado do ano atual ou anterior superar R$ 3,6 milhões. Isso não determina exclusão automática. O arredondamento por anexo pode gerar diferenças de centavos frente ao PGDAS-D.</p><h3>Para validar os tributos</h3><p>Confirme opção, participação societária, receitas por documento e por mês, folha, regime e vigência. Compare com o extrato do PGDAS-D ou apuração própria de cada empresa.</p><p>A consulta lê totais por emissão do Mubisys e não transmite declarações. Os ajustes ficam somente na memória desta aba e somem ao recarregar. Apenas os links de referência abrem sites externos.</p><h3>Fontes oficiais</h3><div class="sources">'+ext(study.questions[0].url,'Perguntão do Simples, capítulo 5')+ext(study.questions[2].url,'LC 123, art. 3º, art. 18 e anexos')+ext('https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=92278','Resolução CGSN 140')+ext(study.questions[5].url,'LC 214, arts. 41, 47, 348, 517 e 544')+ext(study.timeline[3].url,'Emenda Constitucional 132')+'</div>','Impresilk · Fiscal');
}
function download(){
 let d=report(),items=company===2?d.parts:[d],rows=[['Origem','Competência','Empresa','Anexo','Receita (R$)','Efetiva (%)','DAS (R$)']];
 items.forEach(item=>{if(item.rows.length)item.rows.forEach(r=>rows.push([(revisao?'Demonstração':editado?'Simulação':'Mubisys • estimativa'),period,names[item.c],r.annex,norm(r.base),norm(r.effective,6),norm(r.tax)]));else rows.push([(revisao?'Demonstração':editado?'Simulação':'Mubisys • estimativa'),period,names[item.c],item.ok?'Sem receita':'Pendente',norm(item.total),'',item.ok?'0,00':''])});
 for(const item of items)if(item.rows.length&&item.pendente)rows.push(['A classificar',period,names[item.c],'Pendente',norm(item.pendente),'','']);
 rows.push([(revisao?'Demonstração':editado?'Simulação':'Mubisys • estimativa'),period,names[company],'Total',norm(d.total),d.avg!==null?norm(d.avg,6):'',d.ok&&!d.partial?norm(d.tax):'']);
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 const a=document.createElement('a');a.href=url;a.download='Fiscal-estimativa-'+period+'-'+company+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
ouvir('click',e=>{
 let b=e.target.closest('[data-a]');if(!b)return;
 let [action,arg]=b.dataset.a.split(':'),idx=Number(arg);
 switch(action){
 case 'refresh':if(!editado||window.confirm('Recarregar e descartar as simulações desta tela?'))atualizar();return;
 case 'theme':host.dataset.theme=host.dataset.theme==='dark'?'light':'dark';$('button[data-a=theme]').innerHTML=icon(host.dataset.theme==='dark'?'sun':'moon');return;
 case 'tab':tab=idx;if(tab!==0&&company===2)company=0;render(true);return;
 case 'co':company=idx;break;
 case 'next':case 'prev':case 'month':period=arg||offset(period,action==='next'?1:-1);break;
 case 'metric':metric=idx;break;
 case 'annex':chosen=annexes[idx];break;
 case 'era':era=idx;break;
 case 'toggleU':if(modal.open)modal.close();simU=!simU;break;
 case 'edit':edit();return;
 case 'save':{const v=editResult();if(!v)return;editado=true;data[company][period]=v;modal.close();break}
 case 'history':historyDialog();return;
 case 'saveHistory':{const values=historyResult();if(!values)return;editado=true;Fiscal.windowKeys(period).forEach((k,j)=>data[company][k]=scaleMonth(data[company][k],values[j]));modal.close();break}
 case 'reconcile':reconcile();return;
 case 'keep':{let v=compareDAS();if(!v)return;paid[company+period]=v;modal.close();break}
 case 'close':modal.close();return;
 case 'how':compareDlg();return;
 case 'memory':memory();return;
 case 'help':help();return;
 case 'apply':{computeSale();if(b.disabled)return;const a=kind[company];editado=true;data[company][period][a]=closeTo(data[company][period][a]+add[company]);tab=0;render(true);return}
 case 'reset':openDlg('Restaurar a base importada?','<p>As edições e simulações desta sessão serão descartadas.</p>'+buttons('confirmreset','Restaurar'),'Fiscal');return;
 case 'confirmreset':modal.close();editado=false;data=makeData();company=0;tab=0;period=valid.at(-1);metric=1;simU=false;chosen='II';era=1;add=[50000,25000];expenses=[24000,13500];kind=['I','I'];paid={};checklists=[[],[]];compareNums=[8500,6800,3200,1500,160,60];render(true);return;
 case 'csv':download();return;
 case 'print':window.print();return;
 default:return
 }
 render();const prev=[...area.querySelectorAll('#root [data-a]')].find(el=>el.dataset.a===b.dataset.a);if(prev&&['metric','annex','co','era','prev','next'].includes(action))prev.focus({preventScroll:true});
});
ouvir('input',e=>{
 let k=e.target.id;
 if(k==='additional'||k==='expenses')computeSale();
 if(/^f[IVP]+$/.test(k))editResult();
 if(/^hist\d+$/.test(k))historyResult();
 if(k==='assessed'||k==='paid')compareDAS();
 if(/^n\d$/.test(k))doCompare();
});
ouvir('change',e=>{
 if(e.target.id==='period'){period=e.target.value;render()}
 if(e.target.id==='kind')computeSale();
 if(e.target.hasAttribute('data-check')){checklists[company]=[...area.querySelectorAll('[data-check]:checked')].map(el=>+el.dataset.check);$('#progress').textContent=checklists[company].length+' de 6 itens revisados'}
});
ouvir('focusin',e=>{if(e.target.matches('input[type=text]'))e.target.select()});
host.dataset.theme=document.documentElement.classList.contains('dark')?'dark':'light';
render();
return ()=>{disposables.abort();observer.disconnect();clearTimeout(throttle);if(modal.open)modal.close();area.replaceChildren()};
}
