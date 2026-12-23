import {dia,somarDias} from '../../supabase/functions/_shared/agenda-pcp.ts';
import {MOVIVEIS,nomeVendedor} from './pcp-comercial.js';

export function duracaoPcp(ms){
  if(!Number.isFinite(ms)||ms<0)return '—';
  const minutos=Math.floor(ms/60000);
  if(!minutos)return '< 1 min';
  const horas=Math.floor(minutos/60);
  if(!horas)return minutos+' min';
  return horas+' h'+(minutos%60?' '+String(minutos%60).padStart(2,'0')+' min':'');
}
export function tempoPassagem(p,agora){
  const duracao=(p.fim?Date.parse(p.fim):agora)-Date.parse(p.inicio);
  return (p.parcial?'Pelo menos ':p.estimada?'≈ ':'')+duracaoPcp(duracao);
}
export function temposOrdem(ordem,agora){
  return MOVIVEIS.map(etapa=>{
    const visitas=ordem.passagens.filter(p=>p.etapa===etapa);
    const ativa=ordem.etapa===etapa;
    const semInicio=ativa&&!visitas.some(p=>!p.fim);
    const parcial=semInicio||visitas.some(p=>p.parcial);
    const estimada=visitas.some(p=>p.estimada);
    const ms=visitas.reduce((total,p)=>total+((p.fim?Date.parse(p.fim):agora)-Date.parse(p.inicio)),0);
    const tempo=visitas.length?(parcial?'Pelo menos ':estimada?'≈ ':'')+duracaoPcp(ms):'Sem horário';
    return {etapa,visitas,ativa,semInicio,tempo};
  }).filter(r=>r.ativa||r.visitas.length);
}

// A média é por passagem encerrada. A fila atual permanece independente
// do período de conclusão e nunca entra no denominador da média.
export function resumoTempos({ordens,consultadoEm},dias=30){
  const ate=dia(consultadoEm),desde=somarDias(ate,1-dias);
  const grupos=new Map(MOVIVEIS.map(etapa=>[etapa,{
    etapa,abertas:[],concluidas:[],estimadas:0,parciais:0,media:null,soma:0,
  }]));
  for(const ordem of ordens){
    const atual=grupos.get(ordem.etapa);
    if(atual)atual.abertas.push({ordem,passagem:ordem.passagens.find(p=>!p.fim&&p.etapa===ordem.etapa)});
    for(const p of ordem.passagens){
      const grupo=grupos.get(p.etapa);
      if(!grupo||!p.fim||dia(p.fim)<desde||dia(p.fim)>ate)continue;
      const duracao=Date.parse(p.fim)-Date.parse(p.inicio);
      if(!Number.isFinite(duracao)||duracao<=0)continue;
      if(p.parcial){grupo.parciais++;continue;}
      grupo.concluidas.push({ordem,passagem:p,duracao});
      if(p.estimada)grupo.estimadas++;
      grupo.soma+=duracao;
    }
  }
  const etapas=Array.from(grupos.values());
  for(const g of etapas){
    if(g.concluidas.length)g.media=g.soma/g.concluidas.length;
    g.abertas.sort((a,b)=>(Date.parse(a.passagem?.inicio)||Infinity)-(Date.parse(b.passagem?.inicio)||Infinity));
    g.concluidas.sort((a,b)=>b.duracao-a.duracao);
  }
  return {etapas,desde,ate};
}

const instante=s=>typeof s==='string'&&/T\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;

// Ciclo em horas corridas. A presença de registros entre a abertura e a
// baixa não exige somar as visitas, que podem ser incompletas ou repetidas.
export function tempoTotalPcp(ordem,agora){
  const encerrada=ordem.etapa==='finalizado';
  const fim=encerrada?instante(ordem.concluidaEm):agora;
  if(!Number.isFinite(fim)||fim>agora)return null;
  let primeiro=Infinity;
  for(const p of ordem.passagens){
    const t=instante(p.inicio);
    if(t>fim||instante(p.fim)>fim||encerrada&&!p.fim)return null;
    if(Number.isFinite(t))primeiro=Math.min(primeiro,t);
  }
  const abertura=instante(ordem.abertaEm);
  const parcial=!Number.isFinite(abertura)||abertura>primeiro;
  const inicio=parcial?primeiro:abertura;
  return inicio<=fim?{ms:fim-inicio,parcial}:null;
}

