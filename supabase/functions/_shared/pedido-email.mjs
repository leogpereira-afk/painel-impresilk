// Contrato compartilhado pela tela e pela função. Nenhuma escolha de conta ou remetente no pedido.
export const LIMITE_ANEXOS=4*1024*1024;
export const MAX_ANEXOS=5;

export function enderecoUnico(s){
  if(typeof s!=='string'||s.length>254||/[\s\p{Cc}]/u.test(s))return false;
  const partes=s.split('@');
  if(partes.length!==2)return false;
  const [local,dominio]=partes;
  if(local.length>64||!/^[a-z0-9_+'-]+(?:\.[a-z0-9_+'-]+)*$/i.test(local))return false;
  const nomes=dominio.split('.');
  return nomes.length>1&&/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/i.test(nomes.at(-1))&&
    nomes.every(n=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(n));
}
export function nomeAnexoValido(nome){
  return typeof nome==='string'&&nome.length<=150&&!/[\\/:*?"<>|\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(nome)
    &&!nome.startsWith('.')&&/\.(pdf|txt|csv|jpg|jpeg|png|webp|docx|xlsx|pptx)$/i.test(nome);
}
function validar(ok,mensagem='Solicitação de e-mail inválida.'){
  if(!ok)throw new Error(mensagem);
}
function campos(b,permitidos){
  validar(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>permitidos.includes(k)));
}
const idValido=v=>typeof v==='string'&&/^[1-9]\d{0,9}:[1-9]\d{0,9}$/.test(v)&&v.split(':').every(n=>Number(n)<=4294967295);
const pastaValida=v=>typeof v==='string'&&(/^(entrada|enviados|rascunhos|lixeira|spam|arquivados|promocoes|notificacoes)$/.test(v)||/^p-[a-zA-Z0-9_-]{1,512}$/.test(v));
const paginaValida=v=>Number.isSafeInteger(v)&&v>0&&v<=10000;
const dataValida=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const curta=(s,max)=>typeof s==='string'&&s.length<=max&&!/[\p{Cc}\u2028\u2029]/u.test(s);
export const MAX_HTML_EMAIL=430080;

export function separarDestinatarios(s){
  if(!curta(s,8192))return null;
  if(!s.trim())return [];
  const destinatarios=s.split(/[,;]/).map(d=>d.trim());
  return destinatarios.every(enderecoUnico)?destinatarios:null;
}
export function validarDestinatarios({para,cc='',cco=''}){
  const paraTodos=separarDestinatarios(para),copias=separarDestinatarios(cc),ocultas=separarDestinatarios(cco);
  validar(paraTodos?.length&&copias&&ocultas,'Confira os endereços em Para, Cc e Cco.');
  const todos=[...paraTodos,...copias,...ocultas];
  validar(todos.length<=100,'Use no máximo 100 destinatários por mensagem.');
  validar(new Set(todos.map(s=>s.toLowerCase())).size===todos.length,'Remova os endereços repetidos.');
  return {para:paraTodos,cc:copias,cco:ocultas,todos};
}

