import {numeroWhatsApp} from './calc/whatsAppComercial.js';

export const ETAPAS_PCP = {
  aguardando:'Comercial', designer:'Designer', producao:'Produção',
  instalacao:'Em instalação', pronto:'Pronto aguardando cliente', retrabalho:'Retrabalho',
  finalizado:'Finalizado', conferir:'Conferir vínculo',
};
export const ABAS_PCP = Object.keys(ETAPAS_PCP).filter(k=>k!=='conferir');
export const MOVIVEIS = ABAS_PCP.filter(k=>k!=='finalizado');
export const corEtapa=etapa=>({aguardando:1,designer:7,producao:2,instalacao:4,pronto:3,retrabalho:5,finalizado:6})[etapa];
export const nomeVendedor = o=>o.vendedor?.trim()||'Sem vendedor';
export const permiteAnotar = (fonte,o)=>fonte?.podeAnotar===true&&o.podeAnotar!==false&&o.etapa!=='conferir';
export const permiteMover = (fonte,o)=>fonte?.podeMover===true&&o.podeMover!==false&&o.versao!=null&&MOVIVEIS.includes(o.etapa);

export function contatoPcp(telefone){
  const numero=numeroWhatsApp(telefone);
  const texto=/^55\d{10,11}$/.test(numero)
    ? numero.replace(/^55(\d{2})(\d{4,5})(\d{4})$/,'($1) $2-$3')
    : String(telefone??'').trim()||'Sem telefone';
  return {texto,url:numero?'https://wa.me/'+numero:''};
}

const normalizar=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const comparar=new Intl.Collator('pt-BR',{numeric:true});
const instante=s=>Date.parse(s)||0;

// O servidor delimita a carteira e as 72 horas das concluídas. A busca e os
// contadores consideram todas as linhas permitidas, antes de paginar a tela.
export function recortePcp(ordens,{aba='abertas',busca='',vendedor='',pagina=1,somenteBaixa=false},tamanho){
  const totais={abertas:0,...Object.fromEntries(ABAS_PCP.map(k=>[k,0]))};
  const carteira={...totais};
  const termos=normalizar(busca).replace(/^(?:o\.?\s*s\.?\s*#?\s*|#\s*)(?=\d)/,'');
  const digitos=/^[\d\s()+.-]+$/.test(termos)?termos.replace(/\D/g,'').replace(/^55(?=\d{10,11}$)/,''):'';
  const finais=aba==='finalizado';
  const exibidas=[];
  let baixas=0;
  let conferir=0;
  function contar(destino,etapa){
    if(etapa!=='finalizado')destino.abertas++;
    if(etapa!=='abertas'&&Object.hasOwn(destino,etapa))destino[etapa]++;
  }
  for(const o of ordens){
    if(o.etapa==='cancelado'||o.etapa==='cancelada')continue;
    if(vendedor&&nomeVendedor(o)!==vendedor)continue;
    contar(carteira,o.etapa);
    if(o.etapa==='conferir')conferir++;
    if(termos&&!normalizar(o.numero).includes(termos)&&!normalizar(o.cliente).includes(termos)
      &&!(digitos&&String(o.telefone??'').replace(/\D/g,'').includes(digitos)))continue;
    const encerrada=o.etapa==='finalizado';
    contar(totais,o.etapa);
    if((aba==='abertas'&&!encerrada)||o.etapa===aba){
      if(o.baixaLocal)baixas++;
      if(finais||!somenteBaixa||o.baixaLocal)exibidas.push(o);
    }
  }
  exibidas.sort((a,b)=>(finais&&instante(b.concluidaEm)-instante(a.concluidaEm))||
    comparar.compare(b.numero,a.numero)||comparar.compare(b.id,a.id));
  const total=exibidas.length;
  const paginas=Math.max(1,Math.ceil(total/tamanho));
  const atual=Math.max(1,Math.min(paginas,pagina));
  const inicio=(atual-1)*tamanho;
  return {carteira,totais,baixas,conferir,total,paginas,atual,inicio,linhas:exibidas.slice(inicio,inicio+tamanho)};
}

const dataBR=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'});
const horaBR=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
export function momentoPcp(em,soHora=false){
  if(!em||!Number.isFinite(Date.parse(em)))return '—';
  if(/^\d{4}-\d{2}-\d{2}$/.test(em))return em.split('-').reverse().join('/');
  const hora=horaBR.format(new Date(em));
  return soHora?hora:dataBR.format(new Date(em))+' · '+hora;
}
