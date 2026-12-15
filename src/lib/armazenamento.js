import {horasDesde, ultimaCopia} from './backup-situacao.mjs';

export const SISTEMAS_MEDIDOS = ['painel','pcp','rh','dre','compras','brief','pops','vof'];
export const PADRAO = {atencao:80,critico:90};
export const INDISPONIVEL = 'Indisponível';
const valido=n=>Number.isFinite(n) && n>=0;
export const numero=n=>valido(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:2}):INDISPONIVEL;
export function bytes(n){
  if(!valido(n))return INDISPONIVEL;
  const i=n<1000?0:n<1e6?1:n<1e9?2:n<1e12?3:4;
  return numero(n/(1000**i))+' '+['B','kB','MB','GB','TB'][i];
}
export function percentual(uso,capacidade){
  return valido(uso)&&valido(capacidade)&&capacidade>0 ? 100*uso/capacidade : null;
}
export function nivel(p,limites=PADRAO){
  if(!valido(p))return 'neutro';
  return p>=limites.critico?'erro':p>=limites.atencao?'atencao':'ok';
}
export const limitesValidos=p=>Number.isInteger(p?.atencao)&&Number.isInteger(p?.critico)&&p.atencao>0&&p.atencao<p.critico&&p.critico<=100;

export function tendencia(medicao,dias,campo,sistema){
  if(![7,30].includes(dias)||!medicao?.dia||!['banco','arquivos'].includes(campo))return null;
  const t=Date.parse(medicao.dia+'T12:00:00Z');
  if(!Number.isFinite(t))return null;
  const dia=new Date(t-dias*86400000).toISOString().slice(0,10);
  const ref=medicao.historico?.find(h=>h.dia===dia);
  const anterior=sistema?ref?.por_sistema?.[sistema]:ref?.[campo+'_bytes'];
  const atual=sistema?porSistema(medicao.objetos).find(a=>a.id===sistema)?.total:medicao[campo+'Bytes'];
  if(!valido(anterior)||!valido(atual))return null;
  const diferenca=atual-anterior;
  return {diferenca,anterior,atual,dia,percentual:anterior>0?100*diferenca/anterior:null};
}

export function porSistema(lista=[]){
  const dados=new Map();
  for(const f of lista){
    const id=SISTEMAS_MEDIDOS.includes(f.sistema)?f.sistema:'outros';
    if(!dados.has(id))dados.set(id,{id,total:0,quantidade:0,indices:0,parcial:false,maior:null,itens:[]});
    const alvo=dados.get(id);
    alvo.quantidade+=f.quantidade||0;
    alvo.indices+=f.indices||0;
    alvo.parcial||=!!f.sem_medida || !valido(f.bytes);
    alvo.total=alvo.parcial?null:alvo.total+f.bytes;
    if(valido(f.maior))alvo.maior=Math.max(alvo.maior||0,f.maior);
    alvo.itens.push(f);
  }
  return [...dados.values()].sort((a,b)=>(b.total??-1)-(a.total??-1));
}
export function situacaoCopia(b,agora=Date.now()){
  const valida=ultimaCopia(b);
  if(!b)return {texto:'Sem registro',tom:'atencao',valida:null};
  if(b.fora>0)return {texto:'Cobertura parcial',tom:'erro',valida};
  if(b.emAndamento)return {texto:'Em andamento',tom:'atencao',valida};
  if(b.ok===false)return {texto:'Falha no backup',tom:'erro',valida};
  if(!valida||!Number.isFinite(Date.parse(valida))||b.ok!==true)return {texto:'Sem confirmação',tom:'atencao',valida};
  if(horasDesde(valida,agora)>36)return {texto:'Há mais de 36 h',tom:'atencao',valida};
  return {texto:'Em dia',tom:'ok',valida};
}

function instante(v,agora){
  if(typeof v==='string' && /^(\d{13})(-|$)/.test(v))v=Number(v.slice(0,13));
  const t=typeof v==='number'?v:typeof v==='string'?Date.parse(v):NaN;
  return Number.isFinite(t) && t>946684800000 && t<=agora+30000 ? t:null;
}
// Somente contagens das filas conhecidas. Nunca devolve o item, usuário ou texto.
export function contarFila(bruto,agora=Date.now()){
  const semLeitura={quantidade:null,maisAntiga:null,conflitos:null};
  if(typeof bruto!=='string'||bruto.length>1000000)return semLeitura;
  try{
    return contarItens(JSON.parse(bruto),agora);
  }catch{return semLeitura;}
}
function contarItens(fila,agora=Date.now()){
    const semLeitura={quantidade:null,maisAntiga:null,conflitos:null};
    if(!Array.isArray(fila))return semLeitura;
    let maisAntiga=null,conflitos=0;
    for(const i of fila){
      if(!i || typeof i!=='object'||Array.isArray(i))return semLeitura;
      const data=instante(i.enfileiradoEm??i.fila??i.em??i.registro?.atualizadoEm??i.os?.atualizadoEm??i.atualizadoEm,agora);
      if(data!=null&&(maisAntiga==null||data<maisAntiga))maisAntiga=data;
      if(i.conflito || i._conflito)conflitos++;
    }
    return {quantidade:fila.length,maisAntiga,conflitos};
}

