// O cron interno e o carregador autenticado verificam as mesmas seis fontes.
// Não escreve nem remove registros de ordens, títulos ou cadastros.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {vigiarCache} from "../_shared/vigia-cache.ts";
const sb=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const TOKEN=Deno.env.get("PAINEL_TOKEN") || "";
const resposta=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return resposta({erro:"Use POST."},405);
 if(!TOKEN || req.headers.get("x-token")!==TOKEN)return resposta({erro:"Não autorizado."},401);
 const corpo=await req.json().catch(()=>null);
 // A checagem executada pelo próprio Actions usa "vigiar" e não dispara outra execução.
 try {return resposta(await vigiarCache(sb,corpo?.action==='agendar'));}
 catch(e) {return resposta({ok:false,erro:(e as Error).message},503);}
});
