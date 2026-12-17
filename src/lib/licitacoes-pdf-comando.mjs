import { encodePDF, escapePDF, measure } from './pdf-texto-a4.mjs';

const navy = '0.078 0.184 0.278', verde = '0.015 0.470 0.399', azul = '0.13 0.30 0.68';
const cinza = '0.28 0.36 0.43', palido = '0.80 0.87 0.92', gelo = '0.95 0.97 0.98';
const branco = '1 1 1', ambar = '0.62 0.29 0.015';
const valor = n=>n==null?'—':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}).replace(/\s/g,' ');
const horario = d=>d?d.slice(0,10).split('-').reverse().join('/')+d.slice(10):'A confirmar';
function caber(texto,largura,tamanho,negrito) {
  const s = String(texto??'').slice(0,300);
  if (measure(s,tamanho,negrito)<=largura) return s;
  let inicio=0, fim=s.length;
  while (inicio+1<fim) {
    const meio = (inicio+fim)>>1;
    if (measure(s.slice(0,meio)+'...',tamanho,negrito)<=largura) inicio=meio;
    else fim=meio;
  }
  return s.slice(0,inicio).trimEnd()+'...';
}

// Folha A4. Cada ficha fica inteira em uma página, mesmo quando muda o recorte.
export function pdfComando(r, limite) {
  const paginas = [];
  let commands, y;
  const caixa=(x,top,w,h,cor)=>commands.push(cor+' rg '+x+' '+(842-top-h)+' '+w+' '+h+' re f');
  function escrever(x,top,conteudo,w,tam=10,cor=navy,forte=false,direita=false) {
    const label = caber(conteudo,w,tam,forte);
    const pos = direita ? x+w-measure(label,tam,forte) : x;
    commands.push('BT '+cor+' rg /'+(forte?'FB':'FN')+' '+tam+' Tf 1 0 0 1 '+pos.toFixed(1)+' '+(842-top)+' Tm ('+escapePDF(label)+') Tj ET');
  }
  function cabecalho() {
    commands=[];
    paginas.push({commands,links:[]});
    caixa(0,0,595,86,navy);
    caixa(0,86,595,4,verde);
    escrever(34,28,'IMPRESILK    /    CENTRAL DE LICITAÇÕES',280,9,palido,true);
    escrever(34,60,r.reuniao?'Pauta de reunião':'Resumo executivo',320,22,branco,true);
    escrever(345,30,r.reuniao?'MODO REUNIÃO':'USO INTERNO',216,9,branco,true,true);
    escrever(345,57,horario(r.agora)+'  |  Brasília',216,10,palido,false,true);
    y=113;
  }
  function metrica(i,rotulo,texto,legenda) {
    const x=34+i*178;
    caixa(x,y,171,63,gelo);
    escrever(x+10,y+15,rotulo,151,8.5,cinza,true);
    const tam=measure(texto,14,true)<151?14:11;
    escrever(x+10,y+35,texto,151,tam,navy,true);
    escrever(x+10,y+51,legenda,151,8.5,cinza);
  }
  function tabela() {
    const n = Math.min(limite,r.fichas.length);
    escrever(34,y,'Carteira filtrada',182,13,navy,true);
    escrever(215,y,n+' de '+r.fichas.length+(n===1?' ficha':' fichas')+(n<r.fichas.length?'   |   Lista completa no Excel':''),346,9,cinza,false,true);
    y+=11;
    caixa(34,y,527,23,navy);
    escrever(45,y+15,'ÓRGÃO  /  PROCESSO  /  OBJETO',323,8.5,branco,true);
    escrever(376,y+15,'PRIORIDADE  /  PRAZO',174,8.5,branco,true,true);
    y+=23;
  }

  cabecalho();
  if (!r.reuniao) {
    escrever(34,y,r.titulo,527,12,navy,true);
    escrever(34,y+17,'Filtros   /   '+r.filtros,527,9.5,cinza);
    y+=30;
    const [ref, ganho, contrato] = r.montantes;
    for (const [i,[rotulo,m]] of [ref,ganho,contrato].entries()) {
      metrica(i,rotulo.toLocaleUpperCase('pt-BR'),valor(m.total),m.cobertura+' com valor conhecido');
    }
    y+=82;
    const tx = r.taxa===null?'Sem desfechos comprovados':(100*r.taxa).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% de vitórias';
    escrever(34,y,tx+(r.taxa===null?'':'   /   '+r.baseTaxa),527,10,verde,true);
    const alerta = r.duplicadas ? r.duplicadas+(r.duplicadas===1?' duplicada':' duplicadas')+' fora dos totais. ' : '';
    escrever(34,y+16,alerta+'Referência e vitória não garantem pedido ou recebimento.',527,9,cinza);
    y+=44;
  } else {
    metrica(0,'URGENTES',r.urgentes,'Fichas únicas');
    metrica(1,'HOJE',r.hoje,'Fichas únicas');
    metrica(2,'COM PENDÊNCIAS',r.pendentes,'Fichas únicas');
    y+=89;
  }
  tabela();
  const h=70;
  for (const [i,f] of r.fichas.slice(0,limite).entries()) {
    if (y+h>782) { cabecalho(); tabela(); }
    const cor = f.prioridade==='Urgente'||f.duplicada?ambar:f.prioridade==='Hoje'?azul:verde;
    if (i%2===0) caixa(34,y,527,h,gelo);
    caixa(34,y+7,2,h-14,cor);
    const id=[f.processo||'Processo a confirmar',f.lote&&'Lote '+f.lote,f.item&&'Item '+f.item].filter(Boolean).join('   /   ');
    escrever(45,y+16,f.orgao||'Órgão a confirmar',326,10.5,navy,true);
    escrever(45,y+30,id,326,9.5,cinza);
    escrever(45,y+44,f.produto||'Produto a identificar',326,9.5,navy);
    const espelho=f.duplicada?'Duplicada':f.resultado||(f.evidencia==='A comprovar'?'A comprovar':'');
    escrever(45,y+58,[f.etapa,espelho,f.responsavel].filter(Boolean).join('   /   '),326,9,espelho?cor:cinza,true);
    escrever(377,y+16,f.prioridade||'A definir',173,10,cor,true,true);
    escrever(377,y+30,f.tipo||'Prazo',173,9,cinza,false,true);
    escrever(377,y+44,horario(f.prazo),173,10,navy,true,true);
    const pend=(f.pendencias??'—')+' pend.'+(r.reuniao?'':'   /   '+(f.bloqueios??'—')+' bloq.');
    escrever(377,y+58,pend,173,9,cinza,false,true);
    caixa(34,y+h-1,527,0.6,palido);
    y+=h;
  }
  paginas.forEach((p,i)=>{
    commands=p.commands;
    caixa(34,790,527,1,palido);
    escrever(34,806,'Prazos de Brasília. Confira o edital, as retificações e a sala oficial antes de agir.',456,9,cinza);
    escrever(34,820,r.reuniao?'Pauta restrita às informações da reunião.':'Totais do recorte completo. O traço indica dado ausente. Veja os detalhes no Excel.',456,8.5,cinza);
    escrever(495,813,(i+1)+' / '+paginas.length,66,10,navy,true,true);
  });
  return encodePDF(paginas,'Licitações da Impresilk',r.reuniao?'Pauta de reunião':'Resumo executivo');
}
