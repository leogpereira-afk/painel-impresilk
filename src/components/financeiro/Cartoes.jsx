import React, { useState, useEffect } from 'react';
import { Calculator, ChevronRight, ChevronDown, FileText } from 'lucide-react';
import { moedaCheia, pct, dataLonga, paraNumero } from '../../lib/format.js';
import { resumoCartoes, liquidoEsperado } from '../../lib/financeiro/cartoes.js';
import { em, entre, somar } from '../../lib/financeiro/operacao.js';

const brl = v => Number.isFinite(v) ? moedaCheia(v) : 'A conferir';
const percentual = v => Number.isFinite(v) ? pct(v,2) : 'Sem base';
const desvio = v => v === null ? 'A conferir' : v === 0 ? 'Sem diferença' : brl(Math.abs(v)) + (v < 0?' a menor':' a maior');

const passos = [
  ['Baixar pelo bruto','Confira a O.S., a empresa, o título e a conta da venda. Verifique se a receita já foi registrada.'],
  ['Separar as taxas','Vincule MDR e antecipação comprovada da maquininha à mesma parcela em 2.10.5 Juros cartão.'],
  ['Conferir o líquido','Desconte as taxas e os demais débitos. Some créditos comprovados e compare com o extrato OFX.'],
  ['Conciliar na conta','Confira CNPJ, conta, NSU, autorização, data e lote. Vincule cada evento do extrato uma única vez.'],
];

const entrada = {
  bruto:['Venda bruta','1.000,00'], mdr:['MDR','25,00'], antecipacao:['Antecipação','10,00'],
  outrosDebitos:['Outros débitos','0,00'], outrosCreditos:['Outros créditos','0,00'], credito:['Extrato OFX','962,00'],
};
const valorInicial = Object.fromEntries(Object.entries(entrada).map(([k,[,v]])=>[k,v]));
const lerValor = v => /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(v.trim()) ? paraNumero(v) : null;

function Simular() {
  const [campos,setCampos] = useState(valorInicial);
  const valores = Object.fromEntries(Object.entries(campos).map(([k,v])=>[k,lerValor(v)]));
  const liquido = liquidoEsperado(valores);
  const diferenca = liquido == null || valores.credito == null ? null :
    (Math.round(valores.credito * 100) - Math.round(liquido * 100)) / 100;
  return <div className="fin-box"><details style={{padding:0,border:0}}>
    <summary className="cursor-pointer font-semibold"><Calculator className="inline mr-1" size={17}/> Simular conferência · exemplo da venda de R$ 1.000,00</summary>
    <p className="fin-muted mt-3 mb-2">Valores em R$. Esta simulação não altera o extrato nem o resultado do período.</p>
    <div className="fin-grid">
      {Object.entries(entrada).map(([k,[titulo]])=><label key={k}><span className="block mb-1">{titulo}</span>
        <input className="w-full" inputMode="decimal" value={campos[k]} aria-invalid={valores[k]===null} onChange={e=>setCampos({...campos,[k]:e.target.value})}/></label>)}
    </div>
    <div className="fin-row mt-3" aria-live="polite">
      <b>Líquido esperado · {brl(liquido)}</b>
      <span className={'fin-tag '+(diferenca===0?'ok':'warn')}>{desvio(diferenca)}</span>
      {diferenca === null ? 'Confira os valores e use vírgula para centavos.' : diferenca !== 0 ? 'Solicite o demonstrativo para explicar a diferença.' : 'Confirme o vínculo do lote com o extrato.'}
      <button className="fin-btn ml-auto" onClick={()=>setCampos(valorInicial)}>Restaurar exemplo</button>
    </div>
  </details></div>;
}

