import {MUNICIPIOS} from '../../supabase/functions/_shared/licitacoes-controle.mjs';
import {identificarPNCP,projetarCompraPNCP} from '../../src/lib/licitacoes-pncp.mjs';
const API='https://pncp.gov.br/api/consulta/v1/contratacoes/proposta';
const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const TERMS=/comunicacao visual|letras? ?caixa|letreiros?|\btote(?:m|ns)\b|sinaliza|placas?\b(?! (?:mae|solar|de (?:video|rede|som|energia)))|\blonas?\b(?! agricola)|banner|adesiv|envelopamento|impressao (?:digital|uv)|display(?! (?:lcd|led))|\bacm\b|fachada|plotagem|faixas?\b|backlight|frontlight|painel luminoso|vinil impresso|outdoor|estruturas? metalicas?|revestimento visual/;
const GENERICO=/grafic[ao]|divulgacao|publicitari|promociona|eventos?|comunicacao|impressao|material visual/;
const cidades=MUNICIPIOS.map(normalize);
function regional(r) {
  const objeto=' '+normalize(r.objetoCompra).replace(/[^a-z0-9]+/g,' ')+' ';
  return cidades.includes(normalize(r.unidadeOrgao?.municipioNome)) || cidades.some(m=>objeto.includes(' '+m+' '));
}
function aberta(r,agora) {
  try {
    const compra=projetarCompraPNCP(r);
    return compra.situacao===1 && Date.parse(compra.proposta)>agora.getTime() ? compra : null;
  } catch { return null; }
}
// Só examina uma amostra de objetos genéricos. Uma falha ou limite conserva o alerta de triagem parcial.
async function buscarItensOcultos(registros,fetcher,agora,pausar) {
  const genericos=registros.filter(r=>regional(r)&&!TERMS.test(normalize(r.objetoCompra))&&GENERICO.test(normalize(r.objetoCompra)))
    .map(r=>aberta(r,agora)).filter(Boolean).sort((a,b)=>Date.parse(a.proposta)-Date.parse(b.proposta));
  const amostra={processos:genericos.length,consultados:0,parciais:0,pistas:[]};
  const limite=AbortSignal.timeout(45000);
  for (const compra of genericos.slice(0,12)) {
    if (limite.aborted) break;
    amostra.consultados++;
    const vistos=new Set();
    let completa=false;
    try {
      for(let pagina=1;pagina<=3;pagina++) {
        await pausar(300);
        const r=await fetcher(compra.api+'/itens?pagina='+pagina+'&tamanhoPagina=50',{redirect:'error',signal:AbortSignal.any([limite,AbortSignal.timeout(6500)])});
        if(!r.ok||r.redirected)break;
        if(r.status===204){completa=true;break;}
        const bruto=await r.text();
        if(new TextEncoder().encode(bruto).length>1024*1024)break;
        const itens=JSON.parse(bruto);
        if(!Array.isArray(itens)||itens.length>50)break;
        if(!itens.length){completa=true;break;}
        for(const item of itens) {
          if(!Number.isSafeInteger(item.numeroItem)||item.numeroItem<1||vistos.has(item.numeroItem))throw Error('Página de itens inconsistente.');
          vistos.add(item.numeroItem);
          if(TERMS.test(normalize(item.descricao)))amostra.pistas.push({compra,item:String(item.numeroItem),descricao:item.descricao});
        }
      }
    } catch { /* A cobertura parcial é registrada no recibo. */ }
    if(!completa)amostra.parciais++;
  }
  return amostra;
}
export function janelaPublica(agora=new Date()){
  const fim=agora.toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}),d=new Date(fim+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-89);
  return {inicio:d.toISOString().slice(0,10),fim};
}
export async function coletarPropostasPNCP({fetcher=fetch,agora=()=>new Date(),pausar=ms=>new Promise(r=>setTimeout(r,ms)),tentativas=3,maxPaginas=500}={}){
  const periodo=janelaPublica(agora()),horizon=new Date(periodo.fim+'T12:00:00Z');horizon.setUTCFullYear(horizon.getUTCFullYear()+1);
  const horizonte=horizon.toISOString().slice(0,10),map=new Map(),paginas=[],erros=[],contagens=[];
  let totalPaginas=1,baseMutavel=false;
  const conjuntos=new Set();
  for(let pagina=1;pagina<=Math.min(totalPaginas,maxPaginas);pagina++){
    const url=new URL(API);for(const [key,value] of Object.entries({dataFinal:horizonte.replaceAll('-',''),uf:'MG',pagina,tamanhoPagina:50}))url.searchParams.set(key,String(value));
    let body,success=false;
    for(let tentativa=0;tentativa<tentativas;tentativa++){
      try{
        const r=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(40000)});
        if(r.status===204){if(pagina!==1)throw Error("Resposta vazia durante a paginação"); body={data:[],numeroPagina:1,totalPaginas:1,totalRegistros:0};success=true;break;}
        if(!r.ok||r.redirected)throw Error('HTTP '+r.status);
        const raw=await r.text();if(new TextEncoder().encode(raw).byteLength>5*1024*1024)throw Error('Resposta acima de 5 MiB');body=JSON.parse(raw);
        if(!Array.isArray(body.data)||!Number.isSafeInteger(body.totalPaginas)||body.totalPaginas<1)throw Error('Formato PNCP não confirmado');
        if(body.numeroPagina!==pagina || body.totalPaginas<pagina || !Number.isSafeInteger(body.totalRegistros) || body.totalRegistros<0 || body.data.length>50 || (!body.data.length&&(pagina>1||body.totalRegistros>0)) || (body.paginasRestantes!=null&&body.paginasRestantes!==body.totalPaginas-pagina))throw Error('Paginação PNCP inconsistente');
        success=true;break;
      }catch(e){if(tentativa+1===tentativas)erros.push(`Página ${pagina}: ${String(e.message).slice(0,120)}`);else await pausar((tentativa+1)*5000);}
    }
    if(!success)break;
    const ids=body.data.map(r=>r?.numeroControlePNCP);
    if(ids.some(v=>typeof v!=='string'||!v.trim())){erros.push('Página '+pagina+' com controle PNCP ausente.');break;}
    const conjunto=JSON.stringify([...new Set(ids)].sort());
    if(conjuntos.has(conjunto)|| (ids.length&&ids.every(v=>map.has(v)))){erros.push('Página '+pagina+' repetida.');break;}
    conjuntos.add(conjunto);
    if(ids.some(v=>map.has(v))||new Set(ids).size!==ids.length)baseMutavel=true;
    if(contagens.length&&(contagens.at(-1)!==body.totalRegistros||totalPaginas!==body.totalPaginas))baseMutavel=true;
    totalPaginas=Math.max(totalPaginas,body.totalPaginas);contagens.push(body.totalRegistros);paginas.push(pagina);
    for(const row of body.data){if(typeof row.numeroControlePNCP==='string')map.set(row.numeroControlePNCP,row);}
    if(pagina<totalPaginas)await pausar(1100);
  }
  if(totalPaginas>maxPaginas)erros.push(`Limite operacional de ${maxPaginas} páginas; ${totalPaginas} informadas pela API.`);
  if(contagens.length&&contagens.at(-1)!==map.size)baseMutavel=true;
  const registros=[...map.values()];
  const amostra=await buscarItensOcultos(registros,fetcher,agora(),pausar);
  return {registros,amostra,paginas,totalPaginas,paginacaoCompleta:paginas.length===totalPaginas&&!erros.length,erros,baseMutavel,consultadoEm:agora().toISOString(),horizonte};
}
export function integrarColetaPublica(base,coleta,agora=new Date()){
  const d=structuredClone(base??{fontes:[],recibos:[],candidatos:[],instituicoes:[]});
  d.periodo=janelaPublica(agora);d.geradoEm=agora.toISOString();d.escopoMunicipal=[...MUNICIPIOS];delete d.coberturaDeclarada;
  d.fontes??=[];d.recibos??=[];d.candidatos??=[];
  const fonteId='pncp-automatico-oficial';
  d.fontes=d.fontes.filter(f=>f.id!==fonteId);d.fontes.push({id:fonteId,url:API,oficial:true,verificadaEm:coleta.consultadoEm,evidenciaOficial:'API pública no domínio governamental PNCP; rotas oficiais de consulta de propostas.'});
  const id='pncp-auto-'+d.periodo.fim;
  const brutas=coleta.registros.filter(r=>regional(r)&&TERMS.test(normalize(r.objetoCompra)));
  const diretas=brutas.map(r=>aberta(r,agora)).filter(Boolean).map(compra=>({compra,item:'',descricao:compra.objeto}));
  const amostra=coleta.amostra??{processos:0,consultados:0,parciais:0,pistas:[]};
  const pistas=[...diretas,...amostra.pistas].sort((a,b)=>Date.parse(a.compra.proposta)-Date.parse(b.compra.proposta));
  const links=pistas.slice(0,15).map(p=>p.compra.url);
  const incompleta=coleta.baseMutavel||!coleta.paginacaoCompleta;
  const nota='Excluídos '+(brutas.length-diretas.length)+' objetos sem identificação, situação vigente ou prazo futuro confirmado. Em objetos genéricos, '+amostra.consultados+' de '+amostra.processos+' processos consultados por item, '+amostra.parciais+' leituras parciais. ';
  d.recibos=d.recibos.filter(r=>r.id!==id);
  d.recibos.push({id,fonteId,consultadoEm:coleta.consultadoEm,periodo:d.periodo,consulta:`GET ${API}; uf=MG; propostas até ${coleta.horizonte}; tamanhoPagina=50; páginas ${coleta.paginas.join(',')||'não confirmadas'}. Triagem textual e amostra de itens, sem varredura de publicações.`,municipios:[...MUNICIPIOS],instituicoes:[],etapa:'PNCP',escopoEvidencia:`Consulta estadual explicitamente filtrada em MG, incluindo os 89 municípios canônicos por nome normalizado. ${coleta.registros.length} IDs únicos de metadados. Não cobre compradores fora de MG nem comprova destino pelo nome da unidade. Bases mutáveis: ${coleta.baseMutavel?'sim':'não detectada'}. A janela de publicações de 90 dias não foi esgotada por esta consulta de propostas.`,resultado:'PARCIAL',conclusao:'INDETERMINADA',resumo:`${nota}${pistas.length} pistas textuais, sem análise integral de itens, anexos, destinos ou habilitação. ${links.length?'Pistas não verificadas: '+links.join(' ; '):'Nenhuma pista textual localizada neste recorte; isso não comprova ausência de oportunidades.'}`,itensExaminadosIntegralmente:false,paginacao:{completa:!incompleta,total:Math.max(1,coleta.totalPaginas),paginasConsultadas:coleta.paginas},pendencia:`${nota}Conferir publicações 90 dias, itens, anexos, retificações, destino real, demais portais, Diário e compras fora de MG; horizonte de propostas limitado a ${coleta.horizonte}. ${coleta.erros.join('; ')}`});
  // Entra somente na fila retida. Não há local de execução nem habilitação inferidos.
  // Preserva o histórico, mesmo quando o processo some de uma coleta incompleta.
  const indices=new Map(d.candidatos.map((c,i)=>[c.id,i]));
  const manuais=new Set(d.candidatos.filter(c=>!c.id?.startsWith('pncp-pista-')).map(c=>identificarPNCP(c.oficialUrl)?.numero).filter(Boolean));
  let tamanho=new TextEncoder().encode(JSON.stringify(d)).length, incluidas=0;
  for (const {compra,item,descricao} of pistas) {
    if(manuais.has(compra.numero) || incluidas>=80)continue;
    const chave='pncp-pista-'+compra.numero.replace('/','-')+'-'+(item||'objeto');
    const indice=indices.get(chave),anterior=d.candidatos[indice];
    if(anterior && (anterior.localExecucao || anterior.validacoes || anterior.documentosEdital || anterior.exigencias?.length || anterior.classificacao!=='REVISÃO HUMANA'))continue;
    const candidato={id:chave,processo:compra.numero,orgao:compra.orgao,item,
      produto:String(descricao??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,300),
      justificativa:item?'Correspondência textual na descrição do item PNCP.':'Correspondência textual no objeto publicado.',
      classificacao:'REVISÃO HUMANA',prazo:compra.proposta,oficialUrl:compra.url,reciboIds:[id],
      proximaAcao:'Confirmar item, descrição, errata, entrega e habilitação no edital vigente.'};
    const delta=new TextEncoder().encode(JSON.stringify(candidato)).length+1-(anterior?new TextEncoder().encode(JSON.stringify(anterior)).length+1:0);
    if(tamanho+delta>500*1024)continue;
    tamanho+=delta;incluidas++;
    if(anterior)d.candidatos[indice]=candidato;
    else {indices.set(chave,d.candidatos.length);d.candidatos.push(candidato);}
  }
  d.recibos.at(-1).pendencia+=' '+incluidas+' pistas desta consulta na fila de revisão, de '+pistas.length+' referências (exclui processos já cadastrados e respeita o limite de espaço).';
  // Oportunidades anteriores conservam recibos e datas. O controle ignora
  // consultas de outra janela, sem fabricar atualização nem substituir PDFs.
  return d;
}
