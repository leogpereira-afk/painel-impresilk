import {useMemo,useState} from 'react';
import {ChartNoAxesCombined, MapPinned, Scale, ExternalLink} from 'lucide-react';
import {MAPA_UF,mercadoSilk,compararPrecosSilk,diferencaOferta,precoHistorico} from '../../lib/licitacoes-inteligencia.mjs';
import {urlOficialSegura} from '../../lib/licitacoes-pesquisa.mjs';
import './inteligencia-silk.css';

const num=(n,d=1)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:d}):'—';
const taxa=n=>Number.isFinite(n)?num(n)+'%':'—';
const moeda=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4}):'—';
const data=d=>d?d.split('-').reverse().join('/'):'—';
const referencia=l=>[l.processo, l.comando.lote&&'lote '+l.comando.lote,l.comando.item&&'item '+l.comando.item,
  l.comando.codigoItem&&'cód. '+l.comando.codigoItem].filter(Boolean).join(' · ')||'Processo a identificar';
const AGRUPAMENTOS={produto:'Produto',orgao:'Órgão comprador'};

function Ficha({linha:l,aoAbrir,hoje,nota='',comPreco=false}) {
  const c=l.comando;
  const diferenca=comPreco?diferencaOferta(l,hoje):null;
  const fonte=urlOficialSegura(c.fonteResultado);
  return <div className="li4-reg">
    <div>
      <strong>{l.orgao} · {referencia(l)}</strong>
      <p>{l.produto} · {l.rotulo} {c.resultadoEm&&'· '+data(c.resultadoEm)}</p>
      {nota&&<p className="li4-alerta">{nota}</p>}
      {comPreco&&<p>Vencedor · {l.ganha?'Impresilk':c.vencedor||'Nome a confirmar'} · {moeda(c.precoVencedor)}/{c.preco.unidade}
        {diferenca!==null&&<> · Nossa oferta {moeda(c.precoOfertado)} ({diferenca>0?'+':''}{taxa(diferenca)} sobre o vencedor)</>}</p>}
    </div>
    <div className="li4-links">
      {fonte&&<a href={fonte} target="_blank" rel="noopener noreferrer">Resultado <ExternalLink size={14} aria-hidden="true"/></a>}
      <button type="button" className="lc-btn" onClick={()=>aoAbrir(l.item)}>Abrir ficha</button>
    </div>
  </div>;
}

function Grupos({grupos,aoAbrir,tipo='normal',hoje}) {
  return <div className="li4-lista">{grupos.map(g=>{
    const c=g.linhas[0].comando;
    const concorrente=tipo==='concorrente';
    const motivo=tipo==='motivo';
    return <details key={g.id}>
      <summary>
        <span className="li4-linha">
          <strong>{g.nome}</strong>
          <span>{motivo?`${g.n} · ${taxa(g.percentual)}`:concorrente?`${g.n} resultado(s)`:`${g.ganhas} de ${g.n} · ${taxa(g.taxa)}`}</span>
        </span>
        {motivo&&<span className="li4-linha">
          <span className="li4-barra"><span style={{width:g.percentual+'%'}}/></span>
          <span>{taxa(g.acumulado)} acum.</span>
        </span>}
        {concorrente&&<small>{c.cnpjVencedor||'Sem CNPJ · ocorrência isolada'}</small>}
        {tipo==='local'&&<small>{g.distancias?`${num(g.kmMin,2)}${g.kmMax===g.kmMin?'':' a '+num(g.kmMax,2)} km · ${g.distancias} de ${g.n} com distância`:'Distância a confirmar'}</small>}
      </summary>
      {g.linhas.map(l=>{
        const temPreco=concorrente&&precoHistorico(l,hoje)!==null;
        return <Ficha key={l.item.id} linha={l} aoAbrir={aoAbrir} hoje={hoje}
          comPreco={temPreco} nota={motivo&&l.comando.licao?'Lição · '+l.comando.licao:''}/>;
      })}
    </details>;
  })}</div>;
}

