import {encodePDF,escapePDF,wrap,measure} from './pdf-texto-a4.mjs';

const tinta='0.09 0.15 0.25', suave='0.28 0.34 0.44', marca='0 0.145 0.38';
const ciano='0 0.682 0.937', magenta='0.925 0 0.549', amarelo='1 0.804 0.008', indigo='0.22 0.25 0.91';
const coresDasEtapas=[ciano,indigo,magenta,amarelo];
const esquerda=44,direita=551,limite=776;
const passoQuadro = 12;

function prepararQuadro(secao) {
  const etapas=secao.formato==='etapas';
  const largura = direita-esquerda, primeira = etapas ? 114 : 92;
  const restante = (largura-primeira)/(secao.colunas.length-1);
  const colunas = secao.colunas.map((_,i)=>({
    x:i ? esquerda+primeira+(i-1)*restante : esquerda,
    largura:i ? restante : primeira,
  }));
  function quebrar(celulas,tamanho,cabecalho=false) {
    const textos=colunas.map((col,i)=>wrap(celulas[i]||'',col.largura-12,tamanho,cabecalho||i===0));
    return {textos,linhas:Math.max(1,...textos.map(c=>c.length))};
  }
  const cab=quebrar(secao.colunas,9,true);
  const linhas=secao.linhas.map(linha=>quebrar(linha.celulas,10));
  const alturaCab=etapas ? 0 : cab.linhas*passoQuadro+6;
  const alturaNota=secao.nota ? wrap(secao.nota,largura-6,9).length*14 : 0;
  const altura=linhas.reduce((s,l)=>s+l.linhas*passoQuadro+4,alturaCab+alturaNota);
  // Mantenha quadros curtos inteiros e reserve ao menos a primeira linha nos longos.
  const primeiraLinha=Math.min(72,(linhas[0]?.linhas||1)*passoQuadro);
  const espacoInicial=(altura<=215 ? altura : alturaCab+primeiraLinha)+3;
  return {colunas,cab,linhas,alturaCab,alturaNota,espacoInicial,etapas};
}

