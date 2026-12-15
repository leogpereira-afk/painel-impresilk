// Utilizado exclusivamente pela Edge Function depois de autenticar a Direção.
const SISTEMAS = ['painel','pcp','rh','dre','compras','brief','pops','vof'];
const contagem = v => Number.isSafeInteger(v) && v >= 0 ? v : null;
const data = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;

function par(mapa, total, disponivel) {
  const grupos = [...mapa.values()].filter(p => Number.isFinite(p[total]) && Number.isFinite(p[disponivel]));
  // Não escolher uma réplica arbitrária. As duas medidas devem ser da mesma origem.
  if (grupos.length !== 1) return null;
  const grupo = grupos[0], capacidade = contagem(grupo[total]), livre = contagem(grupo[disponivel]);
  return capacidade && livre != null && livre <= capacidade ? {capacidade, livre, usado: capacidade-livre} : null;
}

export function lerMetricas(texto) {
  const disco = new Map(), ram = new Map();
  for (const linha of texto.split('\n')) {
    const m = /^node_(filesystem_(?:size|avail)|memory_(?:MemTotal|MemAvailable))_bytes(?:\{(.*)\})?\s+([\d.eE+-]+)(?:\s+\d+)?\s*$/.exec(linha);
    if (!m) continue;
    const etiquetas = [...(m[2] || '').matchAll(/(\w+)="([^"]*)"/g)].map(a=>a[1]+'='+a[2]).sort();
    const fs = m[1].startsWith('filesystem_');
    if (fs && (!etiquetas.includes('mountpoint=/data') || etiquetas.includes('fstype=rootfs'))) continue;
    const mapa = fs ? disco : ram, id = etiquetas.join('\n');
    if (!mapa.has(id)) mapa.set(id,{});
    mapa.get(id)[m[1]]=Number(m[3]);
  }
  return {
    disco:par(disco,'filesystem_size','filesystem_avail'),
    ram:par(ram,'memory_MemTotal','memory_MemAvailable')
  };
}

// A identidade do projeto e a credencial vêm do ambiente do servidor.
// O cliente nunca fornece URL, nomes de métrica, cabeçalhos ou filtros.
async function infraestrutura(url, segredo, solicitar) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !segredo) return null;
  try {
    const r = await solicitar(url+'/customer/v1/privileged/metrics',{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(2300),
      headers:{Authorization:'Basic '+btoa('service_role:'+segredo), Accept:'text/plain'}
    });
    if (!r.ok || !r.body || Number(r.headers.get('content-length'))>5_000_000) {
      await r.body?.cancel();
      return null;
    }
    const decoder=new TextDecoder();
    let bytes=0,s='';
    for await (const parte of r.body) {
      bytes+=parte.byteLength;
      if (bytes>5_000_000) return null;
      s+=decoder.decode(parte,{stream:true});
    }
    const medicao=lerMetricas(s+decoder.decode());
    return medicao.disco || medicao.ram ? {...medicao,coletadoEm:new Date().toISOString()} : null;
  } catch { return null; }
}

function backups(origem) {
  const dados={};
  for (const id of SISTEMAS) {
    const b=origem?.[id];
    if (!b || typeof b!=='object') continue;
    dados[id]={
      ok:typeof b.ok==='boolean'?b.ok:null,em:data(b.em),ultimoValido:data(b.ultimoValido),
      emAndamento:b.emAndamento===true,registros:contagem(b.registros),arquivos:contagem(b.arquivos),
      bytes:contagem(b.bytes),fora:contagem(b.fora)
    };
  }
  return dados;
}

// Franquia da organização, informada separadamente do tamanho do disco.
// Uma referência vencida não deve alimentar indicador de ocupação ou saldo atual.
export function referenciaDoPlano(json, hoje) {
  try {
    const p=JSON.parse(json);
    const dia = s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && new Date(s).toISOString().slice(0,10)===s;
    if(!dia(p.de)||!dia(p.ate)||!(p.de<=hoje&&hoje<p.ate)||!data(p.coletadoEm)) return null;
    const coleta = data(p.coletadoEm).slice(0,10);
    if (coleta < p.de || coleta > hoje || !(p.franquiaGB>0) || !Number.isFinite(p.franquiaGB) ||
        !Number.isFinite(p.mediaGB) || p.mediaGB<0) return null;
    return {de:p.de,ate:p.ate,coletadoEm:data(p.coletadoEm),franquiaGB:p.franquiaGB,mediaGB:p.mediaGB};
  } catch {return null;}
}

export function criarConsultaArmazenamento() {
  let ultima=null, ate=0, leitura=null, versao=0;
  return async function consultar({sb,url,segredo,plano,solicitar=fetch,registrar=false,atualizar=false}) {
    if (!registrar && leitura) return leitura;
    if (!registrar && !atualizar && ultima && ate>Date.now()) return {...ultima,cache:true,registrou:false};
    const minha=++versao;
    const executar=async()=>{
      const inicio=Date.now();
      // A consulta principal e as métricas são independentes. Uma indisponibilidade
      // da infraestrutura não impede o acesso aos dados do banco ou dos backups.
      const [{data:d,error},infra]=await Promise.all([
        sb.rpc('painel_armazenamento_ler',{p_registrar:registrar}).abortSignal(AbortSignal.timeout(6500)),
        infraestrutura(url,segredo,solicitar)
      ]);
      if (error || d?.versao!==1 || !data(d.coletadoEm) || !Array.isArray(d.tabelas) ||
          !Array.isArray(d.objetos) || !Array.isArray(d.historico) || contagem(d.bancoBytes)==null) {
        throw Error('Medição indisponível');
      }
      const medicao={
        versao:1, coletadoEm:data(d.coletadoEm),dia:d.dia,
        bancoBytes:d.bancoBytes,arquivosBytes:contagem(d.arquivosBytes),tabelas:d.tabelas,objetos:d.objetos,
        alteracoes:Object.fromEntries(SISTEMAS.map(id=>[id,data(d.alteracoes?.[id])])),
        backups:backups(d.backups),historico:d.historico,infra,plano:referenciaDoPlano(plano,d.dia),
        registrou:registrar && d.registrou===true,cache:false,tempoMs:Math.max(0,Date.now()-inicio)
      };
      if (minha===versao) {ultima=medicao;ate=Date.now()+120000;}
      return medicao;
    };
    if (registrar) return executar();
    leitura=executar().finally(()=>{leitura=null});
    return leitura;
  };
}
