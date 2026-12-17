// JWT próprio do Painel. Este serviço nunca recebe um caminho de arquivo do navegador.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sessaoDoPedido } from "../../functions/_shared/cripto.ts";
import { atender } from "./acesso.mjs";

const senha = Deno.env.get("PAINEL_JWT_SECRET");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false }
});
Deno.serve((req: Request) => atender(req, {
  autenticar: (pedido: Request) => {
    if (!senha) throw Error("Autenticação indisponível");
    return sessaoDoPedido(pedido, senha);
  },
  revogado: async (s: {sub: string; papel?: string}) => {
    const { data, error } = await sb.rpc("acesso_revogado", {
      p_sistema: "painel", p_sub: s.sub, p_papel: String(s.papel ?? "")
    });
    if (error || typeof data !== "boolean") throw Error("Acesso indisponível");
    return data;
  },
  assinar: async (nome: string, segundos: number) => {
    const { data, error } = await sb.storage.from("painel-ecommerce").createSignedUrl(nome, segundos);
    if (error || !data?.signedUrl) throw Error("Arquivo indisponível");
    return data.signedUrl;
  },
}));
