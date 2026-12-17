import React, {useEffect, useMemo, useRef, useState, useImperativeHandle} from 'react';
import {ArrowUpRight, Search, Radar, FileText} from 'lucide-react';
import {aplicarRadarLista, filtrarOportunidades, formatarData, normalizarBusca, paginar, prazoItemPesquisa, resumoCobertura, urlOficialSegura} from '../../lib/licitacoes-pesquisa.mjs';
import {consultarCompraPNCP, consultarResultadosPNCP, dataPNCP, identificarPNCP, lerCompraLocalPNCP, LIMITE_JSON_PNCP} from '../../lib/licitacoes-pncp.mjs';
import './RadarSilk.css';

const reais = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const qtd = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
const moeda = v=>v == null ? 'A confirmar' : reais.format(v);
const numero = v=>v == null ? '—' : qtd.format(v);
const revisao = import.meta.env?.MODE === 'review';

function Fonte({url,children}) {
  const href = urlOficialSegura(url);
  return href ? <a href={href} rel="noopener noreferrer" target="_blank">{children}<ArrowUpRight size={14} aria-hidden="true"/></a> : null;
}

function Paginas({dados,mudar}) {
  return dados.totalPaginas>1 && <div className="lrs-bar">
    <button className="lc-btn" type="button" disabled={dados.pagina===1} onClick={()=>mudar(dados.pagina-1)}>Anterior</button>
    <span>{dados.pagina} de {dados.totalPaginas}</span>
    <button className="lc-btn" type="button" disabled={dados.pagina===dados.totalPaginas} onClick={()=>mudar(dados.pagina+1)}>Próxima</button>
  </div>;
}

function Resultado({compra,item}) {
  const [lista,setLista]=useState(null), [erro,setErro]=useState(''), [ocupado,setOcupado]=useState(false);
  const controle=useRef();
  useEffect(()=>()=>controle.current?.abort(),[]);
  if(!item.temResultado) return null;
  async function abrir() {
    if(ocupado || revisao) return;
    const c=new AbortController();
    controle.current=c;
    setErro('');setOcupado(true);
    try {
      const dados=await consultarResultadosPNCP(compra.numero,item.numero,{signal:c.signal});
      if(!c.signal.aborted)setLista(dados);
    } catch { if(!c.signal.aborted)setErro('Resultados indisponíveis. Consulte o edital no PNCP.'); }
    finally { if(!c.signal.aborted)setOcupado(false); }
  }
  return <div>
    {lista===null && <button type="button" className="lc-btn" disabled={ocupado||revisao} onClick={abrir}>{ocupado?'Consultando…':'Consultar homologação'}</button>}
    {erro && <p className="lc-error">{erro}</p>}
    {lista && !lista.length && <p>Nenhum resultado retornado. Confirme na fonte.</p>}
    {lista?.map(r=><p key={r.id}><strong>{r.situacao}</strong> · {formatarData(r.data)} · {numero(r.quantidade)} × {moeda(r.unitario)} · Total publicado {moeda(r.total)}</p>)}
    {lista && <Fonte url={compra.api+'/itens/'+item.numero+'/resultados'}>Resultados no PNCP</Fonte>}
  </div>;
}

