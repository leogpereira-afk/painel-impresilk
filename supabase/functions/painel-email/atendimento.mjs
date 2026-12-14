import {enderecoUnico,validarPedidoEmail} from '../_shared/pedido-email.mjs';

const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type',
  'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'private, no-store','Content-Type':'application/json; charset=utf-8',
  'X-Content-Type-Options':'nosniff'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers});
const codigos={
  grande:[413,'A mensagem ultrapassa o limite de leitura ou de anexos.'],
  pasta:[409,'Não foi possível localizar essa pasta na Locaweb.'],
  nome_pasta:[409,'Essa pasta já existe ou usa um nome reservado.'],
  sem_suporte:[409,'Esta conta não permite concluir a operação com segurança. Use o webmail da Locaweb.'],
  conflito:[409,'O rascunho mudou. Atualize a pasta antes de substituir esta versão.'],
  ausente:[404,'A mensagem mudou de pasta ou não está mais disponível. Atualize a lista.'],
  invalido:[400,'Confira os campos e os arquivos dessa mensagem.'],
  indisponivel:[502,'Não foi possível acessar sua caixa na Locaweb. Confira a conexão ou o vínculo com a administração.'],
  envio_incerto:[502,'O servidor não confirmou o envio. Verifique a pasta Enviados antes de tentar de novo.']
};

