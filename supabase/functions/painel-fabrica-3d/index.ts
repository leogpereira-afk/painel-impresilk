import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { normalizarUsuario, sessaoDoPedido } from "../_shared/cripto.ts";
import { atenderFabrica, titularAtivo } from "./consulta.mjs";
import { consultarPerfil } from "./perfil.mjs";
import { versao } from "./versao.mjs";

const segredo = Deno.env.get("PAINEL_JWT_SECRET");
const titular = normalizarUsuario(Deno.env.get("PAINEL_AUTH_MASTER_USUARIO") || "leonardo");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth:{persistSession:false,autoRefreshToken:false},
});

Deno.serve((req: Request) => atenderFabrica(req, {
  versao,
  autenticar: (pedido: Request) => segredo ? sessaoDoPedido(pedido, segredo) : null,
  autorizado: (sessao: unknown) => titularAtivo(sb,sessao,titular),
  perfil: (sessao: {sub:string}, chave: string) => consultarPerfil(sb,sessao.sub,chave),
  obter: async () => {
    const {data, error} = await sb.storage.from(versao.bucket).download(versao.arquivo);
    if (error || !data) throw Error('Pacote indisponível');
    return data;
  }
}));
