const prefixo='data:image/jpeg;base64,';
const uuid=v=>typeof v==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(v);

// O navegador recodifica os pixels em JPEG. Conferir também no servidor o
// limite de bytes, a estrutura, as dimensões e o final do arquivo.
function jpeg(imagem){
  if(typeof imagem!=='string'||!imagem.startsWith(prefixo)||imagem.length>1000000+prefixo.length)return false;
  let s;
  try{s=atob(imagem.slice(prefixo.length));}catch{return false;}
  if(!s.startsWith('\xff\xd8')||!s.endsWith('\xff\xd9')||s.length>750000)return false;
  const u16=i=>s.charCodeAt(i)*256+s.charCodeAt(i+1);
  let quadro=false;
  for(let i=2;i+3<s.length;){
    if(s.charCodeAt(i++)!==255)return false;
    const tipo=s.charCodeAt(i++),n=u16(i);
    if(n<2||i+n>=s.length-2)return false;
    if(tipo===0xc0||tipo===0xc2){
      const h=u16(i+3),w=u16(i+5);
      if(quadro||n<11||!(w&&h)||w>1280||h>1280)return false;
      quadro=true;
    }
    if(tipo===0xda)return quadro;
    i+=n;
  }
  return false;
}

// A contagem nunca transporta a imagem nem paralisa a fila se o serviço
// de anexos falhar. Uma contagem ausente difere de zero anexos.
export async function contarFotosPcp(sb,ordens){
  const p_chaves=ordens.filter(o=>o.podeAnotar).map(o=>o.id);
  if(!p_chaves.length)return;
  try{
    const {data,error}=await sb.rpc('painel_pcp_comercial_fotos_contar',{p_chaves});
    if(error||!data||typeof data!=='object'||Array.isArray(data))return;
    for(const o of ordens){
      if(o.podeAnotar)o.totalFotos=Number.isSafeInteger(data[o.id])?data[o.id]:0;
    }
  }catch{return;}
}

const meta=({id,em,autor,etapa,observacao})=>({id,em,autor,etapa,observacao});
export async function fotosPcp(sb,a,b,ordem,agora,exigir){
  exigir(ordem&&ordem.id===b.id,404,'O.S. indisponível nesta carteira.');
  exigir(ordem.podeAnotar,409,'Confira o vínculo da O.S. antes de acessar as fotos.');
  const anexar=b.action==='anexar',listar=b.action==='fotos';
  exigir((anexar||listar||b.action==='foto')&&(listar||uuid(b.fotoId)),400,'Foto inválida.');
  let anexo=null;
  if(anexar){
    exigir(!ordem.concluidaEm&&ordem.etapa!=='finalizado'&&b.versao===ordem.versao,409,'A O.S. mudou. Atualize a ficha.');
    const obs=b.observacao??'';
    exigir(typeof obs==='string'&&obs.length<=500&&!obs.includes('\0'),400,'Escreva uma observação de até 500 caracteres.');
    exigir(jpeg(b.imagem),400,'Escolha uma foto válida e tente novamente.');
    anexo={autor:a.autor,usuario:a.usuario,em:agora,etapa:ordem.etapa,
      versao:ordem.versao,observacao:obs.trim(),imagem:b.imagem};
  }
  const {data,error}=await sb.rpc('painel_pcp_comercial_fotos_os',{
    p_chave:ordem.id,p_foto:listar?null:b.fotoId,p_anexo:anexo,
  });
  exigir(error?.code!=='40001',409,'A O.S. mudou. Atualize a ficha e confira os anexos.');
  exigir(!error,503,'Não foi possível acessar os anexos da O.S.');
  if(listar){
    exigir(Array.isArray(data),503,'Lista de fotos indisponível.');
    return {fotos:data.map(meta)};
  }
  if(anexar){
    exigir(data?.id===b.fotoId,503,'Não foi possível confirmar a gravação.');
    return {ok:true,id:data.id};
  }
  exigir(data?.id===b.fotoId,404,'Foto não encontrada nesta ordem.');
  exigir(jpeg(data.imagem),503,'Imagem indisponível.');
  return {foto:{...meta(data),imagem:data.imagem}};
}
