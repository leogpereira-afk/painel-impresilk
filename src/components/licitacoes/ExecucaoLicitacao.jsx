import { useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { indexarOrdens, resumirOrdens, valorDaOrdem } from '../../lib/licitacoes-execucao.mjs';
import { ComparativoOrdens, ResumoFinanceiro } from './DinheiroLicitacoes.jsx';

const campos = [
  ['Solicitação e entrega', [
    ['numero','Nº da ordem'], ['solicitadaEm','Solicitada em','date'], ['quantidade','Quantidade',4],
    ['solicitado','Solicitado (R$)',2], ['entregaEm','Prazo de entrega','date'], ['entregueEm','Entregue em','date'],
  ]],
  ['Execução e cobrança', [
    ['executado','Executado (R$)',2], ['custoReal','Custo real (R$)',2], ['notaFiscal','Nota fiscal'],
    ['faturado','Faturado (R$)',2], ['faturadaEm','Faturada em','date'], ['vencimentoEm','Vencimento do saldo','date'],
    ['recebido','Recebido com sinal (R$)',2], ['recebidaEm','Último recebimento','date'],
  ]],
  ['Vínculos para consulta', [
    ['osNumero','Nº da O.S. no Mubi'], ['osId','ID no Mubi'], ['pcpMes','Mês do PCP','month'], ['pcpId','ID no PCP'],
  ]],
];
const BRL = new Intl.NumberFormat('pt-BR',{ style:'currency',currency:'BRL' });

function ValorOrdem({ valor, casas, alterar }) {
  const [edicao, digitar] = useState(null);
  const entrada = edicao ?? (Number.isFinite(valor) ? valor.toLocaleString('pt-BR', {
    minimumFractionDigits:casas === 2 ? 2 : 0, maximumFractionDigits:casas,
  }) : '');
  const invalido = valor != null && !Number.isFinite(valor);
  return <>
    <input type="text" inputMode="decimal" placeholder={casas === 2 ? '0,00' : '0,0000'}
      aria-invalid={invalido} value={entrada} maxLength={22}
      onBlur={() => { if (!invalido) digitar(null); }}
      onChange={e => { digitar(e.target.value); alterar(valorDaOrdem(e.target.value,casas)); }}/>
    {invalido && <span className="lc-error">Informe valor de 0 a 100 bilhões, com vírgula e até {casas} casas decimais.</span>}
  </>;
}

function Ordem({ linha, posicao, aberta, alternar, editar, remover, podeRemover }) {
  const { ordem:o, pendencias, excluida, parado } = linha;
  const [confirmar,setConfirmar] = useState(false);
  return <article className="lf-ordem">
    <button className="lf-cab" type="button" onClick={alternar} aria-expanded={aberta}>
      <span><strong>Ordem {o.numero || posicao}</strong>{o.osNumero && ' · O.S. '+o.osNumero}</span>
      <span className={pendencias.length ? 'lf-alerta' : 'lf-ok'}>
        {excluida ? 'Rateio pendente' : linha.acao}
      </span>
      {parado != null && <span>Parado <b>{BRL.format(parado)}</b></span>}
      <ChevronDown size={17} aria-hidden="true"/>
    </button>
    {aberta && <div className="lf-corpo">
      {pendencias.length > 0 && <ul className="lc-warn">{pendencias.map(p => <li key={p}>{p}</li>)}</ul>}
      {campos.map(([titulo,lista]) => <fieldset key={titulo}>
        <legend>{titulo}</legend>
        <div className="lc-grid">
          {lista.map(([k,label,tipo]) => <label key={k}>{label}
            {typeof tipo === 'number'
              ? <ValorOrdem valor={o[k]} casas={tipo} alterar={v => editar(k,v)}/>
              : <input type={tipo || 'text'} maxLength={200} value={o[k] ?? ''}
                onChange={e => editar(k,e.target.value)}/>}
          </label>)}
        </div>
      </fieldset>)}
      <label>Observações da ordem
        <textarea rows={2} maxLength={2000} value={o.observacoes || ''} onChange={e => editar('observacoes',e.target.value)}/>
      </label>
      {confirmar ? <div className="lf-topo">
        <span>Remover a ordem da ficha ao salvar? Os registros externos permanecem intactos.</span>
        <button type="button" className="lc-btn" onClick={() => setConfirmar(false)}>Cancelar</button>
        <button type="button" className="lc-btn lf-vencido" disabled={!podeRemover} onClick={remover}>Confirmar remoção</button>
      </div> : <button type="button" className="lc-btn" disabled={!podeRemover} onClick={() => setConfirmar(true)}>
        <Trash2 size={15} aria-hidden="true"/>Remover ordem
      </button>}
    </div>}
  </article>;
}

export default function ExecucaoLicitacao({ item, comando = {}, onChange, sessao, itens = [], hoje }) {
  const [aberta,setAberta] = useState(null);
  const [erro,setErro] = useState('');
  const originais = item.comando?.ordens || [];
  const ordens = comando.ordens || [];
  const salvas = new Set(originais.map(o => o.id));
  const adicionou = ordens.some(o => !salvas.has(o.id));
  const removeu = originais.some(o => !ordens.some(n => n.id === o.id));
  const indice = indexarOrdens([...itens.filter(i => i.id !== item.id), { ...item, comando }]);
  const resumo = resumirOrdens(comando,hoje,indice);
  const enviar = lista => onChange({ ordens:lista });
  const editar = (id,k,v) => enviar(ordens.map(o => o.id === id ? { ...o,[k]:v } : o));
  function adicionar() {
    if (!globalThis.crypto?.randomUUID) {
      setErro('O navegador não conseguiu gerar o identificador da ordem. Abra o Painel em uma conexão segura.');
      return;
    }
    const id = globalThis.crypto.randomUUID();
    enviar([...ordens,{ id }]);
    setAberta(id);
  }
  return <section className="lf-shell">
    <div className="lf-topo">
      <h3>Ordens e recebimentos</h3>
      <button className="lc-btn lc-primary" type="button" disabled={removeu || ordens.length >= 300} onClick={adicionar}>
        <Plus size={16} aria-hidden="true"/>Adicionar ordem
      </button>
    </div>
    {erro && <p role="alert" className="lc-error">{erro}</p>}
    {ordens.length >= 300 && <p className="lc-warn">Limite de 300 ordens por ficha.</p>}
    {(removeu || (adicionou && salvas.size > 0)) && <p className="lc-muted">Salve inclusões e remoções de ordens existentes separadamente.</p>}
    <p className="lc-muted">Informe o acumulado de cada ordem, incluindo o sinal uma única vez. Use vírgula nos centavos e deixe em branco o que ainda não souber.</p>
    {ordens.length ? <>
      <ResumoFinanceiro resumo={resumo}/>
      {resumo.linhas.map((linha,i) => {
        const id = linha.ordem.id;
        return <Ordem key={id} linha={linha} posicao={i+1} aberta={aberta === id}
          alternar={() => setAberta(aberta === id ? null : id)}
          editar={(k,v) => editar(id,k,v)}
          podeRemover={!adicionou || !salvas.has(id)}
          remover={() => { enviar(ordens.filter(o => o.id !== id)); setAberta(null); }}/>;
      })}
      <ComparativoOrdens sessao={sessao} linhas={resumo.linhas} hoje={hoje}
        aoVincular={(id,k,v) => { editar(id,k,v); setAberta(id); }}/>
    </> : <p className="lc-empty">Sem ordem registrada. O teto de uma ata não representa um pedido.</p>}
  </section>;
}
