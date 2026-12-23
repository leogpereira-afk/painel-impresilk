import {dia,somarDias} from '../../supabase/functions/_shared/agenda-pcp.ts';
import {MOVIVEIS} from './pcp-comercial.js';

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
