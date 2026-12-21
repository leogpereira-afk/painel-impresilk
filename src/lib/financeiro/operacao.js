import { diasEntre, moedaCheia, dataLonga, pct } from '../format.js';
import {dataValida} from '../calc/documentos.js';
export {hojeBrasilia} from '../calc/documentos-licitacoes.js';
export const brl = n => Number.isFinite(n) ? moedaCheia(n) : 'Sem dados';
export const data = d => d && dataValida(d) ? dataLonga(d) : 'A conferir';
export const em = e => ({impresilk:'Impresilk',universo:'Universo'})[e] || 'Empresa a conferir';
export const cent = x => Math.round(x*100);
export const somar = (itens, campo, completo = false) => {
  const valores = itens.map(x=>typeof campo==='function'?campo(x):x[campo]);
  if(valores.some(x=>!Number.isFinite(x)) || (!valores.length&&!completo)) return null;
  return valores.reduce((s,v)=>s+cent(v),0)/100;
};
export const razao = (x,y) => Number.isFinite(x) && y>0 ? pct(x*100/y,1) : 'Sem base';
export const txt = s => String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export const contem = (busca, ...valores) => {
  const frase=txt(valores.join(' '));
  return txt(busca).split(' ').every(s=>frase.includes(s));
};
export const deslocar=(dia,n)=>new Date(Date.parse(dia+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function periodoDe(hoje,qual,custom) {
  if(qual==='Personalizado') return custom;
  if(qual==='Mês'){
    const inicio=hoje.slice(0,7)+'-01';
    return {inicio,fim:deslocar(deslocar(inicio,32).slice(0,7)+'-01',-1)};
  }
  return {inicio:hoje,fim:deslocar(hoje,qual==='7 dias'?6:0)};
}
export const entre = (d,p) => Boolean(d && d>=p.inicio && d<=p.fim);
export const noRecorte = (t,empresa,banco='todos')=>(empresa==='todas'||t.empresa===empresa)&&(banco==='todos'||t.banco===banco);
const chave=(...p)=>JSON.stringify(p);
export function unicos(itens, id) {
  const vistos=new Map();
  for(const x of itens||[]) {
    if(!x || !x.id || x.cancelado===true || x.substituido===true) continue;
    const k=id(x);
    if(!vistos.has(k)) vistos.set(k,x);
  }
  return [...vistos.values()];
}
export const faixas=['1 a 7 dias','8 a 15 dias','16 a 30 dias','31 a 60 dias','61 a 90 dias','Acima de 90 dias'];
export function carteira(dados,hoje,empresa='todas',banco='todos'){
  const ids = new Set(), suspeitos = new Map();
  const lista=unicos(dados.titulos,t=>chave(t.empresa,t.tipo,t.id,t.parcela)).filter(t=>noRecorte(t,empresa)).map(t=>{
    const baixas=unicos(t.baixas,b=>b.id).filter(b=>b.data&&b.data<=hoje).map(b=>({...b, banco:b.banco||t.banco,forma:b.forma||t.forma}));
    const liquidado=somar(baixas,'valor',t.baixasCompletas===true);
    const saldo=Number.isFinite(t.saldo)?t.saldo:null;
    const dias=dataValida(t.vencimento)?diasEntre(t.vencimento,hoje):null;
    const faixa=saldo>0&&dias>0?[7,15,30,60,90,Infinity].findIndex(l=>dias<=l):-1;
    const uid=chave(t.empresa,t.tipo,t.id,t.parcela);
    const status=saldo==null?'A conferir':saldo===0?(t.tipo==='pagar'?'Pago':'Recebido'):dias>0?'Vencido':dias===0?'Vence hoje':dias===null?'Sem data':'A vencer';
    if(t.pessoaId && t.empresa && t.vencimento && Number.isFinite(t.valor)){
      const k=chave(t.empresa,t.tipo,t.pessoaId,t.vencimento,cent(t.valor),t.parcela);
      if(suspeitos.has(k)){ ids.add(suspeitos.get(k));ids.add(uid); }
      suspeitos.set(k,uid);
    }
    const protesto=(dados.protestos||[]).find(p=>p.empresa===t.empresa && p.tituloId===t.id && p.tipo===t.tipo && (!p.parcela||p.parcela===t.parcela));
    const texto=[t.id,t.nome,t.os,t.documento,t.vendedor,t.historico,t.conta,t.centro,t.uc,t.pedido,t.nota,t.banco,t.forma,t.empresa,t.responsavel,t.parcela].join(' ');
    return {...t,uid,saldo,liquidado,baixas,dias,faixa,status,protesto,texto,parcial:saldo>0 && liquidado>0};
  });
  return lista.filter(t=>banco==='todos'||t.banco===banco||t.baixas.some(b=>b.banco===banco)).map(t=>{
    const duplicado=ids.has(t.uid);
    const validada=t.classificacaoValidada===true && !!t.empresa && !!t.contaId && !!t.centroId && !!t.documento && !!t.versaoPlano && !!t.conta && !!t.centro;
    const motivos=[];
    if(t.saldo>0 && t.dias>=0 && t.dias!=null) motivos.push(t.dias?'Atraso de '+t.dias+' d':'Vence hoje');
    if(t.protesto && t.protesto.situacao!=='Cancelado') motivos.push(t.protesto.situacao);
    if(duplicado) motivos.push('Possível duplicidade');
    if(!validada) motivos.push('Rever classificação');
    if(!t.empresa || t.saldo===null || t.dias===null) motivos.push('Dados incompletos');
    if(t.faltaDocumento) motivos.push('Falta documento');
    return {...t,validada,duplicado,motivos};
  });
}
export function movs(titulos,periodo,banco='todos'){
  const linhas=titulos.flatMap(t=>t.baixas.filter(b=>entre(b.data,periodo)&&(banco==='todos'||b.banco===banco)).map(b=>({...b,t,empresa:t.empresa})));
  return unicos(linhas,b=>chave(b.empresa,b.t.tipo,b.id,b.rateioId));
}
export function estimativa(titulos,inicio,completo={}){
  return Array.from({length:14},(_,i)=>{
    const dia=deslocar(inicio,i);
    const itens=titulos.filter(t=>t.vencimento===dia&&t.saldo>0);
    return {dia,itens, ...Object.fromEntries(['pagar','receber'].map(tipo=>[tipo,somar(itens.filter(t=>t.tipo===tipo),'saldo',completo[tipo])]))};
  });
}
export function pontualidade(ts,hoje) {
  let devido=0,recebido=0,integral=0,qtd=0;
  for(const t of ts){
    if(!t.vencimento||t.vencimento>hoje||!Number.isFinite(t.valor)||!Number.isFinite(t.abatimento)||t.baixasCompletas!==true)continue;
    if(t.abatimento>0&&!dataValida(t.dataAbatimento))continue;
    const valor=cent(t.valor)-(t.dataAbatimento<=t.vencimento?cent(t.abatimento):0);
    if(valor<=0)continue;
    const eventos=t.baixas.filter(b=>b.data<=t.vencimento);
    const soma=somar(eventos,b=>b.principal ?? (t.semAcrescimos===true?b.valor:null),true);
    if(soma==null)continue;
    const pontual=Math.min(valor,Math.max(0,cent(soma)));
    devido+=valor;recebido+=pontual;integral+=Number(pontual===valor);qtd++;
  }
  return {porValor:razao(recebido,devido),porParcela:razao(integral,qtd),qtd,integral};
}
// Mesma fronteira da DRE (inteligencia-modelo.abc): a venda que cruza a faixa
// fica na classe em que entrou. Ajustes negativos não aumentam a base.
export function curva(linhas,a=80,b=95){
  if(!(a>0&&a<b&&b<=100))return [];
  const total=somar(linhas.filter(x=>x.valor>0),'valor',true);
  let acc=0;
  return [...linhas].sort((x,y)=>(y.valor??-Infinity)-(x.valor??-Infinity)||x.id.localeCompare(y.id)).map(x=>{
    const classe=x.valor===null?'Sem base':x.valor<0?'Ajuste':x.valor===0?'Zero':acc<a*total?'A':acc<b*total?'B':'C';
    if(x.valor>0)acc+=cent(x.valor);
    return {...x,classe,part:x.valor>0?razao(x.valor,total):'Sem base',acumulado:x.valor>0?razao(acc/100,total):'Sem base'};
  });
}
export function parceiros(dados,titulos,tipo,{hoje,periodo,empresa,banco}){
  const clientes=tipo==='receber', mapa=new Map();
  function grupo(e,id,nome,origem){
    const k=chave(e,id&&e?id:origem);
    if(!mapa.has(k))mapa.set(k,{id:k,nome:nome||'Sem cadastro',empresa:e,ts:[],vendas:[],confirmado:!!(id&&e)});
    return mapa.get(k);
  }
  for(const t of titulos.filter(t=>t.tipo===tipo))grupo(t.empresa,t.pessoaId,t.nome,t.uid).ts.push(t);
  if(clientes)for(const v of unicos(dados.vendas,v=>chave(v.empresa,v.id))){
    if(entre(v.data,periodo)&&noRecorte(v,empresa,banco))grupo(v.empresa,v.clienteId,v.cliente,'venda-'+v.id).vendas.push(v);
  }
  return [...mapa.values()].map(g=>{
    const {ts,vendas}=g;
    const operacoes=clientes?vendas:ts.filter(t=>entre(t.emissao,periodo)&&t.compraConfirmada===true);
    const baixas=movs(ts,periodo,banco);
    const saldo=somar(ts,'saldo');
    const vencido=somar(ts.filter(t=>t.faixa>=0),'saldo',saldo!=null);
    return {...g,operacoes,baixas,saldo,vencido,pontual:pontualidade(ts,hoje),pago:somar(baixas,'valor'),valor:g.confirmado?somar(operacoes,'valor'):null,margem:somar(vendas,'margem')};
  });
}
export function folha(eventos,empresa,periodo,banco='todos'){
  const grupos=new Map();
  const donos=new Map();
  for(const e of eventos||[]){
    if(!e.baixaId||!e.pessoaId||e.vinculoConfirmado!==true)continue;
    const k=chave(e.empresa,e.baixaId,e.rateioId);
    donos.set(k,donos.has(k)&&donos.get(k)!==e.pessoaId?null:e.pessoaId);
  }
  for(const e of unicos(eventos,e=>chave(e.empresa,e.pessoaId,e.baixaId||e.id,e.rateioId))){
    if(e.baixaId&&!donos.get(chave(e.empresa,e.baixaId,e.rateioId)))continue;
    if(!e.pessoaId || !e.empresa || e.vinculoConfirmado!==true || !noRecorte(e,empresa,banco)) continue;
    const pendente=e.tipo==='pendente'||e.pendente===true||!e.data;
    const porMes=(e.encargo||e.custoCompetencia||!e.data)&&e.competencia;
    if(porMes ? e.competencia<periodo.inicio.slice(0,7)||e.competencia>periodo.fim.slice(0,7) : !entre(e.data,periodo))continue;
    const id=chave(e.empresa,e.pessoaId);
    if(!grupos.has(id))grupos.set(id,{id,empresa:e.empresa,nome:e.nome,setor:e.setor,pessoaId:e.pessoaId,pagos:[],pendentes:[],encargos:[],custos:[]});
    grupos.get(id)[e.encargo?'encargos':e.custoCompetencia?'custos':pendente?'pendentes':'pagos'].push(e);
  }
  return [...grupos.values()].map(g=>({...g,total:somar(g.pagos,'valor')}));
}
