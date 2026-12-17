// ============================================================================
// painel-backup — backup do Hub inteiro
//
// O painel e a capa, entao e ele quem orquestra: guarda o proprio dado E PUXA
// os outros sistemas pelos endpoints que eles ja tem ({action:"list"} paginado
// + getCfg). Registry em SISTEMAS_BACKUP (secret, JSON):
//   [{key,nome,url,listKey,token}]
// `url` e o endereco completo da Edge Function de cada sistema.
//
// Destino: repositorio privado no GitHub (GITHUB_REPO), uma pasta por sistema,
// um arquivo por dia (versionado). GITHUB_TOKEN e um PAT restrito a esse repo.
//
// DISPARO: pg_cron chama {action:"auto"} com o x-token. A trava e por dia:
// rodar duas vezes no mesmo dia nao repete.
//
// Acoes: status / armazenamento (direção) | auto (x-token, um por dia) |
//        exportar / registrarManual / backupAgora / restaurar (so a direcao).
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verificarJwt, crachaRevogado } from "../_shared/cripto.ts";

import { criarConsultaArmazenamento } from "../_shared/armazenamento.mjs";
import {copiarArquivosPainel} from "../_shared/backup-painel.mjs";
import {capturarArquivos,prepararArquivos,resumo} from "../_shared/arquivos-backup.ts";
import {conferirBackupCompras, verificarPartesCompras, recuperarPartesCompras, resumoCompras} from "../_shared/backup-compras.mjs";
import {conferirCopiaVirada} from "../_shared/virada-backup.mjs";
import {buscarComRetentativa} from "../_shared/repetir-http.ts";
import {proximoBackup} from "../_shared/fila-backup.mjs";
import {avancarCopia,base64} from "../_shared/backup-partes.mjs";
import {exportarPCP,conferirExportacao,copiarArquivosIncremental,montarArquivoPCP,statusPCP,decidirExportacaoPCP,BUCKETS_PCP} from "../_shared/backup-pcp.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const JWT_SECRET = Deno.env.get("PAINEL_JWT_SECRET") ?? "";
const TOKEN = Deno.env.get("PAINEL_TOKEN") ?? "";
const GH_TOKEN = Deno.env.get("GITHUB_TOKEN") ?? "";
const GH_REPO = Deno.env.get("GITHUB_REPO") ?? "";
const VERSAO = 3; // v3: arquivos com checksum e recuperação verificada

/* As tabelas da tela de Gestao. Ficam FORA de painel_registros (sao tabelas
   com colunas, nao registros jsonb), entao a varredura de colecoes nao as
   alcanca -- e por isso elas estavam fora do backup inteiro. */
/* A REGUA DA CONTAGEM. `config` conta 1 (e um objeto de ajustes, nao uma
   colecao); o resto conta as chaves. Usada no total E na lista por colecao --
   duas reguas para o mesmo numero e sempre uma soma que nao fecha. */
const contarRegistros = (chave: string, v: unknown) =>
  chave === "config" ? (v ? 1 : 0)
  // As tabelas do Marketing contam LINHAS, não tabelas: "3" no lugar de 40
  // ações seria a régua mentindo de novo.
  : chave === "tabelasMarketing" ? Object.values((v ?? {}) as Record<string, unknown[]>).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
  : (v && typeof v === "object" ? Object.keys(v as object).length : 0);

/* AS TABELAS DO CENTRO DE COMANDO DO MARKETING (painel_mkt_*, etapa a1 de
   10/10/2026). Moram fora de painel_registros, como as gestao_*, e por isso
   entram aqui à mão -- e o autoexame logo abaixo confere linha a linha que
   nenhuma ficou fora (ausência de cópia parece ausência de dado). A volta é
   a painel_mkt_restaurar, chamada de dentro da painel_restaurar_atomico.
   A cópia sai da painel_mkt_exportar: as tabelas lidas no MESMO instante
   (uma por vez deixava escapar o vínculo de uma ação salva entre as
   leituras) e sem o corte de 1000 linhas do PostgREST.
   Etapa a2 (11/10/2026): canais, playbook, publicações, números da semana e
   papéis (20261011a_marketing_canais.sql). */
const TABELAS_MARKETING = [
  "painel_mkt_estudio", "painel_mkt_canais", "painel_mkt_playbook", "painel_mkt_acoes", "painel_mkt_orcamento_vinculo",
  "painel_mkt_publicacoes", "painel_mkt_metricas_canal", "painel_mkt_papeis", "painel_mkt_log",
];

const TABELAS_GESTAO = [
  "gestao_empresa", "gestao_identidade", "gestao_valor", "gestao_plano_ano",
  "gestao_objetivo", "gestao_indicador", "gestao_tatica", "gestao_reuniao",
  "gestao_decisao", "gestao_ciclo_fechamento", "gestao_preferencia_ui",
];

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const medirArmazenamento = criarConsultaArmazenamento();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

// O "dia" do backup e o dia de QUEM TRABALHA aqui, nao o de Greenwich. Com o
// dia em UTC, tudo que a equipe faz depois das 21h (00h em Londres) ja cai no
// arquivo do dia seguinte -- e a rodada da manha, vendo o mesmo dia UTC, pula.
// Uma pasta por dia so faz sentido se o dia for o de Montes Claros.
const diaSP = (d: Date | string = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
    .format(typeof d === "string" ? new Date(d) : d);

// ---------------------------------------------------------------- leitura local

/* QUAIS COLECOES EXISTEM DE VERDADE NO BANCO.
 *
 * Serve para o backup conferir a si mesmo. Ja aconteceu DUAS vezes de uma
 * colecao nova nascer e nao entrar aqui: `assinaturas` ficou um dia fora (a
 * auditoria pegou) e `permutas` passou meses -- em 19/08/2026 fui procurar um
 * dado de permuta no backup, nao achei nada, e quase conclui que a gravacao
 * estava falhando. Ausencia de copia parece ausencia de dado.
 *
 * Lista a mao envelhece calada. Perguntar ao banco, nao.
 */
async function colecoesNoBanco(): Promise<string[]> {
  const vistas = new Set<string>();
  const PASSO = 1000;
  for (let de = 0; ; de += PASSO) {
    const { data, error } = await sb.from("painel_registros").select("colecao")
      .order("colecao").range(de, de + PASSO - 1);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) vistas.add(String(r.colecao));
    if ((data ?? []).length < PASSO) break;
  }
  return [...vistas].sort();
}

async function linhasDe(colecao: string): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const PASSO = 1000;
  for (let de = 0; ; de += PASSO) {
    const { data, error } = await sb.from("painel_registros").select("id, registro")
      .eq("colecao", colecao).order("id").range(de, de + PASSO - 1);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out[r.id] = r.registro;
    if ((data ?? []).length < PASSO) break;
  }
  return out;
}

