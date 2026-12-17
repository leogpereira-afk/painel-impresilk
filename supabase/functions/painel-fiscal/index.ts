import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { normalizarUsuario, sessaoDoPedido } from "../_shared/cripto.ts";
import { atenderFiscal } from "./consulta.mjs";

const segredo = Deno.env.get("PAINEL_JWT_SECRET");
const token = Deno.env.get("PAINEL_TOKEN");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const tabela = "painel_fiscal_meses";

Deno.serve((req: Request) => atenderFiscal(req, {
  token,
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
  senhaProvisoria: async (sub: string) => {
    // A marca pode mudar após a emissão do JWT e não integra o crachá comum.
    const usuario = normalizarUsuario(sub);
    if (!usuario) throw Error("Sessão indisponível");
    const { data: conta, error } = await sb.from("acesso_conta")
      .select("trocar_senha,auth_user_id").eq("usuario", usuario).maybeSingle();
    if (error || (conta !== null && typeof conta?.trocar_senha !== "boolean"))
      throw Error("Conta indisponível");
    if (conta?.trocar_senha) return true;
    if (conta?.auth_user_id) return false;
    // Sem identidade migrada, a direção precisa já ter criado sua conta local.
    const { data: local, error: erroLocal } = await sb.from("painel_contas")
      .select("usuario").eq("usuario", usuario).maybeSingle();
    if (erroLocal) throw Error("Conta indisponível");
    return local?.usuario !== usuario;
  },
  emitentes: async () => {
    const { data, error } = await sb.from("painel_fiscal_emitentes").select("empresa,cnpj");
    if (error || !data) throw Error("Cadastro indisponível");
    return data;
  },
  carregar: async () => {
    const { data, error, count } = await sb.from(tabela)
      .select("empresa,mes,dados,ate,atualizado_em", { count: "exact" })
      .order("mes").order("empresa");
    if (error || !data || count !== data.length) throw Error("Histórico incompleto");
    return data;
  },
  gravar: async (meses: Record<string, unknown>[], atualizado_em: string) => {
    const linhas = meses.map(m => ({ ...m, atualizado_em }));
    const { data, error } = await sb.from(tabela)
      .upsert(linhas, { onConflict: "empresa,mes" }).select("empresa,mes");
    if (error || data?.length !== linhas.length) throw Error("Carga sem confirmação");
  },
}));
