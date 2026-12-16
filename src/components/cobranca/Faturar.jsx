import {useState} from 'react';
import {Check, ChevronDown, Copy, FileCheck2} from 'lucide-react';
import {dataLonga,numero} from '../../lib/format.js';
import {sugerirPrazo} from '../../lib/calc/resumoCarteira.js';
import {Orientacao,reais,SeloSilk} from './CentralCarteira.jsx';

export function ExplicarSilk({silk,interna=false,desatualizada=false}){
  const [canal,escolher]=useState('whatsapp');
  const [copiado,avisar]=useState('');
  const texto=silk[canal];
  async function copiar(){
    try {await navigator.clipboard.writeText(texto);avisar('Copiado');}
    catch {avisar('Selecione o texto e copie manualmente.');}
  }
  return <section className="ca2-motivos">
    <div><h4>Como o Silk chegou à prioridade</h4>
      <ul>{silk.motivos.map((m,i)=><li key={i}>{m}</li>)}</ul>
    </div>
    {texto&&!desatualizada&&(interna||silk.liberarMensagem)&&<div>
      <div className="ca2-linha"><h4>{interna?'Orientação interna':'Rascunho para revisão'}</h4>
        {!interna&&<div className="ca2-segmento">
          {['whatsapp','email'].map(k=><button type="button" key={k} aria-pressed={canal===k}
            onClick={()=>{escolher(k);avisar('');}}>{k==='email'?'E-mail':'WhatsApp'}</button>)}
        </div>}
      </div>
      <p className="ca2-rascunho">{texto}</p>
      <div className="ca2-linha">
        <small role="status">{copiado||'O painel não envia mensagens.'}</small>
        <button type="button" className="ca2-btn" onClick={copiar}>
          {copiado==='Copiado'?<Check size={14}/>:<Copy size={14}/>}Copiar texto</button>
      </div>
    </div>}
    {desatualizada&&<p>Atualize os dados antes de usar o rascunho.</p>}
  </section>;
}

export function destacar(id){
  requestAnimationFrame(()=>{const e=document.getElementById(id);if(e){e.focus({preventScroll:true});e.scrollIntoView({block:'center'});}});
}

function Entrega({linha:o,aberta,aoAbrir,hoje,desatualizada}){
  return <article className="ca2-caso">
    <button type="button" className="ca2-caso-topo" id={'ca2-os-'+o.id} aria-expanded={aberta}
      aria-label={'Detalhar O.S. '+o.numero} onClick={()=>aoAbrir(aberta?null:o.id)}>
      <div className="ca2-info">
        <div className="ca2-linha"><h3>{o.cliente}</h3><SeloSilk silk={o.silk}/></div>
        <div className="ca2-dados"><b>O.S. {o.numero}</b> · {o.vendedor||'Sem vendedor'} · Entrega em {dataLonga(o.entregueEm)} · {o.dias===0?'Hoje':numero(o.dias)+' dias'}</div>
        <p className="ca2-proximo">{o.motivo}</p>
      </div>
      <div className="ca2-valor"><strong>{reais(o.saldo)}</strong><span>Saldo a faturar</span></div>
      <ChevronDown size={18} aria-hidden/>
    </button>
    {aberta&&<div className="ca2-corpo">
      <dl className="ca2-transparencia">
        {[['Venda líquida',o.valor],['Coberto no financeiro',o.faturado],['Saldo a faturar',o.saldo]].map(([nome,v])=>
          <div key={nome}><dt>{nome}</dt><dd>{reais(v)}</dd></div>)}
      </dl>
      <p className="ca2-sutil">Recebido {reais(o.recebido)} · Em títulos abertos {reais(o.aberto)} · Sinal registrado {reais(o.sinalPago)}. O sinal pode já fazer parte dos recebimentos.</p>
      <p><b>Estado no Mubisys</b> · {o.statusFinanceiro} · {o.motivo}</p>
      <p><b>Próxima ação sugerida</b> · {desatualizada?'Atualize as fontes para confirmar o saldo.':o.silk.acao}</p>
      <p><b>Responsável sugerido</b> · Faturamento{o.vendedor?' com apoio de '+o.vendedor:''} · <b>Revisar até</b> {dataLonga(sugerirPrazo(o.entregueEm,hoje))} (sugestão interna)</p>
      <ExplicarSilk silk={o.silk} interna desatualizada={desatualizada}/>
    </div>}
  </article>;
}
export default function Faturar({visao,aoPesos,limpar,carregando,aoAtualizar}){
  const [aberta,abrir]=useState(null);
  const {cobertura,hoje,faturar,revisao,exclusivo}=visao;
  return <section className="ca2-grupo">
    <div className="ca2-linha">
      <div><h2>Entregues e não faturadas</h2>
        <p className="ca2-sutil">A consulta inclui parcelas a vencer em até 90 dias. Antes de emitir, confirme prazos maiores e alterações recentes no Mubisys.</p>
      </div>
      <span className="ca2-tag"><FileCheck2 size={14}/> {exclusivo?'Fora do filtro':reais(visao.kpis.faturar)}</span>
    </div>
    {exclusivo?<div className="ca2-vazio">Remova os filtros de cobrança para ver as entregas. <button type="button" className="ca2-link" onClick={limpar}>Limpar filtros</button></div>
      :!cobertura.faturamento?<div className="ca2-vazio" role="status">{carregando?'Consultando faturamento…':'O saldo a faturar ainda não está disponível para esta consulta.'}
        {!carregando&&<button type="button" className="ca2-link" onClick={aoAtualizar}>Atualizar dados</button>}</div>
      :<>
        <Orientacao faturar desatualizada={visao.desatualizada} lista={faturar} pesos={visao.pesos} aoAplicar={aoPesos} aoAbrir={o=>{abrir(o.id);destacar('ca2-os-'+o.id);}}/>
        {faturar.map(o=><Entrega key={o.id} linha={o} hoje={hoje} aberta={aberta===o.id} aoAbrir={abrir} desatualizada={visao.desatualizada}/>)}
        {!faturar.length&&<p className="ca2-vazio">Nenhuma entrega com saldo confirmado neste recorte.{cobertura.parcial?' A consulta é parcial.':''}</p>}
      </>}
    {revisao.length>0&&<details className="ca2-explica ca2-atencao">
      <summary>{revisao.length} O.S. para verificar · fora da soma <ChevronDown size={14}/></summary>
      <p>Estas O.S. não aumentam o saldo a faturar. Eventuais parcelas vencidas continuam na carteira de títulos.</p>
      {revisao.map((x,i)=><div className="ca2-revisao" key={(x.id||x.numero)+'-'+i}>
        <b>O.S. {x.numero||'sem número'} · {x.cliente}</b><span>{x.vendedor||'Sem vendedor'} · {x.entregueEm?dataLonga(x.entregueEm):'Entrega a confirmar'}</span><span>{x.motivo}</span>
      </div>)}
    </details>}
  </section>;
}