async function montarBackupPainel(manifesto?: {bucket:string,caminho:string,tipo:string,bytes:number,sha256:string}[]) {
  const { data: cfg, error: erroConfig } = await sb.from("painel_config_global").select("config").eq("id", true).maybeSingle();
  if (erroConfig) throw new Error(erroConfig.message);
  const { data: contasRaw, error } = await sb.from("painel_contas").select("*");
  if (error) throw new Error(error.message);
  const contas: Record<string, unknown> = {};
  for (const c of contasRaw ?? []) {
    // COM hash/salt de proposito: e o que permite restaurar sem todo mundo
    // recriar senha. O repositorio do backup e privado.
    contas[c.usuario] = {
      usuario: c.usuario, nome: c.nome, permissoes: c.permissoes,
      vendedorId: c.vendedor_id, hash: c.hash, salt: c.salt, iter: c.iter,
      atualizadoEm: c.atualizado_em,
    };
  }
  /* AS COLECOES SAEM DO BANCO, nao de uma lista aqui.
   *
   * Esta lista era escrita a mao, e TRES vezes uma colecao nova nasceu fora
   * dela: `assinaturas` ficou um dia fora (a auditoria pegou), `permutas`
   * passou MESES -- em 19/08/2026 fui procurar um dado de permuta no backup e
   * nao achei nada, quase concluindo que a gravacao estava falhando --, e
   * `campanhas` nasceu fora ontem, com o Leo ja usando a tela.
   *
   * Ausencia de copia parece ausencia de dado, e a lista a mao envelhece
   * calada: quem cria a colecao esta pensando na tela, nao no backup, e nada
   * falha enquanto ninguem precisa restaurar. A funcao `colecoesNoBanco()`
   * logo acima ja existia para o backup se CONFERIR -- ela passa a ser tambem
   * a fonte do que copiar, e a conferencia vira redundancia de verdade em vez
   * de duas listas com o mesmo defeito.
   *
   * Os dois apelidos existem porque o nome no backup nunca foi igual ao do
   * banco (`ativo` -> `ativos`), e mudar isso agora quebraria a restauracao
   * dos arquivos que ja estao la.
   */
  const APELIDO: Record<string, string> = { ativo: "ativos", arquivo: "arquivosMeta" };
  const painel: Record<string, unknown> = {
    // `config` nao mora em painel_registros; entra a parte.
    config: cfg?.config ?? null,
  };
  for (const colecao of await colecoesNoBanco()) {
    const nome = APELIDO[colecao] ?? colecao;
    // Uma colecao chamada "config" no banco sobrescreveria a configuracao
    // global. Nao existe hoje; se um dia existir, o backup avisa em vez de
    // trocar uma coisa pela outra em silencio.
    if (nome === "config") throw new Error('colecao "config" colide com a configuracao global do painel');
    painel[nome] = await linhasDe(colecao);
  }
  /* A GESTAO NAO MORA EM painel_registros. Identidade, valores, objetivos,
     indicadores, taticas, reunioes, decisoes, plano do ano e o fechamento do
     ciclo sao TABELAS proprias (gestao_*) -- e nenhuma delas entrava no
     backup: a mesma armadilha da lista escrita a mao, um andar acima. Hoje sao
     poucas linhas (a tela e nova); e justamente por isso o conserto e agora,
     antes de a direcao encher a tela e o backup so parecer completo. */
  const gestao: Record<string, unknown> = {};
  for (const t of TABELAS_GESTAO) {
    const { data, error } = await sb.from(t).select("*");
    // Sem engolir: backup que copia "quase tudo" e o pior dos mundos, porque
    // ninguem descobre ate precisar restaurar.
    if (error) throw new Error(`${t}: ${error.message}`);
    gestao[t] = data ?? [];
  }
  painel.gestao = gestao;

  const { data: mkt, error: erroMkt } = await sb.rpc("painel_mkt_exportar");
  if (erroMkt) throw new Error(`marketing: ${erroMkt.message}`);
  const tabelasMarketing: Record<string, unknown[]> = {};
  for (const t of TABELAS_MARKETING) tabelasMarketing[t] = Array.isArray(mkt?.[t]) ? mkt[t] : [];
  painel.tabelasMarketing = tabelasMarketing;
  // Tabela painel_mkt_* que existe no banco e não está na lista acima: o
  // autoexame reprova (ausência de cópia parece ausência de dado).
  painel.tabelasMarketingNoBanco = Array.isArray(mkt?.tabelas) ? mkt.tabelas : null;

  // A Virada mora em tabela própria; a descoberta de coleções não a alcança.
  if (Object.hasOwn(painel, "viradaCiclos")) throw new Error('Coleção colide com a cópia de A Virada.');
  const viradaCiclos: Record<string, unknown> = {};
  for (let de = 0; ; de += 500) {
    const { data, error } = await sb.from("virada_ciclos").select("id,ativo,versao,registro,atualizado_em").order("id").range(de, de + 499);
    if (error) throw new Error('A Virada não foi copiada: ' + error.message);
    for (const row of data || []) viradaCiclos[row.id] = row;
    if ((data || []).length < 500) break;
  }
  painel.viradaCiclos = viradaCiclos;

  /* DOIS BUCKETS desde 24/10/2026: o privado (fotos de bens, documentos) e o
     publico (logos das campanhas, que antes viajavam em base64 dentro do
     registro). Cada entrada leva o nome do bucket; copia antiga sem o campo e
     do privado. O conteudo e guardado por sha256, igual para os dois. */
  // O download manual inclui o conteúdo. No Hub, os bytes já foram
  // conferidos e ficam no repositório privado, fora do JSON diário.
  const arquivos = manifesto ?? [
    ...(await capturarArquivos(sb.storage.from("painel-arquivos"))).map((a: any) => ({ ...a, bucket: "painel-arquivos" })),
    ...(await capturarArquivos(sb.storage.from("painel-publico"))).map((a: any) => ({ ...a, bucket: "painel-publico" })),
    ...(await capturarArquivos(sb.storage.from("virada-evidencias"))).map((a: any) => ({ ...a, bucket: "virada-evidencias" })),
  ];

  conferirCopiaVirada(viradaCiclos, arquivos);

  return {
    versao: VERSAO,
    sistema: "painel",
    exportadoEm: new Date().toISOString(),
    painel,
    contas,
    arquivos,
  };
}

// ---------------------------------------------------------------- sistemas externos