export function indicadoresPcp({ordens,consultadoEm},dias=30,vendedor=''){
  const agora=Date.parse(consultadoEm);
  const pedidos=ordens.filter(o=>!vendedor||nomeVendedor(o)===vendedor);
  const resumo=resumoTempos({ordens:pedidos,consultadoEm},dias);
  const {desde,ate,etapas}=resumo;
  const abertas=etapas.flatMap(g=>g.abertas);
  const permanencias=abertas.filter(l=>instante(l.passagem?.inicio)<=agora)
    .sort((a,b)=>instante(a.passagem.inicio)-instante(b.passagem.inicio));
  const aprovacao=abertas.filter(l=>l.ordem.aguardaAprovacao===true);
  const gargalo=etapas.filter(g=>g.media!=null).sort((a,b)=>b.media-a.media)[0]||null;
  const finalizadas=pedidos.filter(o=>o.etapa==='finalizado'&&dia(o.concluidaEm)>=desde&&
    dia(o.concluidaEm)<=ate&&Date.parse(o.concluidaEm)<=agora)
    .map(ordem=>({ordem,ciclo:tempoTotalPcp(ordem,agora)}))
    .sort((a,b)=>Date.parse(b.ordem.concluidaEm)-Date.parse(a.ordem.concluidaEm));
  const ciclos=finalizadas.filter(l=>l.ciclo&&!l.ciclo.parcial).sort((a,b)=>b.ciclo.ms-a.ciclo.ms);
  const mediaTotal=ciclos.length?ciclos.reduce((s,l)=>s+l.ciclo.ms,0)/ciclos.length:null;
  const carteira=[...abertas,...finalizadas];
  const volume=new Map();
  for(const linha of carteira){
    const nome=nomeVendedor(linha.ordem);
    if(!volume.has(nome))volume.set(nome,{nome,abertas:0,finalizadas:0,linhas:[]});
    const grupo=volume.get(nome);
    grupo.linhas.push(linha);
    if(linha.ordem.etapa==='finalizado')grupo.finalizadas++;
    else grupo.abertas++;
  }
  const vendedores=[...volume.values()].sort((a,b)=>b.linhas.length-a.linhas.length||a.nome.localeCompare(b.nome,'pt-BR'));
  return {...resumo,agora,dias,carteira,permanencias,aprovacao,finalizadas,ciclos,mediaTotal,gargalo,vendedores};
}

function agrupar(linhas,chave,nome=chave){
  const grupos=new Map();
  for(const l of linhas){
    const id=chave(l);
    if(!grupos.has(id))grupos.set(id,{id,nome:nome(l),total:0,linhas:[]});
    const g=grupos.get(id);
    g.total++;
    g.linhas.push(l);
  }
  return [...grupos.values()];
}
const porTotal=(a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,'pt-BR');
const porNome=(a,b)=>a.nome.localeCompare(b.nome,'pt-BR');

// O setor e a ficha descrevem a ocorrência. Filtrá-los no denominador
// excluiria todas as ordens sem falha e faria a taxa tender a 100%.
export function qualidadePcp(r,ocorrencias,{setor='',pessoa=''}={}){
  const base=new Map(r.carteira.map(l=>[l.ordem.id,l.ordem]));
  const semRegistro=[],validas=[];
  for(const o of ocorrencias){
    const ordem=base.get(o.id);
    if(!ordem)continue;
    const t=instante(o.em);
    if(o.em&&(dia(o.em)<r.desde||t>r.agora))continue;
    if(o.semRegistro||!Number.isFinite(t)){semRegistro.push({ordem,ocorrencia:o});continue;}
    // O mesmo pedido pode ter várias entradas. Vincular pelo identificador
    // e pelo horário exato evita creditar a uma ficha o tempo de outra.
    const visitas=ordem.passagens.filter(p=>p.etapa==='retrabalho'&&instante(p.inicio)===t&&!p.parcial);
    const passagem=visitas.length===1?visitas[0]:null;
    const fim=passagem?.fim?instante(passagem.fim):r.agora;
    const ms=passagem&&fim>=t&&fim<=r.agora?fim-t:null;
    validas.push({ordem,ocorrencia:o,passagem,ms});
  }
  validas.sort((a,b)=>instante(b.ocorrencia.em)-instante(a.ocorrencia.em));
  const doSetor=l=>l.ocorrencia.setor;
  const daPessoa=l=>l.ocorrencia.responsavel?.id??null;
  const nome=l=>l.ocorrencia.responsavel?l.ocorrencia.responsavel.nome+' · Ficha '+daPessoa(l):'Em apuração';
  const pessoas=agrupar(validas.filter(l=>daPessoa(l)!==null),daPessoa,nome).sort(porNome);
  const setores=agrupar(validas,doSetor).sort(porNome);
  const entradas=validas.filter(l=>(!setor||doSetor(l)===setor)&&(pessoa===''||daPessoa(l)===pessoa));
  const pendentes=entradas.filter(l=>daPessoa(l)===null);
  const ordens=agrupar(entradas,l=>l.ordem.id);
  const distintas=ordens.map(g=>g.linhas[0]);
  const reincidencias=ordens.flatMap(g=>g.linhas.slice(0,-1));
  const percentual=base.size?100*distintas.length/base.size:null;
  const horas=entradas.filter(l=>l.ms!=null);
  const tempo=horas.length?horas.reduce((s,l)=>s+l.ms,0):null;
  const estimado=horas.some(l=>l.passagem.estimada);
  return {entradas,distintas,reincidencias,pendentes,percentual,horas,tempo,estimado,semRegistro,pessoas,setores,
    porSetor:agrupar(entradas,doSetor).sort(porTotal),porFalha:agrupar(entradas,l=>l.ocorrencia.tipoFalha).sort(porTotal),
    porPessoa:agrupar(entradas,daPessoa,nome).sort(porNome)};
}
