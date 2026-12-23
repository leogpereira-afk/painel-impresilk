import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { verificarJwt, crachaRevogado } from '../_shared/cripto.ts';
import { acessoAtual, executarPcp, ErroPcp } from './fila.mjs';

const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const secret=Deno.env.get('PAINEL_JWT_SECRET')||'';
const headers={
  'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type',
  'Access-Control-Allow-Methods':'POST,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store',
};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});

Deno.serve(async (req:Request)=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json({erro:'Use POST.'},405);
  try {
    const token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    const sessao=token&&secret?await verificarJwt(token,secret):null;
    if(!sessao?.sub||!Number.isFinite(sessao.exp)||sessao.exp<=Date.now()/1000||sessao.trocarSenha||
      await crachaRevogado(sb,'painel',sessao,true)){
      return json({erro:'Entre novamente no Painel.',semSessao:true},401);
    }
    const raw=await req.text();
    if(raw.length>1020000)return json({erro:'Solicitação muito grande.'},413);
    let pedido;
    try { pedido=JSON.parse(raw); } catch { return json({erro:'Pedido inválido.'},400); }
    if(raw.length>10000&&pedido?.action!=='anexar')return json({erro:'Solicitação muito grande.'},413);
    const acesso=await acessoAtual(sb,sessao);
    return json(await executarPcp(sb,acesso,pedido));
  } catch(error) {
    if(error instanceof ErroPcp)return json({erro:error.message},error.status);
    return json({erro:'PCP indisponível. Tente novamente.'},503);
  }
});
