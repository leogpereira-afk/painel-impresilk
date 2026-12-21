import React, {useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,Clock3,CreditCard,Files,ChevronRight,ChartNoAxesCombined,AlarmClock,Inbox,Check,Table2} from 'lucide-react';
import {brl, data, em, entre, estimativa, faixas, razao, somar, movs, deslocar} from '../../lib/financeiro/operacao.js';
import {ponteFechamento,linkDre} from '../../lib/financeiro/conferencia.js';
import {dataCurta,diasEntre} from '../../lib/format.js';
import {Vazio} from './Contas.jsx';
const cores=['azul','verde','vermelho','roxo','ambar'];
function Indicador({icone:Icon,cor,label,valor,legenda,onClick}){
  return <button className={'fin-kpi '+cor} onClick={onClick}>
    <div><span><Icon size={17} strokeWidth={2}/></span>{label}<ChevronRight size={15}/></div>
    <strong>{valor}</strong><small>{legenda}</small>
  </button>;
}
function Previsao({titulos,hoje,mostrar,dados}){
  const dias=estimativa(titulos,hoje,dados.completo);
  const max=Math.max(1,...dias.flatMap(x=>[x.receber,x.pagar]));
  const [tabela,ver]=useState(false);
  const [pos,marcar]=useState(0);
  const dia=dias[pos];
  return <section className="fin-box fin-trend">
    <div className="fin-row"><h2 className="grow">Fluxo previsto <span>14 dias</span></h2>
      <div className="fin-keys"><i/>Entradas <i/>Saídas</div><button className="fin-icon" title={tabela?'Gráfico':'Ver tabela do fluxo'} onClick={()=>ver(!tabela)}>{tabela?<ChartNoAxesCombined size={16}/>:<Table2 size={16}/>}</button></div>
    {tabela?<div className="fin-scroll"><table><thead><tr><th>Dia</th><th>Entradas</th><th>Saídas</th></tr></thead><tbody>
      {dias.map(x=><tr key={x.dia}><td><button onClick={()=>mostrar(data(x.dia),x.itens)} className="fin-link">{data(x.dia)}</button></td><td>{brl(x.receber)}</td><td>{brl(x.pagar)}</td></tr>)}
    </tbody></table></div>:<>
    <div className="fin-bars">{dias.map((d,i)=><button className={pos===i?'current':''} key={d.dia} onMouseEnter={()=>marcar(i)} onFocus={()=>marcar(i)} onClick={()=>mostrar('Previsão de '+data(d.dia),d.itens)}
      aria-label={data(d.dia)+', entradas '+brl(d.receber)+', saídas '+brl(d.pagar)}>
      <span><i style={{height:100*d.receber/max+'%'}}/><i style={{height:100*d.pagar/max+'%'}}/></span><small>{dataCurta(d.dia).slice(0,2)}</small></button>)}</div>
    <div className="fin-legend"><b>{dataCurta(dia.dia)}</b><span>Entradas <b>{brl(dia.receber)}</b></span><span>Saídas <b>{brl(dia.pagar)}</b></span></div>
    </>}
  </section>;
}
function Atraso({vencidos,mostrar,completo}){
  const rows=faixas.map((nome,i)=>{const ts=vencidos.filter(t=>t.faixa===i);return {nome,ts,v:somar(ts,'saldo',completo)}});
  const max=Math.max(...rows.map(r=>r.v),1);
  return <section className="fin-box"><div className="fin-row mb-3"><h2 className="grow">Recebíveis por atraso</h2><AlarmClock size={17} className="fin-muted"/></div>
    {rows.map(({nome,ts,v},i)=><button className="fin-age" key={nome} onClick={()=>mostrar('Atraso de '+nome,ts)}><span>{nome}</span><i><b style={{width:100*v/max+'%',backgroundColor:['#f3ac50','#f2994a','#ee7a52','#dc5c57','#c93e4e','#9d354b'][i]}}/></i><strong>{brl(v)}</strong></button>)}</section>;
}
function Acoes({titulos,notas,avisos,cartoes,hoje,periodo,dados,ir,abrir,meus,alterarMeus}){
  const [filtro,set]=useState('Todas');
  const [limite,mais]=useState(8);
  const pendentes=[
    ...titulos.filter(t=>t.motivos.length&&(t.faixa>=0||entre(t.vencimento,periodo)||t.protesto||!t.vencimento)).map(t=>({
      id:t.uid,grupo:t.tipo==='pagar'?'Pagar':'Receber',nome:t.nome,doc:t.documento||t.id,empresa:t.empresa,motivo:t.motivos.join(' · '),responsavel:t.responsavel,
      prazo:t.vencimento,valor:t.saldo,acao:t.protesto?'Conferir protesto':t.duplicado?'Revisar vínculo':t.saldo>0?t.tipo==='pagar'?'Conferir conta':'Ver cobrança':'Validar conta',click:()=>abrir(t),risco:t.protesto?3:t.duplicado||t.faltaDocumento?2:1})),
    ...cartoes.pendentes.map(c=>({id:'l'+c.id,grupo:'Cartões',nome:c.adquirente,doc:'Lote '+c.lote,empresa:c.empresa,motivo:c.motivo,responsavel:c.responsavel,prazo:c.data,valor:c.diferenca,acao:'Ver diferença',click:()=>ir('cartoes',c.id),risco:3})),
    ...notas.filter(n=>n.emitir||['Falta documento','Validar com contabilidade'].includes(n.situacao)).map(n=>({id:'f'+n.id,grupo:'Fiscal',nome:n.cliente,doc:'O.S. '+n.os,empresa:n.empresa,motivo:n.motivo,responsavel:n.responsavel,prazo:n.prazo,valor:n.saldo,acao:'Conferir nota',click:()=>ir('fiscal',n.id),risco:2})),
    ...avisos.map(d=>({id:'d'+d.id,grupo:'Documentos',nome:d.nome,doc:d.categoria,empresa:d.empresa,motivo:d.motivo,responsavel:d.responsavel,prazo:d.validade,valor:null,acao:'Ver documento',click:()=>ir('documentos',d.id),risco:['atrasado','ausente'].includes(d.nivel)?3:1}))
  ].filter(p=>(!meus || p.responsavel===dados.acesso.usuario)&&(filtro==='Todas'||p.grupo===filtro))
    .sort((a,b)=>(a.prazo||'9999').localeCompare(b.prazo||'9999')||b.risco-a.risco||Math.abs(b.valor)-Math.abs(a.valor));
  return <section className="fin-box" id="fin-acoes">
    <div className="fin-row mb-3"><h2 className="grow">O que precisa de ação <span>{pendentes.length}</span></h2>
    <button className={'fin-btn'+(meus?' primary':'')} aria-pressed={meus} onClick={()=>alterarMeus(!meus)}>{meus?<Check size={14}/>:<Inbox size={14}/>}Minhas pendências</button>
    <select aria-label="Filtrar pendências" value={filtro} onChange={e=>set(e.target.value)}>{['Todas','Pagar','Receber','Cartões','Fiscal','Documentos'].map(x=><option key={x}>{x}</option>)}</select></div>
    {!pendentes.length?<Vazio>Nenhuma ação encontrada para este filtro.</Vazio>:<div className="fin-scroll"><table><thead><tr>{['Prazo','Empresa e documento','Pendência','Responsável','Valor','Próxima ação'].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
      {pendentes.slice(0,limite).map(p=><tr key={p.id}>
        <td><span className={'fin-tag '+(p.prazo<hoje?'bad':p.prazo===hoje?'warn':'')}>{p.prazo===hoje?'Hoje':dataCurta(p.prazo)||'Conferir'}</span></td>
        <td><b>{p.nome}</b><small>{em(p.empresa)} · {p.doc}</small></td><td className="fin-reason">{p.motivo}</td>
        <td>{p.responsavel===dados.acesso.usuario?'Você':p.responsavel||'A definir'}</td><td className="fin-money">{p.valor==null?'—':brl(p.valor)}</td>
        <td><button className="fin-link" onClick={p.click}>{p.acao} <ChevronRight size={13}/></button></td></tr>)}
    </tbody></table></div>}
    {pendentes.length>limite&&<button className="fin-btn mt-2" onClick={()=>mais(limite+25)}>Mostrar mais</button>}</section>;
}
function Baixas({titulos,periodo,hoje,banco,dados,empresa,mostrar,ir}) {
  const fim=periodo.fim>hoje?hoje:periodo.fim;
  if(periodo.inicio>fim)return null;
  const n=diasEntre(periodo.inicio,fim)+1;
  const anterior={inicio:deslocar(periodo.inicio,-n),fim:deslocar(periodo.inicio,-1)};
  const realizado=movs(titulos,{inicio:periodo.inicio,fim},banco), anteriores=movs(titulos,anterior,banco);
  const {credito}=ponteFechamento({titulos,periodo:{inicio:periodo.inicio,fim},banco,dados,empresa});
  return <div className="fin-real">
    <strong>Realizado até {dataCurta(fim)}</strong>
    {['receber','pagar'].map((tipo,i)=>{
      const registros=realizado.filter(b=>b.t.tipo===tipo);
      const soma=somar(registros,'valor',dados.completo?.[tipo]);
      const antes=somar(anteriores.filter(b=>b.t.tipo===tipo),'valor');
      const variacao=antes>0 && soma!=null?razao(soma-antes,antes):null;
      const titulo=i?'Pagamentos':'Recebimentos';
      return <button key={tipo} onClick={()=>mostrar(titulo+' por data de baixa',[...new Set(registros.map(b=>b.t))])}>
        {titulo} <b>{brl(soma)}</b> {variacao&&<small title={'Variação sobre '+data(anterior.inicio)+' a '+data(anterior.fim)}>{variacao} vs. {n} {n===1?'dia anterior':'dias anteriores'}</small>}</button>;
    })}
    {dados.acesso.conferencia&&<button onClick={()=>ir('fechamento')}>Cartões no OFX <b>{brl(credito)}</b><ChevronRight size={14}/></button>}
  </div>;
}
export default function Panorama(props){
  const {titulos,periodo,hoje,ir,dados,cartoes,notas,mostrar}=props;
  const carteira=titulos.filter(t=>t.tipo==='receber'&&t.saldo>0),atraso=carteira.filter(t=>t.faixa>=0);
  const aEmitir=notas.filter(n=>n.emitir),porConfirmar=notas.filter(n=>n.obrigacao==null);
  const totalAtraso=somar(atraso,'saldo',dados.completo?.receber);
  const notasOk=dados.acesso.fiscal&&(aEmitir.length||dados.notasCompletas);
  const hojeSo=periodo.inicio===hoje&&periodo.fim===hoje;
  return <><div className="fin-kpis">
    {['pagar','receber'].map((tipo,i)=>{
      const ts=titulos.filter(t=>t.tipo===tipo&&t.saldo>0&&entre(t.vencimento,periodo));
      return <Indicador key={tipo} cor={cores[i]} icone={i?ArrowDownLeft:ArrowUpRight} label={'A '+tipo+(hojeSo?' hoje':' no período')} valor={brl(somar(ts,'saldo',dados.completo?.[tipo]))}
        legenda={ts.length||dados.completo?.[tipo]?ts.length+' parcelas em aberto':'Sem posição confirmada'} onClick={()=>ir(tipo,'abertos')}/>;
    })}
    <Indicador cor={cores[2]} icone={Clock3} label="Recebíveis vencidos" valor={brl(totalAtraso)} legenda={razao(totalAtraso,somar(carteira,'saldo'))+' da carteira aberta'} onClick={()=>ir('receber','atraso')}/>
    <Indicador cor={cores[3]} icone={CreditCard} label="Cartões a conferir" valor={dados.acesso.conferencia?brl(cartoes.diferenca):'Restrito'}
      legenda={cartoes.lotes.length?cartoes.pendentes.length+(cartoes.pendentes.length===1?' pendente · ':' pendentes · ')+cartoes.semCorrespondencia+' sem vínculo':'Aguardando conciliação'} onClick={()=>ir('cartoes','pendentes')}/>
    <Indicador cor={cores[4]} icone={Files} label="Notas a emitir" valor={!dados.acesso.fiscal?'Restrito':notasOk?String(aEmitir.length):'A conferir'} legenda={notasOk?brl(somar(aEmitir,'saldo',true))+' a documentar':porConfirmar.length?porConfirmar.length+' sem obrigação confirmada':'Sem posição confirmada'} onClick={()=>ir('fiscal',notasOk?'emitir':null)}/>
  </div>
  <Baixas {...props}/>
  <div className="fin-charts"><Previsao {...props}/><Atraso vencidos={atraso} mostrar={mostrar} completo={dados.completo?.receber}/></div>
  <Acoes {...props}/></>;
}
export function Fechamento(props){
  const {titulos,periodo,cartoes,notas,avisos,mostrar,dados,ir,abrir}=props;
  const recorte=titulos.filter(t=>entre(t.vencimento,periodo));
  const ponte=ponteFechamento(props);
  const validados=recorte.filter(t=>t.validada);
  const aberto=recorte.filter(t=>t.saldo>0&&!t.baixas.length);
  const dup=recorte.filter(t=>t.duplicado),falta=recorte.filter(t=>t.faltaDocumento);
  const ncms=notas.filter(n=>n.motivo?.includes('NCM'));
  const [selecionado,escolher]=useState('');
  const mes=selecionado>=ponte.inicio&&selecionado<=ponte.fim?selecionado:ponte.inicio;
  return <><section className="fin-box"><h2>Qualidade do fechamento</h2>
    <p className="fin-muted my-3">Cobertura por quantidade e valor original de todos os títulos visíveis com vencimento no período. Uma revisão mantém as divergências em aberto.</p>
    {recorte.length?<div className="fin-grid">{[['Classificação validada',validados],['Classificação pendente',recorte.filter(t=>!t.validada)],['Em aberto sem baixa',aberto],['Possíveis duplicidades',dup],['Falta documento',falta]].map(([nome,itens])=>
      <button key={nome} className="fin-note text-left" onClick={()=>mostrar(nome,itens)}>{nome}<strong className="block text-lg">{itens.length} de {recorte.length} · {razao(itens.length,recorte.length)}</strong>
      {brl(somar(itens,'valor',true))} · {razao(somar(itens,'valor',true),somar(recorte,'valor'))} em valor</button>)}</div>:<Vazio>Sem títulos com vencimento no recorte para calcular cobertura.</Vazio>}
    <div className="fin-row mt-3">
      {dados.acesso.conferencia&&<button className="fin-btn" onClick={()=>ir('cartoes','pendentes')}>Lotes em revisão · {cartoes.lotes.length?cartoes.pendentes.length:'Sem base'}</button>}
      {dados.acesso.fiscal&&<button className="fin-btn" onClick={()=>ir('fiscal',ncms[0]?.id)}>NCM a validar · {notas.length?ncms.length:'Sem base'}</button>}
      {dados.acesso.documentos&&<button className="fin-btn" onClick={()=>ir('documentos')}>Avisos de documentos · {dados.documentos?.length?avisos.length:'Sem base'}</button>}
    </div>
    <p className="fin-muted mt-3">Para conferir baixas avulsas, compare os identificadores do relatório de baixas do Mubisys com os títulos. A consulta atual contém apenas baixas vinculadas.</p>
    </section>
    <section className="fin-box"><h2>Do título ao resultado</h2>
      <p className="fin-muted my-3">Caixa de {data(periodo.inicio)} a {data(periodo.fim)}. Competência por mês completo, de {ponte.inicio} a {ponte.fim}. Cada linha é uma leitura separada.</p>
      <div className="fin-scroll"><table><thead><tr><th>Origem</th><th className="fin-money">A receber</th><th className="fin-money">A pagar</th></tr></thead>
        <tbody>{ponte.lados[0].linhas.map(({nome},i)=><tr key={nome}>
          <td>{nome}</td>
          {ponte.lados.map(lado=>{
            const {total,composicao}=lado.linhas[i];
            return <td key={lado.tipo} className="fin-money">{composicao.length?<button className="fin-link" onClick={()=>mostrar(nome+' · A '+lado.tipo,composicao)}>{brl(total)} <ChevronRight size={13}/></button>:'Sem dados'}</td>;
          })}
        </tr>)}</tbody>
      </table></div>
      {ponte.baixas.length>0&&<details><summary>Composição do caixa · {ponte.baixas.length} baixas</summary>
        {ponte.baixas.map(b=><button key={b.t.uid+b.id+(b.rateioId||'')} onClick={()=>abrir(b.t)} className="fin-line">
          <div>{b.t.id} · {b.t.nome}<small>{em(b.empresa)} · {data(b.data)} · Baixa {b.id}</small></div>
          <span>{b.t.contaDre?'DRE · '+b.t.contaDre:'Sem conta gerencial'}</span>
          {b.t.parcial&&<span className="fin-tag warn">Parcial</span>}<b>{b.t.tipo==='pagar'?'Saída':'Entrada'} · {brl(b.valor)}</b>
        </button>)}
      </details>}
      <p className="fin-note mt-3">Baixas parciais entram pelo valor movimentado. O saldo restante continua na carteira. A conta gerencial indica a classificação, sem comprovar a inclusão no resultado.</p>
    </section>
    {dados.acesso.conferencia&&<section className="fin-box">
      <div className="fin-row"><h2 className="grow">Cartões e extrato</h2><button className="fin-link" onClick={()=>ir('cartoes')}>Conferir lotes <ArrowUpRight size={14}/></button></div>
      <p className="fin-muted my-3">Valores das baixas vinculadas por empresa, título, O.S. e parcela. O crédito do extrato segue a data do banco e não gera nova receita.</p>
      {ponte.vinculados.length>0?<button className="fin-note text-left w-full" onClick={()=>mostrar('Títulos vinculados a cartão',[...new Set(ponte.vinculados.map(b=>b.t))])}>
        {ponte.vinculados.length} baixas · Bruto {brl(ponte.bruto)} · MDR {brl(ponte.mdr)} · Antecipação {brl(ponte.antecipacao)} · Líquido com ajustes {brl(ponte.liquido)}
      </button>:<p>Sem baixa comprovada de cartão. Obtenha o demonstrativo com lote, NSU, autorização e parcela.</p>}
      {ponte.movimentos.length?<details><summary>OFX vinculado por data do banco · {brl(ponte.credito)}</summary>
        {ponte.movimentos.map(e=><div key={e.eventoId} className="fin-line"><div>{e.lote.banco} · {em(e.lote.empresa)}<small>{data(e.dataCredito||e.data)} · {e.eventoId}</small></div>
          <span>{e.lote.adquirente} · {e.lote.lote}</span><b>{brl(e.credito)}</b></div>)}</details>:<p className="fin-muted mt-2">Sem OFX vinculado. Confira o extrato da conta de liquidação de cada empresa.</p>}
    </section>}
    <section className="fin-box"><h2>Conferência da DRE</h2>
      <p className="fin-muted my-3">Resultado oficial indisponível nesta consulta. Compare a composição do mês com a DRE autorizada. Confira as parciais e separe os títulos sem competência. A DRE consolida Impresilk e Universo e mantém suas próprias permissões.</p>
      <div className="fin-row">
        <label>Mês <input type="month" value={mes} min={ponte.inicio} max={ponte.fim} onChange={e=>escolher(e.target.value)}/></label>
        {['caixa','competencia'].map(base=><a key={base} className="fin-btn" href={linkDre(mes,base)} target="_blank" rel="noopener noreferrer">DRE por {base==='caixa'?'caixa':'competência'} <ArrowUpRight size={14}/></a>)}
      </div>
    </section>
    <section className="fin-box"><h2>Fontes e rastreabilidade</h2>
      {dados.fontes.map((f,i)=><div className="fin-line" key={i}><div><strong>{f.nome}</strong><small>{Number.isFinite(Date.parse(f.atualizadoEm))?new Date(f.atualizadoEm).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem coleta confirmada'}</small></div>
      <span>{f.detalhe}</span><span className="fin-tag">{f.situacao}</span></div>)}
    </section></>;
}