export function gerarPdfDiario(documentos,expandido=false,logo) {
  if (!documentos.length) throw new Error('Selecione uma rotina para salvar em PDF.');
  const paginas=[];
  const modo=expandido?'Expandido':'Resumido';
  let pagina,y;
  function texto(valor,x,top,tamanho,negrito=false,cor=tinta) {
    pagina.commands.push(`BT /${negrito?'FB':'FN'} ${tamanho} Tf ${cor} rg 1 0 0 1 ${x} ${842-top} Tm (${escapePDF(valor)}) Tj ET`);
  }
  function retangulo(x,top,w,h,cor) {
    pagina.commands.push(`${cor} rg ${x} ${842-top-h} ${w} ${h} re f`);
  }
  for (const doc of documentos) {
    const temQuadro = doc.secoes.some(s => s.colunas);
    function iniciar(continuacao) {
      pagina={commands:[],links:[]};paginas.push(pagina);
      const faixa=direita-esquerda-65;
      retangulo(esquerda,15,faixa,3,marca);
      retangulo(esquerda+faixa,15,30,3,ciano);
      retangulo(esquerda+faixa+30,15,22,3,magenta);
      retangulo(esquerda+faixa+52,15,13,3,amarelo);
      texto('DIÁRIO DE BORDO  /  '+modo.toUpperCase(),esquerda,39,9,true,suave);
      if (logo) {
        const largura=87,altura=largura*logo.height/logo.width;
        pagina.commands.push(`q ${largura} 0 0 ${altura} ${direita-largura} ${842-24-altura} cm /Logo Do Q`);
      } else texto('IMPRESILK',direita-measure('IMPRESILK',10,true),39,10,true,marca);
      y=63;
      for(const linha of wrap(doc.titulo,direita-esquerda-108,24,true)){texto(linha,esquerda,y,24,true,marca);y+=29;}
      for(const linha of wrap(doc.subtitulo,direita-esquerda,11)){texto(linha,esquerda,y-3,11,false,suave);y+=15;}
      retangulo(esquerda,y,direita-esquerda,0.8,'0.81 0.85 0.92');y+=temQuadro?18:32;
      if(continuacao){texto('Continuação',esquerda,y,9,false,suave);y+=21;}
    }
    function espaco(altura){if(y+altura>limite)iniciar(true);}
    function paragrafo(valor,x,tamanho,cor=tinta,negrito=false) {
      const passo=tamanho+5;
      for(const linha of wrap(valor,direita-x,tamanho,negrito)){
        espaco(passo);texto(linha,x,y,tamanho,negrito,cor);y+=passo;
      }
    }
    function quadro(tabela) {
      const largura = direita - esquerda;
      function cabecalho() {
        if (tabela.etapas) return;
        retangulo(esquerda,y-10,largura,tabela.alturaCab,'0.91 0.94 0.99');
        tabela.cab.textos.forEach((linhas,i)=>linhas.forEach((linha,j)=>texto(linha,tabela.colunas[i].x+6,y+2+j*passoQuadro,9,true,marca)));
        y+=tabela.alturaCab;
      }
      function continuar() { iniciar(true); cabecalho(); }
      cabecalho();
      for (const [indice,linha] of tabela.linhas.entries()) {
        const rodapeLinha = indice===tabela.linhas.length-1 ? tabela.alturaNota : 0;
        if (indice>0 && y+linha.linhas*passoQuadro+4+rodapeLinha>limite) continuar();
        for (let i=0;i<linha.linhas;i++) {
          if (y+passoQuadro>limite) continuar();
          if (tabela.etapas || indice%2===1) retangulo(esquerda,y-9,largura,passoQuadro,'0.963 0.973 0.992');
          if (tabela.etapas) retangulo(esquerda,y-9,2,passoQuadro,coresDasEtapas[indice%coresDasEtapas.length]);
          linha.textos.forEach((col,j)=>{if(col[i])texto(col[i],tabela.colunas[j].x+6,y+1,10,j===0,j===0?marca:tinta);});
          y+=passoQuadro;
        }
        retangulo(esquerda,y-5,largura,0.5,'0.82 0.87 0.87');
        y+=4;
      }
    }
    iniciar(false);
    for(const secao of doc.secoes){
      const tabela=secao.colunas ? prepararQuadro(secao) : null;
      const qtdTitulo=wrap(secao.titulo,direita-esquerda-13,14,true).length;
      const reserva = tabela?.espacoInicial ?? 22;
      espaco(reserva+qtdTitulo*19);retangulo(esquerda,y-11,3,14,marca);
      paragrafo(secao.titulo,esquerda+12,14,marca,true);y+=3;
      if(tabela)quadro(tabela);
      else if(!secao.linhas.length)paragrafo('Sem atividade programada.',esquerda+12,11,suave);
      else for(const linha of secao.linhas){
        espaco(17);
        const usarColuna=Object.hasOwn(linha,'hora');
        if(linha.hora)texto(linha.hora,esquerda+12,y,9,true,suave);
        else if(!usarColuna && secao.linhas.length>1)retangulo(esquerda+12,y-5,3,3,marca);
        paragrafo(linha.texto,esquerda+(usarColuna?103:secao.linhas.length>1?24:12),temQuadro?10.5:11.5);y+=temQuadro?2:5;
      }
      if(secao.nota)paragrafo(secao.nota,esquerda+6,9,suave);
      if(secao.ocultas)paragrafo(`Mais ${secao.ocultas} ${secao.ocultas===1?'atividade na rotina expandida.':'atividades na rotina expandida.'}`,esquerda+12,9,suave);
      y+=temQuadro?6:17;
    }
  }
  paginas.forEach((p,i)=>{pagina=p;
    retangulo(esquerda,800,direita-esquerda,0.8,'0.80 0.85 0.86');
    texto('Diário de Bordo',esquerda,817,9,false,suave);
    const n=`${i+1} / ${paginas.length}`;texto(n,direita-measure(n,9),817,9,false,suave);
  });
  return new Blob([encodePDF(paginas,'Diário de Bordo - '+documentos[0].titulo,'Rotina de trabalho - '+modo,logo)],{type:'application/pdf'});
}

export function nomePdfDiario(titulo,expandido,periodo='') {
  return ['Diario',titulo,expandido?'expandido':'resumido',periodo].filter(Boolean).join('-')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w-]+/g,'-').slice(0,145)+'.pdf';
}