function Edital({dados,agora,aoCadastrar}) {
  const [busca,setBusca]=useState(''), [pagina,setPagina]=useState(1), [conflitos,setConflitos]=useState(false);
  const prazo=prazoItemPesquisa({prazo:dados.proposta},agora);
  const termos=normalizarBusca(busca).split(' ');
  const divergencias=dados.itens.filter(i=>i.conflito).length;
  const filtrados=dados.itens.filter(i=>(!conflitos||i.conflito)&&termos.every(t=>normalizarBusca([i.numero,i.codigo,i.descricao,i.unidade].join(' ')).includes(t)));
  const recorte=paginar(filtrados,pagina,6);
  const apto=!dados.local && dados.situacao===1 && prazo.valido && !prazo.encerrado;
  return <section className="lrs-compra">
    <div className="lrs-bar"><strong>{dados.orgao||'Órgão a conferir'}</strong>
      <span className="lc-badge">{dados.local?'Arquivo local':dados.estado}</span>
      <Fonte url={dados.url}>Edital no PNCP</Fonte>
    </div>
    <div className="lc-muted">{dados.numero} · {dados.modalidade||'Modalidade a confirmar'} · Unidade administrativa {dados.municipio||'a confirmar'} {dados.uf}</div>
    <p>{dados.objeto||'Objeto a conferir na fonte.'}</p>
    {dados.modalidade?.toLowerCase().includes('credenciamento') && <p className="lc-warn">Credenciamento. Confirme a tabela, a distribuição e o território antes de aderir. A adesão não garante pedidos.</p>}
    <div className="lrs-metrics">
      <div>Proposta · Brasília<strong>{formatarData(dados.proposta,true)}</strong></div>
      <div>Atualização no PNCP<strong>{formatarData(dados.atualizacao,true)}</strong></div>
      <div>Itens lidos<strong>{dados.itens.length||'—'}</strong></div>
      <div>Totais divergentes<strong>{dados.itens.length?divergencias:'—'}</strong></div>
    </div>
    {!apto && <p className="lc-warn">{dados.local?'Confirme o arquivo na fonte.':dados.situacao!==1?dados.estado+'. Não sugerir disputa.':prazo.texto+'. Confira a situação na sala oficial.'}</p>}
    {dados.avisos.map(a=><p key={a} className="lc-warn">{a}</p>)}
    {!dados.local && <>
      {dados.arquivos.filter(a=>a.retificacao).map(a=><div className="lc-warn" key={a.url}>Possível alteração · {formatarData(a.data,true)} · <Fonte url={a.url}>{a.nome}</Fonte></div>)}
      <details><summary>Arquivos ativos lidos ({dados.arquivos.length})</summary>
        {dados.arquivos.map(a=><p key={a.url}>{formatarData(a.data,true)} · <Fonte url={a.url}>{a.nome}</Fonte> {a.tipo}</p>)}
        <p className="lc-muted">Identificação pelo título e tipo. Confira o conteúdo e a versão dos anexos na sala.</p>
      </details>
    </>}
    {!!dados.itens.length && <>
      <div className="lrs-bar"><input aria-label="Buscar nos itens consultados" placeholder="Nº, código, descrição ou unidade" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(1);}}/>
        <button className="lc-btn" type="button" aria-pressed={conflitos} onClick={()=>{setConflitos(!conflitos);setPagina(1);}}>{conflitos?'Mostrar todos':'Só divergências'} ({divergencias})</button></div>
      <p className="lc-muted">Compare o código, a descrição e o nº do item com a última errata e a sala. A numeração pode mudar. Referências e homologações não garantem pedidos.</p>
      {recorte.itens.map(i=><article className="lrs-item" key={i.numero}>
        <div className="lrs-bar"><strong>Item PNCP {i.numero}</strong>{i.codigo && <span>Catálogo {i.codigo}</span>} {i.criterio} {i.situacao}</div>
        <p>{i.descricao||'Descrição a confirmar'}</p>
        <div>{numero(i.quantidade)} {i.unidade} · {i.oculto?'Orçamento sigiloso':<>Unitário {moeda(i.unitario)} · Total publicado <b>{moeda(i.publicado)}</b></>}</div>
        {i.conflito && <p className="lc-warn">Quantidade × unitário = {moeda(i.calculado)}. Diferença de {moeda(i.diferenca)}. Valor excluído da referência até esclarecimento.</p>}
        <Resultado compra={dados} item={i}/>
      </article>)}
      {!filtrados.length && <p>Sem itens neste filtro.</p>}
      <Paginas dados={recorte} mudar={setPagina}/>
    </>}
    {apto && aoCadastrar && <div className="lrs-bar">
      <button type="button" className="lc-btn lc-primary" onClick={()=>aoCadastrar({nome:(dados.objeto||dados.numero).slice(0,180),identificacao:dados.orgao,edital:dados.numero,url:dados.url})}>Abrir rascunho de análise</button>
      <span className="lc-muted">Só identificação e link. Confira o item, o portal e as datas antes de salvar.</span>
    </div>}
  </section>;
}

