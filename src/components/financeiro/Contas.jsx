import React, {useEffect, useRef, useState} from 'react';
import {ChevronRight, FileText, X, ArrowUpRight} from 'lucide-react';
import {brl,somar,razao,em,contem,deslocar,data,entre,parceiros,folha,curva} from '../../lib/financeiro/operacao.js';
import {resumirMeios} from '../../lib/financeiro/conferencia.js';

export function Modal({titulo, subtitulo, sair, children}){
  const ref=useRef();
  useEffect(()=>{
    const d=ref.current;
    d.showModal();
    return ()=>d.close();
  },[]);
  return <dialog className="fin-dialog" ref={ref} aria-label={titulo} onCancel={sair} onClick={e=>{if(e.target===ref.current)sair()}}>
    <div><header className="fin-row"><div className="grow"><div className="fin-eyebrow">{subtitulo}</div><h2>{titulo}</h2></div>
    <button type="button" className="fin-btn" aria-label="Fechar ficha" onClick={sair}><X size={17}/></button></header>
    <div className="fin-sheet">{children}</div></div></dialog>;
}
function Campos({itens}) {
  return <dl className="fin-fields">{Object.entries(itens).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v==null||v===''?'A conferir':String(v)}</dd></div>)}</dl>;
}
export function Vazio({children}) {return <p className="fin-muted py-5 text-center">{children||'Sem registros confirmados neste recorte.'}</p>}
function Copia({item,abrirArquivo}){
  return item.arquivoId?<button className="fin-btn" onClick={()=>abrirArquivo(item.arquivoId)}><FileText size={14}/>Ver documento</button>:<span className="fin-muted">{item.faltaDocumento?'Documento ausente':'Sem cópia autorizada'}</span>;
}
export function Titulo({t,abrirArquivo,ir,dados}){
  const p=t.protesto;
  return <>
    <div className="fin-row"><span className={'fin-tag '+(t.faixa>=0?'bad':t.saldo===0?'ok':'warn')}>{t.status}</span>
    {t.parcial&&<span className="fin-tag">Parcial</span>}<Copia item={t} abrirArquivo={abrirArquivo}/></div>
    <Campos itens={{Empresa:em(t.empresa),'Parcela':t.parcela,'Vencimento':data(t.vencimento),'Valor original':brl(t.valor),'Baixas identificadas':brl(t.liquidado),'Saldo atual':brl(t.saldo),Juros:brl(t.juros),Abatimentos:brl(t.abatimento),Competência:t.competencia,Banco:t.banco,Forma:t.forma,'Documento fiscal':t.documento,'O.S.':t.os,Pedido:t.pedido,...(t.tipo==='receber'?{Vendedora:t.vendedor,'Última cobrança':t.ultimaCobranca?data(t.ultimaCobranca):'Sem confirmação','Contato de cobrança':t.contato}:{}),Responsável:t.responsavel}}/>
    <h3>Baixas e comprovantes</h3>
    {t.baixas.map(b=><div className="fin-line" key={b.id}><div>{data(b.data)} · {b.forma||'Meio a conferir'}<small>{b.banco} · {b.id}</small></div><b>{brl(b.valor)}</b><Copia item={b} abrirArquivo={abrirArquivo}/></div>)}
    {!t.baixas.length&&<p className="fin-muted">Nenhuma baixa identificada nesta consulta.</p>}
    {p&&<><h3>Cobrança e cartório</h3><Campos itens={{Situação:p.situacao,Protocolo:p.protocolo,Cartório:p.cartorio,Data:data(p.data),Custas:brl(p.custas),Evidência:p.evidencia,'Próxima ação':p.proxima}}/></>}
    <h3>Classificação do lançamento</h3>
    <Campos itens={{Mubisys:[t.conta,t.nomeConta].filter(Boolean).join(' · '),'Centro de custos':t.centro,'Conta gerencial da DRE':t.contaDre,'Versão do plano':t.versaoPlano}}/>
    <p className="fin-note">{t.validada?'Classificação validada': 'Aguardando validação da Diretoria. Confirme a empresa, o documento, a última subconta ativa e o centro de custos.'}</p>
    <button className="fin-btn" onClick={()=>ir('classificacao',null,t.uc||t.conta?.split(' ')[0]||'')}>Onde aplicar <ArrowUpRight size={14}/></button>
    {!t.validada&&<details><summary>Preparar solicitação</summary><p className="fin-note">Diretoria, favor validar o lançamento {t.id} de {em(t.empresa)}, documento {t.documento||'a identificar'}. Qual a subconta e o centro de custos vigentes? Conta informada {t.conta||'ausente'}. Centro informado {t.centro||'ausente'}. Nenhuma mensagem enviada.</p></details>}
    <small>{t.origem||'Mubisys'} · {t.id} · Somente leitura</small>
  </>;
}
export function ListaTitulos({lista,abrir}){
  const [limite,mais]=useState(60);
  if(!lista.length)return <Vazio/>;
  return <><div className="fin-scroll"><table><thead><tr>{['Título e origem','Empresa','Vencimento','Situação','Original','Saldo',''].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
  {lista.slice(0,limite).map(t=><tr key={t.uid}><td><button className="fin-link" onClick={()=>abrir(t)}>{t.nome||'Sem identificação'}</button><small>{t.id} · {t.documento||t.banco||'Sem documento'}</small></td>
    <td>{em(t.empresa)}</td><td>{data(t.vencimento)}{t.faixa>=0&&<small>{t.dias} dias em atraso</small>}</td>
    <td><span className={'fin-tag '+(t.faixa>=0?'bad':t.saldo===0?'ok':'warn')}>{t.status}</span>{t.parcial&&<small>Baixa parcial</small>}{t.duplicado&&<small>Possível duplicidade</small>}</td>
    <td className="fin-money">{brl(t.valor)}</td><td className="fin-money"><b>{brl(t.saldo)}</b></td><td><button className="fin-btn" aria-label={'Abrir '+t.id} onClick={()=>abrir(t)}><ChevronRight size={15}/></button></td></tr>)}
  </tbody></table></div>{lista.length>limite&&<button className="fin-btn" onClick={()=>mais(limite+60)}>Mostrar mais títulos</button>}</>;
}
export function Contas({aba,titulos,hoje,periodo,foco,abrir,busca}){
  const [estado,set]=useState(foco||'periodo');
  const opcoes={periodo:'Vencimento no período',atraso:'Vencidos',hoje:'Hoje',sete:'Próximos 7 dias',trinta:'Próximos 30 dias',pagos:aba==='pagar'?'Pagos':'Recebidos',parcial:'Parciais',revisao:'Em revisão',todos:'Toda a carteira'};
  const lista=titulos.filter(t=>t.tipo===aba&&contem(busca,t.texto)&&({
    periodo:entre(t.vencimento,periodo),abertos:t.saldo>0&&entre(t.vencimento,periodo),atraso:t.faixa>=0,hoje:t.dias===0&&t.saldo>0,
    sete:t.vencimento>hoje&&t.vencimento<=deslocar(hoje,7)&&t.saldo>0,trinta:t.vencimento>hoje&&t.vencimento<=deslocar(hoje,30)&&t.saldo>0,
    pagos:t.saldo===0&&t.baixas.some(b=>entre(b.data,periodo)),parcial:t.parcial,revisao:!t.validada||t.duplicado||t.saldo==null,todos:true
  })[estado]).sort((a,b)=>estado==='atraso'?b.saldo-a.saldo||(b.dias-a.dias):String(a.vencimento).localeCompare(b.vencimento));
  return <section className="fin-box"><div className="fin-row"><h2 className="grow">{aba==='pagar'?'Contas a pagar':'Contas a receber'}</h2>
    <select aria-label="Situação do título" value={estado} onChange={e=>set(e.target.value)}><option value="abertos">Em aberto no período</option>{Object.entries(opcoes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
    <p className="fin-muted my-3">{lista.length} parcelas · Saldo {brl(somar(lista,'saldo'))} · {estado==='pagos'?'Filtro por data da baixa.':estado==='abertos'||estado==='periodo'?'Filtro por vencimento.':'Posição da carteira na data de corte.'}</p>
    <ListaTitulos lista={lista} abrir={abrir}/></section>;
}
export function Protestos({titulos,dados,empresa,busca,abrir,banco}){
  const [tipo,set]=useState('receber');
  const lista=titulos.filter(t=>t.tipo===tipo&&contem(busca,t.texto)&&(t.protesto||t.faixa>=0));
  const soltos=(dados.protestos||[]).filter(p=>p.tipo===tipo&&(empresa==='todas'||empresa===p.empresa)&&banco==='todos'&&!titulos.some(t=>t.protesto?.id===p.id)&&contem(busca,p.protocolo,p.nome));
  return <section className="fin-box"><div className="fin-row"><h2 className="grow">Cobrança e protestos</h2><select value={tipo} onChange={e=>set(e.target.value)} aria-label="Polo do protesto"><option value="receber">Contra clientes</option><option value="pagar">Contra a empresa</option></select></div>
    <p className="fin-note my-3">Atraso por si só não confirma protesto. Verifique o protocolo. Mesmo após a quitação, consulte o cancelamento no cartório.</p>
    {!dados.protestos?.length&&<p className="fin-muted">Protestos sem confirmação na fonte.</p>}
    {lista.map(t=><button className="fin-line" key={t.uid} onClick={()=>abrir(t)}><div><b>{t.nome}</b><small>{em(t.empresa)} · {t.id} · {data(t.vencimento)}</small></div><span className="fin-tag">{t.protesto?.situacao||'Sem confirmação'}</span><span>{t.protesto?.proxima||'Conferir histórico'}</span><b>{brl(t.saldo)}</b><ChevronRight size={15}/></button>)}
    {soltos.map(p=><div key={p.id} className="fin-line">{p.nome} · {p.situacao} · {p.cartorio} · {p.protocolo} · {brl(p.valor)} · Vínculo a conferir</div>)}
    {!lista.length&&!soltos.length&&<Vazio/>}</section>;
}
export function Meios(props){
  const {abrir,mostrar,ir,dados,cartoes}=props;
  const [tipo,set]=useState('receber');
  const {total,grupos}=resumirMeios({...props,tipo});
  const entrada=tipo==='receber';
  const conf=dados.acesso.conferencia && entrada;
  return <section className="fin-box"><div className="fin-row"><h2 className="grow">Formas de pagamento</h2>
    <select aria-label="Tipo de baixa" value={tipo} onChange={e=>set(e.target.value)}><option value="receber">Recebimentos</option><option value="pagar">Pagamentos</option></select></div>
    <p className="fin-muted my-3">Baixas no período · {brl(total)} · Participação sobre as baixas da seleção, antes da busca. Prazo médio da emissão até a baixa, em dias corridos.</p>
    {grupos.map(g=><details key={g.id}>
      <summary>{g.forma} · {em(g.empresa)} · {g.banco||'Banco a conferir'} · {brl(g.valor)} · {razao(g.valor,total)} {g.divergencia>0&&<span className="fin-tag bad">Diferença de {brl(g.divergencia)}</span>}</summary>
      <Campos itens={{'Baixas':g.linhas.length,'Volume bruto':brl(g.valor),'Prazo médio':g.prazo==null?'Sem base':g.prazo.toLocaleString('pt-BR',{maximumFractionDigits:1})+' d · '+g.comPrazo+' baixas',
        'Custo comprovado':brl(g.custo),'Líquido esperado':brl(g.liquido),
        ...(g.lotes.length?{'Bruto vinculado a cartão':brl(g.brutoVinculado),'MDR':brl(g.mdr),'Antecipação':brl(g.antecipacao),'Crédito OFX dos lotes':brl(g.credito),'Diferenças absolutas':brl(g.divergencia)}:{})}}/>
      {g.pendentes.length>0&&<button className="fin-link my-2" onClick={()=>mostrar('Pendências · '+g.forma,g.pendentes)}>Saldo a {tipo} com vencimento no período · {brl(g.saldo)} <ChevronRight size={14}/></button>}
      {g.linhas.map(b=><button key={b.t.uid+b.id+(b.rateioId||'')} onClick={()=>abrir(b.t)} className="fin-line">
        <div>{b.t.nome} · {b.t.id}<small>{data(b.data)} · {b.t.os?'O.S. '+b.t.os:'Parcela '+(b.t.parcela||'a conferir')}</small></div>
        {b.lote&&<div>{b.lote.adquirente} · {b.lote.lote}<small>MDR {brl(b.item.mdr)} · Antecipação {brl(b.item.antecipacao)}</small></div>}
        <b>{brl(b.valor)}</b><ChevronRight size={15}/></button>)}
      {g.lotes.length>0&&<p className="fin-muted mt-2">{g.vinculadas} de {g.linhas.length} baixas com vínculo confirmado. Créditos de lotes divididos entre meios ficam na conferência da adquirente.</p>}
      {g.custo==null&&g.linhas.length>0&&<p className="fin-muted mt-2">Falta comprovar o custo de uma ou mais baixas. Consulte o contrato e o demonstrativo do banco ou da adquirente.</p>}
    </details>)}
    {!grupos.length&&<Vazio/>}
    {conf&&<div className="fin-note mt-3"><b>Cartões por data do lote</b>
      <p>{cartoes.comparaveis>0?'Diferença absoluta no OFX · '+brl(cartoes.diferenca)+' em '+cartoes.comparaveis+' lote(s) comparáveis.':'Solicite o demonstrativo da adquirente e o OFX da conta de liquidação. Confira o NSU, a autorização e o vínculo da baixa com o título e a O.S.'}</p>
      <button className="fin-link mt-2" onClick={()=>ir('cartoes')}>Conferir lotes <ArrowUpRight size={14}/></button>
    </div>}
  </section>;
}
export function Parceiros(props){
  const {dados,titulos,aba,busca,abrir}=props;
  const clientes=aba==='clientes';
  const [a,mudarA]=useState(80),[b,mudarB]=useState(95),[ordem,ordenar]=useState('valor');
  const lista=parceiros(dados,titulos,clientes?'receber':'pagar',props);
  const grupos=curva(lista,a,b).sort((x,y)=>(y[ordem]??-Infinity)-(x[ordem]??-Infinity)).filter(g=>contem(busca,g.nome,...g.ts.map(t=>t.texto)));
  const total=somar(lista.filter(x=>x[ordem]>0),ordem);
  return <section className="fin-box"><div className="fin-row"><h2 className="grow">{clientes?'Clientes ABC':'Fornecedores'}</h2>
    {clientes?<><label>Fim de A (%) <input type="number" min="1" max="99" value={a} onChange={e=>mudarA(+e.target.value)}/></label><label>Fim de B (%) <input type="number" value={b} min="2" max="100" onChange={e=>mudarB(+e.target.value)}/></label></>:<select aria-label="Ordenar fornecedores" onChange={e=>ordenar(e.target.value)} value={ordem}><option value="valor">Compras</option><option value="pago">Pagamentos</option></select>}</div>
    <p className="fin-muted my-3">{clientes?'Classe pelo acumulado anterior das vendas líquidas do período.':'Compras comprovadas por emissão. Pagamentos por data da baixa.'} Saldos refletem a carteira atual por empresa. {props.banco!=='todos'&&'Apenas registros ligados ao banco selecionado.'}</p>
    {!(a>0&&a<b&&b<=100)&&<p role="alert">Informe limites em ordem crescente entre 1 e 100%.</p>}
    {grupos.map(g=><details key={g.id}><summary>{clientes&&<span className="fin-tag mr-2">{g.classe}</span>}{g.nome} · {em(g.empresa)} · {brl(g[ordem])} · {razao(g[ordem],total)} {g.classe==='A'&&clientes&&g.vencido>0&&<span className="fin-tag bad">Cliente A com saldo vencido</span>}</summary>
      <Campos itens={{[clientes?'Vendas líquidas':'Compras']:brl(g.valor),[clientes?'Recebido':'Pago']:brl(g.pago),'Em aberto':brl(g.saldo),Vencido:brl(g.vencido),...(clientes?{'Inadimplência':razao(g.vencido,g.saldo),'Em dia por valor':g.pontual.porValor,'Em dia por parcela':g.pontual.porParcela,'Parcelas avaliáveis':g.pontual.qtd,'Margem documentada':brl(g.margem),'Acumulado ABC':g.acumulado}:{'Compras no período':g.operacoes.length,'Próximo vencimento':data(g.ts.filter(t=>t.dias<=0&&t.saldo>0).map(t=>t.vencimento).sort()[0]),'Em revisão':g.ts.filter(t=>!t.validada).length})}}/>
      {clientes&&g.vendas.map(v=><div className="fin-line" key={v.id}>O.S. {v.os||v.id} · {data(v.data)}<b>{brl(v.valor)}</b></div>)}
      <ListaTitulos lista={g.ts} abrir={abrir}/>
    </details>)}{!grupos.length&&<Vazio/>}</section>;
}
export function Pessoas({dados,empresa,banco,periodo,abrirArquivo,busca}){
  const pessoas=folha(dados.eventos,empresa,periodo,banco).filter(p=>contem(busca,p.nome,p.setor));
  return <section className="fin-box"><h2>Funcionários</h2><p className="fin-muted my-3">Valores pagos por data de baixa. Selecione Mês para consultar o extrato mensal. Encargos e custos por competência ficam separados.</p>
    {!dados.acesso.pessoas?<p className="fin-note">Acesso individual restrito. Total autorizado no período · {brl(dados.totalPessoal)}</p>:<>
      {pessoas.map(g=><details key={g.id}><summary>{g.nome} · {em(g.empresa)} · {g.setor||'Setor a conferir'} · {brl(g.total)} pagos</summary>
        {Object.entries({pagos:'Pagamentos e estornos',pendentes:'Pendências',encargos:'Encargos patronais',custos:'Custo por competência'}).map(([campo,nome])=><div className="my-3" key={campo}><h3>{nome}</h3>
          {g[campo].map(e=><div className="fin-line" key={e.id}><div>{e.rubrica}<small>{e.competencia} · {e.data?data(e.data):'Sem baixa'}</small></div><b>{brl(e.valor)}</b><Copia item={e} abrirArquivo={abrirArquivo}/></div>)}
          {!g[campo].length&&<p className="fin-muted">Sem eventos confirmados.</p>}</div>)}
      </details>)}{!pessoas.length&&<Vazio>Sem pagamentos vinculados ao RH neste recorte.</Vazio>}</>}
  </section>;
}