export function validarPedidoEmail(b){
  const action=b?.action;
  if(action==='pastas'||action==='aviso'){
    campos(b,['action']);
    return {action};
  }
  if(action==='criarPasta'){
    campos(b,['action','nome']);
    validar(curta(b.nome,60)&&/^[\p{L}\p{N}][\p{L}\p{N}\p{M} _()-]*$/u.test(b.nome.trim()),'Escolha um nome simples com até 60 caracteres.');
    return {action,nome:b.nome.trim()};
  }
  if(action==='pendencias'){
    campos(b,['action','chaves','pagina']);
    validar(paginaValida(b.pagina));
    validar(Array.isArray(b.chaves)&&b.chaves.length<=5000&&new Set(b.chaves).size===b.chaves.length);
    for(const chave of b.chaves){
      validar(typeof chave==='string'&&chave.length<=536);
      const partes=chave.split('/');
      validar(partes.length===2&&pastaValida(partes[0])&&idValido(partes[1]));
    }
    return {...b};
  }
  if(action==='buscar'){
    campos(b,['action','busca','de','ate','comAnexo','pagina','estrela','naoLidas','pasta']);
    validar(b.pasta===undefined||pastaValida(b.pasta));
    validar(b.busca===undefined||curta(b.busca,180));
    validar(paginaValida(b.pagina??1));
    for(const k of ['de','ate'])validar(b[k]===undefined||b[k]===''||dataValida(b[k]));
    validar(!b.de||!b.ate||b.de<=b.ate,'Confira o intervalo de datas.');
    for(const k of ['comAnexo','estrela','naoLidas'])validar(b[k]===undefined||typeof b[k]==='boolean');
    return {...b,pagina:b.pagina??1};
  }
  if(['listar','ler','marcar','mover'].includes(action)){
    validar(pastaValida(b.pasta));
    if(action==='listar'){
      campos(b,['action','pasta','pagina']);
      validar(paginaValida(b.pagina));
    }else{
      validar(idValido(b.id));
      const extras=action==='marcar'?['lida','estrela']:action==='mover'?['destino']:[];
      campos(b,['action','pasta','id',...extras]);
      if(action==='mover')validar(pastaValida(b.destino)&&b.destino!==b.pasta&&b.destino!=='rascunhos'&&b.destino!=='enviados');
      if(action==='marcar'){
        validar(extras.some(k=>typeof b[k]==='boolean'));
        validar(extras.every(k=>b[k]===undefined||typeof b[k]==='boolean'));
      }
    }
    return {...b};
  }
  const rascunho=action==='rascunho';
  validar(action==='enviar'||rascunho);
  campos(b,['action','para','cc','cco','assunto','texto','html','anexos','respostaId','respostaPasta',rascunho?'id':'rascunhoId']);
  if(rascunho){
    for(const k of ['para','cc','cco'])validar(b[k]===undefined||curta(b[k],8192));
  }else validarDestinatarios(b);
  const assunto=b.assunto??'',texto=b.texto??'';
  validar(curta(assunto,200)&&(rascunho||assunto.trim()),'Informe um assunto de até 200 caracteres.');
  validar(typeof texto==='string'&&(rascunho||texto.trim())&&texto.length<=50000&&!texto.includes('\0'),'Escreva a mensagem com até 50 mil caracteres.');
  validar(b.html===undefined||(typeof b.html==='string'&&b.html.length<=MAX_HTML_EMAIL&&!b.html.includes('\0')),'Reduza o tamanho das imagens ou da formatação.');
  validar(b.respostaId===undefined||idValido(b.respostaId));
  validar(b.respostaPasta===undefined||(b.respostaId&&pastaValida(b.respostaPasta)));
  validar(b.rascunhoId===undefined||idValido(b.rascunhoId));
  validar(b.id===undefined||idValido(b.id));
  const arquivos=b.anexos??[];
  validar(Array.isArray(arquivos)&&arquivos.length<=MAX_ANEXOS,'Escolha até cinco anexos.');
  let total=0;
  const anexos=arquivos.map(a=>{
    campos(a,['nome','base64']);
    validar(nomeAnexoValido(a.nome),'Confira o nome e o formato do arquivo.');
    const s=a.base64;
    validar(typeof s==='string'&&s.length>0&&s.length%4===0&&s.length<5600000&&!/[^A-Za-z0-9+/=]/.test(s)&&!s.slice(0,-2).includes('=')&&!/=[^=]$/.test(s),'Arquivo inválido ou muito grande.');
    total+=s.length*3/4-(s.endsWith('==')?2:s.endsWith('=')?1:0);
    validar(total<=LIMITE_ANEXOS,'O total dos anexos ultrapassa 4 MB.');
    return {nome:a.nome,base64:s};
  });
  return {...b,para:b.para??'',assunto:rascunho?assunto:assunto.trim(),texto,anexos};
}
