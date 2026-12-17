import { measure, wrap } from '../../lib/pdf-texto-a4.mjs';

const marinho='#173456', cinza='#516681', branco='#ffffff', linha='#d5e0ec', gelo='#f2f6fc';
const estilos={
  principal:{nome:'Chefia principal',cor:'#527196',traco:[]},
  funcional:{nome:'Chefia funcional',cor:'#7443b4',traco:[6,4]},
  lateral:{nome:'Colaboração',cor:'#008574',traco:[1,4]},
};
function texto(p,x,y,valor,tam,cor,forte,limite) {
  if(valor==null || !String(valor).trim() || limite<=0)return;
  p.formas.push({tipo:'texto',x,y,texto:String(valor),tam,forte,cor,limite});
}
function ret(p,x,y,w,h,cor,r=0){
  p.formas.push({tipo:'retangulo',x,y,w,h,r,cor});
}
function fio(p,pontos,tipo,escala=1){
  const e=estilos[tipo];
  p.formas.push({tipo:'linha',pontos,cor:e.cor,espessura:Math.max(.6,1.85*escala),traco:e.traco.map(t=>Math.max(.7,t*escala))});
}
function faixa(s){
  return [
    s.quantidade!=null && s.quantidade+(s.quantidade===1?' pessoa':' pessoas'),
    s.lotacao!=null && s.lotacao+(s.lotacao===1?' prevista':' previstas'),
    s.vagas>0 && s.vagas+(s.vagas===1?' vaga':' vagas'),
    s.cobertura>0 && s.cobertura+' sem substituto',
  ].filter(Boolean).join('  ·  ');
}
function desenharCartao(p,c,x,y,escala){
  const {setor:s,raiz,cor,indicadores}=c;
  const k=escala*c.escala;
  const w=c.w/c.escala,h=c.h/c.escala;
  const tinta=raiz?branco:marinho;
  const secundaria=raiz?'#d6e3f5':cinza;
  const fundo=raiz?'#192f51':branco;
  const nome=wrap(s.nome,w-24,16,true);
  const grupos=s.grupos.join('  ·  ');
  const rodape=faixa(s);
  const mostrar=s.equipe.filter(a=>a.nome||a.cargo||a.funcao||a.foto||a.indicadores?.length);
  const colunas=Math.min(mostrar.length,Math.max(1,Math.floor((w-12)/202)))||1;
  const largura=(w-20)/colunas;
  const qtdMetricas=Math.max(0,...mostrar.map(a=>a.indicadores?.length||0));
  const hLinha=qtdMetricas?38+qtdMetricas*12:mostrar.some(a=>a.cargo||a.foto||a.funcao)?38:22;
  const hEquipe=Math.ceil(mostrar.length/colunas)*hLinha;
  const hp = indicadores.length ? (w<290 && indicadores.length>2?indicadores.length*16+8:44) : 0;
  const hTitulo=nome.length*18;
  const hGrupos=grupos?wrap(grupos,w-24,11).length*14:0;
  const conteudo=hTitulo+hp+hEquipe+hGrupos+(rodape?22:0);
  // O cartão no mapa tem a altura do maior vizinho da fileira.
  // Aproveitar esse espaço para ampliar a tipografia de cartões mais curtos.
  const v=k*Math.min(w>=335?1.23:1.1,h/(conteudo+17));
  let topo=y+(h*k-v*conteudo)/2;
  const t=(a,b,valor,tamanho,cort,negrito=false,lim=w-24)=>texto(p,x+a*k,topo+b*v,valor,tamanho*v,cort,negrito,lim*k);
  ret(p,x,y,w*k,h*k,raiz?marinho:linha,12*k);
  ret(p,x+k,y+k,(w-2)*k,(h-2)*k,fundo,11*k);
  ret(p,x+12*k,y+1*k,Math.min(55,w*.3)*k,3*k,raiz?'#ffce73':cor,1*k);
  for(const l of nome){
    t(12,14,l,16,tinta,true);
    topo+=18*v;
  }
  if(hp){
    ret(p,x+8*k,topo+4*v,(w-16)*k,(hp-7)*v,raiz?'#2d4768':gelo,6*v);
    const simples=w<290 && indicadores.length>2;
    const col=(w-24)/(simples?1:indicadores.length);
    indicadores.forEach((a,i)=>{
      const dx=13+(simples?0:i*col),dy=simples?i*16+17:17;
      t(dx,dy,a.nome,10,secundaria,false,simples?col*.45:col-6);
      t(simples?col*.5:dx,simples?dy:31,a.valor,11,tinta,true,simples?col*.5:col-6);
    });
    topo+=hp*v;
  }
  for(const l of wrap(grupos,w-24,11)){
    t(12,11,l,11,secundaria,true);
    topo+=14*v;
  }
  mostrar.forEach((a,i)=>{
    const lado=Math.min(27*v,largura*k*.22);
    const ix=12+(i%colunas)*largura;
    const iy=hLinha*Math.floor(i/colunas);
    if(a.foto)p.formas.push({tipo:'foto',x:x+ix*k,y:topo+(iy+4)*v,w:lado,h:lado,r:lado/2,foto:a.foto});
    const deslocamento=a.foto?(lado/v+5)*v/k:0;
    const max=largura-deslocamento-5;
    const detalhe=[a.funcao,a.cargo].filter(Boolean).join(' · ');
    t(ix+deslocamento,iy+14,a.nome||detalhe,12,tinta,true,max);
    if(a.nome)t(ix+deslocamento,iy+27,detalhe,10.5,secundaria,false,max);
    (a.indicadores||[]).forEach((item,j)=>{
      t(ix+deslocamento,iy+39+j*11,item.nome+'  '+item.valor,9.4,secundaria,false,max);
    });
  });
  topo+=hEquipe*v;
  if(rodape){
    ret(p,x+12*k,topo+3*v,(w-24)*k,.8*v,raiz?'#416080':linha);
    t(12,17,rodape,11,secundaria,true);
  }
}

