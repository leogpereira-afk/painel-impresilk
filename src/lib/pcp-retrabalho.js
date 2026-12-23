import {dia,somarDias} from '../../supabase/functions/_shared/agenda-pcp.ts';
import {nomeVendedor} from './pcp-comercial.js';

function agrupar(lista,campo){
  const totais=new Map();
  for(const o of lista)totais.set(o[campo],1+(totais.get(o[campo])||0));
  return Array.from(totais,([nome,total])=>({nome,total}))
    .sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,'pt-BR'));
}

// Somente o vínculo explícito com a ficha identifica a pessoa. Um nome
// coincidente no vendedor, no autor ou na descrição não comprova o vínculo.
function porPessoa(ordenadas){
  const fichas=new Map();
  let apuracao=0;
  for(const {responsavel:p} of ordenadas){
    if(!p?.id){apuracao++;continue;}
    // A primeira passagem traz o retrato profissional mais recente do recorte.
    if(!fichas.has(p.id))fichas.set(p.id,{id:p.id,nome:p.nome,area:p.area,cargo:p.cargo,total:0});
    fichas.get(p.id).total++;
  }
  const pessoas=[...fichas.values()].sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,'pt-BR')||a.id.localeCompare(b.id));
  return {pessoas,apuracao};
}

export function resumirRetrabalhos({consultadoEm,ocorrencias},{dias=30,vendedor,situacao,setor,tipoFalha,responsavelId=''}={}){
  const ate=dia(consultadoEm);
  const desde=somarDias(ate,1-dias);
  const validas=[],semRegistro=[];
  for(const o of ocorrencias){
    if(vendedor&&nomeVendedor(o)!==vendedor)continue;
    if(situacao&&o.emRetrabalho!==(situacao==='aberto'))continue;
    const data=dia(o.em);
    if(data&&(data<desde||data>ate))continue;
    // A ausência de registro na origem não equivale a uma entrada de hoje.
    if(o.semRegistro||!data){
      if(responsavelId==='')semRegistro.push(o);
    }
    else validas.push(o);
  }
  const noSetor=o=>!setor||o.setor===setor;
  const daFalha=o=>!tipoFalha||o.tipoFalha===tipoFalha;
  const daPessoa=o=>responsavelId===''||(o.responsavel?.id||null)===responsavelId;
  const recorte=validas.filter(o=>noSetor(o)&&daFalha(o)).sort((a,b)=>Date.parse(b.em)-Date.parse(a.em));
  const entradas=recorte.filter(daPessoa);
  const abertas=entradas.filter(o=>o.emRetrabalho).length;
  const distintas=new Set(entradas.map(o=>o.id)).size;
  const selecionadas=validas.filter(daPessoa);
  // Cada gráfico mantém as alternativas do próprio eixo para permitir trocar a seleção.
  return {desde,ate,entradas,abertas,saidas:entradas.length-abertas,
    distintas,reentradas:entradas.length-distintas,semRegistro,...porPessoa(recorte),
    setores:agrupar(selecionadas.filter(daFalha),'setor'),falhas:agrupar(selecionadas.filter(noSetor),'tipoFalha')};
}
