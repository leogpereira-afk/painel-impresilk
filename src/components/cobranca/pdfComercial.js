import {encodePDF,escapePDF,measure,wrap} from '../../lib/pdf-texto-a4.mjs';
import {data,momento,real,referencia,percentual} from './visaoCobrancas.js';

const azul='0.075 0.18 0.33', tinta='0.085 0.14 0.22', suave='0.27 0.36 0.47';
const grupo='0.865 0.91 0.97', fundo='0.938 0.958 0.982', linha='0.825 0.87 0.925';
const acento='0.09 0.43 0.76', alerta='0.58 0.25 0.04', branco='1 1 1';
const X=30,W=535,FIM=793;
const cabVenc=[['Título',48],['O.S. / NF',101],['Vendedor',111],['Empresa',73],['Vencimento',71],['Dias',37],['Saldo',94]];
const cabOs=[['O.S.',55],['Data O.S.',66],['Dias',38],['Vendedor',174],['Empresa',77],['Saldo sem título',125]];
const agenda=[['Vencimento',73],['Título',55],['Cliente',138],['O.S. / NF',112],['Empresa',64],['Valor',93]];

// Páginas A4 vetoriais. O cliente e o cabeçalho da tabela se repetem quando
// um grupo atravessa a quebra. Nenhum lançamento depende da rolagem da tela.
export function pdfComercial(v,logo){
  const paginas=[];
  let folha,y;
  const cmd=c=>folha.commands.push(c);
  function ret(x,top,w,h,c){
    cmd(c+' rg '+[x,842-top-h,w,h].map(n=>n.toFixed(2)).join(' ')+' re f');
  }
  function texto(x,top,s,t=9,forte=false,c=tinta,direita=false){
    const px=direita?x-measure(s,t,forte):x;
    cmd('BT /'+(forte?'FB':'FN')+' '+t+' Tf '+c+' rg '+px.toFixed(2)+' '+(842-top).toFixed(2)+' Td ('+escapePDF(s)+') Tj ET');
  }
  function pagina(nome,continua=false){
    folha={commands:[],links:[]};paginas.push(folha);
    if(logo){
      const h=Math.min(22,logo.height*62/logo.width);
      cmd('q '+(h*logo.width/logo.height).toFixed(2)+' 0 0 '+h.toFixed(2)+' 30 '+(842-35-h/2).toFixed(2)+' cm /Logo Do Q');
    }else texto(X,38,'IMPRESILK',10,true,azul);
    texto(X+77,37,'Cobranças e não faturados',12,true,azul);
    texto(X+W,37,(v.simulacao?'DEMONSTRAÇÃO   ·   ':'')+data(v.hoje),9,true,v.simulacao?alerta:suave,true);
    ret(X,51,W,.8,linha);
    y=66;
    for(const l of wrap(v.vendedor,W,9,true)){texto(X,y,l,9,true,suave);y+=11;}
    y+=5;
    ret(X,y,3,17,acento);
    texto(X+9,y+13,nome+(continua?'  ·  continuação':''),13,true,azul);
    y+=25;
  }
  function nota(s,c=suave,t=8.5){
    for(const l of wrap(s,W,t)){texto(X,y+9,l,t,false,c);y+=t+2;}
    y+=4;
  }
  function cab(cols){
    ret(X,y,W,17,fundo);
    let x=X;
    for(const [i,[nome,w]] of cols.entries()){
      const dir=i===cols.length-1;
      texto(x+(dir?w-5:5),y+11.6,nome.toUpperCase(),7.6,true,azul,dir);x+=w;
    }
    y+=17;
  }
  function preparar(cols,valores,aviso){
    const linhas=valores.map((s,i)=>wrap(s,cols[i][1]-7,8.6,i===cols.length-1));
    const avisos=aviso?wrap(aviso,W-14,8):[];
    const altura=5+Math.max(1,...linhas.map(x=>x.length))*10+avisos.length*10;
    return {altura,imprimir(){
      let x=X;
      linhas.forEach((a,i)=>{
        const dir=i===linhas.length-1,w=cols[i][1];
        a.forEach((s,j)=>texto(x+(dir?w-5:5),y+10.8+j*10,s,8.6,dir,tinta,dir));
        x+=w;
      });
      avisos.forEach((s,i)=>texto(X+6,y+altura-4-10*(avisos.length-1-i),s,8,false,alerta));
      y+=altura;ret(X,y-.3,W,.5,linha);
    }};
  }
  function faixa(g,continua){
    const titulo=g.titulo+'  ·  '+g.detalhe+(continua?'  ·  continuação':'');
    const ls=wrap(titulo,W-121,8.6,true);
    const altura=6+ls.length*10;
    return {altura,imprimir(){
      ret(X,y,W,altura,grupo);
      ls.forEach((l,i)=>texto(X+5,y+11.2+i*10,l,8.6,true,azul));
      texto(X+W-5,y+11.2,real(g.centavos),9,true,azul,true);
      y+=altura;
    }};
  }
  function valores(s){
    texto(X,y+11,s.resumo,9.5,true,azul);
    texto(X+W,y+11,real(s.centavos),12,true,azul,true);
    y+=19;nota(s.subtitulo);
    if(s.empresas)nota(s.empresas);
  }
  function atrasos(se){
    const col=[['Faixa de atraso',167],['Títulos',57],['Participação',94],['Saldo vencido',217]];
    cab(col);
    for(const f of v.faixas){
      const s=se.centavos?f.centavos/se.centavos:0;
      ret(X+322,y+6,100,4,fundo);ret(X+322,y+6,100*s,4,acento);
      preparar(col,[f.nome,f.quantidade,percentual(f.centavos,se.centavos),real(f.centavos)]).imprimir();
    }
    y+=9;
  }
  function lista(s,os){
    const cols=os?cabOs:cabVenc;
    const nome=os?'2. Pedidos não faturados':v.recorte?s.nome:'1. Títulos vencidos por cliente';
    pagina(nome);valores(s);
    if(os)nota(v.notasOS.join(' '));
    else {for(const a of v.avisos)nota(a,alerta);if(!v.recorte)atrasos(s);}
    if(!s.quantidade){nota('Sem registros neste recorte.');return;}
    cab(cols);
    for(const g of s.grupos){
      for(const [i,l] of g.linhas.entries()){
        const row=preparar(cols,os?[l.numero,data(l.data),l.dias,l.vendedor,l.empresa,real(l.centavos)]:
          [l.id,referencia(l),l.vendedor,l.empresa,data(l.data),l.dias,real(l.centavos)],
          [l.interna?'O.S. interna':null,l.alerta].filter(Boolean).join(' · '));
        if(y+row.altura+(i?0:faixa(g,false).altura)>FIM){
          pagina(nome,true);cab(cols);faixa(g,i>0).imprimir();
        }else if(!i)faixa(g,false).imprimir();
        row.imprimir();
      }
    }
  }
  function simples(nome,cols,rows){
    cab(cols);
    for(const [campos,aviso] of rows){
      const row=preparar(cols,campos,aviso);
      if(y+row.altura>FIM){pagina(nome,true);cab(cols);}
      row.imprimir();
    }
  }
  if(v.recorte){
    // Um PDF da faixa ou do cliente não deve listar os demais devedores.
    lista(v.recorte,false);
    if(y>FIM-34)pagina(v.recorte.nome,true);
    nota('Uso interno. Somente títulos vencidos da seleção atual. Confira os avisos e as baixas no Mubisys antes de cobrar.');
    return finalizar();
  }
  lista(v.secoes[0],false);
  lista(v.secoes[1],true);
  const tituloAgenda='3. Vencendo hoje e próximos 7 dias';
  pagina(tituloAgenda);
  for(const s of v.porDia){
    if(y>FIM-82)pagina(tituloAgenda,true);
    faixa({titulo:s.nome,detalhe:s.resumo,centavos:s.centavos}).imprimir();
    if(!s.quantidade)nota('Nenhum vencimento neste período.');
    else simples(s.nome,agenda,s.linhas.map(l=>[[data(l.data),l.id,l.cliente,referencia(l),l.empresa,real(l.centavos)],l.alerta]));
    y+=12;
  }
  if(v.destaques?.length){
    if(y>FIM-145)pagina('Acompanhamento de clientes');
    nota('Acompanhamento de clientes',azul,11);
    for(const t of v.destaques)nota(t);
  }
  if(v.comparativo.length){
    const nome='4. Comparativo e movimentações';
    pagina(nome);nota(momento(v.anteriorEm)+' até '+momento(v.em)+' BRT. Uma saída da lista, por si só, não comprova pagamento.');
    simples(nome,[['Grupo',173],['Anterior',112],['Atual',112],['Variação',138]],
      v.comparativo.map(c=>[[c.nome,real(c.antes),real(c.depois),real(c.depois-c.antes)]]));
    y+=14;
    if(v.movimentos.length)simples(nome,[['Grupo',96],['Registro',73],['Cliente',130],['Movimentação',151],['Valor',85]],
      v.movimentos.map(m=>[[m.grupo,m.ref,m.cliente,m.motivo,real(m.centavos)]]));
    else nota('Sem alterações neste período.');
  }
  pagina('Resumo de cobranças');
  for(const [i,s] of v.secoes.entries()){
    const x=X+(i%2)*270,top=y+Math.floor(i/2)*63;
    ret(x,top,265,58,i===0?azul:fundo);
    texto(x+9,top+14,s.nome.toUpperCase(),8.5,true,i===0?branco:suave);
    texto(x+9,top+33,real(s.centavos),15,true,i===0?branco:azul);
    texto(x+9,top+48,s.resumo,8.5,false,i===0?branco:suave);
  }
  y+=126;
  nota('Vencidos e não faturados   ·   '+real(v.soma),azul,11);
  y+=4;atrasos(v.secoes[0]);
  for(const s of v.secoes.slice(0,2)){
    if(y>FIM-67)pagina('Resumo de cobranças',true);
    nota(s.nome+'  ·  10 maiores saldos',azul,10);
    for(const g of s.maiores){
      const r=preparar([['Cliente',398],['Saldo',137]],[g.titulo,real(g.centavos)]);
      if(y+r.altura>FIM)pagina('Resumo de cobranças',true);
      r.imprimir();
    }
    y+=5;
  }
  if(y>FIM-35)pagina('Resumo de cobranças',true);
  nota('Fonte · Painel Impresilk e ERP Mubisys. Os saldos foram calculados na data de referência, com os pagamentos disponíveis no horário indicado. Confira as linhas sinalizadas antes de cobrar.');
  if(!v.comparativo.length)nota('Comparativo disponível a partir da próxima sincronização com o relatório aberto.');
  return finalizar();

  function finalizar(){
    paginas.forEach((p,i)=>{
      folha=p;ret(X,803,W,.6,linha);
      texto(X,818,'Impresilk Soluções Visuais   ·   '+(v.simulacao?'Dados fictícios':'Mubisys')+'   ·   '+momento(v.em)+' BRT',8,false,suave);
      texto(X+W,818,'Página '+(i+1)+' de '+paginas.length,8,false,suave,true);
    });
    return encodePDF(paginas,'Cobranças e não faturados','Impresilk Soluções Visuais',logo);
  }
}
