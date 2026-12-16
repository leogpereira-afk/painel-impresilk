import {useState,useEffect,useRef} from 'react';
import {ArrowUpRight, CalendarClock, ChartNoAxesCombined, ChevronDown, CircleAlert, FileDown, FileText, History, ListChecks, RefreshCw, Sparkles, Users} from 'lucide-react';
import Silk from '../Silk.jsx';
import {moedaCheia, numero, dataLonga} from '../../lib/format.js';
import {frescor} from '../../lib/frescor.js';
import {FAIXAS} from '../../lib/calc/resumoCarteira.js';
import {PESOS_SILK,validarPesos} from '../../lib/calc/cobrancaSilk.js';
import './central.css';

export const reais=v=>Number.isFinite(v)?moedaCheia(v):'Indisponível';
const qtd=n=>Number.isFinite(n)?numero(n):'—';
const carimbo=em=>{const f=frescor(em);return f?f.dia+' · '+f.hhmm:'Sem leitura';};
const abas=[
  ['cobranca','Próximos contatos',CalendarClock],['lista','Títulos e meses',ListChecks],
  ['faturar','Não faturadas',FileText],['vendedores','Vendedores',Users],
  ['analise','Análise',ChartNoAxesCombined],['vendas','Vendas em aberto',History],['relatorios','Relatórios',FileDown],
];

export function Navegacao({aba,aoAbrir,visao}){
  const barra=useRef(null);
  useEffect(()=>{
    const alinhar=()=>{
      const nav=barra.current;
      const item=nav?.querySelector('[aria-current]');
      if(!item||nav.scrollWidth<=nav.clientWidth)return;
      nav.scrollLeft=item.offsetLeft-(nav.clientWidth-item.offsetWidth)/2;
    };
    alinhar();
    window.addEventListener('resize',alinhar);
    return ()=>window.removeEventListener('resize',alinhar);
  },[aba]);
  const k=visao.kpis;
  const contadores={cobranca:k.clientes,lista:k.titulos,faturar:k.entregas};
  return <nav ref={barra} className="ca2-nav sem-impressao" aria-label="Áreas de contas atrasadas">
    {abas.map(([id,nome,Icone])=><button key={id} type="button" aria-current={aba===id?'page':undefined}
      onClick={()=>aoAbrir(id)}><Icone size={16} aria-hidden/>{nome}
      {Number.isFinite(contadores[id])&&<span>{contadores[id]}</span>}</button>)}
  </nav>;
}

