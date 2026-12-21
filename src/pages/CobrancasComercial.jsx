import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,ChevronRight,Download,RefreshCw} from 'lucide-react';
import {useApp} from '../config/store.jsx';
import {useFiltroCentral} from '../hooks/useFiltroCentral.js';
import {useObservacoesCobranca} from '../hooks/useObservacoesCobranca.js';
import {MotivoTitulo,ObservacoesTitulo} from '../components/cobranca/ObservacoesTitulo.jsx';
import {useFontesCobranca} from '../hooks/useFontesCobranca.js';
import {diaBrasilia} from '../lib/calc/resumoCarteira.js';
import {frescor} from '../lib/frescor.js';
import {relatorioCobrancas} from '../lib/calc/relatorioCobrancas.js';
import {data,momento,ordensCobranca,percentual,real,referencia,visaoCobrancas} from '../components/cobranca/visaoCobrancas.js';
import {getToken} from '../lib/sessao.js';
import {mesmoEscopoCobranca} from '../lib/escopo-cobranca.js';
import {loadPDFLogo} from '../lib/pdf-logo.mjs';
import marca from '../assets/brand/logo-color.png';
import './cobrancas-comercial.css';

function irPara(id){
  const alvo=document.getElementById('rc-'+id);
  alvo?.focus({preventScroll:true});
  alvo?.scrollIntoView({block:'start'});
}

function Faixas({v,selecionar}){
  const atual=v.recorte;
  const ativa=atual?.clienteSelecionado?null:atual?.faixa;
  return <>
    <div className="rc-faixas" role="group" aria-label="Filtrar por dias de atraso">
      {v.faixas.map((f,i)=><button type="button" key={f.nome}
        aria-pressed={ativa===i}
        aria-controls="rc-detalhe" onClick={()=>selecionar(ativa===i?{}:{faixa:i})}>
        <span>{f.nome}<ChevronRight size={14} aria-hidden="true"/></span><b>{real(f.centavos)}</b>
        <small>{f.quantidade} {f.quantidade===1?'título':'títulos'} · {percentual(f.centavos,v.secoes[0].centavos)}</small>
        <span className="rc-proporcao"><i style={{width:(100*f.centavos/(v.secoes[0].centavos||1))+'%'}}/></span>
      </button>)}
    </div>
    {atual&&<div className="rc-recorte">
      <span role="status">{atual.clienteSelecionado?'Todos os vencidos deste cliente':v.faixas[atual.faixa].nome} · {atual.resumo} · <b>{real(atual.centavos)}</b></span>
      {atual.clienteSelecionado&&v.faixas[atual.faixa]&&<button type="button" onClick={()=>selecionar({faixa:atual.faixa})}>
        Voltar à faixa de {v.faixas[atual.faixa].nome.toLowerCase()}</button>}
      <button type="button" onClick={()=>selecionar({})}>Ver todos os vencidos</button>
    </div>}
  </>;
}

function Titulo({s}){
  return <div className="rc-titulo">
    <div><h2>{s.nome}</h2><p>{s.subtitulo}</p></div>
    <div><b>{real(s.centavos)}</b><p>{s.resumo}</p></div>
  </div>;
}

