import { escopoCobranca, escopoPublico } from '../_shared/cobranca-acesso.ts';
import { recortarCobrancas } from '../_shared/cobranca-escopo.mjs';
import { projetarCobranca } from "../_shared/cobranca-projecao.mjs";
import {escopoLegado, contextoComercial} from '../_shared/comercial-contexto.ts';
import {pertence,gestorComercial} from '../_shared/comercial.mjs';
import { financeiroDasOS as financeiroDasOSCompartilhado } from "../_shared/financeiro-os.ts";
// A mesma leitura sustenta a conciliação e a escolha das linhas autorizadas.
async function conciliar(pedidos:Set<string>, ids:string[], sinalizarRevisao:boolean) {
  const [rec,pag] = await Promise.all([lerCacheComData('recebiveis'),lerCacheComData('recebidos_os')]);
  const f = await financeiroDasOSCompartilhado(pedidos,ids,{sb,sinalizarRevisao,
    lerCacheComData: async chave => chave==='recebiveis' ? rec : pag,
  });
  return {f, recebiveis:rec.valor, recebidos:pag.valor.titulos};
}
// ============================================================================
// painel-dados — leituras do Painel (substitui contas-atrasadas.js,
// fluxo-caixa.js, produtos.js e orcamentos.js)
//
// As quatro faziam a MESMA coisa: conferir o cracha, ler uma chave do cache e
// devolver { itens, atualizadoEm }. Viraram uma function com ?modulo=, porque
// quatro copias do mesmo porteiro sao quatro lugares para ele sair diferente.
//
// O cache e preenchido por FORA (GitHub Actions -- ver .github/workflows/
// cache-mubisys.yml). Aqui so se le: resposta instantanea, e a normalizacao dos
// campos continua vivendo em quem carrega.
//
// PORTEIRO FAIL-CLOSED: sem PAINEL_JWT_SECRET no ambiente, tudo trava em vez de
// liberar. Um painel financeiro fora do ar e um problema; um painel financeiro
// aberto e outro bem maior. (Antes do porteiro, qualquer um com o endereco lia
// 225 titulos, 1.479 O.S e 2.545 orcamentos -- conferido em 2026-07-22.)
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verificarJwt, crachaRevogado } from "../_shared/cripto.ts";
import { consultarPesquisaLicitacoes, selecionarConsultaLicitacoes } from "../_shared/licitacoes-pesquisa.mjs";
import { processarExecucaoLicitacoes, CHAVE_DISPARO_LICITACOES } from "../_shared/licitacoes-execucao.mjs";
import { cabecalhosCors } from "../_shared/cors-painel.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const JWT_SECRET = Deno.env.get("PAINEL_JWT_SECRET") ?? "";

// Opcional: token do GitHub com permissao de Actions. Se existir, uma leitura
// com cache velho dispara a recarga (auto-cura). Sem ele, vale so o agendamento
// -- que e o caso normal. A auto-cura existe porque um agendamento ja congelou
// por 11 horas e ninguem percebeu ate abrir o painel.

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const corsDe = (req: Request) => cabecalhosCors(req, {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
});
const jsonDe = (req: Request, corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...corsDe(req), "content-type": "application/json", "cache-control": "private, no-store" } });

// Porteiro: cracha valido E permissao para o modulo pedido.
/* `modulo` aceita UMA lista porque a mesma fonte serve a mais de um modulo. As
   ordens de servico sao o caso: quem tem "permutas" precisa delas para escolher
   as O.S. que entram na permuta, e quem tinha "produtos" ja as lia. Sem isso, a
   tela de Permutas abriria vazia para todo mundo que nao e direcao -- e o store
   trata 403 como "fonte negada", em SILENCIO, entao o defeito nao apareceria
   como erro: apareceria como cliente nenhum na lista. */