function limites(caixas,tracos){
  const xx=caixas.flatMap(c=>[c.x,c.x+c.w]);
  const yy=caixas.flatMap(c=>[c.y,c.y+c.h]);
  let x=Math.min(...xx), y=Math.min(...yy), x2=Math.max(...xx), y2=Math.max(...yy);
  for(const l of tracos)for(const [a,b] of l.pontos){
    x=Math.min(x,a); y=Math.min(y,b); x2=Math.max(x2,a); y2=Math.max(y2,b);
  }
  return {x,y,w:x2-x,h:y2-y};
}

// Só dividir nos corredores entre cartões. O mapa geral acompanha os detalhes
// para que ligações cujo outro extremo mudou de página nunca desapareçam.
function faixas(itens, eixo, tamanho, max) {
  const faixas=[];
  let grupo=[],inicio,fim;
  for(const c of [...itens].sort((a,b)=>a[eixo]-b[eixo])){
    const topo=c[eixo],base=topo+c[tamanho];
    if(grupo.length && topo>=fim && base-inicio>max){
      faixas.push(grupo);
      grupo=[];
    }
    if(!grupo.length){inicio=topo;fim=base;}
    fim=Math.max(fim,base);
    grupo.push(c);
  }
  return [...faixas,grupo];
}
function cabecalho(p,titulo,descricao){
  ret(p,0,0,p.w,p.h,branco);
  ret(p,0,0,p.w,6,marinho);
  texto(p,25,29,'IMPRESILK   /   PAINEL DE GESTÃO',8.5,'#4266b2',true,p.w-48);
  texto(p,24,51,titulo,19,marinho,true,p.w*.55);
  const larg=measure(descricao,9);
  texto(p,Math.max(p.w-larg-24,p.w*.62),49,descricao,9,cinza,false,p.w*.38-24);
  ret(p,24,62,p.w-48,1,linha);
}
function desenharMapa(p,caixas,tracos,campos,detalhe,dataRH){
  const ids=new Set(caixas.map(c=>c.id));
  const fios=tracos.filter(l=>ids.has(l.origem)&&ids.has(l.destino));
  const area=limites(caixas,fios);
  const k=Math.min((p.w-55)/area.w,(p.h-121)/area.h,2/caixas[0].escala);
  const x=(a)=>(p.w-k*area.w)/2+(a-area.x)*k;
  const y=(b)=>74+(p.h-121-k*area.h)/2+(b-area.y)*k;
  const titulo=detalhe?'Organograma · detalhe '+detalhe:'Organograma Vivo';
  const contagem=caixas.length+(caixas.length===1?' setor':' setores')+'  ·  '+fios.length+(fios.length===1?' ligação':' ligações');
  cabecalho(p,titulo,[campos.datas&&dataRH?'RH de '+dataRH:'',campos.quantidades?contagem:''].filter(Boolean).join('  ·  '));
  const fator=Math.min(1.35,Math.max(.45,k*caixas[0].escala));
  for(const l of fios) {
    const pt=l.pontos.map(([a,b])=>[x(a),y(b)]);
    fio(p,pt,l.tipo,fator);
    if(l.tipo==='lateral')continue;
    const [a,b]=pt.at(-1),[antesX,antesY]=pt.at(-2);
    const ang=Math.atan2(b-antesY,a-antesX);
    const ramo=(d)=>[a-Math.cos(ang+d)*6*fator,b-Math.sin(ang+d)*6*fator];
    p.formas.push({tipo:'linha',pontos:[ramo(-.55),[a,b],ramo(.55)],cor:estilos[l.tipo].cor,espessura:1.7*fator,traco:[]});
  }
  for(const c of caixas)desenharCartao(p,c,x(c.x),y(c.y),k);
  if(campos.legenda){
    let dx=24;
    for(const tipo of Object.keys(estilos).filter(t=>tracos.some(l=>l.tipo===t))){
      fio(p,[[dx,p.h-23],[dx+20,p.h-23]],tipo,.8);
      texto(p,dx+26,p.h-20,estilos[tipo].nome,8,cinza,false,84);
      dx+=111;
    }
  }
}