function ConsultaPublica({agora,aoCadastrar,atalho}) {
  const [entrada,setEntrada]=useState(''), [dados,setDados]=useState(null), [erro,setErro]=useState(''), [ocupado,setOcupado]=useState(false);
  const controle=useRef();
  useEffect(()=>()=>controle.current?.abort(),[]);
  const campo=useRef();
  const id=identificarPNCP(entrada);
  useImperativeHandle(atalho,()=>({
    conferir(url) {
      if(ocupado) return;
      campo.current?.scrollIntoView?.({block:'center'});
      setEntrada(url);setDados(null);setErro('');
      void consultar(null,url);
    }
  }));
  async function consultar(arquivo,origem=entrada) {
    if(ocupado || (!arquivo && revisao)) return;
    const c=new AbortController();
    controle.current=c;
    setDados(null);setErro('');setOcupado(true);
    try {
      if(arquivo && arquivo.size>LIMITE_JSON_PNCP) throw new Error('Arquivo acima de 1 MB.');
      const compra=arquivo?lerCompraLocalPNCP(await arquivo.text()):await consultarCompraPNCP(origem,{signal:c.signal});
      if(!c.signal.aborted)setDados(compra);
    } catch(e) {
      if(!c.signal.aborted)setErro(arquivo ? 'Confira o JSON de detalhe de uma compra, até 1 MB.' :
        !identificarPNCP(origem) ? 'Cole a URL do edital ou o controle PNCP completo.' : 'Consulta não confirmada. Abra a fonte oficial ou leia o JSON de detalhe neste navegador.');
    } finally { if(!c.signal.aborted)setOcupado(false); }
  }
  return <section className="lc-box">
    <h3><Search size={18} aria-hidden="true"/>Conferir um edital no PNCP</h3>
    <p className="lc-muted">Consulte os itens mesmo quando o objeto for genérico. A consulta usa o identificador da compra. Confira a data da sessão na sala de disputa.</p>
    <div className="lrs-bar">
      <input ref={campo} disabled={ocupado} aria-label="Link ou controle PNCP" placeholder="Link do edital ou número de controle PNCP" maxLength={200} value={entrada}
        onChange={e=>{setDados(null);setErro('');setEntrada(e.target.value);}}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void consultar();}}}/>
      <button className="lc-btn lc-primary" type="button" disabled={ocupado||revisao} onClick={()=>consultar()}>{ocupado?'Consultando…':'Consultar PNCP'}</button>
      {ocupado && <button className="lc-btn" type="button" onClick={()=>{controle.current?.abort();setOcupado(false);}}>Cancelar</button>}
      <Fonte url={id?.url||'https://pncp.gov.br/app/editais'}>Abrir PNCP</Fonte>
    </div>
    {revisao && <p className="lc-muted">Prévia local sem consultas externas.</p>}
    <details><summary>Alternativa por arquivo JSON</summary>
      <p>Selecione o JSON de detalhe de uma compra. Leitura local, sem envio do arquivo. {id && <Fonte url={id.detalhe}>Abrir detalhe JSON</Fonte>}</p>
      <input aria-label="JSON do edital" type="file" disabled={ocupado} accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f){setEntrada('');void consultar(f);}}}/>
    </details>
    {erro && <p role="alert" className="lc-error">{erro}</p>}
    {dados && <Edital dados={dados} agora={agora} aoCadastrar={aoCadastrar}/>}
  </section>;
}