function sistemasExternos(): any[] {
  // Duas fontes, somadas. SISTEMAS_BACKUP é o registry histórico (um JSON com
  // TODOS os sistemas e seus tokens); SISTEMAS_BACKUP_EXTRA existe para
  // ACRESCENTAR um sistema novo sem reescrever aquele blob.
  //
  // Por que isso importa: a Management API devolve o valor dos secrets
  // MASCARADO. Para incluir o Compras (03/08/2026) seria preciso reescrever o
  // registry inteiro de memória — e um token digitado errado derrubaria em
  // silêncio o backup de outro sistema. Somar é aditivo e reversível: apagar o
  // EXTRA volta ao estado anterior sem tocar no que já funciona.
  const ler = (nome: string): any[] => {
    try {
      const v = JSON.parse(Deno.env.get(nome) ?? "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const base = ler("SISTEMAS_BACKUP");
  // Generalização (03/08/2026, entrada do Pops): TODO secret cujo nome começa
  // com SISTEMAS_BACKUP_ soma ao registry — cada sistema novo ganha o seu
  // (SISTEMAS_BACKUP_EXTRA, SISTEMAS_BACKUP_POPS, ...) sem reescrever nem
  // arriscar o token de ninguém. Ordem alfabética para o "quem manda" ser
  // determinístico; chave repetida: o último (mais específico) vence.
  const extras = Object.keys(Deno.env.toObject())
    .filter((n) => n.startsWith("SISTEMAS_BACKUP_"))
    .sort()
    .flatMap((n) => ler(n));
  const porChave = new Map<string, any>();
  let ignorados = 0;
  for (const s of [...base, ...extras]) {
    if (s && s.key) porChave.set(s.key, s);
    else ignorados++;
  }
  // Entrada sem `key` era descartada calada -- um JSON digitado errado fazia um
  // sistema inteiro sumir do backup e nada mudava na tela.
  if (ignorados) console.error(`[painel-backup] ${ignorados} entrada(s) do registry sem "key" — sistema fora do backup`);
  return [...porChave.values()];
}

async function chamarSistema(sys: any, body: unknown) {
  // O registry traz o endpoint inteiro em `url`.
  const alvo = sys.url;
  // TETO DE TEMPO POR CHAMADA. Sem ele, um sistema pendurado segurava a corrida
  // inteira ate a function morrer -- e os outros cinco ficavam sem backup
  // naquele dia, sem nada dizendo por que.
  const r = await buscarComRetentativa(alvo, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-token": sys.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`${sys.key}: HTTP ${r.status}`);
  const dados = await r.json();
  if(dados?.erro || dados?.error || dados?.ok===false) throw new Error(`${sys.key}: ${dados.erro || dados.error || "leitura recusada"}`);
  return dados;
}

async function puxarSistema(sys: any) {
  const registros: unknown[] = [];
  let after: unknown = null;
  let guarda = 0;
  for (; guarda < 300; guarda++) {
    const res = await chamarSistema(sys, after != null ? { action: "list", after } : { action: "list" });
    const itens = res[sys.listKey] || res.registros || res.os || res.itens;
    if(!Array.isArray(itens)) throw new Error(`${sys.key}: resposta sem coleção de registros`);
    registros.push(...itens);
    after = res.nextAfter ?? null;
    if (after == null) break;
  }
  // Bateu no teto de paginas e ainda havia mais: o backup esta INCOMPLETO.
  // Antes isso saia como um backup normal -- e so no dia de precisar dele
  // alguem descobriria que faltava metade.
  if (after != null) throw new Error("Backup incompleto: limite de páginas atingido.");
  let cfg = null;
  try {
    cfg = (await chamarSistema(sys, { action: "getCfg" })).cfg ?? null;
  } catch(e) { if(!/HTTP 400|a[cç][aã]o desconhecida|unknown action/i.test(String((e as Error).message))) throw e; }
  return {
    versao: VERSAO, sistema: sys.key, nome: sys.nome,
    exportadoEm: new Date().toISOString(), registros, cfg,
    fotos: "nao incluidas neste backup",
  };
}

// ---------------------------------------------------------------- github

// Conferido a CADA envio: repositorio aprovado e privado. Devolve o motivo
// quando o GitHub nao esta configurado; null quando pode enviar.
async function conferirDestino() {
  if (!GH_TOKEN || !GH_REPO) return { ok: false as const, motivo: "GitHub nao configurado (falta GITHUB_TOKEN/GITHUB_REPO)" };
  if(GH_REPO !== 'leogpereira-afk/backups-impresilk') throw new Error('Destino de backup diferente do repositório privado aprovado.');
  const destino=await buscarComRetentativa(`https://api.github.com/repos/${GH_REPO}`,{headers:{Authorization:`Bearer ${GH_TOKEN}`,Accept:'application/vnd.github+json','User-Agent':'impresilk-painel-backup'}});
  if(!destino.ok || (await destino.json()).private !== true) throw new Error('Não foi possível confirmar que o repositório de backup é privado.');
  return null;
}

async function enviarParaGithub(chaveSistema: string, backup: any) {
  const semDestino = await conferirDestino();
  if (semDestino) return semDestino;
  if (chaveSistema === 'painel' && backup.arquivos?.some((a:any) => 'base64' in a)) {
    throw new Error('Anexo indevido no manifesto do Painel.');
  }
  const dia = diaSP(backup.exportadoEm);
  const caminho = `${chaveSistema}/${dia}.json`;
  const bytes = new TextEncoder().encode(JSON.stringify(backup));
  const envio = await gravarNoGithub(caminho, bytes, `backup ${chaveSistema} ${backup.exportadoEm}`);
  if (envio.ok && chaveSistema === 'painel') {
    const salvo = await buscarComRetentativa(`https://api.github.com/repos/${GH_REPO}/contents/${caminho}`, {
      headers:{Authorization:`Bearer ${GH_TOKEN}`,Accept:'application/vnd.github.raw+json','User-Agent':'impresilk-painel-backup'},
    });
    if (!salvo.ok || await resumo(new Uint8Array(await salvo.arrayBuffer())) !== await resumo(bytes)) {
      throw new Error('Não foi possível confirmar a integridade do manifesto do Painel.');
    }
  }
  return envio;
}

// As partes da copia particionada chegam prontas em bytes: o sha256 do
// manifesto e destes bytes, entao eles vao como estao.
async function enviarParteParaGithub(caminho: string, bytes: Uint8Array, mensagem: string) {
  return (await conferirDestino()) ?? gravarNoGithub(caminho, bytes, mensagem);
}

async function gravarNoGithub(caminho: string, bytes: Uint8Array, mensagem: string) {
  // base64 em blocos (ver backup-partes.mjs): um backup de sistema e grande
  // (RH ~900 KB; uma parte do Bosques chega a ~25 MB).
  const conteudo = base64(bytes);
  const url = `https://api.github.com/repos/${GH_REPO}/contents/${caminho}`;
  const cab = {
    Authorization: `Bearer ${GH_TOKEN}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "impresilk-painel-backup",
  };
  let sha: string | undefined;
  try {
    const r = await buscarComRetentativa(url, { headers: cab });
    if (r.ok) sha = (await r.json()).sha;
  } catch { /* arquivo novo */ }
  const r = await buscarComRetentativa(url, {
    method: "PUT",
    headers: cab,
    body: JSON.stringify({
      message: mensagem,
      content: conteudo,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    return { ok: false as const, motivo: `GitHub ${r.status}: ${t.slice(0, 100)}` };
  }
  return { ok: true as const, caminho };
}

// Bosques excede 100 MB: nunca acumula a base inteira dentro da função.
// Cada chamada grava uma parte (até ~8 MB, ver TETO_PARTE) e só então avança o
// cursor persistido.
async function copiarPorPartes(sys:any) {
 const chave=`backup_etapa_${sys.key}`;
 const {data,error}=await sb.from('painel_meta').select('valor').eq('chave',chave).maybeSingle();
 if(error)throw new Error('Não foi possível consultar o progresso da cópia.');
 let estado=data?.valor;
 if(!estado || diaSP(estado.exportadoEm)!==diaSP() || estado.terminou)estado={sistema:sys.key,operacao:crypto.randomUUID(),exportadoEm:new Date().toISOString(),partes:[],registros:0,paginas:0,after:null,terminou:false};
 const mensagem=`backup ${sys.key} ${estado.exportadoEm}`;
 estado=await avancarCopia(estado,async(after:any)=>{
  const r=await chamarSistema(sys,after==null?{action:'list'}:{action:'list',after});
  return {registros:r[sys.listKey] || r.registros || r.os || r.itens,nextAfter:r.nextAfter};
 },async(caminho:string,bytes:Uint8Array)=>{
  const envio=await enviarParteParaGithub(caminho,bytes,mensagem);
  if(!envio.ok)throw new Error((envio as any).motivo);
 });
 if(estado.terminou) {
  let cfg=null;
  try{cfg=(await chamarSistema(sys,{action:'getCfg'})).cfg??null;}
  catch(e){if(!/HTTP 400|a[cç][aã]o desconhecida|unknown action/i.test(String((e as Error).message)))throw e;}
  const envio=await enviarParaGithub(sys.key,{...estado,versao:4,nome:sys.nome,cfg,fotos:'não incluídas neste backup',finalizadoEm:new Date().toISOString()});
  if(!envio.ok)throw new Error((envio as any).motivo);
 }
 const salvo=await sb.from('painel_meta').upsert({chave,valor:estado,atualizado_em:new Date().toISOString()},{onConflict:'chave'});
 if(salvo.error)throw new Error('Parte gravada, mas o progresso não foi confirmado. A próxima tentativa conferirá novamente.');
 return {nome:sys.nome,em:new Date().toISOString(),ok:estado.terminou,emAndamento:!estado.terminou,partes:estado.partes.length,registros:estado.registros,erro:null};
}

// ---------------------------------------------------------------- pcp
/* O PCP INTEIRO, E NAO SO AS O.S. VIVAS (auditoria do PCP v164, 11/10/2026:
   A2, M20, M21, M29). O `list` do PCP entrega so O.S. vivas: o arquivo do dia
   ficava sem as lapides (a O.S. excluida voltaria numa restauracao), sem o
   diario, sem os horarios das fotos, sem as Demandas e sem o selo, as regras
   e a comissao, e a tela dizia "PCP ok". As 780 fotos de evidencia nao tinham
   copia nenhuma.

   Agora: (1) os arquivos dos buckets pcp-arquivos e pcp-demandas vao para o
   mesmo destino do painel-arquivos, arquivos/<bucket>/<sha256>, so o novo ou
   mudado, com teto por rodada (o GitHub aceita 500 gravacoes por hora); o que
   sobra fica para a rodada seguinte do agendador, e a tela mostra "copiando"
   ate acabar, nunca "ok"; (2) os registros saem da porta exportarBackup do
   pcp-sync (so da maquina), com a contagem por colecao conferida; contagem
   que nao bate ou colecao faltando e ok:false, com o motivo escrito.
   O arquivo do dia (pcp-backup-5) e gravado na primeira rodada do dia e de
   novo quando os arquivos terminam, para levar o manifesto completo. A regua
   pura mora em _shared/backup-pcp.mjs. */
const CHAVE_ARQUIVOS_PCP = "backup_arquivos_pcp";

/* O LIMITE DO GITHUB NÃO É FALHA DO ARQUIVO. Ele aceita 80 gravações por
   minuto e 500 por hora, e responde 429, ou 403 com retry-after, sem saldo ou
   "rate limit" no texto. Isso vira pausa: a rodada para e a seguinte continua.
   Outro 403 (token sem acesso) é falha de verdade, dita na tela. */
async function limiteDoGithub(r: Response) {
  if (r.status === 429) return true;
  if (r.status !== 403) return false;
  if (r.headers.get("retry-after") || r.headers.get("x-ratelimit-remaining") === "0") return true;
  return /rate limit/i.test(await r.clone().text().catch(() => ""));
}
async function guardarArquivoPCP(bucket: string, sha256: string, bytes: Uint8Array) {
  if (!BUCKETS_PCP.includes(bucket) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Identificação de arquivo inválida.");
  const url = `https://api.github.com/repos/${GH_REPO}/contents/arquivos/${bucket}/${sha256}`;
  const headers = { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "impresilk-painel-backup" };
  const pausa = () => Object.assign(new Error("O GitHub pediu pausa nas gravações."), { pausa: true });
  const existe = await buscarComRetentativa(url, { headers });
  if (existe.status === 404) {
    const enviado = await buscarComRetentativa(url, { method: "PUT", headers, body: JSON.stringify({ message: `backup de arquivo ${bucket}`, content: base64(bytes) }) });
    if (!enviado.ok) {
      if (await limiteDoGithub(enviado)) throw pausa();
      throw new Error("falha ao guardar no repositório privado: " + enviado.status);
    }
  } else if (!existe.ok) {
    if (await limiteDoGithub(existe)) throw pausa();
    throw new Error("falha ao conferir a cópia: " + existe.status);
  }
}


// O destino é o repositório privado já configurado para o Hub.
async function lerCopiaCompras(caminho: string): Promise<Uint8Array> {
  if (!/^(arquivos\/compras-arquivos\/[a-f0-9]{64}|compras\/\d{4}-\d{2}-\d{2}\.json)$/.test(caminho)) throw new Error("Caminho inválido da cópia.");
  const r = await buscarComRetentativa("https://api.github.com/repos/" + GH_REPO + "/contents/" + caminho, {
    headers: {Authorization:"Bearer " + GH_TOKEN,Accept:"application/vnd.github.raw+json","User-Agent":"impresilk-painel-backup"}
  });
  if (!r.ok) throw new Error("Não foi possível ler a cópia no repositório privado: " + r.status);
  return new Uint8Array(await r.arrayBuffer());
}
const lerParteCompras = (hash: string) => lerCopiaCompras("arquivos/compras-arquivos/" + hash);

async function guardarParteCompras(bucket: string, hash: string, bytes: Uint8Array) {
  if (bucket !== "compras-arquivos" || !/^[a-f0-9]{64}$/.test(hash)) throw new Error("Parte do Compras inválida.");
  const url = "https://api.github.com/repos/" + GH_REPO + "/contents/arquivos/compras-arquivos/" + hash;
  const headers = {Authorization:"Bearer " + GH_TOKEN,Accept:"application/vnd.github+json","User-Agent":"impresilk-painel-backup"};
  const pausa = () => Object.assign(new Error("O GitHub pediu pausa nas gravações."),{pausa:true});
  const atual = await buscarComRetentativa(url,{headers});
  if (atual.status === 404) {
    const envio = await buscarComRetentativa(url,{method:"PUT",headers,body:JSON.stringify({message:"backup de anexo do compras",content:base64(bytes)})});
    if (!envio.ok) {
      if (await limiteDoGithub(envio)) throw pausa();
      throw new Error("Falha ao guardar parte do anexo: " + envio.status);
    }
  } else if (!atual.ok) {
    if (await limiteDoGithub(atual)) throw pausa();
    throw new Error("Falha ao consultar parte do anexo: " + atual.status);
  }
  const copia = await lerParteCompras(hash);
  if (copia.length !== bytes.length || await resumoCompras(copia) !== hash) throw new Error("A cópia enviada do anexo não confere.");
}

async function sequenciasCompras() {
  const {data,error} = await sb.from("compras_seq").select("colecao,n");
  if (error) throw new Error("Não foi possível copiar a numeração do Compras.");
  const seq: Record<string,number> = {};
  for (const linha of data || []) if (["sc","cot","oc"].includes(linha.colecao)) {
    const n = Number(linha.n);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Numeração inválida no Compras.");
    seq[linha.colecao] = n;
  }
  return seq;
}

async function copiarCompras(sys: any) {
  const semDestino = await conferirDestino();
  if (semDestino) throw new Error(semDestino.motivo);
  const chave = "backup_arquivos_compras";
  const {data,error} = await sb.from("painel_meta").select("valor").eq("chave",chave).maybeSingle();
  if (error) throw new Error("Não foi possível consultar o progresso dos anexos do Compras.");
  const copia = await copiarArquivosIncremental({
    buckets:["compras-arquivos"],estado:data?.valor || {},bucketDe:(n:string)=>sb.storage.from(n),
    guardar:guardarParteCompras,teto:{arquivos:1,bytes:3*1024*1024,ms:20_000},
  });
  const progresso = await sb.from("painel_meta").upsert({chave,valor:copia.estado,atualizado_em:new Date().toISOString()},{onConflict:"chave"});
  if (progresso.error) throw new Error("Não foi possível confirmar o progresso da cópia dos anexos.");
  const status: any = {
    nome:sys.nome,em:new Date().toISOString(),ok:false,
    arquivos:copia.comCopia,arquivosExistentes:copia.existem,partes:copia.comCopia,
    emAndamento:!copia.completo && !copia.falhas.length,
    erro:copia.falhas.length ? "Não foi possível copiar um anexo: " + copia.falhas[0].erro :
      !copia.completo ? "Cópia dos anexos em andamento." : null,
  };
  if (!copia.completo) return status;
  const {fotos: _fotos, ...atual} = await puxarSistema(sys);
  const backup = {...atual,formato:"compras-backup-1",seq:await sequenciasCompras(),
    arquivos:copia.manifesto["compras-arquivos"],arquivosCompletos:true};
  const conferencia = conferirBackupCompras(backup);
  await verificarPartesCompras(backup.arquivos,lerParteCompras);
  const envio = await enviarParaGithub("compras",backup);
  if (!envio.ok) throw new Error(envio.motivo || "Não foi possível guardar o backup do Compras.");
  const salvo = await lerCopiaCompras(envio.caminho);
  const original = new TextEncoder().encode(JSON.stringify(backup));
  if (salvo.length !== original.length || await resumoCompras(salvo) !== await resumoCompras(original))
    throw new Error("A cópia dos dados do Compras não passou na conferência.");
  const porColecao: Record<string,number> = {};
  // conferirBackupCompras já validou a coleção de cada registro.
  for (const { _col } of backup.registros as { _col:string }[]) porColecao[_col] = (porColecao[_col] || 0) + 1;
  return {...status,ok:true,emAndamento:false,erro:null,registros:conferencia.registros,
    anexos:conferencia.anexos,porColecao,caminho:envio.caminho};
}

async function obterBackupCompras(dia: unknown) {
  if (typeof dia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Error("Informe o dia da cópia no formato AAAA-MM-DD.");
  const semDestino = await conferirDestino();
  if (semDestino) throw new Error(semDestino.motivo);
  const bytes = await lerCopiaCompras("compras/" + dia + ".json");
  const backup = JSON.parse(new TextDecoder().decode(bytes));
  const conferencia = conferirBackupCompras(backup);
  return {backup,conferencia};
}

async function copiarPCP(sys: any, { forcar = false }: { forcar?: boolean } = {}) {
  const agora = new Date().toISOString(), hoje = diaSP(agora);
  const semDestino = await conferirDestino();
  if (semDestino) throw new Error(semDestino.motivo);
  const { data, error } = await sb.from("painel_meta").select("valor").eq("chave", CHAVE_ARQUIVOS_PCP).maybeSingle();
  if (error) throw new Error("Não foi possível consultar a cópia dos arquivos do PCP.");
  const anterior: any = data?.valor ?? {};
  const copia = await copiarArquivosIncremental({ buckets: BUCKETS_PCP, estado: anterior, bucketDe: (n: string) => sb.storage.from(n), guardar: guardarArquivoPCP });
  const guardarProgresso = async (registros: unknown) => {
    const salvo = await sb.from("painel_meta").upsert({ chave: CHAVE_ARQUIVOS_PCP, valor: { ...copia.estado, registros }, atualizado_em: new Date().toISOString() }, { onConflict: "chave" });
    if (salvo.error) throw new Error("Os arquivos foram copiados, mas o progresso não foi confirmado. A próxima rodada confere de novo.");
  };
  // O que já foi copiado fica registrado antes de ler os registros: uma falha
  // na exportação não faz a rodada seguinte baixar tudo de novo.
  await guardarProgresso(anterior.registros ?? null);
  // Os registros de hoje já gravados e conferidos valem enquanto os arquivos
  // andam; os gravados com divergência esperam 1 hora (S3, decidirExportacaoPCP).
  const decisao = decidirExportacaoPCP({ registros: anterior.registros, hoje, agora, copiaCompleta: copia.completo, forcar });
  let registros: any = decisao.reaproveitar ? anterior.registros : null, gravado = decisao.reaproveitar, erroGravacao: string | null = null;
  let novaTentativaEm: string | null = decisao.novaTentativaEm;
  if (decisao.exportar) {
    novaTentativaEm = null;
    const exportacao = await exportarPCP((corpo: unknown) => chamarSistema(sys, corpo));
    const conferencia = conferirExportacao(exportacao);
    const gh = await enviarParaGithub(sys.key, montarArquivoPCP({ nome: sys.nome, exportadoEm: agora, exportacao, conferencia, copia }));
    gravado = gh.ok === true;
    erroGravacao = gravado ? null : (gh as any).motivo;
    registros = { dia: hoje, em: agora, gravado, arquivosCompletos: copia.completo, divergencias: conferencia.divergencias,
      porColecao: conferencia.porColecao, lapides: conferencia.lapides, registros: conferencia.registros };
    await guardarProgresso(registros);
  }
  if (decisao.exportar && registros?.divergencias?.length) novaTentativaEm = new Date(Date.parse(agora) + 60 * 60 * 1000).toISOString();
  return statusPCP({ nome: sys.nome, em: agora, copia, registros, gravado, erroGravacao, novaTentativaEm });
}

// A fila existente retoma pela quantidade de anexos confirmados. Entre
// chamadas, persistir apenas metadados no painel_meta privado. Não substituir
// o último arquivo válido do dia enquanto ainda houver anexos pendentes.
async function copiarPainel(agora: string) {
    const semDestino = await conferirDestino();
    if (semDestino) throw new Error(semDestino.motivo);
    const chave = "backup_arquivos_painel";
    const {data,error} = await sb.from("painel_meta").select("valor").eq("chave",chave).maybeSingle();
    if (error) throw new Error("Não foi possível consultar o progresso dos anexos do Painel.");
    const etapa = await copiarArquivosPainel({
      anterior:data?.valor, bucketDe:(bucket:string) => sb.storage.from(bucket),
      pedir:(caminho:string, opcoes:RequestInit = {}) => fetch(`https://api.github.com/repos/${GH_REPO}/${caminho}`, {
        ...opcoes, signal:AbortSignal.timeout(20_000),
        headers:{Authorization:`Bearer ${GH_TOKEN}`,Accept:'application/vnd.github+json','User-Agent':'impresilk-painel-backup'},
      }),
    });
    const progresso = await sb.from("painel_meta").upsert({chave,valor:etapa.estado,atualizado_em:new Date().toISOString()},{onConflict:"chave"});
    if (progresso.error) throw new Error("Não foi possível confirmar o progresso dos anexos do Painel.");
    if (etapa.continuar) return {
      em:agora, ok:false, arquivos:etapa.arquivos.length, arquivosExistentes:etapa.total,
      partes:etapa.arquivos.length, emAndamento:!etapa.falha,
      erro:etapa.falha ? "Não foi possível conferir todos os arquivos do Painel." : null,
    };
    const bkp = await montarBackupPainel(etapa.arquivos);
    /* Confere o backup contra o banco ANTES de reportar sucesso: um backup que
       nao copiou tudo nao e um backup bom com um detalhe, e a diferenca precisa
       aparecer para alguem. `config` nao mora em painel_registros, entao nao
       entra na comparacao. */
    const copiadas = new Set(Object.keys(bkp.painel));
    const naoCopiadas = (await colecoesNoBanco()).filter((c) => {
      // os nomes no backup nem sempre sao iguais aos do banco (ativo -> ativos,
      // arquivo -> arquivosMeta): confere pelos dois jeitos.
      return !copiadas.has(c) && !copiadas.has(`${c}s`) && !copiadas.has(`${c}sMeta`);
    });
    if(naoCopiadas.length) throw new Error('Há coleções fora da cópia.');
    /* As tabelas do Marketing não são coleções: toda painel_mkt_* que
       existe no banco tem de estar na lista copiada. */
    const noBancoMkt = (bkp.painel as any).tabelasMarketingNoBanco;
    if (!Array.isArray(noBancoMkt)) throw new Error('A cópia do Marketing não respondeu.');
    const foraMkt = noBancoMkt.filter((t: string) => !TABELAS_MARKETING.includes(t));
    if (foraMkt.length) throw new Error(`Tabela fora da cópia: ${foraMkt.join(", ")}.`);
    delete (bkp.painel as any).tabelasMarketingNoBanco;
    const gh = await enviarParaGithub("painel", bkp);
    return {
      em: agora, ok: gh.ok, arquivos: bkp.arquivos.length, bytesArquivos: bkp.arquivos.reduce((n,a)=>n+a.bytes,0),
      // Conta TUDO o que foi salvo. Ficou parado nas quatro colecoes originais
      // enquanto o backup ja levava mais quatro: a direcao abria a tela, via
      // "132 registros" e nao tinha como saber se as abas novas entraram.
      /* Contagem DERIVADA do que foi salvo, nao de uma lista a mao. A lista
         anterior ficou parada nas quatro colecoes originais enquanto o backup
         ja levava mais quatro, e a direcao via "132 registros" sem ter como
         saber se as abas novas entraram. Colecao nova agora entra na conta
         sozinha. */
      /* UMA REGUA SO, usada no total e na lista. `config` e um objeto de
         AJUSTES, nao uma colecao de registros: contar as chaves dele inflava
         em 7 (8 no lugar de 1). O total ja tinha o conserto; a lista logo
         abaixo continuava com a regua antiga, entao as duas nao fechavam --
         e `contas` nem aparecia nela. */
      registros:
        Object.entries(bkp.painel).reduce((n, [k, v]) => n + contarRegistros(k, v), 0) +
        Object.keys(bkp.contas).length,
      /* O que existe no banco e o backup NAO copiou. Vazio e o esperado; com
         algo dentro, a tela de backup tem o que mostrar antes de virar perda. */
      colecoesForaDoBackup: naoCopiadas,
      /* O QUE TEM DENTRO, colecao por colecao. Nasceu de um pedido direto: o
         Leonardo olhou "Painel de Gestao - 323 reg." e pediu para "adicionar
         permuta aqui" -- ela ja estava sendo salva desde a versao anterior, mas
         a tela nao tinha como provar. Numero total exige confianca; a lista
         mostra. E e ela que responde "as permutas estao no backup?" sem
         ninguem precisar abrir o arquivo no GitHub. */
      porColecao: Object.fromEntries(
        [...Object.entries(bkp.painel).map(([k, v]) => [k, contarRegistros(k, v)] as [string, number]),
         ["contas", Object.keys(bkp.contas).length] as [string, number]]
          .sort((a, b) => String(a[0]).localeCompare(String(b[0]), "pt-BR")),
      ),
      erro: gh.ok ? null : (gh as any).motivo,
    };
}

// ---------------------------------------------------------------- hub

async function lerStatus() {
  const {data,error}=await sb.from("painel_meta").select("valor").eq("chave","backup_status").maybeSingle();
  if(error) throw new Error('Não foi possível consultar o estado do backup.');
  return data?.valor ?? null;
}
async function gravarStatus(st: unknown) {
  const {error}=await sb.rpc("painel_backup_estado",{p_patch:st});
  if(error) throw new Error('A cópia foi tentada, mas seu resultado não pôde ser registrado.');
}

async function backupDoHub(somente?: string, opcoes: { forcar?: boolean } = {}) {
  const operacao=crypto.randomUUID();
  const {data:reservou,error}=await sb.rpc("painel_backup_reservar",{p_operacao:operacao});
  if(error) throw new Error("Não foi possível iniciar o backup com segurança.");
  if(!reservou) throw new Error("Um backup já está em andamento. Aguarde a conclusão.");
  try {return await executarBackupHub(somente, opcoes);}
  finally {
    const {error}=await sb.from("painel_meta").delete().eq("chave","backup_operacao").eq("valor->>operacao",operacao);
    if(error) console.error("[painel-backup] A reserva será liberada automaticamente.");
  }
}
async function executarBackupHub(somente?: string, { forcar = false }: { forcar?: boolean } = {}) {
  const anterior = await lerStatus();
  const porSistema: Record<string, any> = {...(anterior?.sistemas || {})};
  const chaves=['painel','fortemais',...sistemasExternos().map(s=>s.key)];
  if(somente && !chaves.includes(somente)) throw new Error('Sistema não cadastrado no backup.');
  const executar = (chave:string) => !somente || somente===chave;

  const agora = new Date().toISOString();
  const confirmar = async(chave:string) => {
    const valor=porSistema[chave];
    valor.ultimoValido=valor.ok?valor.em:anterior?.sistemas?.[chave]?.ultimoValido || (anterior?.sistemas?.[chave]?.ok?anterior.sistemas[chave].em:null);
    await gravarStatus({atualizadoEm:agora,sistemas:{[chave]:valor}});
  };

  // 1) o próprio painel. Cada sistema falha sozinho.
  if(executar("painel")) {
    // A tentativa precisa aparecer antes de montar o backup, inclusive se a
    // função for interrompida pelo limite de memória do provedor.
    porSistema.painel = {em:agora,ok:false,erro:"Cópia iniciada; o agendamento tentará novamente se ela não concluir."};
    await confirmar("painel");
    try {
    porSistema.painel = await copiarPainel(agora);
  } catch (e) {
    porSistema.painel = { em: agora, ok: false, erro: (e as Error)?.message ?? String(e) };
  }

    await confirmar("painel");
  }

  // 1b) o FORTEMAIS (obras do Léo). Mora NESTE mesmo banco — as fichas na
  // leo_estado (só a coleção `obras`; o resto da Central é vida pessoal e não
  // pertence ao backup da empresa) e o livro-caixa na leo_obra_custos. Por
  // isso entra como interno: sem HTTP, sem token, sem o que expirar.
  if(executar("fortemais")) { try {
    const registros: any[] = [];
    const { data: est, error: e1 } = await sb.from("leo_estado")
      .select("dados").eq("id", true).maybeSingle();
    if (e1) throw new Error("leo_estado: " + e1.message);
    for (const o of ((est?.dados as any)?.obras ?? [])) registros.push({ _col: "obras", ...o });
    let de = 0;
    for (;;) {
      const { data: cus, error: e2 } = await sb.from("leo_obra_custos")
        .select("*").order("id").range(de, de + 999);
      if (e2) throw new Error("leo_obra_custos: " + e2.message);
      for (const c of (cus ?? [])) registros.push({ _col: "custos", ...c });
      if (!cus || cus.length < 1000) break;
      de += 1000;
    }
    const bkp = {
      versao: VERSAO, sistema: "fortemais", nome: "Fortemais (obras)",
      exportadoEm: agora, registros, cfg: null,
      fotos: "nao incluidas neste backup",
    };
    const gh = await enviarParaGithub("fortemais", bkp);
    porSistema.fortemais = {
      nome: "Fortemais (obras)", em: agora, ok: gh.ok,
      registros: registros.length,
      porColecao: {
        obras: registros.filter((r) => r._col === "obras").length,
        custos: registros.filter((r) => r._col === "custos").length,
      },
      erro: gh.ok ? null : (gh as any).motivo,
    };
  } catch (e) {
    porSistema.fortemais = { nome: "Fortemais (obras)", em: agora, ok: false, erro: (e as Error)?.message ?? String(e) };
  }

    await confirmar("fortemais");
  }

  // 2) os outros, puxados por HTTP.
  for (const sys of sistemasExternos()) {
    if(!executar(sys.key)) continue;
    try {
      // Se o processo for interrompido pelo provedor, a tela não conserva um
      // sucesso antigo. A última cópia válida continua disponível à parte.
      porSistema[sys.key]={nome:sys.nome,em:agora,ok:false,erro:'Cópia iniciada; se não concluir, o agendamento tentará novamente.'};
      await confirmar(sys.key);
      if(sys.key==='pcp') {
        porSistema[sys.key]=await copiarPCP(sys, { forcar });
      } else if(sys.key==='compras') {
        porSistema[sys.key]=await copiarCompras(sys);
      } else if(sys.key==='bosques' || sys.particionado===true) {
        porSistema[sys.key]=await copiarPorPartes(sys);
      } else {
      const bkp = await puxarSistema(sys);
      const gh = await enviarParaGithub(sys.key, bkp);
      porSistema[sys.key] = {
        nome: sys.nome, em: agora, ok: gh.ok,
        registros: bkp.registros.length,
        erro: gh.ok ? null : (gh as any).motivo,
      };
      }
    } catch (e) {
      porSistema[sys.key] = { nome: sys.nome, em: agora, ok: false, erro: (e as Error)?.message ?? String(e) };
    }
    await confirmar(sys.key);
  }

  for(const [chave,valor] of Object.entries(porSistema)) {
    valor.ultimoValido = valor.ok ? valor.em : anterior?.sistemas?.[chave]?.ultimoValido || (anterior?.sistemas?.[chave]?.ok ? anterior.sistemas[chave].em : null);
  }
  const diaCompleto = chaves.every(k=>porSistema[k]?.ok && diaSP(porSistema[k].em)===diaSP(agora));
  await gravarStatus({atualizadoEm: agora, dia:diaCompleto?diaSP(agora):anterior?.dia, sistemas:porSistema});
  return porSistema;
}

// ---------------------------------------------------------------- handler

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "use POST" }, 405);

  let corpo: any = {};
  try {
    corpo = await req.json();
  } catch {
    return resposta({ erro: "json invalido" }, 400);
  }

  // status: leitura leve (data/hora e ok por sistema). EXIGE SESSAO -- o
  // cabecalho desta function sempre disse "status (qualquer sessao)", mas a
  // trava nunca tinha sido escrita: qualquer um na internet recebia o
  // inventario do Hub (quais sistemas existem, o nome e QUANTOS REGISTROS cada
  // um tem). Isso e mapa da empresa para quem quiser atacar. O front ja mandava
  // o cracha; so faltava conferir.
  if (corpo.action === "status") {
    const m = String(req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
    const s = m && JWT_SECRET ? await verificarJwt(m[1], JWT_SECRET) : null;
    /* CRACHA VALIDO NAO E CRACHA QUE AINDA VALE. Esta era a unica porta do
       Painel que conferia a assinatura e nao perguntava se o acesso foi
       revogado -- as outras quatro (dados, gestao, config, ativos) perguntam.
       O cracha do Painel dura 12h: alguem desligado de manha seguia lendo o
       status do backup ate a tarde, e o backup diz o que a casa guarda e onde. */
    if (s && await crachaRevogado(sb, "painel", s, true)) {
      return resposta({ erro: "Seu acesso foi encerrado.", semSessao: true }, 401);
    }
    if (!s) return resposta({ erro: "Entre no sistema.", semSessao: true }, 401);
    if (s.master !== true) return resposta({ erro: "Apenas a Direção pode consultar as cópias." }, 403);
    return resposta({ ok: true, status: {...(await lerStatus() || {}),capacidades:{restauroAtomico:true,arquivos:true,individual:true,recuperarCompras:true,sistemas:['painel','fortemais',...sistemasExternos().map(s=>s.key)]}} });
  }

  // sistemas: diagnostico read-only -- QUAIS sistemas este backup enxerga hoje.
  // Existe porque a Management API devolve os secrets MASCARADOS: sem isto, a
  // unica forma de saber se um sistema novo entrou no registry era esperar a
  // rodada da noite e ver se a pasta apareceu. Nao devolve token nenhum.
  if (corpo.action === "sistemas") {
    if (!TOKEN || req.headers.get("x-token") !== TOKEN) return resposta({ erro: "nao autorizado" }, 401);
    const vistos = sistemasExternos().map((s: any) => ({
      key: s.key, nome: s.nome ?? null, listKey: s.listKey ?? null,
      url: s.url,
      temToken: !!s.token,
    }));
    return resposta({ ok: true, quantos: vistos.length, sistemas: vistos });
  }

  // auto: disparo interno (pg_cron) com o token do servidor.
  //
  // A trava e por DIA, nao por horas. Com "20 horas" um backup manual no meio
  // da tarde empurrava o automatico do dia seguinte para fora da janela: em
  // 03/08 alguem rodou as 16h58, o cron das 08h40 do dia 04 viu 15h42 e pulou
  // -- resultado, 40 horas sem backup e um "200 ok" que parecia sucesso.
  //
  // Um dia = um arquivo (<sistema>/<AAAA-MM-DD>.json), entao a pergunta certa
  // e "ja existe o backup de hoje?". Se a ultima rodada do dia teve sistema com
  // erro, deixa tentar de novo em vez de dar o dia por encerrado.
  if (corpo.action === "auto") {
    if (!TOKEN || req.headers.get("x-token") !== TOKEN) return resposta({ erro: "nao autorizado" }, 401);
    const st: any = await lerStatus();
    // Mesmo calendario do nome do arquivo (America/Sao_Paulo): senao a trava
    // fala de um dia e a pasta de outro. `st.dia` e gravado a partir de agosto
    // de 2026; status antigo cai no calculo pelo carimbo de hora.
    const hoje = diaSP();
    const sistemas = st?.sistemas ?? {};
    const chaves=['painel','fortemais',...sistemasExternos().map(s=>s.key)];
    const proximo=corpo.sistema || proximoBackup(chaves,sistemas,hoje);
    /* `forcar` refaz o backup do dia mesmo com um ja pronto.
       Existe porque a trava por dia, sozinha, deixa um conserto sem efeito ate
       o dia seguinte: hoje o backup rodou de manha SEM a colecao `campanhas`
       (a lista de colecoes era escrita a mao e ela nasceu fora), e depois de
       corrigir nao havia como refazer o arquivo -- so apagando o do dia, que e
       destrutivo, ou esperando. O dia inteiro de dado novo ficaria sem copia.
       Mesmo token da chamada normal: nao abre porta nova, so tira a trava que
       protege contra repeticao inutil, nao contra repeticao PEDIDA. */
    if (!proximo) {
      return resposta({ ok: true, pulou: "ja tem backup de hoje" });
    }
    if(corpo.forcar!==true && sistemas[proximo]?.ok && diaSP(sistemas[proximo].em)===hoje) return resposta({ok:true,pulou:'ja tem backup de hoje'});
    try {return resposta({ ok: true, sistemas: await backupDoHub(proximo, { forcar: corpo.forcar === true }) });}
    catch(e) {return resposta({erro:(e as Error).message},503);}
  }

  // Daqui para baixo, so a direcao.
  if (!JWT_SECRET) return resposta({ erro: "Login nao configurado." }, 503);
  const m = String(req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  const s = m ? await verificarJwt(m[1], JWT_SECRET) : null;
  if (!s || await crachaRevogado(sb, "painel", s, true)) return resposta({ erro: "Seu acesso expirou ou foi encerrado.", semSessao: true }, 401);
  if (s.master !== true) return resposta({ erro: "Apenas a direcao pode fazer backup." }, 403);

  try {
    switch (corpo.action) {
      case "armazenamento":
      case "registrarMedicao": {
        // A validação de sessão, revogação estrita e Direção ocorre antes deste switch, inclusive no cache.
        try {
          const medicao = await medirArmazenamento({
            sb, url: SUPABASE_URL, segredo: SERVICE_KEY,
            plano: Deno.env.get("PAINEL_FRANQUIA_ARQUIVOS"),
            registrar: corpo.action === "registrarMedicao", atualizar: corpo.atualizar === true
          });
          return resposta({ ok:true, medicao });
        } catch {
          return resposta({erro:"Não foi possível consultar o armazenamento. Tente novamente em instantes."},503);
        }
      }
      case "exportar":
        return resposta({ ok: true, backup: await montarBackupPainel() });

      case "registrarManual": {
        await gravarStatus({ultimoDownload:new Date().toISOString()});
        return resposta({ ok: true });
      }

      case "backupAgora":
        return resposta({ ok: true, sistemas: await backupDoHub(corpo.sistema) });
      case "conferirBackupCompras": {
        try {
          const {backup,conferencia} = await obterBackupCompras(corpo.dia);
          await verificarPartesCompras(backup.arquivos,lerParteCompras);
          return resposta({ok:true,...conferencia});
        } catch(e) {
          return resposta({erro:"Não foi possível conferir a cópia do Compras: " + String((e as Error)?.message || "erro").slice(0,200)},400);
        }
      }

      case "restaurarBackupCompras": {
        try {
          const {backup,conferencia} = await obterBackupCompras(corpo.dia);
          const partesCriadas = await recuperarPartesCompras(backup.arquivos,lerParteCompras,sb.storage.from("compras-arquivos"));
          const configuracao: Record<string,unknown> = {};
          for (const chave of ["empresa","obras","setores","unidades","disciplinas","tiposDoc","assinaturas","clausulasOC"])
            if (Object.hasOwn(backup.cfg,chave)) configuracao[chave] = backup.cfg[chave];
          const {data,error} = await sb.rpc("compras_restaurar_backup",{
            p_registros:backup.registros,p_cfg:configuracao,p_sequencias:backup.seq
          });
          if (error || !Number.isInteger(data?.restaurados) || !Number.isInteger(data?.preservados))
            throw new Error("As partes foram conferidas, mas os registros não puderam ser recuperados.");
          const log = await sb.from("compras_log").insert({entrada:{acao:"recuperou cópia externa",por:s.nome || s.sub || "Direção",
            dia:corpo.dia,restaurados:data.restaurados,preservados:data.preservados,partesCriadas}});
          if (log.error) console.warn("[painel-backup] recuperação concluída sem registrar o histórico.");
          return resposta({ok:true,...data,anexos:conferencia.anexos,partes:conferencia.partes,partesCriadas});
        } catch(e) {
          return resposta({erro:"Não foi possível recuperar a cópia do Compras: " + String((e as Error)?.message || "erro").slice(0,200)},400);
        }
      }


      case "restaurar": {
        const bk = corpo.backup;
        if (!bk || bk.sistema !== "painel") {
          return resposta({ erro: "Arquivo de backup invalido (so restauro o painel por aqui)." }, 400);
        }
        if (![1, 2, 3].includes(bk.versao) || !bk.painel || Array.isArray(bk.painel)) {
          return resposta({ erro: "Formato ou versão do backup inválidos." }, 400);
        }
        const APELIDO_VOLTA: Record<string, string> = { ativos: "ativo", arquivosMeta: "arquivo" };
        const p = bk.painel;
        const registros: any[] = [];
        const incluir = (colecao: string, mapa: any) => {
          if (mapa == null) return;
          if (typeof mapa !== "object" || Array.isArray(mapa)) throw new Error("Coleção inválida: " + colecao);
          for (const [id, registro] of Object.entries(mapa)) {
            if (registro == null) continue;
            if (typeof registro !== "object" || Array.isArray(registro)) throw new Error("Registro inválido: " + colecao);
            registros.push({ colecao, id, registro });
          }
        };
        if (bk.versao >= 2) {
          for (const [nome, mapa] of Object.entries(p)) {
            if (nome === "config" || nome === "gestao" || nome === "tabelasMarketing" || nome === "tabelasMarketingNoBanco" || nome === "viradaCiclos") continue;
            incluir(APELIDO_VOLTA[nome] ?? nome, mapa);
          }
        } else {
          incluir("ov_rec", p.ov_rec); incluir("ov_orc", p.ov_orc);
          for (const [nome, registro] of Object.entries(p)) {
            if (nome.startsWith("ativo_")) incluir("ativo", { [nome.slice(6)]: registro });
          }
        }
        const contas = Object.entries(bk.contas ?? {}).map(([usuario, c]: [string, any]) => ({ ...c, usuario: c.usuario || usuario }));
        const resolver = async (a: any) => {
          if(!/^[a-f0-9]{64}$/.test(a.sha256)) throw new Error('Identificação de arquivo inválida.');
          const r = await buscarComRetentativa(`https://api.github.com/repos/${GH_REPO}/contents/arquivos/painel/${a.sha256}`,{headers:{Authorization:`Bearer ${GH_TOKEN}`,Accept:'application/vnd.github.raw+json','User-Agent':'impresilk-painel-backup'}});
          if(!r.ok) throw new Error('A cópia do arquivo não foi encontrada no repositório privado.');
          return new Uint8Array(await r.arrayBuffer());
        };
        // Um bucket por vez; a copia antiga (sem `bucket`) e toda do privado.
        const manifesto: any[] = Array.isArray(bk.arquivos) ? bk.arquivos : [];
        const ciclosVirada = conferirCopiaVirada(p.viradaCiclos, manifesto);
        const porBucket = new Map<string, any[]>();
        for (const a of manifesto) {
          if (a?.bucket && !["painel-publico", "painel-arquivos", "virada-evidencias"].includes(a.bucket)) throw new Error('Bucket desconhecido na cópia.');
          const b = a?.bucket || "painel-arquivos";
          if (!porBucket.has(b)) porBucket.set(b, []);
          porBucket.get(b)!.push(a);
        }
        const preparados: { quantidade: number; desfazer: () => Promise<void> }[] = [];
        try {
          for (const [b, lista] of porBucket) preparados.push(await prepararArquivos(sb.storage.from(b), lista, resolver, { preservarCriados: b === "virada-evidencias" }));
        } catch (e) { for (const p of [...preparados].reverse()) await p.desfazer(); throw e; }
        const arquivos = {
          quantidade: preparados.reduce((s, p) => s + p.quantidade, 0),
          desfazer: async () => { for (const p of [...preparados].reverse()) await p.desfazer(); },
        };
        try {
          const { data, error } = await sb.rpc(ciclosVirada.length ? "painel_restaurar_com_virada" : "painel_restaurar_atomico", {
            p_backup: { config: p.config ?? null, registros, contas, gestao: p.gestao ?? {},
              marketing: p.tabelasMarketing ? { ...p.tabelasMarketing, quem: s?.sub ?? "backup" } : null,
              ...(ciclosVirada.length ? { virada_ciclos: ciclosVirada } : {}) },
          });
          if (error || !data?.verificado) throw new Error(error?.message || "A recuperação não foi confirmada.");
          return resposta({ ok: true, ...data, arquivos:arquivos.quantidade, arquivosIncluidos:bk.versao>=3 });
        } catch(e) {
          // Uma falha de transporte pode vir depois do commit da recuperação.
          // Com A Virada, não apagar fotos potencialmente referenciadas. O
          // ensaio/operador reconcilia os arquivos privados antes de removê-los.
          if (!ciclosVirada.length) await arquivos.desfazer();
          else console.error('[painel-backup] Recuperação de A Virada não confirmada; arquivos privados preservados.');
          throw e;
        }

      }

      default:
        return resposta({ erro: "acao desconhecida" }, 400);
    }
  } catch (e) {
    console.error("[painel-backup] erro:", e);
    return resposta({ erro: "erro interno no backup" }, 500);
  }
});
