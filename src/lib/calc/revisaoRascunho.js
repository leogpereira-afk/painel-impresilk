import {emailDe} from './organizarEmail.js';

const quebras=texto=>(texto||'').replace(/\r\n/g,'\n');
export function mesmaEdicao(local,outra){
  const campos=['para','cc','cco','assunto','texto','html','respostaId','respostaPasta'];
  if(campos.some(k=>(local[k]||'')!==(outra[k]||'')))return false;
  return Array.isArray(local.anexos)&&Array.isArray(outra.anexos)&&local.anexos.length===outra.anexos.length&&
    local.anexos.every((a,i)=>a.nome===outra.anexos[i]?.nome&&a.base64===outra.anexos[i]?.base64);
}

// O IMAP pode devolver CRLF e uma quebra final do MIME. Não aproximar assunto,
// HTML, respostas, destinatários ou arquivos. Na dúvida, não vincular o UID.
export function copiaDoRascunho(local,mensagem,id,email){
  if(!email||!id||mensagem?.id!==id||mensagem.pasta!=='rascunhos'||
    typeof mensagem.texto!=='string'||emailDe(mensagem.de)!==email.toLowerCase())return false;
  const texto=quebras(mensagem.texto),html=quebras(mensagem.html);
  const corresponde=(valor,campo)=>valor===quebras(local[campo])||valor===quebras(local[campo])+'\n';
  return corresponde(texto,'texto')&&corresponde(html,'html')&&
    mesmaEdicao(local,{...mensagem,texto:local.texto,html:local.html});
}
