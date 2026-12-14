import {createClient} from '@supabase/supabase-js';
import {verificarJwt,crachaRevogado} from '../_shared/cripto.ts';
import {atenderEmail} from './atendimento.mjs';
import {resolverVinculo,listarCaixas,consultarCaixa} from './vinculo.mjs';
import {preferenciasEmail} from './preferencias.mjs';
import {executarLocaweb} from './locaweb.mjs';

const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const secret=Deno.env.get('PAINEL_JWT_SECRET');
async function autenticar(token:string){
  const sessao=secret?await verificarJwt(token,secret):null;
  if(!sessao||await crachaRevogado(sb,'painel',sessao,true))return null;
  return sessao;
}
Deno.serve(req=>atenderEmail(req,{
  autenticar,
  listarCaixas:(s:Record<string,unknown>)=>listarCaixas(sb,s),
  consultarCaixa:(s:Record<string,unknown>,id:string,acao:string)=>consultarCaixa(sb,s,id,acao,(nome:string)=>Deno.env.get(nome)),
  resolver:(s:Record<string,unknown>)=>resolverVinculo(sb,s,(nome:string)=>Deno.env.get(nome)),
  preferencias:(s:Record<string,unknown>,b:Record<string,unknown>)=>preferenciasEmail(sb,s,b),
  executar:executarLocaweb,
}));