function Detalhe({l,abrirArquivo}) {
  return <div className="max-w-[calc(100vw-100px)] whitespace-normal space-y-3 py-2 pl-3 border-l-4 border-brand-400">
    <div className="fin-row"><b>{l.lote} · {l.empresa} · {l.banco}</b>
      <span>{l.motivo}</span>
      {l.comprovanteId && abrirArquivo && <button className="fin-btn" onClick={()=>abrirArquivo(l.comprovanteId)}><FileText size={15}/> Ver demonstrativo</button>}
    </div>
    <div className="fin-grid">
      <div><small className="fin-muted">Taxa MDR contratada</small><p>{l.referencia == null ? 'Sem taxa de referência' : percentual(l.referencia)}</p></div>
      <div><small className="fin-muted">MDR efetiva</small><p>{percentual(l.taxaMdr)} · base {brl(l.baseMdr)}</p></div>
      <div><small className="fin-muted">Antecipação</small><p>{percentual(l.taxaAntecipacao)} · base {brl(l.baseAntecipada)}</p></div>
      <div><small className="fin-muted">Ajustes documentados</small><p>− {brl(l.outrosDebitos)} + {brl(l.outrosCreditos)}</p></div>
    </div>
    <p><b>Parcelas da venda</b></p>
    {l.itens.map((p,i)=><div className="fin-row" key={i}>
      <span>O.S. {p?.os || 'a conferir'} · Título {p?.titulo || 'a conferir'} · Parcela {p?.parcela || 'a conferir'}</span>
      <span>NSU {p?.nsu || 'pendente'} · Autorização {p?.autorizacao || 'pendente'}</span>
      <b>{brl(p?.bruto)}</b>
      <span>MDR {brl(p?.mdr)} · Antecipação {brl(p?.antecipacao)}</span>
    </div>)}
    <p><b>Movimentos no OFX</b></p>
    {l.eventos.length ? l.eventos.map((e,i)=><div key={i} className="fin-row">
      <span>{e?.eventoId || 'Identificador a conferir'}</span>
      <span>{dataLonga(e?.dataCredito || e?.data) || 'Data a conferir'}</span><span>{e?.tipo || 'Liquidação'}</span><b>{brl(e?.credito)}</b>
    </div>) : 'Sem vínculo confirmado.'}
  </div>;
}

function TotalTaxas({taxas,revisao,periodo}) {
  const validas = taxas.filter(t=>periodo && entre(t.data,periodo));
  const aConferir = revisao.filter(t=>periodo && entre(t.data,periodo));
  const baixas = [...validas,...aConferir];
  return <td className="fin-money">
    {brl(somar(baixas,'valor',true))}<small>{baixas.length} baixas</small>
    {aConferir.length > 0 && <small>{brl(somar(aConferir,'valor'))} a conferir</small>}
  </td>;
}

function TaxasMubisys({dados,periodo,empresa}) {
  const {corte,taxasCartao=[],taxasCartaoEmRevisao=[]} = dados;
  const mes = corte ? {inicio:corte.slice(0,7)+'-01',fim:corte} : null;
  const empresas = empresa==='todas' ? ['impresilk','universo'] : [empresa];
  return <section className="fin-box space-y-3">
    <h2>Taxas baixadas no Mubisys</h2>
    <p className="fin-muted">Conta 2.10.5 · Juros de cartão de crédito · Valores pela data da baixa.</p>
    {mes ? <div className="fin-scroll"><table>
      <thead><tr><th>Empresa</th><th className="fin-money">Período selecionado</th><th className="fin-money">Mês da coleta até {dataLonga(corte)}</th></tr></thead>
      <tbody>{empresas.map(e=>{
        const taxas=taxasCartao.filter(t=>t.empresa===e);
        const revisao=taxasCartaoEmRevisao.filter(t=>t.empresa===e);
        return <tr key={e}><td>{em(e)}</td>
          <TotalTaxas taxas={taxas} revisao={revisao} periodo={periodo}/>
          <TotalTaxas taxas={taxas} revisao={revisao} periodo={mes}/></tr>;
      })}</tbody>
    </table></div> : <p className="fin-note">Aguardando a posição diária do Mubisys para consultar as taxas baixadas.</p>}
  </section>;
}