// Não cria bases ou lojas. Só observa o número de pranchas ou a fila reserva.
async function consultarBase(idb,nomes,nome,loja,ler,ausente=null){
  if(!nomes)return null;
  if(!nomes.some(d=>d.name===nome))return ausente;
  return new Promise(resolve=>{
    let encerrado=false;
    const fim=v=>{encerrado=true;clearTimeout(timer);resolve(v)};
    const timer=setTimeout(()=>fim(null),850);
    const req=idb.open(nome);
    req.onupgradeneeded=()=>req.transaction?.abort();
    req.onerror=req.onblocked=()=>fim(null);
    req.onsuccess=()=>{
      const db=req.result;
      try{
        if(encerrado||!db.objectStoreNames.contains(loja))return fim(null);
        const c=ler(db.transaction(loja,'readonly').objectStore(loja));
        c.onsuccess=()=>fim(c.result===undefined?ausente:c.result);
        c.onerror=()=>fim(null);
      }catch{fim(null)}finally{db.close()}
    };
  });
}
async function limitado(fn){
  let timer;
  try{
    return await Promise.race([Promise.resolve().then(fn),new Promise(r=>{timer=setTimeout(()=>r(null),1200)})]);
  }catch{return null}finally{clearTimeout(timer)}
}
export async function medirAparelho(usuario,ambiente=globalThis){
  const [estimativa,basesLocais]=await Promise.all([
    limitado(()=>ambiente.navigator.storage.estimate()),
    limitado(async()=>{
      const idb=ambiente.indexedDB;
      if(!idb?.databases)return null;
      const nomes=await idb.databases();
      return Promise.all([
        consultarBase(idb,nomes,'impresilk-layout-drafts','drafts',s=>s.count()),
        consultarBase(idb,nomes,'impresilk_inst','os',s=>s.get('fila'),false)
      ]);
    })
  ]);
  const [pranchas,reserva]=basesLocais||[null,null];
  const uso=valido(estimativa?.usage)?estimativa.usage:null;
  const cota=estimativa?.quota>0&&valido(estimativa.quota)?estimativa.quota:null;
  const detalhes=estimativa?.usageDetails;
  const ler=chave=>{try{return ambiente.localStorage.getItem(chave)}catch{return null}};
  const filas={pcp:contarFila(ler('impresilk_inst_fila')),compras:contarFila(ler('compras_fila_v1')),
    brief:contarFila(ler('app_sync_fila'))};
  // Quando o localStorage não comporta a edição, a reserva é mais nova.
  // A fila antiga nunca deve ser somada à reserva (regra de store.js do PCP).
  if(reserva!==false && basesLocais){
    filas.pcp=Array.isArray(reserva)?{...contarItens(reserva),reserva:true}:contarFila(null);
  }else if(!basesLocais){
    filas.pcp.parcial=true;
    if(filas.pcp.quantidade===0)filas.pcp.quantidade=null;
  }
  if(usuario)filas.dre=contarFila(ler('dre_v2_queue:'+encodeURIComponent(usuario)));
  const sync={pcp:instante(ler('impresilk_inst_lastsync'),Date.now()),brief:instante(ler('app_sync_lastsync'),Date.now())};
  return {
    uso,cota,livre:uso!=null&&cota!=null?Math.max(0,cota-uso):null,
    cache:detalhes?.caches??null,bases:detalhes?.indexedDB??null,
    pranchas, filas, sync, coletadoEm:new Date().toISOString()
  };
}
export function desempenhoLocal(p=globalThis.performance){
  const entradas=tipo=>{try{return p.getEntriesByType(tipo)??[]}catch{return []}};
  const tempo=v=>valido(v)&&v>0?Math.round(v):null;
  const visitas=entradas('navigation');
  const status=entradas('resource').filter(a=>Number.isInteger(a.responseStatus)&&a.responseStatus>0);
  return {
    abertura:tempo(visitas[0]?.domContentLoadedEventEnd),
    conteudo:tempo(entradas('paint').find(a=>a.name==='first-contentful-paint')?.startTime),
    memoria:tempo(p?.memory?.usedJSHeapSize),
    erros:status.length?status.filter(a=>a.responseStatus>=400).length:null,
  };
}
export function reunirSituacao(medicao,local,sync,agora=Date.now()){
  const itens=SISTEMAS_MEDIDOS.map(id=>{
    const copia=situacaoCopia(medicao.backups?.[id],agora);
    const fila=id==='painel'?{
      quantidade:['pendente','salvando','erro'].includes(sync?.status)?1:sync?.status==='salvo'?0:null,
      conflitos:sync?.conflito?1:0,maisAntiga:sync?.pendenteDesde??null
    }:local?.filas?.[id];
    const conflito=fila?.conflitos>0;
    const erro=id==='painel'&&sync?.status==='erro';
    const falha=conflito||erro||copia.tom==='erro';
    const pendente=fila?.quantidade>0;
    const prioridade=falha?0:pendente?1:copia.tom==='atencao'?2:3;
    return {id,copia,fila,falha,erro,conflito,prioridade,pendente};
  }).sort((a,b)=>a.prioridade-b.prioridade);
  const contadas=itens.filter(i=>i.fila?.quantidade!=null);
  const espera=contadas.reduce((n,i)=>n+i.fila.quantidade,0);
  const datas=contadas.map(i=>i.fila.maisAntiga).filter(v=>v!=null);
  return {itens, falhas:itens.filter(i=>i.falha),avisos:itens.filter(i=>i.copia.tom==='atencao'),
    contadas:contadas.length,espera:contadas.length?espera:null,maisAntiga:datas.length?Math.min(...datas):null};
}