export function Resumo({visao,aoIr,aoFiltrar,carregando,erroFonte,aoAtualizar,imprimirLista}){
  const {kpis:k,cobertura:c,atualizadoEm,ordensEm,pagosEm,exclusivo,desatualizada}=visao;
  const total=k.dinheiroParado;
  const fat=exclusivo?'Fora do filtro':carregando&&k.faturar===null?'Consultando…':reais(k.faturar);
  const taxa=total>0?Math.round(100*k.vencido/total):null;
  const participacao=parte=>taxa===null||taxa===0||taxa===100?null:<span className="ca2-percentual">{parte}%</span>;
  const alertas=c.avisos;
  const fonte=frescor(atualizadoEm);
  const selo=visao.erro?'Revise os filtros':desatualizada?'Última leitura':carregando?'Atualizando':exclusivo?'Só cobranças':k.parcial?'Cobertura parcial':'Posição atual';
  return <div className="ca2-resumo sem-impressao">
    <div className="ca2-cab">
      <div><h1>Contas atrasadas</h1>
        <details className="ca2-origem">
          <summary><span className={'ca2-ponto'+(k.parcial||desatualizada?' ca2-amarelo':'')}/>
            {visao.simulacao?'Simulação':'Mubisys'} · {fonte?carimbo(atualizadoEm):'Ver fontes'} <ChevronDown size={14}/>
          </summary>
          <div className="ca2-pop">
            <b>Leituras em Brasília</b>
            {[['Títulos',atualizadoEm],['Ordens de serviço',ordensEm],['Recebimentos',pagosEm],
              ['Última consulta de entregas',c.entregasEm],['Carga completa das entregas',c.completaEm],['Recuperações',c.recuperacoesEm]].map(([titulo,em])=>
                <p className="ca2-linha" key={titulo}>{titulo} <strong>{carimbo(em)}</strong></p>)}
            {visao.corte&&<p>Vencimentos desde {dataLonga(visao.corte)} na abertura. Selecione um intervalo para consultar os anteriores.</p>}
            <p>Ao abrir e a cada 10 minutos, o painel consulta os dados sincronizados do Mubisys. A revisão completa das entregas é diária.</p>
          </div>
        </details>
      </div>
      <div className="ca2-acoes">
        <button type="button" className="ca2-btn" disabled={carregando} onClick={aoAtualizar} aria-label="Atualizar carteira" title="Atualizar carteira">
          <RefreshCw size={16}/><span>Atualizar</span>
        </button>
        <button type="button" className="ca2-btn ca2-principal" onClick={imprimirLista?()=>window.print():()=>aoIr('relatorios')} disabled={!!visao.erro&&!imprimirLista}><FileDown size={16}/>Salvar PDF</button>
      </div>
    </div>
    <div className="ca2-saldos" aria-live="polite" aria-busy={carregando}>
      <div className="ca2-total">
        <div className="ca2-linha"><h2>Dinheiro parado</h2><span className="ca2-status">{selo}</span></div>
        <strong>{total===null?(carregando?'Consultando…':exclusivo?'Fora do filtro':'Indisponível'):reais(total)}</strong>
        {taxa!==null&&<div className="ca2-faixa" aria-hidden><i style={{width:taxa+'%'}}/></div>}
        <span>{total===null?'Consulte os componentes disponíveis':k.parcial?'Subtotal conhecido das duas fontes':'Vencido + saldo entregue a faturar'}</span>
      </div>
      <button type="button" onClick={()=>aoIr('lista')} className="ca2-parte" disabled={k.vencido===null}>
        <span><i/>Saldo vencido {participacao(taxa)}<ArrowUpRight size={16}/></span><strong>{reais(k.vencido)}</strong>
        <small>{qtd(k.titulos)} {k.titulos===1?'título':'títulos'} · {qtd(k.clientes)} {k.clientes===1?'cliente':'clientes'}</small>
      </button>
      <button type="button" onClick={()=>aoIr('faturar')} className="ca2-parte ca2-faturar">
        <span><i/>Entregue a faturar {participacao(100-taxa)}<ArrowUpRight size={16}/></span><strong>{fat}</strong>
        <small>{k.entregas===null?'Ver cobertura':qtd(k.entregas)+' O.S. com saldo a faturar'}</small>
      </button>
    </div>
    <div className="ca2-medidas">
      <button type="button" disabled={!k.acima90} onClick={()=>aoFiltrar({diasMin:String(Math.max(91,Number(visao.filtros.diasMin)||0))},'lista')}>
        <span>Mais de 90 dias</span><b>{reais(k.acima90)}</b></button>
      <button type="button" disabled={!k.semContato} onClick={()=>aoFiltrar({contato:'sem'},'cobranca')}>
        <span>Sem contato</span><b>{qtd(k.semContato)} <small>{k.semContato===1?'cliente':'clientes'}</small></b></button>
      <button type="button" disabled={!k.promessas} onClick={()=>aoFiltrar({situacao:'vencida'},'cobranca')}>
        <span>Promessas vencidas</span><b>{qtd(k.promessas)} <small>{k.promessas===1?'cliente':'clientes'}</small></b></button>
      <button type="button" onClick={()=>aoIr('analise')} className="ca2-rec">
        <span>Recuperado no mês{!k.recuperadoParcial||k.recuperado===null?'':' · parcial'}</span>
        <b>{k.recuperacaoFora?'Fora do filtro':reais(k.recuperado)}</b></button>
    </div>
    {erroFonte&&<div role="alert" className="ca2-aviso"><span>{erroFonte}</span>
      <button type="button" className="ca2-link" onClick={aoAtualizar} disabled={carregando}>Tentar novamente</button></div>}
    <details className={'ca2-explica'+(alertas.length?' ca2-atencao':'')}>
      <summary>{alertas.length?<><CircleAlert size={15}/>{alertas[0]}</>:<>Como o dinheiro parado é calculado</>} <ChevronDown size={14}/></summary>
      {alertas.slice(1).map(a=><p key={a}>{a}</p>)}
      <p>Contamos o saldo vencido de cada título e apenas a parte das entregas que ainda falta faturar. Descontamos o que já está coberto por parcelas, recebimentos e sinal, sem abater duas vezes. A consulta inclui parcelas a vencer em até 90 dias. Elas reduzem o saldo a faturar e ficam fora do vencido.</p>
      <p>Uma venda em produção ou sem confirmação de entrega não entra no saldo a faturar. Um título compartilhado entra uma única vez. Recuperado no mês considera baixas após o vencimento no mês atual de Brasília, dentro dos filtros.</p>
    </details>
  </div>;
}