function Historico({m,aoAbrir,hoje}) {
  const [quebra,setQuebra]=useState('produto');
  const grupos=quebra==='produto'?m.porProduto:m.porOrgao;
  const principal=m.pareto[0];
  return <>
    {m.n>0&&<div className="li4-dupla">
      <section className="lc-box li4-bloco">
        <h3>Pareto das perdas</h3>
        {principal?<p><strong>{principal.nome}</strong> aparece em {principal.n} de {m.comMotivo} perdas com motivo. O acumulado usa uma ocorrência por item ou lote.</p>
          :<p>{m.perdas.length?'Informe o motivo na ficha de cada perda para identificar padrões.':'Sem perdas homologadas neste recorte.'}</p>}
        {m.semMotivo>0&&<details className="li4-revisar">
          <summary>{m.semMotivo} sem motivo · fora do Pareto</summary>
          {m.semClassificacao.map(l=><Ficha key={l.item.id} linha={l} aoAbrir={aoAbrir}/>)}
        </details>}
        <Grupos grupos={m.pareto} tipo="motivo" aoAbrir={aoAbrir} hoje={hoje}/>
      </section>
      <section className="lc-box li4-bloco">
        <div className="li4-linha">
          <h3>Vitórias no histórico</h3>
          <select value={quebra} onChange={e=>setQuebra(e.target.value)} aria-label="Agrupar resultados por">
            {Object.entries(AGRUPAMENTOS).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <p>Ganhas sobre resultados comprovados. Abra uma linha para consultar as fontes.</p>
        <Grupos grupos={grupos} aoAbrir={aoAbrir} hoje={hoje}/>
      </section>
      <section className="lc-box li4-bloco li4-toda">
        <h3>Concorrentes que venceram</h3>
        <p>Somente vencedores nas nossas perdas. O mesmo CNPJ reúne ocorrências. Sem a lista de todos os participantes, não há taxa de vitória dos concorrentes.</p>
        {m.semVencedor>0&&<p className="li4-alerta">{m.semVencedor} perda(s) sem identificação do vencedor.</p>}
        {m.vencedores.length?<Grupos grupos={m.vencedores} tipo="concorrente" aoAbrir={aoAbrir} hoje={hoje}/>
          :<p>Nenhum vencedor identificado no recorte.</p>}
      </section>
    </div>}
    {m.pendentes.length>0&&<details className="lc-box li4-bloco li4-revisar">
      <summary>Resultados fora das análises · {m.pendentes.length}</summary>
      {m.pendentes.map(({linha,motivo})=><Ficha key={linha.item.id} linha={linha} aoAbrir={aoAbrir} nota={motivo}/>)}
    </details>}
  </>;
}

function Precos({linhas,hoje,aoAbrir}) {
  const [id,setId]=useState('');
  const [janela,setJanela]=useState(365);
  const emDisputa=l=>!l.duplicada&&l.comando.natureza==='disputa'&&l.comando.criterio==='unitario'&&!l.ganha&&!l.perdida;
  const alvo=linhas.find(l=>l.item.id===id)||linhas.find(l=>emDisputa(l)&&l.preco?.valido)||linhas.find(emDisputa)||linhas[0];
  const c=alvo.comando;
  const r=compararPrecosSilk(alvo,linhas,hoje,janela);
  const temPreco=precoHistorico(alvo,hoje)!==null;
  const descricao=[c.produto,c.material,c.espessura,c.acabamento,c.instalacao==='sim'?'Com instalação':c.instalacao==='nao'?'Sem instalação':'',
    c.quantidade>0&&`${num(c.quantidade,4)} ${c.preco?.unidade||''}`,c.municipio,c.uf].filter(Boolean).join(' · ');
  return <section className="lc-box li4-bloco">
    <h3>Preços vencedores equivalentes</h3>
    <div className="li4-campos">
      <label>Ficha de referência
        <select value={alvo.item.id} onChange={e=>setId(e.target.value)}>
          {linhas.map(l=><option key={l.item.id} value={l.item.id}>{l.produto} · {referencia(l)} · {l.orgao}</option>)}
        </select>
      </label>
      <label>Janela anterior
        <select value={janela} onChange={e=>setJanela(Number(e.target.value))}>
          {[90,180,365,730].map(n=><option key={n} value={n}>{n} dias</option>)}
        </select>
      </label>
    </div>
    <Ficha linha={alvo} aoAbrir={aoAbrir} hoje={hoje} comPreco={temPreco} nota={r.erro||descricao}/>
    <p>Comparamos itens unitários de outros processos no filtro atual, com produto, material, espessura, acabamento, instalação, unidade, quantidade e destino iguais. Cada item homologado pesa uma vez, em valores nominais.</p>
    {!r.erro&&<>
      <p>Data de corte · <strong>{data(r.data)}</strong> {alvo.ganha||alvo.perdida?'(resultado desta ficha)':'(hoje)'}</p>
      {r.n>0?<div className="li4-indicadores">
        <div><span>Amostra</span><strong>{r.n}</strong></div>
        <div><span>Mediana por {c.preco.unidade}</span><strong>{moeda(r.mediana)}</strong></div>
        <div><span>Mínimo</span><strong>{moeda(r.min)}</strong></div>
        <div><span>Máximo</span><strong>{moeda(r.max)}</strong></div>
      </div>:<p className="li4-alerta">Nenhum item equivalente documentado. Revise os filtros de período e etapa ou complete o histórico.</p>}
      {r.n>0&&<p>{r.n<3&&<strong>Amostra pequena. </strong>}
        {r.diferencaPiso===null?'Calcule o piso da remessa na ficha antes de decidir.':
          <>Piso atual de <strong>{moeda(r.piso)}/{c.preco.unidade}</strong>, {r.diferencaPiso===0?'igual à mediana':`${taxa(Math.abs(r.diferencaPiso))} ${r.diferencaPiso>0?'acima':'abaixo'} da mediana`}. {r.diferencaPiso>0?'Revise custos e logística antes de definir o lance.':'Respeite o piso e confira a margem do pedido.'}</>}
      </p>}
      {r.excluidos.length>0&&<details className="li4-revisar"><summary>Por que outras fichas ficaram de fora?</summary>
        <p>Primeiro motivo encontrado em cada ficha.</p>
        {r.excluidos.map(([motivo,n])=><div key={motivo} className="li4-linha"><span>{motivo}</span><strong>{n}</strong></div>)}
      </details>}
      {r.amostra.map(l=><Ficha key={l.item.id} linha={l} aoAbrir={aoAbrir} hoje={hoje} comPreco/>)}
    </>}
  </section>;
}


function Territorio({m,aoAbrir,hoje}) {
  const [selecao,setSelecao]=useState('*');
  const uf=m.estados.some(g=>g.nome===selecao)?selecao:'*';
  const destinos=m.destinos.filter(g=>uf==='*'||g.uf===uf);
  const pico=Math.max(...m.estados.filter(g=>g.nome).map(g=>g.n),1);
  return <div className="li4-dupla">
    <section className="lc-box li4-bloco">
      <h3>Mapa de resultados</h3>
      <p>Esquema por UF de execução. A cor mais forte indica mais resultados homologados no recorte. Selecione uma UF para ver as cidades.</p>
      <div className="li4-mapa" role="group" aria-label="Resultados por UF de execução">
        {MAPA_UF.map(([sigla,x,y])=>{
          const g=m.estados.find(e=>e.nome===sigla);
          return <button key={sigla} type="button" style={{gridColumn:x,gridRow:y}}
            className={g&&g.n/pico>=.5?'li4-cheio':''} disabled={!g}
            aria-label={g?`${sigla} · ${g.n} resultado(s), ${g.ganhas} vitória(s)`:`${sigla} · sem resultados no recorte`}
            aria-pressed={uf===sigla} onClick={()=>setSelecao(uf===sigla?'*':sigla)}>
            <strong>{sigla}</strong><span>{g?.n??'—'}</span>
          </button>;
        })}
      </div>
      <p>O traço indica ausência de resultados na seleção. Fichas sem UF aparecem na lista.</p>
    </section>
    <section className="lc-box li4-bloco">
      <div className="li4-linha">
        <h3>Municípios de execução</h3>
        <select value={uf} onChange={e=>setSelecao(e.target.value)} aria-label="UF de execução">
          <option value="*">Todas as UFs</option>
          {m.estados.map(e=><option key={e.id} value={e.nome}>{e.nome||'UF pendente'} · {e.n}</option>)}
        </select>
      </div>
      <p>Vitórias sobre resultados comprovados. As distâncias são as informadas nas fichas. A sede do órgão não substitui o destino.</p>
      <Grupos grupos={destinos} aoAbrir={aoAbrir} hoje={hoje} tipo="local"/>
    </section>
  </div>;
}

const ABAS=[['historico','Histórico e perdas',ChartNoAxesCombined],['precos','Comparar preços',Scale],['mapa','Território',MapPinned]];
export default function MercadoSilk({linhas=[],todas=linhas,hoje,aoAbrir}) {
  const [aba,setAba]=useState('historico');
  const m=useMemo(()=>mercadoSilk(linhas,hoje),[linhas,hoje]);
  return <div className="li4">
    <section className="lc-box li4-bloco">
      <div className="li4-linha">
        <h3>Mercado · histórico da Impresilk</h3>
        <span>{linhas.length} de {todas.length} fichas no recorte</span>
      </div>
      <p>Resultados por item ou lote com identificação, data, homologação e fonte na ficha.
        {m.n>0&&<> De {data(m.inicio)} a {data(m.fim)}.</>}</p>
      {m.n>0?<div className="li4-indicadores">
        <div><span>Desfechos</span><strong>{m.n}</strong></div>
        <div><span>Vitórias</span><strong>{m.ganhas}</strong></div>
        <div><span>Perdas</span><strong>{m.perdas.length}</strong></div>
        <div><span>Taxa no recorte</span><strong>{taxa(m.taxa)}</strong></div>
      </div>:<p className="li4-alerta">Sem resultados comprovados neste recorte. Para formar o histórico, registre o item ou lote, a situação, a data e a fonte do resultado.</p>}
      {linhas.length<todas.length&&m.n>0&&(!m.ganhas||!m.perdas.length)&&<p className="li4-alerta">
        Este recorte tem apenas {m.ganhas?'vitórias':'perdas'} entre os resultados comprovados. Consulte a carteira completa para avaliar o desempenho geral.
      </p>}
      {m.credenciamentos>0&&<p>{m.credenciamentos} credenciamento(s) fora dos resultados. A adesão por si só não garante vitória ou ordem.</p>}
      {m.duplicadas>0&&<p>{m.duplicadas} ficha(s) com possível duplicidade fora dos totais.</p>}
      {linhas.length>0&&<div className="li4-botoes" role="group" aria-label="Análise de mercado">
        {ABAS.map(([valor,rotulo,Icone])=><button type="button" aria-pressed={aba===valor} key={valor} onClick={()=>setAba(valor)}>
          <Icone aria-hidden="true" size={16}/>{rotulo}
        </button>)}
      </div>}
    </section>
    {aba==='historico'&&<Historico m={m} aoAbrir={aoAbrir} hoje={hoje}/>}
    {aba==='precos'&&linhas.length>0&&<Precos linhas={linhas} hoje={hoje} aoAbrir={aoAbrir}/>}
    {aba==='mapa'&&linhas.length>0&&<Territorio m={m} aoAbrir={aoAbrir} hoje={hoje}/>}
  </div>;
}
