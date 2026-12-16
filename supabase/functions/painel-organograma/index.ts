// A sessão é a do Painel, assinada com sua própria chave. Não existe entrada por token de integração.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sessaoDoPedido } from "../_shared/cripto.ts";
import { atenderOrganograma } from "./consulta.mjs";
import { conferirMapa } from "./modelo.mjs";
import { versoes } from "./versoes.mjs";
import { carregarEquipe } from "./equipe.mjs";

import { administradorRH, gravarGestor } from "./gestor.mjs";
import { vagasDoRH } from "./vagas.mjs";
import { resultadosDoMes } from "./resultados.mjs";

const segredo = Deno.env.get("PAINEL_JWT_SECRET");
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => atenderOrganograma(req, {
  autenticar: (pedido: Request) => {
    if (!segredo) throw Error("Sessão indisponível");
    return sessaoDoPedido(pedido, segredo);
  },
  revogado: async (sessao: { sub: string; papel?: string }) => {
    // Exigir resposta explícita a cada abertura, sem a tolerância de falha de outros módulos.
    const { data, error } = await sb.rpc("acesso_revogado", {
      p_sistema: "painel", p_sub: sessao.sub, p_papel: String(sessao.papel ?? ""),
    });
    if (error || typeof data !== "boolean") throw Error("Acesso indisponível");
    return data;
  },
  carregar: (opcoes: { comFotos: boolean }) => carregarEquipe(sb, opcoes),
  administrador: (login: string) => administradorRH(sb, login),
  alterarGestor: (pedido: unknown, autor: string) => gravarGestor(sb, pedido, autor),
  vagasRH: () => vagasDoRH(sb),
  resultados: (mes: string, documento: unknown) => resultadosDoMes(sb, mes, documento),
  conferirMapa,
  ...versoes(sb),
}));