export function SeloSilk({silk}){
  return <span className="ca2-score" data-faixa={silk.faixa}>
    {Number.isFinite(silk.pontos)?silk.pontos+'/100 · ':''}{FAIXAS[silk.faixa]||'Sem pontuação'}
  </span>;
}

const criterios={tempo:'Dias em aberto',valor:'Saldo',promessa:'Promessa vencida',contato:'Tempo sem contato',reincidencia:'Reincidência'};
function AjustarPesos({pesos,aoAplicar}){
  const [rascunho,editar]=useState(pesos);
  const total=Object.values(rascunho).reduce((s,v)=>s+Number(v),0);
  const valores=Object.fromEntries(Object.entries(rascunho).map(([k,v])=>[k,Number(v)]));
  const valido=Object.values(rascunho).every(v=>v!=='')&&validarPesos(valores);
  return <details className="ca2-pesos">
    <summary><Sparkles size={14}/> Critérios do Silk <ChevronDown size={14}/></summary>
    <p>Quanto maior a nota, mais urgente a análise. A sugestão não muda a prioridade que a equipe registrou.</p>
    <p>Crítica a partir de 80, alta de 60 a 79, atenção de 40 a 59 e acompanhamento abaixo de 40. O Silk usa só os critérios disponíveis para cada etapa.</p>
    <div className="ca2-campos">
      {Object.entries(criterios).map(([k,nome])=><label className="ca2-campo" key={k}>{nome}
        <input type="number" value={rascunho[k]} min="0" max="100" step="0.01" onChange={e=>editar({...rascunho,[k]:e.target.value})}/>
      </label>)}
    </div>
    <div className="ca2-linha">
      <span role="status">{numero(total)} de 100 pontos · {valido?'Válido para esta sessão':'Use pesos de 0 a 100 que somem 100'}</span>
      <div className="ca2-acoes"><button type="button" className="ca2-btn" onClick={()=>{editar(PESOS_SILK);aoAplicar(PESOS_SILK);}}>Usar padrão</button>
        <button type="button" className="ca2-btn ca2-principal" disabled={!valido} onClick={()=>aoAplicar(valores)}>Aplicar pesos</button></div>
    </div>
  </details>;
}

export function Orientacao({lista,faturar=false,desatualizada,pesos,aoAplicar,aoAbrir}){
  const caso=lista.reduce((m,c)=>Number.isFinite(c.silk?.pontos)&&(!m||c.silk.pontos>m.silk.pontos)?c:m,null);
  return <section className="ca2-silk">
    <Silk portrait decorative/>
    <div><b>Silk · {faturar?'Faturamento':'Cobrança'}</b>
      {desatualizada?<p>Atualize as fontes para retomar as sugestões.</p>:caso?<p><button type="button" className="ca2-link" onClick={()=>aoAbrir(caso)}>{faturar?'O.S. '+caso.numero:caso.cliente}</button> · {caso.silk.acao}</p>
        :<p>Sem caso com pontuação disponível neste recorte.</p>}
    </div>
    <AjustarPesos pesos={pesos} aoAplicar={aoAplicar}/>
  </section>;
}
