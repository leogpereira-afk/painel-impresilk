import {enderecoUnico,nomeAnexoValido,LIMITE_ANEXOS,MAX_ANEXOS,MAX_HTML_EMAIL,validarDestinatarios} from '../../../supabase/functions/_shared/pedido-email.mjs';

export const MAX_HTML=MAX_HTML_EMAIL;
const imagem=/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/;
const cores=/^(#[\da-f]{3}(?:[\da-f]{3})?|rgb\(\d{1,3},\s*\d{1,3},\s*\d{1,3}\))$/i;
const elementos=new Set(['div','p','br','strong','b','em','i','u','ul','ol','li','span','a','img']);
const vetados=new Set(['script','style','svg','object','template','iframe','link','meta','form','embed','video','audio','canvas']);
export const partes=s=>String(s||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean);
export const htmlTexto=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g,'<br>');
export const normal=s=>String(s||'').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export const tamanho=n=>n>=1048576?(n/1048576).toLocaleString('pt-BR',{maximumFractionDigits:2})+' MB':Math.ceil(n/1024)+' KB';
export const bytes=a=>a.base64.length*3/4-(a.base64.endsWith('==')?2:a.base64.endsWith('=')?1:0);
export const soma=lista=>lista.reduce((n,a)=>n+bytes(a),0);

export function linkValido(s,drive=false){
  try{
    const u=new URL(s.trim());
    if(u.protocol!=='https:'||u.username||u.password||u.port||s.length>2048)return '';
    if(drive){
      const compartilhado=u.hostname==='drive.google.com'&&(
        /^\/(file\/d|drive\/(u\/\d+\/)?folders|folders)\/[\w-]+(?:\/|$)/.test(u.pathname)||
        u.pathname==='/open'&&/^[\w-]+$/.test(u.searchParams.get('id')||''));
      const documento=u.hostname==='docs.google.com'&&/^\/(document|spreadsheets|presentation|forms|drawings)\/(u\/\d+\/)?d\/[\w-]+(?:\/|$)/.test(u.pathname);
      if(!compartilhado&&!documento)return '';
    }
    return u.href;
  }catch{return '';}
}

// Um rascunho pode ter sido criado por outro cliente. A árvore é inerte, sem buscar
// imagens externas. São copiados somente os elementos que o editor pode produzir.
export function htmlEditor(s){
  const t=document.createElement('template'),out=document.createElement('div');
  t.innerHTML=String(s||'');
  function copiar(inicio,destino,nivel){
    if(nivel>35)return;
    for(const item of inicio.childNodes){
      if(item.nodeType===3){destino.append(item.textContent);continue;}
      if(item.nodeType!==1||vetados.has(item.localName))continue;
      const tag=item.localName==='font'?'span':item.localName;
      if(!elementos.has(tag)){copiar(item,destino,nivel+1);continue;}
      const el=document.createElement(tag);
      if(tag==='img'){
        const src=item.getAttribute('src')||'';
        if(src.length>MAX_HTML||!imagem.test(src))continue;
        el.src=src;
        el.alt=(item.getAttribute('alt')||'Imagem').slice(0,100);
        const w=parseInt(item.getAttribute('width'),10);
        if(w>0)el.width=Math.min(w,640);
      }
      if(tag==='a'){
        const href=item.getAttribute('href')||'';
        const seguro=linkValido(href)||(/^tel:\+?\d{7,16}$/.test(href)||href.startsWith('mailto:')&&enderecoUnico(href.slice(7))?href:'');
        if(!seguro){copiar(item,destino,nivel+1);continue;}
        el.setAttribute('href',seguro);
      }
      const cor=item.getAttribute('color')||item.style?.color;
      if(cor&&cores.test(cor))el.style.color=cor;
      copiar(item,el,nivel+1);
      destino.append(el);
    }
  }
  copiar(t.content,out,0);
  return out.innerHTML;
}

export function prepararEnvio(r,assinatura){
  const lista=['para','cc','cco'].map(c=>partes(r[c]));
  const [para,cc,cco]=lista.map(x=>x.join(', '));
  validarDestinatarios({para,cc,cco});
  if(!r.assunto?.trim()||r.assunto.length>200||/[\r\n]/.test(r.assunto))throw Error('Informe um assunto de até 200 caracteres.');
  const html=htmlEditor(r.html||htmlTexto(r.texto));
  if(!r.texto?.trim()&&!html.includes('<img'))throw Error('Escreva a mensagem antes de revisar.');
  const rodape=htmlEditor(assinatura?.html||htmlTexto(assinatura?.texto));
  const comRodape=html+(rodape?'<br><br>'+rodape:'');
  const texto=[r.texto?.trim()||'[Imagem]',assinatura?.texto].filter(Boolean).join('\n\n');
  if(texto.length>50000)throw Error('A mensagem e a assinatura ultrapassam 50 mil caracteres.');
  if(comRodape.length>MAX_HTML)throw Error('O corpo da mensagem está muito grande. Envie as imagens como anexo.');
  const anexos=r.anexos||[];
  if(anexos.length>MAX_ANEXOS||soma(anexos)>LIMITE_ANEXOS||anexos.some(a=>!a.base64||!nomeAnexoValido(a.nome)))throw Error('Confira os anexos. O limite é de cinco arquivos e 4 MB no total.');
  return {...r,para,cc,cco,assunto:r.assunto.trim(),texto,html:comRodape,anexos};
}

export function pareceFaltarAnexo(r){
  return !r.anexos?.length&&/\b(anex[ao]s?|anexei|anexad[ao]s?|em anexo|seguem os arquivos)\b/i.test(normal(r.texto))&&!/https:\/\/(?:docs|drive)\.google\.com\//i.test((r.html||'')+(r.texto||''));
}

export function lerArquivo(file,progresso){
  return new Promise((ok,falha)=>{
    const leitor=new FileReader();
    leitor.onload=()=>ok({nome:file.name,base64:String(leitor.result).split(',')[1]});
    leitor.onprogress=e=>progresso(e.loaded);
    leitor.onerror=leitor.onabort=()=>falha(Error('Não foi possível ler o arquivo. Escolha-o novamente.'));
    leitor.readAsDataURL(file);
  });
}
export function tipoPreview(a){
  if(!a?.base64||!nomeAnexoValido(a.nome))return '';
  const p=a.base64;
  if(/\.pdf$/i.test(a.nome)&&p.startsWith('JVBERi0'))return 'application/pdf';
  if(!/\.(jpe?g|png|webp)$/i.test(a.nome))return '';
  if(p.startsWith('iVBORw0K'))return 'image/png';
  if(p.startsWith('/9j/'))return 'image/jpeg';
  if(p.startsWith('UklGR')&&atob(p.slice(0,16)).endsWith('WEBP'))return 'image/webp';
  return '';
}

export async function reduzirImagem(file){
  if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>10*1024*1024)throw Error('Escolha uma imagem PNG, JPG ou WebP de até 10 MB.');
  const original=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    for(const tamanho of [1024,800,640,490]){
      const escala=Math.min(tamanho/Math.max(original.width,original.height),1);
      canvas.width=Math.max(1,Math.round(original.width*escala));
      canvas.height=Math.max(1,Math.round(original.height*escala));
      ctx.fillStyle='white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(original,0,0,canvas.width,canvas.height);
      const src=canvas.toDataURL('image/jpeg',0.82);
      if(src.length<=240*1024)return {src,largura:Math.min(580,canvas.width)};
    }
    throw Error('A imagem é muito grande para o texto. Envie como anexo.');
  }finally{original.close();}
}