function anexo(caixas,w,h,data) {
  const paginas=[];
  let y,p;
  function nova(){
    p={w,h,formas:[]};
    cabecalho(p,'Lotação e equipes',data?'RH de '+data:'');
    paginas.push(p);
    y=82;
  }
  nova();
  for(const {setor:s} of caixas) {
    const valores=s.equipe.map(a=>[a.nome,a.funcao,a.cargo,a.equipe].filter(Boolean).join(' · ')).filter(Boolean);
    const linhas=[faixa(s),s.grupos.join(' · '),...valores].filter(Boolean).flatMap(l=>wrap(l,w-74,10));
    const titulos=wrap(s.nome,w-70,12,true);
    const tamanho=titulos.length*14+15;
    function titulo(){
      ret(p,24,y-13,w-48,tamanho-5,gelo,4);
      for(const l of titulos){texto(p,33,y+2,l,12,marinho,true,w-70);y+=14;}
      y+=12;
    }
    if(y+tamanho+Math.min(3,linhas.length)*14>h-35)nova();
    titulo();
    for(const l of linhas){
      if(y>h-35){nova();titulo();}
      texto(p,34,y,l,10,cinza,false,w-74);
      y+=14;
    }
    y+=12;
  }
  return paginas;
}

export function prepararPaginas(modelo,{campos,orientacao,papel,dividir,relatorio,dataRH}) {
  const {caixas,tracos}=modelo;
  const area=limites(caixas,tracos);
  const paisagem=orientacao==='paisagem'||(orientacao==='auto'&&area.w>area.h);
  const lados=papel==='A4'?[595,842]:[842,1191];
  const [w,h]=paisagem?lados.reverse():lados;
  const paginas=[{w,h,formas:[]}];
  desenharMapa(paginas[0],caixas,tracos,campos,0,dataRH);
  if(dividir){
    const z=caixas[0].escala;
    const grupos=faixas(caixas,'y','h',(h-121)*z/.74)
      .flatMap(g=>faixas(g,'x','w',(w-55)*z/.74));
    if(grupos.length>1)grupos.forEach((grupo,i)=>{
      const p={w,h,formas:[]};
      desenharMapa(p,grupo,tracos,campos,i+1,dataRH);
      paginas.push(p);
    });
  }
  if(relatorio)paginas.push(...anexo(caixas,w,h,campos.datas?dataRH:''));
  paginas.forEach((p,i)=>{
    const legenda=(i>0?'Mapa geral na pág. 1   ·   ':'')+(i+1)+' / '+paginas.length;
    texto(p,w-26-measure(legenda,8),h-20,legenda,8,cinza,false,135);
  });
  return paginas;
}