const GRUPOS={abertas:'Com prazo futuro',retidas:'Em triagem',bloqueadas:'Fora da disputa',todas:'Todas'};
export default function RadarSilk({pesquisa,agora,aoVer,aoPesquisar,aoCadastrar}) {
  const [busca,setBusca]=useState(''), [grupo,setGrupo]=useState('todas'), [pagina,setPagina]=useState(1);
  const atalho=useRef();
  const agoraISO=dataPNCP(agora)||new Date().toISOString();
  const leitura=pesquisa?.estado==='disponivel';
  const cobertura=pesquisa?.cobertura?resumoCobertura(pesquisa.cobertura):null;
  const filas=useMemo(()=>{
    const fila={abertas:[],retidas:[],bloqueadas:[]};
    for(const campo of ['oportunidades','candidatosRetidos']) {
      const itens=aplicarRadarLista(pesquisa?.[campo],'padrao');
      for(const item of filtrarOportunidades(itens,{busca},agoraISO)) {
        const prazo=prazoItemPesquisa(item,agoraISO);
        const fora=item.situacaoEdital||prazo.encerrado||item.classificacao==='NO-GO';
        const destino=fora?'bloqueadas':campo==='candidatosRetidos'||!prazo.valido?'retidas':'abertas';
        const link=identificarPNCP(item.oficialUrl), controle=identificarPNCP(item.processo);
        const pncp=link && controle && link.numero!==controle.numero ? null : link || controle;
        fila[destino].push({item,prazo,destino,pncp});
      }
    }
    return {...fila,todas:[...fila.abertas,...fila.retidas,...fila.bloqueadas]};
  },[pesquisa,busca,agoraISO]);
  const recorte=paginar(filas[grupo],pagina,6);
  return <div className="lrs-root">
    <section className="lc-box">
      <div className="lrs-bar"><h3><Radar size={19} aria-hidden="true"/>Radar de oportunidades</h3>
        {aoPesquisar && <button type="button" className="lc-btn" onClick={aoPesquisar}>Abrir pesquisa completa</button>}</div>
      {leitura ? <>
        <p className="lc-muted">Relatório de {formatarData(pesquisa.geradoEm,true)} · Brasília · Fontes do radar padrão.
          {cobertura && !cobertura.inconsistente && ' Cobertura de '+cobertura.concluidos+' de 89 municípios, '+cobertura.parciais+' parciais.'}</p>
        {(!cobertura||cobertura.inconsistente) && <p className="lc-warn">Cobertura territorial a confirmar.</p>}
        {pesquisa.antigo && <p className="lc-warn">Relatório antigo. Atualize a pesquisa antes de decidir.</p>}
        <div className="lrs-bar"><input aria-label="Buscar no radar" placeholder="Órgão, processo, item, serviço ou destino" value={busca} onChange={e=>{setBusca(e.target.value);setPagina(1);}}/>
          {Object.entries(GRUPOS).map(([chave,nome])=><button key={chave} type="button" className="lc-btn" aria-pressed={grupo===chave}
            onClick={()=>{setGrupo(chave);setPagina(1);}}>{nome} · {filas[chave].length}</button>)}</div>
        {!recorte.itens.length && <p className="lc-empty">Sem correspondências neste recorte. Verifique as demais fontes e o período da pesquisa.</p>}
        {recorte.itens.map(({item,prazo,destino,pncp})=><article key={item.id} className="lrs-row">
          <div><strong>{item.orgao||'Órgão a confirmar'}</strong><div className="lc-muted">{item.processo} {item.item && ' · Item '+item.item} {item.lote && ' · Lote '+item.lote}</div>
            <p>{item.produto||'Objeto a confirmar'}</p>
            <div className="lc-muted">{destino==='bloqueadas'?'Conferir a situação e eventuais reaberturas na sala oficial.':item.proximaAcao||'Verificar exigências e destino no edital.'}</div></div>
          <div><span className={'lc-badge '+(prazo.proximo&&destino!=='bloqueadas'?'lrs-urgente':'')}>{item.situacaoEdital?.nome||GRUPOS[destino]}</span><p>{prazo.texto}</p>
            <div className="lrs-bar">{pncp && !revisao && <button type="button" className="lc-btn" onClick={()=>atalho.current?.conferir(pncp.url)}>Conferir itens no PNCP</button>}{aoVer && <button className="lc-btn" type="button" onClick={()=>aoVer(item)}>Ver análise</button>}<Fonte url={item.oficialUrl}>Fonte</Fonte></div></div>
        </article>)}
        <Paginas dados={recorte} mudar={setPagina}/>
      </> : <p role="status" className="lc-warn">Sem relatório confirmado. Consulte um edital diretamente abaixo.</p>}
      <details><summary>Alcance e fontes complementares</summary>
        <p>O coletor consulta propostas de MG e verifica uma amostra de itens em objetos genéricos. Os anexos são listados, sem leitura automática do conteúdo. A sede não comprova o destino. Confirme prazo de proposta, sessão, retificações e cadastro no portal de disputa.</p>
        <div className="lrs-bar"><Fonte url="https://pncp.gov.br/app/editais">Editais no PNCP</Fonte><Fonte url="https://www.compras.mg.gov.br/">Compras MG</Fonte><Fonte url="https://pncp.gov.br/app/pca">Planejamento anual</Fonte></div>
        <p className="lc-muted">O plano anual indica intenção de compra. Aguarde a publicação do edital para avaliar a participação.</p>
      </details>
    </section>
    <ConsultaPublica atalho={atalho} agora={agoraISO} aoCadastrar={aoCadastrar}/>
  </div>;
}