export default function Cartoes({dados,busca,periodo,empresa,banco,foco,abrirArquivo}) {
  const [aberto,setAberto] = useState(foco);
  const [filtros,setFiltros] = useState({});
  const [pendentes,setPendentes] = useState(foco==='pendentes');
  useEffect(()=>{setPendentes(foco==='pendentes');setAberto(foco);setFiltros({});},[foco,banco,empresa]);
  if (!dados.acesso?.conferencia) return <div className="fin-box">A conferência dos cartões requer permissão específica do Financeiro.</div>;
  const resumo = resumoCartoes(dados.cartoes,{empresa,banco,periodo,busca});
  const campos = {adquirente:'Adquirente',bandeira:'Bandeira',modalidade:'Modalidade',nParcelas:'Parcelas',data:'Data',lote:'Lote'};
  const valor = (l,k) => k==='nParcelas' ? l.nParcelas || String(l.parcela || '').split('/')[1] : l[k];
  const opcoes = k => [...new Set(resumo.lotes.map(l=>valor(l,k)).filter(Boolean).map(String))].sort();
  const lotes = (pendentes ? resumo.pendentes : resumo.lotes).filter(l=>
    Object.entries(filtros).every(([k,v])=> !v || String(valor(l,k))===v));
  return <div className="space-y-4">
    <TaxasMubisys dados={dados} periodo={periodo} empresa={empresa}/>
    <div className="fin-box">
      <h2>Da venda ao extrato</h2>
      <div className="fin-grid mt-3">
        {passos.map(([titulo,texto],i)=><div key={titulo} className="border-l-2 border-brand-200 pl-3">
          <b>{i+1}. {titulo}</b><p className="fin-muted mt-1">{texto}</p>
        </div>)}
      </div>
    </div>
    <div className="fin-box space-y-4">
      <div className="fin-row justify-between">
        <div><h2>Conferência por lote</h2><p className="fin-muted">Data do lote · {lotes.length} de {resumo.lotes.length} lotes no recorte</p></div>
        <div className="fin-row">
          <button className={'fin-btn '+(pendentes?'primary':'')} aria-pressed={pendentes} onClick={()=>setPendentes(!pendentes)}>Só pendentes</button>
          <button className="fin-btn" onClick={()=>{setFiltros({});setPendentes(false);}}>Limpar filtros</button>
        </div>
      </div>
      {!resumo.lotes.length ? <div className="fin-note">Nenhum lote disponível no recorte. A conferência depende do demonstrativo da adquirente, do NSU e do crédito vinculado no OFX.</div> : <>
        <div className="grid gap-2 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {Object.entries(campos).map(([k,titulo])=><label key={k} className="min-w-0">
            <span className="fin-muted block mb-1">{titulo}</span>
            <select className="w-full" value={filtros[k]||''} onChange={e=>setFiltros({...filtros,[k]:e.target.value})}>
              <option value="">Todos</option>{opcoes(k).map(v=><option value={v} key={v}>{k==='data'?dataLonga(v):v}</option>)}
            </select>
          </label>)}
        </div>
        {!lotes.length ? <p>Nenhum lote atende a esses filtros.</p> : <div className="fin-scroll min-w-0 overflow-x-auto"><table className="min-w-[860px]">
          <thead><tr><th>Lote e data</th><th>Adquirente</th><th className="fin-money">Bruto</th><th className="fin-money">MDR</th><th className="fin-money">Antecipação</th><th className="fin-money">Líquido</th><th className="fin-money">OFX</th><th>Situação</th></tr></thead>
          <tbody>{lotes.map((l,i)=>{
            const id = l.id || 'sem-id-'+i;
            const visivel = aberto===id;
            const Seta = visivel ? ChevronDown : ChevronRight;
            return <React.Fragment key={l.empresa+'-'+id}><tr>
              <td><button className="flex gap-1 items-center font-semibold text-brand-700 dark:text-brand-200" aria-expanded={visivel} onClick={()=>setAberto(visivel?null:id)}><Seta size={16}/>{l.lote || 'Ver lote'}</button><small>{dataLonga(l.data)}</small></td>
              <td><b>{l.adquirente || 'A conferir'}</b><p className="fin-muted">{l.bandeira} · {l.modalidade}</p></td>
              {['bruto','mdr','antecipacao','liquido','credito'].map(k=><td className="fin-money" key={k}>{brl(l[k])}</td>)}
              <td><span className={'fin-tag '+(l.conferido?'ok':l.diferenca?'bad':'warn')}>{l.conferido?'Conferido':l.diferenca?desvio(l.diferenca):'A conferir'}</span></td>
            </tr>{visivel && <tr><td colSpan={8}><Detalhe l={l} abrirArquivo={dados.acesso.documentos && abrirArquivo}/></td></tr>}</React.Fragment>;
          })}</tbody>
        </table></div>}
        <p className="fin-muted">Abra o lote para ver NSU, ajustes, taxas contratadas e créditos em outras datas. Cada diferença compara o OFX identificado ao líquido esperado.</p>
      </>}
    </div>
    <Simular/>
  </div>;
}
