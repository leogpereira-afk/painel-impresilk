import {dia,somarDias} from '../../supabase/functions/_shared/agenda-pcp.ts';
import {nomeVendedor} from './pcp-comercial.js';

function agrupar(lista,campo){
  const totais=new Map();
  for(const o of lista)totais.set(o[campo],1+(totais.get(o[campo])||0));
  return Array.from(totais,([nome,total])=>({nome,total}))
    .sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,'pt-BR'));
}

export function resumirRetrabalhos({consultadoEm,ocorrencias},{dias=30,vendedor,situacao,setor,tipoFalha}={}){
  const ate=dia(consultadoEm);
  const desde=somarDias(ate,1-dias);
  const validas=[],semRegistro=[];
  for(const o of ocorrencias){
    if(vendedor&&nomeVendedor(o)!==vendedor)continue;
    if(situacao&&o.emRetrabalho!==(situacao==='aberto'))continue;
    const data=dia(o.em);
    if(data&&(data<desde||data>ate))continue;
    // A ausência de registro na origem não equivale a uma entrada de hoje.
    if(o.semRegistro||!data)semRegistro.push(o);
    else validas.push(o);
  }
  const noSetor=o=>!setor||o.setor===setor;
  const daFalha=o=>!tipoFalha||o.tipoFalha===tipoFalha;
  const entradas=validas.filter(o=>noSetor(o)&&daFalha(o)).sort((a,b)=>Date.parse(b.em)-Date.parse(a.em));
  const abertas=entradas.filter(o=>o.emRetrabalho).length;
  // Cada gráfico mantém as alternativas do próprio eixo para permitir trocar a seleção.
  return {desde,ate,entradas,abertas,saidas:entradas.length-abertas,
    distintas:new Set(entradas.map(o=>o.id)).size,semRegistro,
    setores:agrupar(validas.filter(daFalha),'setor'),falhas:agrupar(validas.filter(noSetor),'tipoFalha')};
}