async function exigirSessao(req: Request, modulo: string | string[], estrito = false) {
  const json = (corpo: unknown, status = 200) => jsonDe(req, corpo, status);
  if (!JWT_SECRET) {
    console.error("painel-dados: PAINEL_JWT_SECRET ausente -- recusando tudo (fail-closed)");
    return { resposta: json({ erro: "Login nao configurado no servidor." }, 503) };
  }
  const m = String(req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  const s = m ? await verificarJwt(m[1], JWT_SECRET) : null;
  /* Cracha revogado sai pela MESMA porta da sessao ausente: 401 com semSessao,
     que e o sinal que faz o cliente deslogar sozinho. Antes isto devolvia
     `null`, e o `g.resposta` de cada ramo estourava TypeError -- fechava a
     porta (o 500 nao entrega dado), mas o navegador ficava preso numa tela de
     erro generico com um cracha que ja nao vale, sem nunca voltar ao login. */
  if (s && await crachaRevogado(sb, "painel", s, estrito)) {
    return { resposta: json({ erro: "Seu acesso foi encerrado.", semSessao: true }, 401) };
  }
  if (!s) return { resposta: json({ erro: "Entre no sistema.", semSessao: true }, 401) };
  const perms: string[] = s.perms || [];
  const aceitos = Array.isArray(modulo) ? modulo : [modulo];
  // Lista VAZIA = qualquer cracha valido serve (a saude da carga, por
  // exemplo). Sem esta linha, `[]` cairia no `some` que e sempre falso e a
  // porta nasceria fechada para todo mundo, master inclusive.
  const pode = aceitos.length === 0 || s.master === true || perms.includes("*") ||
               aceitos.some((x) => perms.includes(x));
  if (!pode) return { resposta: json({ erro: "Voce nao tem acesso a este modulo." }, 403) };
  return { sessao: s };
}

const lerCache = async (chave: string) => {
  const { data } = await sb.from("painel_cache").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? null;
};

/* O MESMO valor, mais a data em que ELE foi gravado.
   Funcao separada de proposito: mudar a forma de retorno do `lerCache` quebraria
   em silencio tres chamadas (a resposta usa status.em; o fluxo mensal le
   mensal.em; e `dsoHist` iria embrulhado, sendo que o front faz
   `Array.isArray(body.dsoHist)` e descartaria a curva inteira sem erro nenhum).

   POR QUE ISTO IMPORTA: os cinco modulos devolviam o carimbo GLOBAL, lido da
   chave `status`, que ganha data nova em todo ciclo em que ALGUMA fonte veio.
   A fonte que falhou ficava com o dado velho e o carimbo novo -- carga parcial
   aparecia como verde. A coluna certa sempre existiu (`painel_cache
   .atualizado_em`, escrita em todo upsert) e era descartada no `select`. */
const lerCacheComData = async (chave: string): Promise<{ valor: any; em: string | null }> => {
  const { data } = await sb
    .from("painel_cache").select("valor, atualizado_em").eq("chave", chave).maybeSingle();
  return { valor: data?.valor ?? null, em: data?.atualizado_em ?? null };
};

// A conferência periódica independe de alguém abrir esta tela. Não consultar
// o estado das seis fontes nem gravar metadados a cada leitura do painel.
const PRECISA_AQUECER = {
  preparando: true,
  erro: "Cache do Mubisys ainda nao aquecido. Aguarde uns 2 minutos.",
};

/* PAGO × EM ABERTO POR O.S. -- o recorte que Campanhas (osFinanceiro) e Vendas
   em aberto (vendasEmAberto) pedem. Uma função só, para as duas portas nunca
   discordarem sobre o que está pago: a régua copiada sai de sincronia calada.
   A CONTA (estado de cada O.S., tolerância) mora em src/lib/calc/financeiroOS.js,
   onde tem teste; aqui é o recorte e o rateio. */

Deno.serve(async (req: Request) => {
  const json = (corpo: unknown, status = 200) => jsonDe(req, corpo, status);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsDe(req) });

  const url = new URL(req.url);
  const modulo = url.searchParams.get("modulo") ?? "";
  const parte = url.searchParams.get("parte") ?? "pagar";

  try {
    switch (modulo) {
      case "licitacoes-execucao": {
        const g = await exigirSessao(req, "licitacoes", true);
        if (g.resposta) return g.resposta;
        if (!["GET", "POST"].includes(req.method)) return json({ erro: "Esta operação aceita somente GET ou POST." }, 405);
        const direcao = (sessao: any) => sessao?.master === true || (sessao?.perms || []).includes("*");
        if (req.method === "POST" && !direcao(g.sessao)) return json({ erro: "Somente a Direção pode iniciar uma pesquisa." }, 403);
        const confirmarAcesso = async () => {
          const atual = await exigirSessao(req, "licitacoes", true);
          if (atual.resposta) throw { resposta: atual.resposta };
          if (req.method === "POST" && !direcao(atual.sessao)) throw { resposta: json({ erro: "Somente a Direção pode iniciar uma pesquisa." }, 403) };
        };
        const meta = {
          async ler() {
            const { data, error } = await sb.from("painel_meta").select("valor,atualizado_em").eq("chave", CHAVE_DISPARO_LICITACOES).maybeSingle();
            if (error) throw new Error("Não foi possível consultar a solicitação anterior de pesquisa.");
            return data;
          },
          async reservar(anterior: any, valor: any) {
            const registro = { chave: CHAVE_DISPARO_LICITACOES, valor, atualizado_em: valor.em };
            if (!anterior) {
              const { error } = await sb.from("painel_meta").insert(registro);
              if (error?.code === "23505") return false;
              if (error) throw new Error("Não foi possível reservar a solicitação de pesquisa.");
              return true;
            }
            // Compare-and-set: duas requisições não podem reservar a mesma versão.
            const { data, error } = await sb.from("painel_meta").update(registro).eq("chave", CHAVE_DISPARO_LICITACOES).eq("atualizado_em", anterior.atualizado_em).select("chave").maybeSingle();
            if (error) throw new Error("Não foi possível reservar a solicitação de pesquisa.");
            return !!data;
          },
          async registrar(reserva: any, valor: any) {
            const { data, error } = await sb.from("painel_meta").update({ valor }).eq("chave", CHAVE_DISPARO_LICITACOES).eq("valor->>solicitacaoId", reserva.solicitacaoId).select("chave").maybeSingle();
            if (error) throw new Error("Não foi possível confirmar o registro da solicitação de pesquisa.");
            return !!data;
          },
        };
        try {
          const resultado = await processarExecucaoLicitacoes({ method: req.method, token: Deno.env.get("PAINEL_GH_ACTIONS_TOKEN") || Deno.env.get("GITHUB_TOKEN") || "", repo: Deno.env.get("PAINEL_GH_REPO") || "leogpereira-afk/painel-impresilk", meta, confirmarAcesso });
          await confirmarAcesso();
          return new Response(JSON.stringify({ ...resultado, podeIniciar: direcao(g.sessao) }), { status: req.method === "POST" ? 202 : 200, headers: { ...corsDe(req), "content-type": "application/json", "cache-control": "no-store" } });
        } catch (e) {
          if (e?.resposta) return e.resposta;
          // Uma falha de transporte também não devolve dados a crachá revogado.
          try { await confirmarAcesso(); } catch (acesso) { return acesso.resposta; }
          return json({ estado: "falhou", erro: e?.message || "A execução da pesquisa não foi confirmada." }, e?.status || 503);
        }
      }

      case "licitacoes": {
        const g = await exigirSessao(req, "licitacoes", true);
        if (g.resposta) return g.resposta;
        if (req.method !== "GET") return json({ erro: "Esta consulta aceita somente GET." }, 405);
        // A fonte é o mesmo acervo público do BotImpresilk, em outro projeto.
        // O segredo dedicado nunca vai ao navegador; nenhuma consulta ao ERP,
        // escrita ou pesquisa nova é feita por esta leitura.
        let pesquisa, falha;
        try {
          const selecao = selecionarConsultaLicitacoes(url.searchParams);
          pesquisa = await consultarPesquisaLicitacoes({ token: Deno.env.get("LICITACOES_PAINEL_TOKEN") ?? "", ...selecao });
        } catch (e) {
          falha = e;
        }
        // Revogação durante a consulta também impede a entrega. A conferência
        // estrita evita reutilizar o cache de revogação de sessenta segundos.
        const atual = await exigirSessao(req, "licitacoes", true);
        if (atual.resposta) return atual.resposta;
        if (falha) return json({ erro: (falha as Error).message }, falha.status || 503);
        return new Response(JSON.stringify(pesquisa), { headers: { ...corsDe(req), "content-type": "application/json", "cache-control": "no-store" } });
      }

      case "contas-atrasadas": {
        const g = await exigirSessao(req, "contas-atrasadas", true);
        if (g.resposta) return g.resposta;
        const acesso = await escopoCobranca(sb,g.sessao);
        if (acesso.tipo==='individual') {
          const [rec,os] = await Promise.all([lerCacheComData("recebiveis"),lerCache("ordens")]);
          if (!Array.isArray(rec.valor)||!Array.isArray(os)) return json(PRECISA_AQUECER,503);
          const propria = recortarCobrancas({...acesso,ordens:os,recebiveis:rec.valor});
          return json({itens:propria.recebiveis,atualizadoEm:rec.em,dsoHist:[],escopoCobranca:escopoPublico(acesso)});
        }
        const [rec, dsoHist] = await Promise.all([
          lerCacheComData("recebiveis"), lerCache("dso_hist"),
        ]);
        if (!Array.isArray(rec.valor)) return json(PRECISA_AQUECER, 503);
        // Em carga parcial status.em pode ser de outra fonte.
        return json({ itens: rec.valor, atualizadoEm: rec.em, dsoHist: dsoHist ?? [], escopoCobranca:escopoPublico(acesso) });
      }

      case "fluxo-caixa": {
        const g = await exigirSessao(req, "fluxo-caixa");
        if (g.resposta) return g.resposta;

        // Realizado mes a mes: forma diferente (por ano), responde separado.
        if (parte === "mensal") {
          const [mensal, status] = await Promise.all([lerCache("fluxo_mensal"), lerCache("status")]);
          // Ainda nao rodou a carga do realizado: nao e erro, so nao ha historico.
          if (!mensal) return json({ anos: {}, disponiveis: [], atualizadoEm: null, preparando: true });
          return json({
            anos: mensal.anos ?? {},
            disponiveis: mensal.disponiveis ?? [],
            atualizadoEm: mensal.em ?? status?.em ?? null,
          });
        }

        const [fonte, status] = await Promise.all([
          lerCacheComData(parte === "bancos" ? "bancos" : "pagar"), lerCache("status"),
        ]);
        if (!fonte.valor) return json(PRECISA_AQUECER, 503);
        return json({ itens: fonte.valor, atualizadoEm: fonte.em ?? status?.em ?? null });
      }

      case "produtos": {
        // "produtos" e modulo APOSENTADO (ver APOSENTADOS em src/lib/modulos.js):
        // ninguem consegue mais receber esse id, entao na pratica so master/`*`
        // carregava as ordens. "permutas" e o modulo vivo que precisa delas.
        const g = await exigirSessao(req, ["produtos", "permutas", "campanhas"],true);
        if (g.resposta) return g.resposta;
        const acesso = await escopoCobranca(sb,g.sessao);
        const os = await lerCacheComData("ordens");
        if (!Array.isArray(os.valor)) return json(PRECISA_AQUECER, 503);
        const itens = acesso.tipo==='geral' ? os.valor : recortarCobrancas({...acesso,ordens:os.valor,recebiveis:[]}).ordens;
        return json({ itens, atualizadoEm: os.em, escopoCobranca:escopoPublico(acesso) });
      }

      /* A BUSCA DE O.S. DA TELA DE PERMUTAS.
         Le a TABELA `painel_ordens`, nao o cache. O cache guarda 2025 em
         diante num vetor JSON que viaja inteiro no login; o historico desde
         2020 sao ~19.500 O.S. e ~10 MB, e nao pode entrar nesse caminho -- o
         painel abre com 85 kB e isso o multiplicaria por cem para todo mundo
         por causa de uma tela que so a direcao usa.

         Aqui desce SO o que foi pedido: os clientes que casam com o que a
         pessoa digitou, ou as O.S. de um cliente escolhido. */
      case "ordensBusca": {
        const g = await exigirSessao(req, ["permutas", "campanhas"]);
        if (g.resposta) return g.resposta;
        const url = new URL(req.url);
        const desde = String(url.searchParams.get("desde") ?? "").slice(0, 10);
        /* 100 CLIENTES, NAO 20 -- e o corte DEIXOU DE SER MUDO. A campanha
           "Politica 2024 - Prefeito" tem 30 candidaturas ligadas (prefeito +
           vereadores de uma eleicao municipal e assim); o slice(0,20) antigo
           descartava as chaves 21+ EM SILENCIO: o Leo ligava o candidato,
           marcava as O.S., e elas "nao ficavam no sistema" -- estavam gravadas,
           mas a busca nunca mais as trazia. Limite calado e o defeito de
           familia da casa (a lista de modulos ja custou dois dias). Se um dia
           passar de 100, o retorno DIZ quantos cortou e a tela avisa. */
        const todasChaves = String(url.searchParams.get("clientes") ?? "")
          .split("|").map((x) => x.trim()).filter(Boolean);
        /* 200 a pedido do dono (23/08): a Politica 2024 ja chegou a 30
           candidaturas e ha campanhas maiores por vir. O aviso de corte
           continua valendo acima disso. */
        const clientes = todasChaves.slice(0, 200);
        const clientesCortados = todasChaves.length - clientes.length;
        const termo = String(url.searchParams.get("termo") ?? "").trim().slice(0, 80);
        /* ATE QUANDO. A campanha tem inicio E FIM -- uma eleicao acaba em
           outubro, e a O.S. de dezembro para o mesmo cliente e outra venda.
           Sem o corte de cima, a lista de escolher trazia a carteira inteira
           do candidato desde o inicio do ano ate hoje. */
        const ate = String(url.searchParams.get("ate") ?? "").slice(0, 10);
        /* OS ITENS SO DESCEM QUANDO PEDIDOS (`itens=1`). A lista de escolher
           mostra numero, cliente e valor -- carregar os itens de 2.000 O.S.
           para isso multiplicaria a resposta por dez sem ninguem olhar. Quem
           pede e o ranking de produtos da campanha aberta, que trabalha sobre
           dezenas de O.S. ja marcadas. */
        const comItens = url.searchParams.get("itens") === "1";
        const COLUNAS = "id, numero, cliente, cnpj, data, valor, bruto, desconto";
        const colunas = comItens ? `${COLUNAS}, itens` : COLUNAS;

        /* POR ID: as O.S. que as permutas ja aceitaram, para a tela de abertura
           poder conferir TODOS os saldos contra o ERP de uma vez. Sem isto ela
           mostraria a soma congelada e teria de admitir que nao conferiu --
           com a lista aberta na frente, e a hora em que uma O.S. cancelada
           precisa aparecer. */
        /* O TETO DE 1.000 E DO SERVIDOR, nao do codigo. O PostgREST deste
           projeto esta com `max_rows: 1000` (conferido na Management API):
           `.limit(2000)` era cortado em 1.000 e o aviso `linhasNoTeto`, que
           so disparava em 2.000, NUNCA disparava -- corte mudo com cara de
           corte falante, que e pior que nao ter aviso. A saida e paginar:
           trazer de 1.000 em 1.000 ate acabar, com um teto declarado. */
        const PAGINA = 1000;
        const TETO = 6000;
        const buscarTudo = async (monta: (de: number, ate: number) => any) => {
          const linhas: any[] = [];
          for (let de = 0; de < TETO; de += PAGINA) {
            const { data, error } = await monta(de, de + PAGINA - 1);
            if (error) throw new Error(error.message);
            const lote = data ?? [];
            linhas.push(...lote);
            if (lote.length < PAGINA) return { linhas, noTeto: false };
          }
          return { linhas, noTeto: true };
        };

        const idsTodos = String(url.searchParams.get("ids") ?? "")
          .split("|").map((x) => x.trim()).filter(Boolean);
        // O `.in()` tambem nao pode ficar sem limite: URL gigante estoura no
        // proxy antes de chegar ao banco. 500 por vez, sem descartar nada.
        const ids = idsTodos.slice(0, 5000);
        if (ids.length) {
          const itens: any[] = [];
          for (let i = 0; i < ids.length; i += 500) {
            const fatia = ids.slice(i, i + 500);
            const { linhas } = await buscarTudo((de, ate) =>
              sb.from("painel_ordens").select(colunas).in("id", fatia).range(de, ate));
            itens.push(...linhas);
          }
          return json({
            itens,
            // Quantos ids nem chegaram a ser perguntados: sem isto, a O.S. de
            // numero 5.001 aparecia como "sumiu do ERP".
            ...(idsTodos.length > ids.length ? { idsCortados: idsTodos.length - ids.length } : {}),
          });
        }

        // Com clientes escolhidos: as O.S. DELES. Sem clientes: a lista de
        // nomes que casam com o termo, para a pessoa escolher.
        if (clientes.length) {
          const { linhas, noTeto } = await buscarTudo((de, ate2) => {
            let q = sb.from("painel_ordens")
              .select(colunas)
              .in("cliente_chave", clientes)
              .order("data", { ascending: false })
              .range(de, ate2);
            if (/^\d{4}-\d{2}-\d{2}$/.test(desde)) q = q.gte("data", desde);
            if (/^\d{4}-\d{2}-\d{2}$/.test(ate)) q = q.lte("data", ate);
            return q;
          });
          return json({
            itens: linhas,
            // Bater no teto (6.000 linhas, paginadas de 1.000) nao pode ser
            // silencioso: e a diferenca entre "esses clientes nao tem mais
            // O.S." e "ha mais e eu nao trouxe".
            ...(clientesCortados > 0 ? { clientesCortados } : {}),
            ...(noTeto ? { linhasNoTeto: true } : {}),
          });
        }

        /* ATE ONDE O PAINEL TEM O.S. GUARDADA.
           Vai junto com toda resposta porque sem isso a tela nao consegue
           distinguir "esse cliente nao tem O.S. nesse periodo" de "o painel
           ainda nao foi buscar esse periodo no ERP" -- e as duas aparecem
           iguais: lista vazia. A permuta pode procurar desde 2018; se a carga
           do historico so trouxe 2025, a tela precisa DIZER isso em vez de
           deixar a direcao concluir que o cliente nunca comprou. */
        if (url.searchParams.get("cobertura") === "1") {
          const { data, error } = await sb.rpc("painel_ordens_cobertura");
          if (error) throw new Error(error.message);
          /* QUANTAS O.S. JA TEM ITEM GRAVADO. Vai junto porque um ranking de
             produtos VAZIO tem duas causas opostas -- "essas O.S. nao tem item"
             e "a carga ainda nao passou por elas" -- e as duas aparecem iguais
             na tela. Medicao que da zero pode ser "nao cheguei la": ja reportei
             o sistema mais pesado da casa como o mais leve por nao distinguir. */
          const { data: it } = await sb.rpc("ordens_cobertura_itens");
          return json({ cobertura: { ...(data?.[0] ?? {}), itens: it?.[0] ?? null } });
        }

        if (termo.length < 2) return json({ clientes: [] });
        /* Agrupar por cliente e somar no banco. Trazer as linhas e agrupar
           aqui obrigaria a puxar a carteira inteira de cada nome que casa --
           um "a" traria as vinte mil. */
        const { data, error } = await sb.rpc("painel_ordens_clientes", {
          p_termo: termo,
          p_desde: /^\d{4}-\d{2}-\d{2}$/.test(desde) ? desde : null,
          /* O FIM TAMBEM CORTA AQUI. Sem isto o "12 O.S. · R$ 84.000" ao lado
             do nome contava o que o cliente comprou DEPOIS do evento, enquanto
             a lista de O.S. logo abaixo ja cortava -- duas reguas para o mesmo
             periodo na mesma tela. */
          p_ate: /^\d{4}-\d{2}-\d{2}$/.test(ate) ? ate : null,
        });
        if (error) throw new Error(error.message);
        return json({ clientes: data ?? [] });
      }

      case "orcamentos": {
        const g = await exigirSessao(req, "orcamentos");
        if (g.resposta) return g.resposta;
        const [orc, status] = await Promise.all([lerCacheComData("orcamentos"), lerCache("status")]);
        if (!orc.valor) return json(PRECISA_AQUECER, 503);
        const escopo=await escopoLegado(sb,g.sessao);
        return json({ itens: orc.valor.filter((o:any)=>pertence(o,escopo)), atualizadoEm: orc.em ?? status?.em ?? null });
      }

      /* Os vendedores REAIS do ERP, para a tela de Configuracoes oferecer a
         lista em vez de digitacao livre. Um espaco a mais no nome criava uma
         linha zerada para sempre no funil -- "vendedor sem venda" que nao
         existe. So quem calibra (modulo configuracoes) precisa disto. */
      case "vendedoresErp": {
        const g = await exigirSessao(req, "configuracoes");
        if (g.resposta) return g.resposta;
        const { data, error } = await sb.rpc("painel_vendedores");
        if (error) throw new Error(error.message);
        return json({ vendedores: (data ?? []).map((v: any) => ({ nome: v.vendedor, orcamentos: Number(v.orcamentos) })) });
      }

      /* A ABA "ANOS" -- o padrao de consumo, automatico. Nada de marcar O.S.
         uma a uma: a base INTEIRA (painel_ordens, 2020 ate hoje) e somada no
         banco e desce um panorama de ~80 linhas (mes, valor, O.S., clientes,
         e a fatia ACUMULADA de campanha). O detalhe de um mes -- quem comprou
         e o que foi vendido -- so desce quando o mes e aberto. */
      case "anosPanorama": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        /* A REGUA DA COBERTURA VIAJA JUNTO. Mes sem linha so e "vendeu zero"
           DENTRO da regua: do inicio da varredura (a mesma funcao que a carga
           usa) ate o dia da ultima carga DA FONTE DAS ORDENS -- o carimbo
           global `status.em` fica verde mesmo quando so outra fonte veio.
           Fora dela, o painel nao tem o mes, e afirmar zero seria mentira. */
        const [pan, regua, cob] = await Promise.all([
          sb.rpc("painel_anos_panorama"),
          sb.rpc("permutas_historico_desde"),
          sb.rpc("painel_ordens_cobertura"),
        ]);
        if (pan.error) throw new Error(pan.error.message);
        const linhas = (pan.data ?? []).map((m: any) => ({
          ano: m.ano, mes: m.mes, valor: Number(m.valor), os: Number(m.os),
          clientes: Number(m.clientes),
          valorCampanha: Number(m.valor_campanha), osCampanha: Number(m.os_campanha),
        }));
        /* ATE ONDE A TABELA FOI CARREGADA -- carimbo da PROPRIA tabela, nao
           do cache `ordens`, que e outra fonte com outra cadencia. Dia LOCAL
           da casa (UTC-3): carga de 23h e do dia em que rodou, nao do dia
           seguinte em UTC -- na virada do mes isso mudaria a regua. */
        const linhaCob = Array.isArray(cob.data) ? cob.data[0] : cob.data;
        const carregado = linhaCob?.carregado_em ?? null;
        const ate = carregado
          ? new Date(new Date(carregado).getTime() - 3 * 3600000).toISOString().slice(0, 10)
          : null;
        /* O INICIO DA COBERTURA E A MAIS ANTIGA DAS DUAS DATAS: a regua da
           varredura e a primeira O.S. guardada. So a regua deixava a aba
           refem da permuta mais antiga (mexer no `desde` dela escondia 64
           meses e R$ 22,5 milhoes -- provado no banco); so o min(data) faria
           janeiro de 2020, varrido e sem venda, parecer mes que o painel nao
           tem. A menor das duas responde certo nos dois casos. */
        const primeiraOS = linhaCob?.desde ?? null;
        const desde = [regua.data, primeiraOS].filter(Boolean).sort()[0] ?? null;
        return json({
          // mes=null e a linha do ANO (o distinct de clientes que a soma dos
          // meses nao da); as demais sao os meses.
          meses: linhas.filter((l: any) => l.mes),
          anos: linhas.filter((l: any) => !l.mes).map(({ mes: _m, ...resto }: any) => resto),
          cobertura: { desde, ate },
        });
      }

      case "anosMes": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const mes = String(url.searchParams.get("mes") ?? "");
        // Formato estrito: o parametro vai direto ao filtro do banco.
        if (!/^\d{4}-\d{2}$/.test(mes)) return json({ erro: "Mes invalido (use AAAA-MM)." }, 400);
        const { data, error } = await sb.rpc("painel_anos_mes", { p_mes: mes });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      /* O MES-CALENDARIO: os produtos de TODOS os janeiros (ou fevereiros...)
         comparados por ano -- e a recorrencia diz se o comportamento se
         repete. `semCampanha=1` tira as O.S. marcadas nas campanhas, senao
         agosto/setembro seriam so material de eleicao. */
      case "anosMesCal": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const n = Number(url.searchParams.get("n"));
        if (!Number.isInteger(n) || n < 1 || n > 12) return json({ erro: "Mes invalido (use 1 a 12)." }, 400);
        const { data, error } = await sb.rpc("painel_anos_mes_cal", {
          p_n: n,
          p_sem_campanha: url.searchParams.get("semCampanha") === "1",
        });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      /* O ALARME DA CARGA, que ate agora nao tinha porta: o vigia (pg_cron,
         de hora em hora) escrevia `carga_alarme` no cache e NINGUEM lia --
         nem tela, nem function. Vigia que ninguem ouve e metade de vigia.
         Qualquer sessao pode ler: e sinal de saude do painel, nao dado de
         negocio, e a Home da direcao e quem mostra. */
      case "carga": {
        const g = await exigirSessao(req, []);
        if (g.resposta) return g.resposta;
        const [alarme, status] = await Promise.all([lerCache("carga_alarme"), lerCache("status")]);
        /* CARGA DEGRADADA TAMBEM E NOTICIA. A carga marca `parcial` e lista o
           que falhou quando uma fonte cai, mas isso ficava so na tabela: no
           dia 24/08 o catalogo do ERP estava fora ha horas -- item novo
           entrando sem categoria (45 em agosto contra 0 em maio) -- e nenhuma
           tela dizia nada. */
        return json({
          alarme: alarme?.parado ? alarme : null,
          degradada: status?.parcial
            ? { em: status.em ?? null, fontes: status.fontesQueFalharam ?? [] }
            : null,
        });
      }

      /* AS TRES ABAS DE ANALISE DE VENDAS (vendedores, clientes, produtos).
         Mesmo dono da aba Anos: modulo campanhas, agregacao no banco, corte
         falante. Parametros validados aqui porque vao direto ao SQL. */
      case "vendedoresPanorama": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const { data, error } = await sb.rpc("painel_vendedores_panorama");
        if (error) throw new Error(error.message);
        return json({
          linhas: (data ?? []).map((v: any) => ({
            ano: v.ano, vendedor: v.vendedor, valor: Number(v.valor),
            os: Number(v.os), clientes: Number(v.clientes),
          })),
        });
      }

      case "vendedorDetalhe": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const vendedor = String(url.searchParams.get("vendedor") ?? "").slice(0, 80);
        if (!vendedor) return json({ erro: "Vendedor vazio." }, 400);
        const ano = String(url.searchParams.get("ano") ?? "");
        const { data, error } = await sb.rpc("painel_vendedor_detalhe", {
          p_vendedor: vendedor,
          p_ano: /^\d{4}$/.test(ano) ? ano : null,
        });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      case "clientesAbc": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const ano = String(url.searchParams.get("ano") ?? "");
        const { data, error } = await sb.rpc("painel_clientes_abc", {
          p_ano: /^\d{4}$/.test(ano) ? ano : null,
        });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      case "crm": {
        const g = await exigirSessao(req, "orcamentos");
        if (g.resposta) return g.resposta;
        const { data, error } = await sb.from("painel_cache").select("valor, atualizado_em").eq("chave", "crm_funil").maybeSingle();
        if (error) return json({ erro: "Não foi possível ler o CRM." }, 503);
        if (!data?.valor?.completo) return json({ erro: "A primeira carga do CRM ainda não foi concluída." }, 503);
        const escopo=await escopoLegado(sb,g.sessao);
        return json({ grupos: data.valor.grupos, cards: data.valor.cards.filter((c:any)=>pertence(c,escopo,"responsavel")), escopo: "ATIVO", atualizadoEm: data.atualizado_em });
      }
      case "cliente360": {
        const g = await exigirSessao(req, "orcamentos");
        if (g.resposta) return g.resposta;
        const id = String(url.searchParams.get("id") ?? "");
        if (!/^[1-9]\d{0,15}$/.test(id)) return json({ erro: "Cliente inválido." }, 400);
        let clienteAutorizado:any=null;
        if(!gestorComercial(g.sessao)) {
          const ctx=await contextoComercial(sb,g.sessao);
          clienteAutorizado=ctx.clientes.find((c:any)=>String(c.id)===id);
          if(!clienteAutorizado)return json({erro:"Cliente fora da sua carteira."},403);
        }
        const { data, error } = await sb.rpc("painel_crm_cliente", { p_id: id });
        if (error) return json({ erro: "Não foi possível ler o cadastro." }, 503);
        if (!data?.completo) return json({ erro: "A primeira carga dos clientes ainda não foi concluída." }, 503);
        if(!data.cliente&&!clienteAutorizado&&gestorComercial(g.sessao)) {
          const ctx=await contextoComercial(sb,g.sessao);
          clienteAutorizado=ctx.clientes.find((c:any)=>String(c.id)===id);
        }
        return json({ cliente: data.cliente ?? (clienteAutorizado?.cadastroCompleto===false?clienteAutorizado:null), atualizadoEm: data.atualizadoEm });
      }

      case "clienteDetalhe": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const chave = String(url.searchParams.get("chave") ?? "").slice(0, 200);
        if (!chave) return json({ erro: "Cliente vazio." }, 400);
        const { data, error } = await sb.rpc("painel_cliente_detalhe", { p_chave: chave });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      case "produtosPanorama": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const ano = String(url.searchParams.get("ano") ?? "");
        const { data, error } = await sb.rpc("painel_produtos_panorama", {
          p_ano: /^\d{4}$/.test(ano) ? ano : null,
        });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      case "produtoDetalhe": {
        const g = await exigirSessao(req, "campanhas");
        if (g.resposta) return g.resposta;
        const chave = String(url.searchParams.get("chave") ?? "").slice(0, 300);
        if (!chave) return json({ erro: "Produto vazio." }, 400);
        const { data, error } = await sb.rpc("painel_produto_detalhe", { p_chave: chave });
        if (error) throw new Error(error.message);
        return json({ detalhe: data ?? null });
      }

      /* PAGO × EM ABERTO das O.S. pedidas — a fatia financeira da campanha.
         Os títulos apontam a O.S. pelo número (`despesa` do ERP). Desce só o
         que foi pedido, magro: a régua estreita fica na porta, não na tela.
         A CONTA (juntar título a título, estorno, tolerância) mora em
         src/lib/calc/financeiroOS.js, onde tem teste — aqui é só o recorte. */
      case "osFinanceiro": {
        const g = await exigirSessao(req, "campanhas",true);
        if (g.resposta) return g.resposta;
        const acesso = await escopoCobranca(sb,g.sessao);
        const todos = String(url.searchParams.get("numeros") ?? "")
          .split("|").map((x) => x.trim()).filter((x) => /^\d{1,12}$/.test(x));
        if (!todos.length) return json({ erro: "Sem numeros de O.S." }, 400);
        /* OS IDS TAMBÉM, quando a tela os manda — é por ID que a permuta
           registra a O.S. que consumiu (o número é do ERP, o id é a chave). */
        const ids = String(url.searchParams.get("ids") ?? "")
          .split("|").map((x) => x.trim()).filter((x) => /^[\w.-]{1,60}$/.test(x)).slice(0, 600);
        // Corte declarado, nunca mudo: a tela avisa quantas ficaram de fora.
        const TETO = 600;
        const pedidos = new Set(todos.slice(0, TETO));
        const {f,recebiveis,recebidos} = await conciliar(pedidos,ids,acesso.tipo==='individual');
        if (acesso.tipo==='individual') {
          const ordens = await lerCache("ordens");
          if (!Array.isArray(ordens)) return json(PRECISA_AQUECER,503);
          const recorte = recortarCobrancas({...acesso,ordens,recebiveis,recebidos,pagos:f.pagos,
            resposta:{...f,semRateio:[...f.semRateio],consultadas:[...pedidos]}});
          return json({...recorte.resposta,cortados:Math.max(0,todos.length-TETO)});
        }
        const { abertos, pagos, permutaDaOS, incertos } = f;
        return json({
          abertos, pagos, permutaDaOS,
          /* QUAIS O.S. ESTA RESPOSTA REALMENTE COBRE. Sem isto a tela julgava
             TODAS as linhas com o que voltou de 600: a O.S. de numero 601 em
             diante -- e qualquer uma cujo numero nao passou no filtro -- ficava
             sem entrada em abertos/pagos e a escada carimbava "sem titulo no
             ERP (nota nao emitida)" sobre O.S. que o servidor nem consultou.
             Afirmacao de ausencia a partir de pergunta nao feita, no mesmo
             quadro em que o rodape dizia que N ficaram de fora. */
          consultadas: [...pedidos],
          cortados: Math.max(0, todos.length - TETO),
          /* `temPagos` separa "o mapa existe e não achou nada" (pode afirmar
             'sem título') de "o mapa ainda não foi montado" (não afirmar). */
          temPagos: f.temPagos,
          desdeDados: f.desdeDados,
          // Quantos títulos foram divididos por igual por falta do valor de
          // alguma O.S. -- a tela avisa em vez de fingir precisão.
          incertos,
          atualizadoEm: f.atualizadoEm,
          pagosEm: f.pagosEm,
        });
      }

      /* VENDAS EM ABERTO (aba de Contas Atrasadas; pedido do Léo em 23/09/2026:
         "todos os serviços que estiverem rodando na empresa, só não vai entrar o
         que estiver quitado"). O MESMO recorte do osFinanceiro, sobre TODAS as
         O.S. do cache (2025 em diante) em vez das pedidas: sem o teto de 600,
         que aqui cortaria calado ~4.600 vendas.
         Os pagos descem SOMADOS por O.S. (a tela só precisa do total), depois
         do estorno aplicado (o mesmo título aberto e pago vale pelo lado aberto,
         como em financeiroDasLinhas): título a título seriam ~500 kB.
         DUAS travas: a da tela (contas-atrasadas) e a que já entrega as O.S.
         (valor por venda é dado do nível de Campanhas/Permutas). Quem não tem
         a segunda leva 403 -- e a tela diz por quê. */
      case "vendasEmAberto": {
        const g = await exigirSessao(req, "contas-atrasadas",true);
        if (g.resposta) return g.resposta;
        const g2 = await exigirSessao(req, ["produtos", "permutas", "campanhas"]);
        if (g2.resposta) return g2.resposta;
        const acesso = await escopoCobranca(sb,g.sessao);
        const os = await lerCacheComData("ordens");
        if (!os.valor) return json(PRECISA_AQUECER, 503);
        const pedidos = new Set<string>();
        const ids: string[] = [];
        for (const o of (Array.isArray(os.valor) ? os.valor : [])) {
          const n = String((o as any)?.numero ?? "").trim();
          if (/^\d{1,12}$/.test(n)) pedidos.add(n);
          const id = String((o as any)?.id ?? "");
          if (/^[\w.-]{1,60}$/.test(id)) ids.push(id);
        }
        if (!pedidos.size) return json(PRECISA_AQUECER, 503);
        // O enriquecimento é opcional e privado. A consulta acontece somente
        // depois das duas permissões e uma falha não apaga os valores da aba.
        const [{f,recebiveis,recebidos}, cobranca] = await Promise.all([
          conciliar(pedidos,ids,true),
          lerCacheComData("cobranca").then(({ valor }) => projetarCobranca(valor, os.valor)).catch(() => null),
        ]);
        const idsAbertos = new Set(f.abertos.map((t: any) => String(t.id)));
        // [pago, compartilhado, incerto] por número de O.S.
        const pagosPorOS: Record<string, [number, number, number]> = {};
        for (const t of f.pagos as any[]) {
          if (idsAbertos.has(String(t.id))) continue; // estorno: vale o lado aberto
          const n = String(t.os);
          const a = pagosPorOS[n] || [0, 0, 0];
          a[0] = Math.round((a[0] + (Number(t.pago) || 0)) * 100) / 100;
          if (t.compartilhado) a[1] = 1;
          if (t.incerto) a[2] = 1;
          pagosPorOS[n] = a;
        }
        // Sem saldo individual confirmado: a carteira leva essas entregas
        // à revisão. Preservar parcelas independentes, sem inventar baixas.
        for (const n of f.semRateio) {
          const a = pagosPorOS[n] || [0, 0, 0];
          a[2] = 1;
          pagosPorOS[n] = a;
        }
        if (cobranca?.recuperacoes && f.titulosSemRateio.size) {
          const filtradas = cobranca.recuperacoes.filter((r: any) => !f.titulosSemRateio.has(r.id));
          if (filtradas.length !== cobranca.recuperacoes.length) {
            cobranca.recuperacoes = filtradas;
            cobranca.recuperacoesParciais = true;
          }
        }
        const completa = {
          abertos: f.abertos, pagosPorOS, permutaDaOS: f.permutaDaOS,
          ...(f.semRateio.size ? { semRateio: [...f.semRateio] } : {}),
          // Quais O.S. esta resposta cobre: a tela não afirma nada sobre as outras.
          consultadas: [...pedidos],
          temPagos: f.temPagos, desdeDados: f.desdeDados, incertos: f.incertos,
          atualizadoEm: f.atualizadoEm, pagosEm: f.pagosEm, ordensEm: os.em ?? null,
          cobranca,
        };
        const resposta = acesso.tipo==='geral' ? completa :
          recortarCobrancas({...acesso,ordens:os.valor,recebiveis,recebidos,pagos:f.pagos,resposta:completa}).resposta;
        return json({...resposta,escopoCobranca:escopoPublico(acesso)});
      }

      default:
        return json({ erro: `Modulo desconhecido: ${modulo || "(vazio)"}` }, 400);
    }
  } catch (e) {
    if ((e as any)?.status===403)return json({erro:(e as any).message,codigo:(e as any).codigo||null},403);
    if ((e as any)?.status===503)return json({erro:(e as any).message},503);
    console.error("[painel-dados] erro:", e);
    return json({ erro: "Erro interno." }, 500);
  }
});
