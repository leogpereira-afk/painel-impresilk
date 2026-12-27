// Dados mínimos da simulação. Os retratos ficam somente na memória da aba autenticada.
const curto = v => typeof v === 'string' ? v.trim().slice(0,110) : '';
const lista = v => Array.isArray(v) ? v : [];
const retrato = s => typeof s === 'string' && s.length < 300001 &&
  /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(s) ? s : '';
async function chave(s) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('fabrica/perfil/'+s));
  return Array.from(new Uint8Array(bytes).slice(0,12),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function equipeDaFabrica(quadro) {
  const doc=quadro?.organograma?.documento;
  if (!lista(doc?.pessoas).length || !lista(doc?.setores).length ||
      !Array.isArray(doc?.fora) || !lista(quadro.pessoas).length) throw Error('Quadro incompleto');
  const fora=new Set(doc.fora);
  const setores=new Map(doc.setores.filter(s=>s.ativo!==false).map(s=>[s.id,s]));
  const mapa=new Map(doc.pessoas.map(p=>[p.id,p]));
  const ids=new Set();
  let reservados=0;
  const pessoas=await Promise.all(quadro.pessoas.filter(p=>{
    if (!curto(p.id) || ids.has(p.id) || !curto(p.nome)) throw Error('Ficha incompleta');
    ids.add(p.id);
    if (fora.has(p.id) || (curto(p.empresa) && p.empresa!=='Impresilk')) {reservados++;return false;}
    return true;
  }).map(async p=>{
    const ref=mapa.get(p.id), alvo=setores.get(ref?.setorId);
    const nome=curto(p.nome).split(/\s+/);
    return {
      chave:await chave(p.id),
      nome:nome[0], inicial:nome[1]?.slice(0,1)||'',
      grupo:curto(alvo?.id), setor:curto(alvo?.nome),
      origem:curto(p.subarea)||curto(p.setor)||curto(p.area),
      cargo:curto(p.cargo), lider:alvo?.dono===p.id,
      foto:retrato(p.fotoDataUrl)
    };
  }));
  return {pessoas,reservados,data:curto(quadro.data),versao:Number(quadro.organograma.versao)||0};
}

// A ação, a origem e a autorização são definidas pelo Painel. A maquete não recebe a sessão.
export function canalDaEquipe(consultar) {
  let ativo=null;
  const fichas=new Map();
  async function atender(porta) {
    if (!porta) return;
    if (ativo) {porta.postMessage({erro:'ocupado'});porta.close();return;}
    const ctrl=new AbortController();
    ativo=ctrl;
    const timer=setTimeout(()=>ctrl.abort(),22000);
    try {
      const r=await consultar({method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
        body:JSON.stringify({action:'consultar'}),signal:ctrl.signal});
      if (!r.ok) throw Error('RH indisponível');
      const resposta=await r.json();
      const dados=await equipeDaFabrica(resposta);
      if (!ctrl.signal.aborted && ativo===ctrl) {
        fichas.clear();
        if (resposta.podeGerirRH===true) for (const p of dados.pessoas) {
          const repetido=dados.pessoas.some(q=>q.chave!==p.chave && q.nome===p.nome);
          fichas.set(p.chave,{tipo:'perfil',chave:p.chave,nome:p.nome+(repetido?' '+p.inicial+'.':''),setor:p.setor||p.origem});
        }
        porta.postMessage({...dados,consultaRH:fichas.size>0});
      }
    } catch {
      if (ativo===ctrl) { fichas.clear(); porta.postMessage({erro:'indisponivel'}); }
    } finally {
      clearTimeout(timer);
      porta.close();
      if (ativo===ctrl) ativo=null;
    }
  }
  return {atender,perfil:ref=>fichas.get(ref),fechar(){fichas.clear();ativo?.abort();ativo=null;}};
}
