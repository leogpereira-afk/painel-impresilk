// Consulta individual e efêmera. O resultado fica no Painel, fora do quadro 3D.
const dataValida=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const categorias=['ASO','Exame Periódico'];
export function resumirFicha(p,documentos,hoje) {
  if (!dataValida(hoje)) throw Error('Calendário indisponível');
  const nascimento=p.nascimento;
  const anos=dataValida(nascimento) && nascimento<=hoje
    ? Number(hoje.slice(0,4))-Number(nascimento.slice(0,4))-(hoje.slice(5)<nascimento.slice(5)?1:0) : null;
  const idade=anos!==null && anos>=0 && anos<=120 ? anos : null;
  const direcao=p.direcao===true || p.direcao==='true' || p.status==='direcao';
  // O RH exclui a direção da cobrança e classifica cada documento, inclusive os antigos.
  const exames=direcao?[]:categorias.map(categoria=>{
    const lista=documentos.filter(d=>d.categoria===categoria);
    const contagem={vencido:0,proximo:0,valido:0,indefinido:0};
    for (const doc of lista) {
      if (!dataValida(doc.fim)) {contagem.indefinido++;continue;}
      const dias=(Date.parse(doc.fim)-Date.parse(hoje))/86400000;
      contagem[dias<0?'vencido':dias<=60?'proximo':'valido']++;
    }
    return {categoria,...contagem,agendado:lista.some(d=>dataValida(d.agenda)&&d.agenda>=hoje)};
  });
  return {idade,direcao,exames,hoje};
}
async function admin(sb,usuario) {
  const conta=await sb.from('acesso_conta').select('colaborador_id')
    .eq('usuario',usuario).eq('ativo',true).maybeSingle();
  const id=conta.data?.colaborador_id;
  if (conta.error||!id) return false;
  const perfil=await sb.from('perfis').select('colaborador_id')
    .eq('colaborador_id',id).eq('ativo',true).eq('perfil','ADMIN_RH').limit(1);
  return !perfil.error && perfil.data?.[0]?.colaborador_id===id;
}
async function referencia(id) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('fabrica/perfil/'+id));
  return Array.from(new Uint8Array(bytes).slice(0,12),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function consultarPerfil(sb,usuario,chave) {
  if (!/^[a-f\d]{24}$/.test(chave)||!await admin(sb,usuario)) return null;
  const [mapa,fichas]=await Promise.all([
    sb.from('painel_organograma_versoes').select('fora:documento->fora')
      .order('versao',{ascending:false}).limit(1).maybeSingle(),
    sb.from('registros').select('id').eq('colecao','colaboradores').eq('apagado',false)
      .or('registro->>statusId.is.null,registro->>statusId.neq.inativo').limit(500)
  ]);
  if (mapa.error||fichas.error||!Array.isArray(mapa.data?.fora)||!Array.isArray(fichas.data)) throw Error('Quadro incompleto');
  const candidatos=fichas.data.filter(p=>p.id&&!mapa.data.fora.includes(p.id));
  const refs=await Promise.all(candidatos.map(p=>referencia(p.id)));
  if (!refs.includes(chave)||refs.lastIndexOf(chave)!==refs.indexOf(chave)) return null;
  const id=candidatos[refs.indexOf(chave)].id;
  const ficha=await sb.from('registros')
    .select('status:registro->>statusId,empresa:registro->>empresa,fim:registro->>dataDesligamento,nascimento:registro->>dataNascimento,direcao:registro->>ehDirecao')
    .eq('colecao','colaboradores').eq('apagado',false).eq('id',id).maybeSingle();
  const p=ficha.data;
  if (ficha.error||!p||p.status==='inativo'||p.fim||p.empresa&&p.empresa!=='Impresilk') return null;
  const docs=(p.direcao==='true'||p.status==='direcao')?{data:[]}:
    await sb.from('registros').select('fim:registro->>dataVencimento,categoria:registro->>categoria,agenda:registro->>agendadoPara')
      .eq('colecao','documentos').eq('apagado',false).eq('registro->>colaboradorId',id)
      .in('registro->>categoria',categorias);
  if (docs.error||!Array.isArray(docs.data)) throw Error('Falha na consulta');
  if (!await admin(sb,usuario)) return null;
  return resumirFicha(p,docs.data,new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()));
}
