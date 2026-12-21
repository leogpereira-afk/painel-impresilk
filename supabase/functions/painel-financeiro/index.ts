import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { normalizarUsuario, sessaoDoPedido } from "../_shared/cripto.ts";
import { atenderFinanceiro } from "./consulta.mjs";

const segredo = Deno.env.get("PAINEL_JWT_SECRET");
const usuarioDirecao = normalizarUsuario(Deno.env.get("PAINEL_AUTH_MASTER_USUARIO") || "leonardo");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
Deno.serve((req: Request) => atenderFinanceiro(req, {
  sb, usuarioDirecao,
  autenticar: (pedido: Request) => segredo ? sessaoDoPedido(pedido, segredo) : null,
}));