function Lista({v,s,selecionar,obs}){
  const os=s.chave==='os';
  const colunas=os?['O.S.','Data O.S.','Dias','Vendedor','Empresa','Saldo sem título']:['Título','O.S. / NF','Vendedor','Empresa','Vencimento','Dias','Motivo do atraso','Saldo'];
  return <section className="rc-bloco" id={'rc-'+s.chave} tabIndex={-1} aria-label={s.nome}>
    <Titulo s={os?s:v.secoes[0]}/>
    {os?<p className="rc-nota">{v.notasOS.join(' ')}</p>:<Faixas v={v} selecionar={selecionar}/>}
    {obs?.erro&&<div className="rc-recorte" role="alert"><span>Não foi possível carregar as observações.</span>
      <button type="button" onClick={obs.repetir}>Tentar novamente</button></div>}
    <div id={os?undefined:'rc-detalhe'}>
      {s.empresas&&<p className="rc-empresas">{s.empresas}</p>}
      {!s.quantidade?<p className="rc-nota">{s.clienteSelecionado?'O título selecionado não está mais entre os vencidos.':!os&&v.recorte?'Nenhum título vencido nesta faixa.':'Nenhum registro para este vendedor.'}</p>:
        <table className={'rc-lista '+(os?'rc-os':'rc-titulos')} aria-label={s.nome}>
          <thead><tr>{colunas.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
          {s.grupos.map((g,i)=><tbody key={i}>
            <tr className="rc-grupo"><th scope="rowgroup" colSpan={colunas.length}>
              <div><span>{g.titulo} <small>· {g.detalhe}</small></span>
                {!os&&!s.clienteSelecionado&&<button type="button" className="rc-cliente"
                  aria-label={(g.totalCliente>g.centavos?'Total do cliente '+real(g.totalCliente):'Ver cliente')+' · '+g.cliente+' · Todos os vencidos'}
                  onClick={()=>selecionar({faixa:s.faixa,titulo:g.linhas[0].id})}>
                  {g.totalCliente>g.centavos?'Total do cliente '+real(g.totalCliente):'Ver cliente'}<ChevronRight size={14} aria-hidden="true"/>
                </button>}
                <b>{!os&&v.recorte&&!s.clienteSelecionado&&<small>Na faixa </small>}{real(g.centavos)}</b>
              </div>
            </th></tr>
            {g.linhas.map(l=>{
              const campos=os?[l.numero,data(l.data),l.dias,l.vendedor,l.empresa,real(l.centavos)]:
                [l.id,referencia(l),l.vendedor,l.empresa,data(l.data),l.dias,<MotivoTitulo key="motivo" linha={l} obs={obs}/>,real(l.centavos)];
              return <Fragment key={l.id||l.numero}>
                <tr>{campos.map((x,j)=><td key={j} data-label={colunas[j]}>{x}{j===0&&l.interna&&<strong>Interna</strong>}</td>)}</tr>
                {l.alerta&&<tr className="rc-alerta"><td colSpan={colunas.length}>{l.alerta}</td></tr>}
              </Fragment>;
            })}
          </tbody>)}
        </table>}
    </div>
    <button type="button" className="rc-voltar" onClick={()=>irPara('topo')}><ArrowUp size={14}/>Voltar ao resumo</button>
  </section>;
}

function Agenda({s}){
  return <section className="rc-bloco" id={'rc-'+s.chave} tabIndex={-1} aria-label={s.nome}>
    <Titulo s={s}/>
    {!s.quantidade?<p className="rc-nota">Nenhum vencimento neste período.</p>:
      <table className="rc-lista" aria-label={s.nome}>
        <thead><tr>{['Vencimento','Título','Cliente','O.S. / NF','Empresa','Valor'].map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{s.linhas.map(l=><Fragment key={l.id}><tr><td data-label="Vencimento">{data(l.data)}</td>
          <td data-label="Título">{l.id}</td><td data-label="Cliente">{l.cliente}</td><td data-label="O.S. / NF">{referencia(l)}</td>
          <td data-label="Empresa">{l.empresa}</td><td data-label="Valor">{real(l.centavos)}</td></tr>
          {l.alerta&&<tr className="rc-alerta"><td colSpan={6}>{l.alerta}</td></tr>}
        </Fragment>)}</tbody>
      </table>}
  </section>;
}

function Resumo({v}){
  return <section className="rc-bloco rc-final" id="rc-resumo" tabIndex={-1} aria-label="Resumo de cobranças">
    <div className="rc-titulo"><h2>Resumo de cobranças</h2><div><b>{real(v.soma)}</b><p>Vencidos e não faturados</p></div></div>
    <div className="rc-dupla">{v.secoes.slice(0,2).map(s=><div key={s.chave}><h3>{s.nome} · 10 maiores saldos</h3>
      {s.maiores.map(g=><p key={g.titulo}><span>{g.titulo}</span><b>{real(g.centavos)}</b></p>)}
      {!s.quantidade&&<p>Sem registros.</p>}</div>)}</div>
    <h3>Movimentações entre atualizações</h3>
    {!v.comparativo.length?<p className="rc-nota">Na próxima sincronização, você verá o que mudou desde a abertura deste relatório.</p>:
      <><p className="rc-nota">{momento(v.anteriorEm)} até {momento(v.em)} · Uma saída da lista, por si só, não comprova pagamento.</p>
        <div className="rc-rolagem"><table><thead><tr><th>Grupo</th><th>Anterior</th><th>Atual</th><th>Variação</th></tr></thead>
          <tbody>{v.comparativo.map(c=><tr key={c.chave}><td>{c.nome}</td><td>{real(c.antes)}</td><td>{real(c.depois)}</td><td>{real(c.depois-c.antes)}</td></tr>)}</tbody>
        </table></div>
        {v.movimentos.map((m,i)=><p className="rc-nota" key={i}>{m.grupo} · {m.ref} · {m.cliente} · {real(m.centavos)} · {m.motivo}</p>)}
        {!v.movimentos.length&&<p className="rc-nota">Sem alterações neste período.</p>}
      </>}
    <button className="rc-voltar" type="button" onClick={()=>irPara('topo')}><ArrowUp size={14}/>Voltar ao resumo</button>
  </section>;
}

function Baixar({visao,desabilitado}){
  const [gerando,gerar]=useState(false);
  const [erro,avisar]=useState(false);
  const leitura=useRef(null);
  useEffect(()=>{avisar(false);gerar(false);return ()=>{leitura.current=null;};},[visao,desabilitado]);
  async function baixar(){
    const id={}, token=getToken();
    leitura.current=id;
    gerar(true);avisar(false);
    try{
      const [{pdfComercial},logo]=await Promise.all([import('../components/cobranca/pdfComercial.js'),loadPDFLogo(marca).catch(()=>null)]);
      if(leitura.current!==id||token!==getToken())return;
      const url=URL.createObjectURL(new Blob([pdfComercial(visao,logo)],{type:'application/pdf'}));
      const a=document.createElement('a');
      try{
        a.href=url;
        a.download='Impresilk-Cobrancas-'+visao.hoje+(visao.recorte?.clienteSelecionado?'-cliente':visao.recorte?'-faixa-'+(visao.recorte.faixa+1):'')+(visao.simulacao?'-demonstracao':'')+'.pdf';
        document.body.append(a);a.click();
      }finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    }catch{if(leitura.current===id)avisar(true);}
    finally{if(leitura.current===id)gerar(false);}
  }
  return <><button className="rc-pdf" type="button" onClick={baixar} disabled={!visao||desabilitado||gerando}>
    <Download size={16}/>{gerando?'Gerando PDF…':visao.recorte?.clienteSelecionado?'PDF do cliente':visao.recorte?'PDF da faixa':'Salvar PDF'}</button>{erro&&<small role="alert">Não foi possível gerar o PDF. Tente novamente.</small>}</>;
}

export default function CobrancasComercial(){
  const {dados,frescorDe,pronto,carregando,recarregar,modoDemo,erro,fontesNegadas,fontesQueFalharam}=useApp();
  const [filtro,escolher]=useFiltroCentral('cobrancas:vendedor','');
  const [ordem,ordenar]=useFiltroCentral('cobrancas:ordem','maior');
  const [selecao,selecionar]=useState({});
  function abrirVencidos(proxima){
    selecionar(proxima);
    irPara('vencidos');
  }
  const [agora,relogio]=useState(Date.now);
  useEffect(()=>{const t=setInterval(()=>relogio(Date.now()),60000);return ()=>clearInterval(t);},[]);
  const hoje=diaBrasilia(new Date(agora));
  const atualizadoEm=frescorDe('contas-atrasadas'), ordensEm=frescorDe('produtos');
  const habilitado=pronto&&!erro&&!fontesNegadas.length&&!fontesQueFalharam.length;
  const fontes=useFontesCobranca({habilitado,dados,recarregar,carregando,atualizadoEm,ordensEm});
  const {resposta}=fontes;
  // O servidor limita as três leituras. O filtro guardado só tem efeito
  // na visão geral, nunca substitui o vínculo individual.
  const escopo=mesmoEscopoCobranca(dados?.escopoCobranca,resposta?.escopoCobranca)?dados.escopoCobranca:null;
  const vendedor=escopo?.tipo==='individual'?escopo.vendedor:filtro;
  // Mudança de lote durante a leitura impede cruzar parcelas de momentos diferentes.
  const divergente=!!resposta && (Date.parse(resposta.atualizadoEm)!==Date.parse(atualizadoEm)||
    Date.parse(resposta.ordensEm)!==Date.parse(ordensEm)||!Number.isFinite(Date.parse(resposta.pagosEm)));
  const tentativa=useRef('');
  useEffect(()=>{
    const lote=atualizadoEm+'|'+ordensEm;
    if(divergente&&!carregando&&tentativa.current!==lote){
      tentativa.current=lote;
      recarregar(true,{automatica:true});
    }
  },[divergente,carregando,atualizadoEm,ordensEm,recarregar]);
  const semStatus=!!resposta&&!resposta.cobranca?.entregasPorId;
  const falha=fontesNegadas.length||fontes.negado?'Acesso à carteira de cobranças indisponível.':
    erro||fontesQueFalharam.length||fontes.erro?'Não foi possível atualizar todas as fontes. Confira a conexão e tente novamente.':
      resposta&&!escopo?'Não foi possível confirmar sua carteira. Atualize para tentar novamente.':
      semStatus?'Não foi possível verificar as O.S. canceladas. Atualize antes de consultar os saldos.':
      divergente?'O Mubisys está sincronizando os dados. Atualize para conferir a nova posição.':'';
  const em=[atualizadoEm,ordensEm,resposta?.pagosEm].sort((a,b)=>Date.parse(a)-Date.parse(b))[0];
  const desatualizado=frescor(em,agora)?.velho;
  const base=useMemo(()=>!falha&&habilitado&&escopo?{hoje,em,ordens:dados.ordens,recebiveis:dados.recebiveis,resposta}:null,
    [falha,habilitado,escopo,resposta,hoje,em,dados]);
  // A primeira leitura desta tela fica só em memória. A carteira é recalculada
  // para o mesmo vendedor nos dois horários, inclusive quando o filtro muda.
  const [referenciaInicial,guardar]=useState(null);
  const sessao=getToken();
  const inicial=referenciaInicial?.sessao===sessao&&mesmoEscopoCobranca(escopo,referenciaInicial?.escopo)
    ? referenciaInicial.base : null;
  useEffect(()=>{
    if(falha||!habilitado)guardar(null);
    else if(base&&!inicial)guardar({base,escopo,sessao});
  },[base,inicial,escopo,sessao,falha,habilitado]);
  const atual=useMemo(()=>base&&relatorioCobrancas({...base,vendedor}),[base,vendedor]);
  const obs=useObservacoesCobranca(atual);
  const anterior=useMemo(()=>inicial&&base&&Date.parse(inicial.em)<Date.parse(base.em)?
    relatorioCobrancas({...inicial,vendedor}):null,[inicial,base,vendedor]);
  const visao=useMemo(()=>atual&&visaoCobrancas(atual,{em,ordem,selecao,anterior,anteriorEm:inicial?.em,simulacao:modoDemo,
    avisos:desatualizado?['Sincronização atrasada. Confira os saldos no Mubisys antes de cobrar.']:[],
    baixas:resposta?.cobranca?.recuperacoes||[]}),[atual,em,ordem,selecao,anterior,inicial,modoDemo,desatualizado,resposta]);
  const ocupado=carregando||fontes.carregando;
  return <div className="rc" tabIndex={-1} id="rc-topo">
    <div className="rc-topo">
      <div><h1>Cobranças e não faturados</h1>
        <p role="status">{modoDemo?'Demonstração · ':''}{ocupado?'Atualizando…':visao?'Mubisys · '+momento(em)+' BRT':'Consulta indisponível'}</p>
      </div>
      <div className="rc-controles">
        {escopo?.tipo==='individual'&&<p className="rc-carteira">Minha carteira<strong>{vendedor}</strong></p>}
        {escopo?.tipo==='geral'&&<label>Vendedor<select value={vendedor} onChange={e=>{selecionar({});escolher(e.target.value);}} disabled={!atual||ocupado}>
          <option value="">Todos os vendedores</option>
          {vendedor&&!atual?.vendedores.includes(vendedor)&&<option value={vendedor}>{vendedor}</option>}
          {atual?.vendedores.map(n=><option key={n}>{n}</option>)}</select></label>}
        {visao&&<label>Ordenar por<select value={ordem} onChange={e=>ordenar(e.target.value)} disabled={ocupado}>
          {Object.entries(ordensCobranca).map(([k,nome])=><option value={k} key={k}>{nome}</option>)}
        </select></label>}
        <button title="Atualizar cobranças" aria-label="Atualizar cobranças" type="button" disabled={ocupado}
          onClick={()=>fontes.atualizar('manual')}><RefreshCw size={16}/></button>
        {visao&&<Baixar visao={visao} desabilitado={ocupado}/>}
      </div>
    </div>
    {falha&&!ocupado&&<div role="alert" className="rc-aviso">{falha}</div>}
    {!visao&&!falha&&<p className="rc-nota" role="status">Conferindo títulos, pagamentos e ordens de serviço…</p>}
    {visao&&<>
      {!!visao.avisos.length&&<p role="status" className="rc-aviso">{visao.avisos.join(' ')}</p>}
      <nav className="rc-totais" aria-label="Ir para uma seção do relatório">
        {visao.secoes.map(s=><button type="button" key={s.chave} aria-controls={'rc-'+s.chave} onClick={()=>s.chave==='vencidos'?abrirVencidos({}):irPara(s.chave)}>
          <span>{s.nome} <ArrowDown size={14}/></span><b>{real(s.centavos)}</b><small>{s.resumo}</small></button>)}
      </nav>
      <Lista v={visao} s={visao.recorte||visao.secoes[0]} selecionar={abrirVencidos} obs={obs}/>
      <Lista v={visao} s={visao.secoes[1]}/>
      {visao.porDia.map(s=><Agenda s={s} key={s.chave}/>)}
      <Resumo v={visao}/>
    </>}
    {obs.linha&&<ObservacoesTitulo key={obs.linha.id} obs={obs}/>}
  </div>;
}
