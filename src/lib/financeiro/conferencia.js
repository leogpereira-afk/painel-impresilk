// A venda, a baixa e o crédito no banco têm chaves e datas próprias.
import { cent, contem, entre, movs, somar } from './operacao.js';
import { resumoCartoes, liquidoEsperado } from './cartoes.js';
import { diasEntre } from '../format.js';
import { dataValida } from '../calc/documentos.js';
import { ENDERECO_DIRETO } from '../sistemas.js';

const chave = (...partes) => JSON.stringify(partes);
const idParcela = (empresa,id,os,parcela) => chave(empresa,String(id),String(os),String(parcela));

function lotesDaConsulta({dados,empresa,banco}) {
  if (dados?.acesso?.conferencia !== true) return [];
  // Não usar o filtro de data de lote para achar taxas de uma baixa anterior ou posterior.
  return resumoCartoes(dados.cartoes,{empresa,banco}).lotes;
}

function cruzar(baixas, lotes) {
  const indice = new Map();
  for (const lote of lotes) {
    if (!lote.identificado) continue;
    for (const item of lote.itens) {
      const id=idParcela(lote.empresa,item.titulo,item.os,item.parcela);
      if (!indice.has(id)) indice.set(id,[]);
      indice.get(id).push({lote,item});
    }
  }
  return baixas.map(b=>{
    const t=b.t;
    const id=idParcela(t.empresa,t.id,t.os,t.parcela);
    const opcoes=(t.tipo==='receber' && t.os && t.parcela ? indice.get(id)||[] : [])
      .filter(({lote,item})=>lote.banco===b.banco && (item.baixaId ? String(item.baixaId)===String(b.id) : t.baixas.length===1));
    const par=opcoes.length===1 ? opcoes[0] : null;
    const exato=par && Number.isFinite(b.valor) && Number.isFinite(par.item.bruto) && cent(par.item.bruto)===cent(b.valor);
    const lote=exato?par.lote:null, item=exato?par.item:null;
    const custo=item ? somar([item.mdr,item.antecipacao],v=>v) : Number.isFinite(b.custo)? b.custo : null;
    const liquido=item ? liquidoEsperado(item) : Number.isFinite(b.liquido) ? b.liquido : null;
    const prazo=dataValida(t.emissao) && dataValida(b.data) && t.emissao<=b.data ? diasEntre(t.emissao,b.data) : null;
    return {...b,lote,item,custo,liquido,prazo};
  });
}

export function resumirMeios({titulos,periodo,banco,tipo,busca,dados,empresa}) {
  const ts=titulos.filter(t=>t.tipo===tipo);
  const linhas=cruzar(movs(ts,periodo,banco),lotesDaConsulta({dados,empresa,banco}));
  const mapa=new Map();
  function grupo(b){
    const forma=b.forma||'Meio a confirmar';
    const id=chave(forma,b.empresa,b.banco);
    if(!mapa.has(id))mapa.set(id,{id,forma,banco:b.banco,empresa:b.empresa,linhas:[],pendentes:[]});
    return mapa.get(id);
  }
  for(const b of linhas) grupo(b).linhas.push(b);
  for(const t of ts) {
    if(entre(t.vencimento,periodo)&&t.saldo>0&&(!banco||banco==='todos'||t.banco===banco))grupo(t).pendentes.push(t);
  }
  const grupos=[];
  for(const g of mapa.values()) {
    const bs=g.linhas;
    const lotes=[...new Set(bs.map(b=>b.lote).filter(Boolean))];
    // Um lote com diversas formas entra no total de cartões. Não repetir seu crédito por meio.
    const unidos=lotes.filter(l=>{
      const vinculadas=bs.filter(b=>b.lote===l);
      return vinculadas.length===l.itens.length && new Set(vinculadas.map(b=>b.item)).size===l.itens.length;
    });
    if(!contem(busca,g.forma,g.banco,g.empresa,...lotes.flatMap(l=>[l.adquirente,l.lote]),
      ...bs.map(b=>b.t.texto),...g.pendentes.map(t=>t.texto)))continue;
    const prazo=bs.filter(b=>b.prazo!==null);
    const valor=somar(bs,'valor');
    const itens=bs.filter(b=>b.item);
    const lotesCompletos=unidos.length>0 && unidos.length===lotes.length && itens.length===bs.length;
    grupos.push({...g,valor,prazo: prazo.length?prazo.reduce((s,b)=>s+b.prazo,0)/prazo.length:null,
      comPrazo:prazo.length, custo:somar(bs,'custo'),liquido:somar(bs,'liquido'), lotes,
      mdr:somar(itens,b=>b.item.mdr),antecipacao:somar(itens,b=>b.item.antecipacao),
      brutoVinculado:somar(itens,'valor'),vinculadas:itens.length,
      credito:lotesCompletos?somar(unidos,'credito'):null,
      divergencia:lotesCompletos?somar(unidos,l=>l.diferenca==null?null:Math.abs(l.diferenca)):null,
      saldo:somar(g.pendentes,'saldo',dados?.completo?.[tipo]===true),
    });
  }
  return {total:somar(linhas,'valor'),grupos:grupos.sort((a,b)=>(b.valor||0)-(a.valor||0))};
}