// Vínculo privado e unívoco. A direção não tem acesso implícito ao correio de um vendedor.
function contaDaSessao(s,config){
  const usuario=s.sub,vendedorId=String(s.vend??'');
  if(typeof usuario!=='string'||!usuario.trim()||!vendedorId.trim())return null;
  let contas;
  try{contas=JSON.parse(config||'[]');}catch{return null;}
  if(!Array.isArray(contas))return null;
  const candidatas=contas.filter(c=>c?.usuario===usuario||String(c?.vendedorId??'')===vendedorId);
  if(candidatas.length!==1)return null;
  const c=candidatas[0];
  if(c.usuario!==usuario||String(c.vendedorId)!==vendedorId||!enderecoUnico(c.email)||
    typeof c.senha!=='string'||!c.senha||/\p{Cc}/u.test(c.senha))return null;
  const email=c.email.toLowerCase();
  if(!email.endsWith('@impresilk.com.br')||contas.some(a=>a!==c&&String(a?.email||'').trim().toLowerCase()===email))return null;
  return {email,senha:c.senha};
}
const MAX_BODY=6800000; // 4 MiB em base64, editor, assinatura e campos de texto.
async function lerCorpo(req){
  if(!req.body||Number(req.headers.get('content-length'))>MAX_BODY)throw Error();
  const fluxo=req.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});
  let corpo='',bytes=0;
  while(true){
    const {value,done}=await fluxo.read();
    if(done)break;
    bytes+=value.length;
    if(bytes>MAX_BODY){await fluxo.cancel();throw Error();}
    corpo+=dec.decode(value,{stream:true});
  }
  return JSON.parse(corpo+dec.decode());
}
export async function atenderEmail(req,{autenticar,configuracao=()=>'',resolver,executar,preferencias,listarCaixas,consultarCaixa}){
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json({erro:'Use POST.'},405);
  const token=req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  let s;
  try{s=token&&await autenticar(token);}catch{return json({erro:'Não foi possível validar a sessão.'},503);}
  if(!s?.sub||!Number.isFinite(s.exp)||s.exp*1000<=Date.now())return json({erro:'Entre novamente no Painel.',semSessao:true},401);
  if(!resolver&&!s.master&&!(Array.isArray(s.perms)&&s.perms.some(p=>p==='*'||p==='orcamentos')))return json({erro:'Acesso ao Comercial não liberado.'},403);
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return json({erro:'Use JSON.'},415);
  let b;
  try{b=await lerCorpo(req);}catch{return json({erro:'Pedido inválido ou muito grande.'},400);}
  // Um login diferente em outra aba não pode enviar o rascunho da conta anterior.
  if(b?.usuarioEsperado!==s.sub)return json({erro:'Sua conta mudou. Reabra o Painel.'},403);
  const delegada=Object.hasOwn(b,'caixaId');
  const negada=()=>json({erro:'Acesso a esta caixa não autorizado.',codigo:'caixa_negada'},403);
  if(b.action==='caixas'){
    if(delegada||Object.keys(b).some(k=>!['action','usuarioEsperado'].includes(k)))return negada();
    if(s.master!==true||!listarCaixas)return json({caixas:[]});
    try{return json({caixas:await listarCaixas(s)});}
    catch{return json({erro:'Não foi possível consultar as caixas.'},503);}
  }
  if(delegada&&(s.master!==true||!consultarCaixa||typeof b.caixaId!=='string'||
    !['pastas','listar','buscar','ler'].includes(b.action)))return negada();
  let conta;
  try{
    conta=delegada?await consultarCaixa(s,b.caixaId,b.action):
      resolver?await resolver(s):contaDaSessao(s,configuracao());
  }catch{return json({erro:'Não foi possível conferir o vínculo de e-mail.'},503);}
  if(delegada&&(!conta||(!conta.pendente&&(conta.somenteLeitura!==true||conta.vinculo!==b.caixaId))))return negada();
  if(!conta)return json({codigo:'sem_vinculo',erro:'Seu e-mail ainda não está vinculado ao Painel.'},403);
  if(conta.pendente)return json({codigo:'ativacao_pendente',erro:'O e-mail está cadastrado. A conexão com a Locaweb aguarda ativação.'},403);
  if(!delegada&&(b.action==='preferencias'||b.action==='silk')&&typeof preferencias==='function'){
    try{return json(await preferencias(conta.vinculo?{...s,vinculo:conta.vinculo}:s,b));}
    catch{return json({erro:'Não foi possível acessar este recurso. Tente novamente.'},503);}
  }
  let pedido;
  try{
    const {usuarioEsperado:_usuarioEsperado,caixaId:_caixaId,...campos}=b;
    pedido=validarPedidoEmail(campos);
  }catch{return json({erro:'Confira os campos, o destinatário e os anexos.'},400);}
  try{
    const r=await executar(conta,pedido);
    switch(pedido.action){
      case 'aviso':
        if(!Number.isSafeInteger(r.naoLidas)||r.naoLidas<0||
          (r.naoLidas===0?r.ultimaNaoLida!==null:!/^\d+:\d+$/.test(r.ultimaNaoLida)))return json({erro:'Aviso indisponível.'},503);
        return json({naoLidas:r.naoLidas,ultimaNaoLida:r.ultimaNaoLida});
      case 'pastas':return json({email:conta.email,pastas:r.pastas});
      case 'criarPasta':return json({pasta:r.pasta});
      case 'marcar':return json({ok:r.ok===true});
      case 'mover':return json({movido:r.movido===true,id:r.id,pasta:r.pasta});
      case 'rascunho':return json({id:r.id,anteriorPreservado:r.anteriorPreservado});
      case 'enviar':return json({enviado:r.enviado===true,copiaSalva:r.copiaSalva===true,
        parcial:r.parcial,recusados:r.recusados,rascunhoPreservado:r.rascunhoPreservado});
      case 'pendencias':return json({mensagens:r.mensagens,mais:!!r.mais,parcial:!!r.parcial});
      case 'buscar':
      case 'listar':return json({email:conta.email,mensagens:r.mensagens,mais:!!r.mais,parcial:r.parcial});
      case 'ler':return json({mensagem:r.mensagem});
      default:return json({erro:'Pedido inválido.'},400);
    }
  }catch(e){
    const codigo=Object.hasOwn(codigos,e?.codigo)?e.codigo:pedido.action==='enviar'?'envio_incerto':'indisponivel';
    const [status,erro]=codigos[codigo];
    return json({erro,codigo},status);
  }
}
