import {LIMITE_ANEXOS,MAX_ANEXOS,nomeAnexoValido} from '../../../supabase/functions/_shared/pedido-email.mjs';

export function filtrarEmails(mensagens,busca,naoLidas){
  const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const termo=normal(busca.trim());
  return mensagens.filter(m=>(!naoLidas||!m.lida)&&normal([m.de,m.para,m.assunto].join(' ')).includes(termo));
}
export function respostaEmail(m){
  return {para:m.responderPara,assunto:(/^re:/i.test(m.assunto)?m.assunto:'Re: '+m.assunto).slice(0,200),
    texto:'',respostaId:m.id,anexos:[]};
}
export function validarAnexos(arquivos){
  if(arquivos.length>MAX_ANEXOS)throw Error('O limite é de cinco arquivos.');
  if(arquivos.some(a=>!nomeAnexoValido(a.name)||!a.size))throw Error('Escolha arquivos não vazios em PDF, imagem, texto, CSV ou Office moderno.');
  if(arquivos.reduce((total,a)=>total+a.size,0)>LIMITE_ANEXOS)throw Error('Use até 4 MB de anexos no total.');
}
export async function codificarAnexo(arquivo){
  const bytes=new Uint8Array(await arquivo.arrayBuffer());
  let s='';
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return {nome:arquivo.name,base64:btoa(s)};
}
export function baixarAnexo(anexo){
  if(!nomeAnexoValido(anexo.nome))throw Error('Tipo de arquivo não permitido no Painel.');
  const bytes=Uint8Array.from(atob(anexo.base64),c=>c.charCodeAt(0));
  const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
  const a=document.createElement('a');
  a.href=href;
  a.download=anexo.nome;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}