export function linkDre(mes,base) {
  if (!dataValida(mes+'-01') || !['caixa','competencia'].includes(base)) return null;
  const sigla=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][Number(mes.slice(5))-1];
  // O aplicativo de destino decide o acesso. Não transmitir sessão, título nem nome.
  return ENDERECO_DIRETO.dre+'#tela=dre&mes='+sigla+'%2F'+mes.slice(0,4)+'&comparar=&base='+base;
}

export function ponteFechamento({titulos,periodo,banco,empresa,dados}) {
  const lotes=lotesDaConsulta({dados,empresa,banco});
  const baixas=cruzar(movs(titulos,periodo,banco),lotes);
  const inicio=periodo.inicio.slice(0,7), fim=periodo.fim.slice(0,7);
  const vencem=titulos.filter(t=>entre(t.vencimento,periodo));
  const competencia=titulos.filter(t=>dataValida(t.competencia+'-01') && t.competencia>=inicio && t.competencia<=fim);
  const incompletos=[...new Set([...vencem,...baixas.map(b=>b.t)])].filter(t=>!dataValida(t.competencia+'-01'));
  const lados=['receber','pagar'].map(tipo=>{
    const ts=vencem.filter(t=>t.tipo===tipo);
    const bs=baixas.filter(b=>b.t.tipo===tipo);
    const linhas=[
      ['Títulos por vencimento',ts,'valor'],
      ['Saldo em aberto nesses títulos',ts,'saldo'],
      ['Caixa por data de baixa',bs,'valor'],
      ['Das baixas, parciais com saldo',bs.filter(b=>b.t.parcial),'valor'],
      ['Das baixas, com conciliação marcada no ERP',bs.filter(b=>b.conciliado===true),'valor'],
      ['Das baixas, com conta gerencial da DRE',bs.filter(b=>b.t.contaDre),'valor'],
      ['Títulos dos meses de competência',competencia.filter(t=>t.tipo===tipo),'valor'],
      ['Sem competência identificada',incompletos.filter(t=>t.tipo===tipo),'valor'],
    ];
    return {tipo,linhas:linhas.map(([nome,lista,campo])=>({
      nome,total:somar(lista,campo),composicao:[...new Set(lista.map(x=>x.t||x))],
    }))};
  });
  const movimentos=lotes.filter(l=>l.identificado).flatMap(l=>l.eventos
    .filter(e=>entre(e.dataCredito||e.data,periodo)).map(e=>({...e,lote:l})));
  const ligados=baixas.filter(b=>b.lote);
  return {lados, inicio, fim, movimentos, incompletos, vinculados:ligados, baixas,
    bruto:somar(ligados,'valor'),mdr:somar(ligados,b=>b.item.mdr),antecipacao:somar(ligados,b=>b.item.antecipacao),
    liquido:somar(ligados,'liquido'), credito:somar(movimentos,'credito')};
}
