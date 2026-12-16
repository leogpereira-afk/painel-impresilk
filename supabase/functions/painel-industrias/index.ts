// JWT assinado pelo Painel. Chaves do navegador não dão acesso à carteira.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sessaoDoPedido } from "../_shared/cripto.ts";
import { administradorRH, carregarEquipe } from "./rh.mjs";
import { atenderIndustrial } from "./consulta.mjs";
import { versoes } from "./versoes.mjs";

const segredo = Deno.env.get("PAINEL_JWT_SECRET");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => atenderIndustrial(req, {
  autenticar: (pedido: Request) => {
    if (!segredo) throw Error("Sessão indisponível");
    return sessaoDoPedido(pedido, segredo);
  },
  revogado: async (sessao: { sub: string; papel?: string }) => {
    const { data, error } = await sb.rpc("acesso_revogado", {
      p_sistema: "painel", p_sub: sessao.sub, p_papel: String(sessao.papel ?? ""),
    });
    if (error || typeof data !== "boolean") throw Error("Acesso indisponível");
    return data;
  },
  administrador: (login: string) => administradorRH(sb, login),
  carregar: () => carregarEquipe(sb),
  ...versoes(sb),
}));
