import {previaReclassificacao} from '../_shared/patrimonio-migracao.mjs';
import {ativoPermitido,bemPermitido,exigeInventario,temPermissao,FAMILIAS_EQUIPAMENTO,familiaVinculo,fichaAceitaBem,fichaBaixada,podeMexerNoVinculo,rotuloFichaVinculo,rotuloBemVinculo,eventoVinculo,eventoPublicoVinculo,comEventoVinculo,erroVinculo} from '../_shared/patrimonio-acesso.mjs';
import {lerPessoasPatrimonio,validarVinculoPessoa} from '../_shared/patrimonio-pessoas.mjs';
import {prepararFisico} from '../_shared/patrimonio-fisico.mjs';
import {atenderDocumentos} from '../_shared/documentos-handler.mjs';
import {atenderKitsLicitacoes} from '../_shared/licitacoes-kits-handler.mjs';
import {atenderCadastrosLicitacoes} from '../_shared/licitacoes-cadastros-handler.mjs';
import {atenderEntidadesLicitacoes} from '../_shared/licitacoes-entidades-handler.mjs';
import {atenderRotasLicitacoes} from '../_shared/licitacoes-rotas-handler.mjs';
import {atenderParticipacaoLicitacao} from '../_shared/licitacoes-participacao-handler.mjs';
import {consultarPesquisaLicitacoes} from '../_shared/licitacoes-pesquisa.mjs';
import {temHistoricoPessoal} from '../_shared/documentos.mjs';
import {validarComando} from '../_shared/licitacoes-comando.mjs';
import {validarOrigemPesquisa,idAgendamentoLicitacao,validarAgendamentoLicitacao} from '../_shared/licitacoes-agenda.mjs';
// ============================================================================
// painel-ativos — documentos, veiculos e maquinas (substitui ativos.js)
//
// MESMO contrato: listar | salvar | remover | guardarArquivo | lerArquivo.
//
// ATENCAO AO FORMATO DO ARQUIVO: este app trafega base64 PURO, SEM o prefixo
// "data:..." -- o cliente faz atob(base64) direto (src/services/ativos.js), e
// um prefixo quebraria a abertura do documento. E o INVERSO do Brief/PCP, que
// trafegam data URLs. Cada app tem seu contrato; aqui se preserva este.
//
// De-para:
//   ativo_<id>    -> painel_registros (colecao='ativo')       [um por linha]
//   arquivo_<id>  -> bytes no bucket painel-arquivos (chave <id>)
//                    + {mime, nome} em painel_registros (colecao='arquivo')
//
// O "um blob por item" do original era a defesa contra dois cadastros
// simultaneos se apagarem (aconteceu no primeiro teste da funcao). Uma linha
// por item no Postgres da a mesma garantia, agora pelo banco.
//
// Permissao: CADA tipo exige o modulo da tela dele -- inclusive nas acoes por
// id, onde o tipo e lido do registro gravado. Tipo sem modulo cadastrado no
// mapa e RECUSADO, nao liberado (ver MODULOS_DO_TIPO, la embaixo).
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { verificarJwt, crachaRevogado } from "../_shared/cripto.ts";
import { papelNoMarketing, papelGrava } from "../_shared/marketing-papel.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const JWT_SECRET = Deno.env.get("PAINEL_JWT_SECRET") ?? "";
const BUCKET = "painel-arquivos";
// "marketing" (logomarcas) e "licitacao" (editais) nao tem a mecanica de
// vencimento dos documentos, mas o esqueleto (item + arquivo anexo) e identico
// -- por isso vivem na mesma colecao, cada um com a sua tela.
// "predial" e o predio em si: cameras, ar condicionado, eletrica, hidraulica,
// portoes, alarme. Nao vence como documento -- o que interessa nele e o
// historico de manutencao e quanto ja custou. Por isso ele NAO aparece na tela
// de Documentos e ativos (que gira em torno de validade) e sim em Manutencoes.
// "seguro" e a apolice: vence como documento (por isso mora na tela de
// Documentos e ativos, e a Home avisa antes), mas carrega duas coisas que
// documento nao tem -- a seguradora e a importancia segurada.
const TIPOS = new Set(["documento", "veiculo", "maquina", "marketing", "licitacao", "predial", "informatica", "seguranca", "seguro", "garantia"]);

// FICHA TECNICA por familia -- a "especificacao" que a tela de Manutencoes pede
// ao cadastrar. Lista FECHADA e por tipo: sem isso, o objeto vira depositario de
// qualquer chave que um cliente resolva mandar, e um registro que hoje tem 20
// campos passa a ter tamanho imprevisivel (a listagem traz TODOS os itens de uma
// vez -- lixo aqui pesa em toda abertura da tela).
//
// Espelhado em src/lib/calc/manutencoes.js (ESPEC_CAMPOS). Mexeu la, mexe aqui.
const ESPEC_PERMITIDA: Record<string, string[]> = {
  veiculo: ["placa", "marcaModelo", "ano", "cor", "combustivel", "renavam", "chassi", "lugares", "possuiGrade", "motorista", "motoristaId"],
  maquina: ["fabricante", "modelo", "numeroSerie", "ano", "setor", "potencia"],
  predial: ["local", "marcaModelo", "quantidade", "instalacao","setorId","numero","tipoExtintor","capacidade","situacao","testeAutonomiaMinutos","tipoSinalizacao","endereco","unidadeConsumidora","tensao","potencia","kva","potenciaInstalada","placas","inversores","unidadesConsumidoras","tecnicoId"],
  informatica: ["local","marcaModelo","numeroSerie","quantidade","instalacao","fabricante","modelo","imei","processador","memoria","armazenamento","setorId","situacao","rede","enderecoIP","backup","tecnicoId"],
  seguranca: ["local","marcaModelo","numeroSerie","quantidade","instalacao","fabricante","modelo","setorId","situacao","numero","posicao","ambiente","gravadorId","canal","canaisTotais","diasGravacao","empresaMonitoramento","contatoMonitoramento","tipoPortao","automatizador","libera","zonas","sensores","autorizados","copias"],
};
const ESPEC_MAX = 180; // caracteres por campo: e ficha, nao observacao

// Patrimônio consulta o MESMO cadastro de Manutenções, mas sua permissão não
// concede os documentos, anexos, valores ou a edição geral dos ativos.
// Estrutura tem uma ação própria que só edita a ficha predial permitida.
// Esta projeção é uma lista fechada: campos novos no cadastro não vazam aqui.
function equipamentoParaPatrimonio(id: unknown, registro: any) {
  if (!registro || !FAMILIAS_EQUIPAMENTO.includes(registro.tipo)) return null;
  const texto = (valor: unknown, max = 180) =>
    typeof valor === "string" || (typeof valor === "number" && Number.isFinite(valor))
      ? String(valor).trim().slice(0, max) : "";
  const ativoId = texto(id);
  if (!ativoId) return null;
  const ficha = registro.especificacao && typeof registro.especificacao === "object"
    && !Array.isArray(registro.especificacao) ? registro.especificacao : {};
  let campos = registro.tipo === "veiculo"
    ? ["placa", "marcaModelo", "ano"] : registro.tipo === "maquina"
      ? ["fabricante", "modelo", "numeroSerie", "ano", "setor"] : ESPEC_PERMITIDA[registro.tipo];
  if(registro.tipo==='predial')campos=['Extintor','AVCB','Iluminação de emergência','Sinalização de segurança'].includes(registro.categoria)
    ? ['local','setorId','numero','tipoExtintor','capacidade','instalacao','situacao','testeAutonomiaMinutos','tipoSinalizacao']
    : ['Padrão de energia','Transformador','Usina fotovoltaica'].includes(registro.categoria)
      ? ['local','setorId','endereco','unidadeConsumidora','tensao','potencia','kva','potenciaInstalada','placas','inversores','unidadesConsumidoras','tecnicoId','situacao']
      : ['local','marcaModelo','quantidade','instalacao'];
  if(registro.tipo==='seguranca'){
    const especificos:Record<string,string[]>={
      'Câmera':['numero','posicao','ambiente','gravadorId','canal'],'Câmeras / CFTV':['numero','posicao','ambiente','gravadorId','canal'],
      'DVR/NVR':['canaisTotais','diasGravacao'],'Alarme':['empresaMonitoramento','contatoMonitoramento','zonas','sensores','autorizados'],
      'Chave':['copias'],'Portão':['tipoPortao','automatizador','copias'],'Portão / automatizador':['tipoPortao','automatizador','copias'],
      'Acesso facial':['libera','autorizados'],
    };
    campos=['local','marcaModelo','fabricante','modelo','numeroSerie','setorId','situacao',...(especificos[registro.categoria]||[])];
  }
  const listas:Record<string,string[]>={zonas:['id','nome','local'],sensores:['id','nome','local','zonaId'],autorizados:['id','pessoaId','liberadoEm','bloqueadoEm'],copias:['id','numero','pessoaId','entrega','devolucao','tipo']};
  const projetarCampo=(campo:string)=>{
    if(campo==='unidadesConsumidoras')return Array.isArray(ficha[campo])?ficha[campo].filter((x:any)=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x)).slice(0,200):[];
    if(!listas[campo])return texto(ficha[campo],Number.POSITIVE_INFINITY);
    return Array.isArray(ficha[campo])?ficha[campo].slice(0,200).filter((x:any)=>x&&typeof x==='object'&&!Array.isArray(x)).map((x:any)=>Object.fromEntries(listas[campo].map(k=>[k,texto(x[k],Number.POSITIVE_INFINITY)]))):[];
  };
  return {
    id: ativoId,
    tipo: registro.tipo,
    nome: texto(registro.nome),
    ...(["predial","informatica","seguranca"].includes(registro.tipo) ? {
      categoria: texto(registro.categoria, 120),
      identificacao: texto(registro.identificacao, 120),
      observacao: texto(registro.observacao, 2000),
    } : {}),
    responsavel: texto(registro.responsavel),
    responsavelId: texto(registro.responsavelId),
    bemId: texto(registro.bemId),
    especificacao: Object.fromEntries(campos.map(campo => [campo, projetarCampo(campo)])),
    ...(['Extintor','AVCB','Iluminação de emergência','Sinalização de segurança'].includes(registro.categoria) ? {validade:texto(registro.validade,10),arquivoIncendio:registro.arquivoIncendio?{nome:texto(registro.arquivoIncendio.nome),mime:texto(registro.arquivoIncendio.mime)}:null} : {}),
    atualizadoEm: texto(registro.atualizadoEm, 40),
    atualizadoPor: texto(registro.atualizadoPor),
  };
}

// A projeção do Patrimônio nunca volta a ser um registro inteiro de ativos.
// Somente estes campos são editáveis; documentos, valores e vínculos ficam
// como estão na base compartilhada de Manutenções.
function camposEstrutura(item: any, anterior: any) {
  const texto = (valor: unknown, nome: string, max: number, obrigatorio = false) => {
    if (valor == null) valor = "";
    if (typeof valor !== "string") throw new Error("Informe um texto válido em " + nome + ".");
    const limpo = valor.trim();
    if (limpo.length > max) throw new Error(nome + ": use até " + max + " caracteres.");
    if (obrigatorio && !limpo) throw new Error("Informe " + nome + ".");
    return limpo;
  };
  if (item.especificacao !== undefined && (!item.especificacao ||
      typeof item.especificacao !== "object" || Array.isArray(item.especificacao))) {
    throw new Error("Ficha da estrutura inválida.");
  }
  const antes = anterior.especificacao && typeof anterior.especificacao === "object"
    && !Array.isArray(anterior.especificacao) ? anterior.especificacao : {};
  const ficha = { ...antes, ...(item.especificacao || {}) };
  const quantidade = typeof ficha.quantidade === "number" ? ficha.quantidade :
    typeof ficha.quantidade === "string" && /^\d+$/.test(ficha.quantidade.trim()) ? Number(ficha.quantidade) : NaN;
  if (!Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > 1000000) {
    throw new Error("Informe uma quantidade inteira de 1 a 1.000.000.");
  }
  const instalacao = texto(ficha.instalacao, "a data de instalação", 10);
  if (instalacao && (!/^\d{4}-\d{2}-\d{2}$/.test(instalacao) || instalacao.startsWith("0000") ||
      !Number.isFinite(Date.parse(instalacao + "T00:00:00Z")) ||
      new Date(instalacao + "T00:00:00Z").toISOString().slice(0, 10) !== instalacao)) {
    throw new Error("Informe uma data de instalação válida.");
  }
  const campo = (chave: string) => item[chave] === undefined ? anterior[chave] : item[chave];
  return {
    nome: texto(campo("nome"), "o nome", 180, true),
    categoria: texto(campo("categoria"), "a categoria", 120, true),
    identificacao: texto(campo("identificacao"), "a identificação", 120),
    responsavel: texto(campo("responsavel"), "o responsável", 180),
    observacao: texto(campo("observacao"), "a observação", 2000),
    especificacao: {
      ...antes,
      local: texto(ficha.local, "o local", 120, true),
      marcaModelo: texto(ficha.marcaModelo, "a marca e o modelo", 120),
      quantidade: String(quantidade), instalacao,
    },
  };
}

// Igual ao resto do `limpo`: chave ausente MANTEM o que ja estava gravado,
// string vazia limpa. Se o corpo nao traz `especificacao` nenhuma (formulario
// antigo, outra tela), a ficha inteira fica intacta.
function limparEspec(tipo: string, vindo: unknown, antes: unknown) {
  const permitidas = ESPEC_PERMITIDA[tipo];
  if (!permitidas) return {};                       // documento/marketing/licitacao nao tem ficha
  const anterior = (antes ?? {}) as Record<string, unknown>;
  if (vindo === undefined || vindo === null) {
    // Mantem so o que continua permitido para este tipo.
    const so: Record<string, string> = {};
    for (const k of permitidas) {
      if(Array.isArray(anterior[k]))continue;
      const v = String(anterior[k] ?? "").trim();
      if (v) so[k] = v;
    }
    return so;
  }
  // Corpo malformado (string, array, numero) NAO pode apagar a ficha que ja
  // esta gravada: seria perder dado por causa de um cliente com defeito. Trata
  // igual a "nao veio" -- mantem o que estava.
  if (typeof vindo !== "object" || Array.isArray(vindo)) {
    return limparEspec(tipo, undefined, antes);
  }
  const dado = vindo as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const k of permitidas) {
    if(Array.isArray(anterior[k])||Array.isArray(dado[k]))continue;
    const bruto = k in dado ? dado[k] : anterior[k];
    const v = String(bruto ?? "").trim();
    if (k in dado && v.length > ESPEC_MAX && v !== String(anterior[k] ?? "").trim())
      throw Object.assign(new Error(k + ": use até " + ESPEC_MAX + " caracteres."), {status:422});
    if (v) out[k] = v;                              // campo vazio nao ocupa espaco no registro
  }
  return out;
}
const MAX_ARQUIVO = 4 * 1024 * 1024; // 4 MB em base64 (~3 MB de arquivo)

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const b64ParaBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function bytesParaB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  const BLOCO = 0x8000;
  for (let i = 0; i < bytes.length; i += BLOCO) s += String.fromCharCode(...bytes.subarray(i, i + BLOCO));
  return btoa(s);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "use POST" }, 405);
  if (!JWT_SECRET) return resposta({ erro: "Login nao configurado no servidor." }, 503);

  const m = String(req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  const sessao = m ? await verificarJwt(m[1], JWT_SECRET) : null;
  if (sessao && await crachaRevogado(sb, "painel", sessao)) {
    return resposta({ erro: "Seu acesso foi encerrado. Fale com a direção.", semSessao: true }, 401);
  }
  if (!sessao) return resposta({ erro: "Entre no sistema.", semSessao: true }, 401);
  const quem = sessao.nome || sessao.sub || "alguem";

  // Os sete tipos moram nesta colecao mas pertencem a TELAS diferentes, com
  // permissoes diferentes. Sem esta amarra, uma conta com acesso so a
  // Orcamentos listava os editais e podia baixar e apagar arquivo deles --
  // o modulo existia so no menu.
  //
  // ATE 14/09/2026 QUATRO TIPOS FICAVAM DE FORA DESTE MAPA -- documento,
  // veiculo, maquina e seguro -- e o `if (!mod) return true` de entao abria a
  // porta para eles. Qualquer pessoa logada, ainda que a direcao tivesse
  // marcado um unico modulo de consulta, listava, GRAVAVA, APAGAVA e baixava
  // as certidoes da empresa, o contrato social, as apolices com a importancia
  // segurada e a ficha dos carros e maquinas. A tela de conceder acesso
  // prometia o contrario, com todas as letras: "o que nao estiver marcado nao
  // aparece no menu nem responde se a pessoa digitar o endereco".
  //
  // Agora TODO tipo tem dono, e tipo SEM dono RECUSA (ver `podeTipo`). Tipo
  // novo nasce fechado: esquecer de cadastrar aqui tranca a tela, e tranca
  // aparece no mesmo dia -- ao contrario de abrir, que ninguem vai procurar.
  const MODULOS_DO_TIPO: Record<string, string[]> = {
    documento: ["documentos"],
    seguro: ["documentos"],
    garantia: ["documentos"],
    // Veiculo e maquina tem DUAS telas: "Documentos e ativos" (a validade do
    // IPVA, do licenciamento, da revisao) e "Manutencoes", que cadastra o
    // mesmo carro para lancar gasto e historico. Exigir so `documentos`
    // trancaria quem cuida da manutencao fora do cadastro dela.
    veiculo: ["documentos", "manutencoes"],
    maquina: ["documentos", "manutencoes"],
    marketing: ["marketing"],
    licitacao: ["licitacoes"],
    predial: ["manutencoes"],
    informatica: ["manutencoes"],
    seguranca: ["manutencoes"],
  };
  const perms: string[] = Array.isArray(sessao.perms) ? sessao.perms : [];
  const podeTipo = (tipo: string) => {
    if (sessao.master === true || perms.includes("*")) return true;
    if(tipo === "seguranca" && !perms.includes("seguranca")) return false;
    const mods = Object.hasOwn(MODULOS_DO_TIPO, tipo) ? MODULOS_DO_TIPO[tipo] : null;
    if (!mods) return false;
    return mods.some((m) => perms.includes(m));
  };
  // Le o tipo do item guardado -- as acoes por id (remover, arquivos) so
  // recebem o id, entao a permissao depende do que esta gravado.
  const registroDoId = async (id: string) => {
    const { data, error } = await sb.from("painel_registros").select("registro")
      .eq("colecao", "ativo").eq("id", id).maybeSingle();
    if(error)throw error;
    return data?.registro as any || null;
  };
  const tipoDoId = async (id: string): Promise<string | null> => (await registroDoId(id))?.tipo ?? null;
  // As portas antigas obedecem à mesma classificação explícita de titular.
  // Um controle sem titular confirmado é pendente, nunca presumido empresa.
  const podeRegistro = async (registro: any) => {
    if(!podeTipo(registro?.tipo))return false;
    if(!['documento','seguro','garantia'].includes(registro?.tipo))return true;
    if(!temPermissao(sessao,'documentos'))return false;
    if((registro.pessoalHistorico===true||Array.isArray(registro.versoes)&&registro.versoes.length)&&!temPermissao(sessao,'documentos-pessoais')){
      const titulares=new Map();
      if(registro.pessoalHistorico!==true)for(const id of new Set(registro.versoes.map((v:any)=>v.snapshot?.titularId).filter(Boolean))){
        const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','documentos_titulares').eq('id',id).maybeSingle();
        if(error)throw error;if(data?.registro)titulares.set(id,data.registro);
      }
      if(temHistoricoPessoal(registro,titulares))return false;
    }
    if((registro.origem==='seguranca'||registro.origemTipo==='seguranca')&&!temPermissao(sessao,'seguranca'))return false;
    if(Array.isArray(registro.ativoIds)&&!temPermissao(sessao,'seguranca'))for(const id of registro.ativoIds){
      const atual=await registroDoId(id);
      const {data,error}=atual?{data:null,error:null}:await sb.from('painel_registros').select('registro').eq('colecao','ativo_lixeira').eq('id',id).maybeSingle();
      if(error)throw error;if(!(atual||data?.registro)||(atual||data?.registro)?.tipo==='seguranca')return false;
    }
    if(temPermissao(sessao,'documentos-pessoais'))return true;
    if(!registro.titularId)return false;
    const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','documentos_titulares').eq('id',registro.titularId).maybeSingle();
    if(error)throw error;return data?.registro?.tipo==='empresa';
  };
  const barraId = async (id: string) => {
    const registro = await registroDoId(id);
    if (registro && !await podeRegistro(registro)) return resposta({ erro: "Voce nao tem acesso a este modulo." }, 403);
    return null;
  };
  const retornoLegado=(registro:any)=>{
    const item=ativoPermitido(registro,sessao);
    if(!['documento','seguro','garantia'].includes(item?.tipo))return item;
    const arquivo=(a:any)=>a?{id:a.id,nome:a.nome,mime:a.mime,criadoEm:a.criadoEm,criadoPor:a.criadoPor}:null;
    const publico={...item,...(Array.isArray(item.versoes)?{versoes:item.versoes.map((v:any)=>({id:v.id,emissao:v.emissao,validade:v.validade,arquivo:arquivo(v.arquivo),anexos:(v.anexos||[]).map(arquivo),criadoEm:v.criadoEm,criadoPor:v.criadoPor}))}:{}),...(Array.isArray(item.anexos)?{anexos:item.anexos.map(arquivo)}:{})};
    if(item.tipo!=='seguro'){delete publico.valor;delete publico.valorSegurado;}
    return publico;
  };
  // GRAVAR pede mais que ver. O Marketing tem papel dentro do modulo
  // (painel_mkt_papeis): quem e so "visualizacao" ve os materiais, mas nao
  // envia, troca, apaga nem restaura. O papel vem da mesma funcao que a
  // painel-marketing usa, para as duas portas nunca discordarem.
  let papelMkt: string | null = null;
  const barraGravar = async (tipo: string) => {
    if (!podeTipo(tipo)) return resposta({ erro: "Voce nao tem acesso a este modulo." }, 403);
    if (tipo === "marketing") {
      papelMkt ??= await papelNoMarketing(sb, sessao);
      if (!papelGrava(papelMkt)) return resposta({ erro: "Seu papel no Marketing é só de visualização." }, 403);
    }
    return null;
  };

  let corpo: any = {};
  try {
    corpo = await req.json();
  } catch {
    return resposta({ erro: "json invalido" }, 400);
  }

  try {
    let equipeRH: Promise<any[]> | undefined;
    const pessoasRH=()=>equipeRH ||= lerPessoasPatrimonio(sb);
    const revalidarSessao=async()=>{
      const atual=await verificarJwt(m![1],JWT_SECRET);
      if(!atual||await crachaRevogado(sb,'painel',atual,true))throw Object.assign(new Error('Seu acesso foi encerrado. Entre novamente.'),{status:401});
      // A identidade do token não muda durante a operação; a revogação é relida sem cache.
      return atual;
    };
    // ── Vínculo do bem do inventário com a ficha de cima (PLANO-VINCULO.md).
    // Fonte única: ativo.bemId. bem.origemAtivoId é legado e espelho de Carros
    // e Máquinas; o bem descobre a ficha pelos dois. Só select/eq/maybeSingle
    // nestas leituras: é o que todas as portas de gravação já usam.
    const falhaVinculo=(codigo:string,...args:any[])=>{const {corpo:c,status}=erroVinculo(codigo,...args);return resposta(c,status);};
    const lerRegistro=async(colecao:string,id:string)=>{
      const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao',colecao).eq('id',id).maybeSingle();
      if(error)throw error;
      return (data?.registro as any)||null;
    };
    const idsOnde=async(colecao:string,campo:string,valor:string)=>{
      const {data,error}=await sb.from('painel_registros').select('id').eq('colecao',colecao).eq('registro->>'+campo,valor);
      if(error)throw error;
      return (data||[]).map((r:any)=>String(r.id));
    };
    // Versão sempre sobe, mesmo no mesmo milissegundo: serve de atualizadoEm e
    // de hora do evento, que assim fica depois de tudo o que veio antes.
    const versaoNova=(...anteriores:unknown[])=>new Date(Math.max(Date.now(),...anteriores.map(a=>(Date.parse(String(a||''))||0)+1))).toISOString();
    const anexarEdital=async(registro:any,arquivo:any)=>{
      if(!arquivo||typeof arquivo!=='object')throw Object.assign(new Error('Arquivo do edital inválido.'),{status:422});
      const base64=String(arquivo.base64||'');
      if(!base64||!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)||base64.length%4!==0)throw Object.assign(new Error('Conteúdo do edital inválido.'),{status:422});
      if(base64.length>MAX_ARQUIVO)throw Object.assign(new Error('Edital acima de 3 MB.'),{status:413});
      const bytes=b64ParaBytes(base64);
      if(bytes.length>3*1024*1024)throw Object.assign(new Error('Edital acima de 3 MB.'),{status:413});
      const nome=String(arquivo.nome||'edital.pdf').trim(),mime=String(arquivo.mime||'application/pdf');
      if(nome.length>240||mime.length>120)throw Object.assign(new Error('Nome ou tipo do edital muito longo.'),{status:422});
      const arquivoId=crypto.randomUUID(),chave=`licitacoes/${encodeURIComponent(registro.id)}/${arquivoId}`;
      await revalidarSessao();
      const {error}=await sb.storage.from(BUCKET).upload(chave,bytes,{contentType:mime,upsert:false});
      if(error)throw Object.assign(new Error('Não foi possível enviar o edital. A ficha e o anexo anterior foram preservados.'),{status:503});
      const anterior=registro.arquivoEdital||(registro.temArquivo?{chave:registro.id,nome:registro.arquivoNome||'edital.pdf',mime:'application/pdf',legado:true}:null);
      return {...registro,temArquivo:true,arquivoNome:nome,arquivoEdital:{id:arquivoId,chave,nome,mime,bytes:bytes.length,enviadoEm:registro.atualizadoEm},
        arquivosEdital:[...(registro.arquivosEdital||[]),...(anterior?[anterior]:[])]};
    };
    const rotuloDaFicha=async(fichaId:string)=>{
      const ficha=fichaId?await lerRegistro('ativo',fichaId):null;
      return rotuloFichaVinculo(ficha,sessao,{retirada:!ficha});
    };
    const rotuloDoBem=async(id:string)=>rotuloBemVinculo(await lerRegistro('patrimonio',id),id);
    switch (corpo.action) {
      case 'prepararParticipacaoLicitacao': {
        if(!temPermissao(sessao,'licitacoes')||!temPermissao(sessao,'calendario-empresa'))return resposta({erro:'Seu acesso precisa incluir Licitações e Calendário da empresa.'},403);
        const revalidarSessao=async()=>{
          const atual=await verificarJwt(m![1],JWT_SECRET);
          if(!atual||await crachaRevogado(sb,'painel',atual,true))throw Object.assign(new Error('Seu acesso foi encerrado. Entre novamente.'),{status:401});
          if(!temPermissao(atual,'licitacoes')||!temPermissao(atual,'calendario-empresa'))throw Object.assign(new Error('Seu acesso precisa incluir Licitações e Calendário da empresa.'),{status:403});
        };
        return await atenderParticipacaoLicitacao({sb,sessao,corpo,resposta,quem,revalidarSessao,consultar:id=>consultarPesquisaLicitacoes({token:Deno.env.get('LICITACOES_PAINEL_TOKEN')??'',id})});
      }
      case 'listarRotasLicitacoes':
      case 'salvarRotaLicitacoes': {
        if(!temPermissao(sessao,'licitacoes'))return resposta({erro:'Sem acesso a Licitações.'},403);
        const revalidarSessao=async()=>{
          if(!await verificarJwt(m![1],JWT_SECRET)||await crachaRevogado(sb,'painel',sessao,true))throw Object.assign(new Error('Seu acesso foi encerrado. Entre novamente.'),{status:401});
        };
        return await atenderRotasLicitacoes({sb,sessao,corpo,resposta,quem,revalidarSessao});
      }
      case 'listarEntidadesLicitacoes':
      case 'salvarEntidadeLicitacoes':
      case 'arquivarEntidadeLicitacoes': {
        if(!temPermissao(sessao,'licitacoes'))return resposta({erro:'Sem acesso a Licitações.'},403);
        const revalidarSessao=async()=>{
          if(!await verificarJwt(m![1],JWT_SECRET)||await crachaRevogado(sb,'painel',sessao,true))throw Object.assign(new Error('Seu acesso foi encerrado. Entre novamente.'),{status:401});
        };
        return await atenderEntidadesLicitacoes({sb,sessao,corpo,resposta,quem,revalidarSessao});
      }
      case 'listarCadastrosLicitacoes':
      case 'salvarCadastroLicitacoes':
      case 'arquivarCadastroLicitacoes': {
        if(!temPermissao(sessao,'licitacoes'))return resposta({erro:'Sem acesso a Licitações.'},403);
        const revalidarSessao=async()=>{
          if(!await verificarJwt(m![1],JWT_SECRET)||await crachaRevogado(sb,'painel',sessao,true))throw Object.assign(new Error('Seu acesso foi encerrado. Entre novamente.'),{status:401});
        };
        return await atenderCadastrosLicitacoes({sb,sessao,corpo,resposta,quem,revalidarSessao});
      }
      case 'listarKitsLicitacoes':
      case 'salvarKitLicitacoes':
      case 'arquivarKitLicitacoes':
      case 'restaurarKitLicitacoes':
      case 'prepararDownloadKitLicitacoes':
        return await atenderKitsLicitacoes({sb,sessao,corpo,resposta,quem,revalidarSessao});
      case 'listarDocumentos':
      case 'salvarControle':
      case 'renovarControle':
      case 'lerVersaoDocumento':
      case 'removerControle':
      case 'lixeiraDocumentos':
      case 'restaurarControle':
      case 'salvarTitular':
      case 'salvarRequisito':
      case 'previaDocumentos':
        return await atenderDocumentos({sb,sessao,corpo,resposta,quem,pessoasRH,bytesParaB64,bucket:BUCKET,revalidarSessao});
      case "previaMigracaoPatrimonio": {
        if(sessao.master !== true) return resposta({erro:'Só a direção confere a migração.'},403);
        const linhas=[];
        for(let de=0;;de+=1000){
          const {data,error}=await sb.from('painel_registros').select('id,registro').eq('colecao','ativo').eq('registro->>tipo','predial').order('id').range(de,de+999);
          if(error) throw error;
          linhas.push(...(data||[])); if((data||[]).length<1000)break;
        }
        return resposta({ok:true,somenteLeitura:true,itens:previaReclassificacao(linhas)});
      }
      case "listarPatrimonio": {
        if (sessao.master !== true && !perms.includes("*") && !perms.includes("patrimonio") && !perms.includes("inventario-valores") && !perms.includes("seguranca")) {
          return resposta({ erro: "Voce nao tem acesso ao Patrimônio." }, 403);
        }
        const itens = [];
        const PASSO = 1000;
        for (let de = 0; ; de += PASSO) {
          const { data, error } = await sb.from("painel_registros").select("id,registro")
            .eq("colecao", "ativo").in("registro->>tipo", temPermissao(sessao,"seguranca") ? FAMILIAS_EQUIPAMENTO : FAMILIAS_EQUIPAMENTO.filter(t=>t!=="seguranca"))
            .order("id").range(de, de + PASSO - 1);
          if (error) throw new Error(error.message);
          for (const linha of data ?? []) {
            if(linha.registro?.tipo==='seguranca'&&!temPermissao(sessao,'seguranca'))continue;
            if(linha.registro?.tipo!=='seguranca'&&!temPermissao(sessao,'patrimonio')&&!temPermissao(sessao,'inventario-valores'))continue;
            const item = equipamentoParaPatrimonio(linha.id, linha.registro);
            if (item) itens.push(item);
          }
          if ((data ?? []).length < PASSO) break;
        }
        // Quem tem Inventário e valores e não tem Segurança precisa saber que o
        // bem está ligado a uma ficha de Segurança, sem ver a ficha: só o par de
        // ids. Nas outras sessões nenhuma consulta a mais é feita.
        const vinculosOcultos: { ativoId: string; bemId: string }[] = [];
        if (temPermissao(sessao, "inventario-valores") && !temPermissao(sessao, "seguranca")) {
          const textoId = (valor: unknown) => typeof valor === "string" || (typeof valor === "number" && Number.isFinite(valor))
            ? String(valor).trim().slice(0, 180) : "";
          for (let de = 0; ; de += PASSO) {
            const { data, error } = await sb.from("painel_registros").select("id,registro")
              .eq("colecao", "ativo").eq("registro->>tipo", "seguranca").order("id").range(de, de + PASSO - 1);
            if (error) throw new Error(error.message);
            for (const linha of data ?? []) {
              const ativoId = textoId(linha.id);
              if (ativoId && linha.registro?.tipo === "seguranca") vinculosOcultos.push({ ativoId, bemId: textoId(linha.registro?.bemId) });
            }
            if ((data ?? []).length < PASSO) break;
          }
        }
        return resposta({ ok: true, itens, vinculosOcultos });
      }

      // Ligar pela ficha do bem (ou depois de salvar a Estrutura): uma gravação
      // só, na ficha, conferida pela regra adiada painel_ativo_bem_direto_integro.
      // O bem não é gravado. Toda recusa acontece antes de qualquer gravação.
      case "vincularFicha":
      case "desvincularFicha": {
        const ligar = corpo.action === "vincularFicha";
        const ID_VINCULO = /^[A-Za-z0-9_-]{1,180}$/;
        const { bemId, ativoId, versaoFicha, versaoBem } = corpo;
        if (typeof bemId !== "string" || !ID_VINCULO.test(bemId) || typeof ativoId !== "string" || !ID_VINCULO.test(ativoId)) return falhaVinculo("idInvalido");
        if (typeof versaoFicha !== "string" || typeof versaoBem !== "string") return falhaVinculo("versaoInvalida");
        const tela = corpo.origem === "bem" || corpo.origem === "ficha" ? corpo.origem : undefined;
        if (!temPermissao(sessao, "inventario-valores")) return falhaVinculo("semInventario");
        const ficha = await lerRegistro("ativo", ativoId);
        if (ligar) {
          if (!ficha) return falhaVinculo(await lerRegistro("ativo_lixeira", ativoId) ? "fichaRetirada" : "fichaNaoEncontrada");
          if (!fichaAceitaBem(ficha)) return falhaVinculo("fichaNaoLiga");
          if (!podeMexerNoVinculo(sessao, ficha)) return falhaVinculo("semPermissaoFamilia", ficha);
          const bem = await lerRegistro("patrimonio", bemId);
          if (!bem) return falhaVinculo(await lerRegistro("registro_lixeira", "patrimonio:" + bemId) ? "bemExcluido" : "bemNaoEncontrado");
          const outrosBensDaFicha = (await idsOnde("patrimonio", "origemAtivoId", ativoId)).filter(id => id !== bemId);
          const outrasFichasDoBem = (await idsOnde("ativo", "bemId", bemId)).filter(id => id !== ativoId);
          const direto = String(ficha.bemId || ""), inverso = String(bem.origemAtivoId || "");
          // Duplo clique ou resposta perdida: o par já está ligado e nenhum dos
          // dois tem outra ligação. Nada é gravado.
          if ((direto === bemId || inverso === ativoId) && [bemId, ""].includes(direto) && [ativoId, ""].includes(inverso)
            && !outrosBensDaFicha.length && !outrasFichasDoBem.length) {
            return resposta({ ok: true, jaLigado: true, ficha: equipamentoParaPatrimonio(ativoId, ficha) });
          }
          if (fichaBaixada(ficha)) return falhaVinculo("fichaBaixada");
          if (bem.situacao === "baixado") return falhaVinculo("bemBaixado");
          if (versaoFicha !== (ficha.atualizadoEm || "")) return falhaVinculo("fichaMudou");
          if (versaoBem !== (bem.atualizadoEm || "")) return falhaVinculo("bemMudou");
          // Daqui em diante o par não está ligado: qualquer outra ligação de um dos
          // dois recusa, com o nome do que está do outro lado.
          const outroBem = direto && direto !== bemId ? direto : outrosBensDaFicha[0];
          if (outroBem) return falhaVinculo("fichaJaLigada", await rotuloDoBem(outroBem));
          const outraFicha = inverso && inverso !== ativoId ? inverso : outrasFichasDoBem[0];
          if (outraFicha) return falhaVinculo("bemJaLigado", await rotuloDaFicha(outraFicha));
          const agora = versaoNova(ficha.atualizadoEm, bem.atualizadoEm);
          const evento = eventoVinculo({ acao: "vinculado", ficha, ativoId, bemId, bemCodigo: bem.codigo, sessao, via: "vincularFicha", lado: "ficha", tela, agora });
          const novo = { ...ficha, bemId, historicoVinculo: comEventoVinculo(ficha.historicoVinculo, evento), atualizadoEm: agora, atualizadoPor: quem };
          const { data, error } = await sb.rpc("painel_registro_gravar", { p_colecao: "ativo", p_id: ativoId, p_registro: novo, p_anterior: ficha });
          if (error) {
            if (["40001", "23503"].includes(error.code)) return falhaVinculo("corrida");
            throw Object.assign(new Error(error.message), { code: error.code });
          }
          return resposta({ ok: true, ficha: equipamentoParaPatrimonio(ativoId, data || novo), evento: eventoPublicoVinculo(evento) });
        }

        // Desfazer exatamente o par, onde houver: e1 no bem (origemAtivoId), e2 na
        // ficha ativa (bemId), e3 na cópia da ficha retirada. A ordem é imposta
        // pela regra do banco: limpar ativo.bemId com o bem ainda apontando para a
        // ficha é recusado. Então: W1 no bem, W2 na ficha (sempre, para subir a
        // versão), W3 na lixeira. Falhou W2 ou W3, o bem volta como estava.
        const retirada = ficha ? null : await lerRegistro("ativo_lixeira", ativoId);
        const qualFicha = ficha || retirada;
        if (qualFicha && !familiaVinculo(qualFicha)) return falhaVinculo("fichaNaoLiga");
        if (qualFicha && !podeMexerNoVinculo(sessao, qualFicha)) return falhaVinculo("semPermissaoFamilia", qualFicha);
        const bem = await lerRegistro("patrimonio", bemId);
        const e1 = !!bem && bem.origemAtivoId === ativoId;
        const e2 = !!ficha && ficha.bemId === bemId;
        const e3 = !!retirada && retirada.bemId === bemId;
        if (!e1 && !e2 && !e3) {
          return resposta({ ok: true, jaDesfeito: true, ficha: ficha ? equipamentoParaPatrimonio(ativoId, ficha) : null, bem: bem ? bemPermitido({ ...bem, id: bemId }, sessao) : null });
        }
        if (e1 && versaoBem !== (bem.atualizadoEm || "")) return falhaVinculo("bemMudou");
        if (ficha && versaoFicha !== (ficha.atualizadoEm || "")) return falhaVinculo("fichaMudou");
        if (e2) {
          const outro = (await idsOnde("patrimonio", "origemAtivoId", ativoId)).find(id => id !== bemId);
          if (outro) return falhaVinculo("outroBemNaFicha", await rotuloDoBem(outro));
        }
        const agora = versaoNova(ficha?.atualizadoEm, bem?.atualizadoEm);
        const evento = eventoVinculo({ acao: "desvinculado", ficha: qualFicha, ativoId, bemId, bemCodigo: bem?.codigo, sessao, via: "desvincularFicha",
          lado: e1 && (e2 || e3) ? "ambos" : e1 ? "bem" : "ficha", tela, agora });
        const gravar = (colecao: string, id: string, registro: any, anterior: any) =>
          sb.rpc("painel_registro_gravar", { p_colecao: colecao, p_id: id, p_registro: registro, p_anterior: anterior });
        let bemGravado: any = null;
        if (e1) {
          const { origemAtivoId: _desfeito, ...semOrigem } = bem;
          const novoBem = { ...semOrigem, historico: comEventoVinculo(bem.historico, evento), atualizadoEm: agora,
            atualizadoPor: String(sessao.sub || ""), atualizadoPorNome: String(sessao.nome || sessao.sub || "") };
          const { data, error } = await gravar("patrimonio", bemId, novoBem, bem);
          if (error) {
            if (["40001", "23503"].includes(error.code)) return falhaVinculo("corrida");
            throw Object.assign(new Error(error.message), { code: error.code });
          }
          bemGravado = data || novoBem;
        }
        let fichaGravada: any = null, falhou: any = null;
        if (ficha) {
          const novaFicha = { ...ficha, ...(e2 ? { bemId: "" } : {}), historicoVinculo: comEventoVinculo(ficha.historicoVinculo, evento),
            atualizadoEm: agora, atualizadoPor: quem };
          const { data, error } = await gravar("ativo", ativoId, novaFicha, ficha);
          if (error) falhou = error; else fichaGravada = data || novaFicha;
        } else if (e3) {
          const { bemId: _desfeito, ...semBem } = retirada;
          const { error } = await gravar("ativo_lixeira", ativoId, { ...semBem, historicoVinculo: comEventoVinculo(retirada.historicoVinculo, evento) }, retirada);
          if (error) falhou = error;
        }
        if (falhou) {
          if (bemGravado) {
            // Devolve o bem ao que era. Se até isso falhar, sobra a ficha ainda
            // com bemId e o bem sem origem: um vínculo válido só pela ficha, que
            // um novo Desfazer resolve com uma gravação.
            const { error: falhaVolta } = await gravar("patrimonio", bemId, bem, bemGravado);
            if (falhaVolta) {
              console.error("[painel-ativos] vínculo desfeito só no bem:", falhou, falhaVolta);
              return falhaVinculo("parcial");
            }
            return falhaVinculo("corrida");
          }
          if (["40001", "23503"].includes(falhou.code)) return falhaVinculo("corrida");
          throw Object.assign(new Error(falhou.message), { code: falhou.code });
        }
        return resposta({ ok: true, ficha: fichaGravada ? equipamentoParaPatrimonio(ativoId, fichaGravada) : null,
          bem: bemGravado ? bemPermitido({ ...bemGravado, id: bemId }, sessao) : null, evento: eventoPublicoVinculo(evento) });
      }

      // Histórico do vínculo para a ficha do bem: o que ficou no bem mais o que
      // ficou nas fichas (ativas e retiradas). O mesmo evento grava o mesmo id
      // nos dois lados, então aparece uma vez só. O login nunca desce.
      case "historicoVinculo": {
        const bemId = corpo.bemId;
        if (typeof bemId !== "string" || !/^[A-Za-z0-9_-]{1,180}$/.test(bemId)) return falhaVinculo("idInvalido");
        if (!temPermissao(sessao, "inventario-valores")) return falhaVinculo("semInventario");
        const bem = await lerRegistro("patrimonio", bemId);
        if (!bem) return falhaVinculo("bemNaoEncontrado");
        const ehEvento = (e: any) => e && typeof e === "object" && typeof e.id === "string" && e.id && ["vinculado", "desvinculado"].includes(e.acao);
        // Cada lista já vem em ordem de gravação: no empate de hora, vale a posição.
        const eventos: any[] = (Array.isArray(bem.historico) ? bem.historico : []).filter(ehEvento);
        for (const colecao of ["ativo", "ativo_lixeira"]) {
          for (let de = 0; ; de += 1000) {
            const { data, error } = await sb.from("painel_registros").select("id,registro").eq("colecao", colecao).order("id").range(de, de + 999);
            if (error) throw error;
            for (const linha of data ?? []) {
              const lista = linha.registro?.historicoVinculo;
              if (Array.isArray(lista)) eventos.push(...lista.filter((e: any) => ehEvento(e) && e.bemId === bemId));
            }
            if ((data ?? []).length < 1000) break;
          }
        }
        const vistos = new Set<string>();
        const veSeguranca = temPermissao(sessao, "seguranca");
        const txt = (v: unknown, max = 180) => typeof v === "string" ? v.slice(0, max) : "";
        const saida = eventos
          .map((e, posicao) => ({ e, posicao }))
          .filter(({ e }) => !vistos.has(e.id) && vistos.add(e.id))
          .sort((a, b) => txt(b.e.em, 40).localeCompare(txt(a.e.em, 40)) || b.posicao - a.posicao)
          .slice(0, 100)
          .map(({ e }) => {
            const oculta = e.familia === "seguranca" && !veSeguranca;
            return { id: txt(e.id, 80), acao: e.acao, ativoId: oculta ? "" : txt(e.ativoId), familia: txt(e.familia, 40),
              nome: oculta ? "Ficha de Segurança" : txt(e.nome), bemCodigo: txt(e.bemCodigo, 60), porNome: txt(e.porNome),
              em: txt(e.em, 40), via: txt(e.via, 40), tela: txt(e.tela, 10), motivo: txt(e.motivo, 300) };
          });
        return resposta({ ok: true, eventos: saida });
      }

      case "salvarFisico": {
        const it=corpo.item;
        if(!it||typeof it!=='object'||Array.isArray(it))return resposta({erro:'Item inválido.'},422);
        const edicao=Object.hasOwn(it,'id');
        if(edicao===Object.hasOwn(it,'cadastroId'))return resposta({erro:'Informe o ID da edição ou cadastro.'},422);
        const id=edicao?it.id:it.cadastroId;
        if(typeof id!=='string'||!(edicao?/^[a-zA-Z0-9_-]{1,180}$/.test(id):/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))return resposta({erro:'Identificador inválido.'},422);
        const {data:ant,error:erroAnt}=await sb.from('painel_registros').select('registro').eq('colecao','ativo').eq('id',id).maybeSingle();
        if(erroAnt)throw erroAnt;
        const anterior=ant?.registro||null;
        const tipo=anterior?.tipo??it.tipo;
        if(tipo==='seguranca'&&!temPermissao(sessao,'seguranca')||tipo!=='seguranca'&&!temPermissao(sessao,'patrimonio'))return resposta({erro:'Sem acesso a esta família do Patrimônio.'},403);
        if(edicao&&!anterior)return resposta({erro:'Item retirado. Atualize a lista.'},409);
        if(!edicao&&anterior)return resposta({ok:true,item:equipamentoParaPatrimonio(id,anterior)});
        if(edicao&&corpo.versao!==anterior.atualizadoEm)return resposta({erro:'Este item mudou. Recarregue antes de salvar.'},409);
        if(!edicao){const {data:retirado,error}=await sb.from('painel_registros').select('id').eq('colecao','ativo_lixeira').eq('id',id).maybeSingle();if(error)throw error;if(retirado)return resposta({erro:'Cadastro já foi retirado.'},409);}
        const ficha={...(anterior?.especificacao||{}),...(it.especificacao||{})};
        const refs:any={inventario:temPermissao(sessao,'inventario-valores'),pessoas:await pessoasRH()};
        if(ficha.setorId){const {data,error}=await sb.from('painel_registros').select('id').eq('colecao','setores').eq('id',ficha.setorId).maybeSingle();if(error)throw error;refs.setor=!!data;refs.setorId=ficha.setorId;}
        if(ficha.tecnicoId){const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','patrimonio_infra').eq('id',ficha.tecnicoId).maybeSingle();if(error)throw error;refs.tecnico=data?.registro?.tipo==='contato';}
        if(Array.isArray(ficha.unidadesConsumidoras)){
          refs.unidadesConsumidoras=[];
          for(const unidadeId of ficha.unidadesConsumidoras){
            if(typeof unidadeId!=='string')continue;
            const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','ativo').eq('id',unidadeId).maybeSingle();if(error)throw error;
            if(data?.registro?.tipo==='predial'&&data.registro.categoria==='Padrão de energia'&&data.registro.especificacao?.situacao!=='baixado')refs.unidadesConsumidoras.push(unidadeId);
          }
        }
        if(ficha.gravadorId){const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','ativo').eq('id',ficha.gravadorId).maybeSingle();if(error)throw error;refs.gravador=data?.registro;refs.gravadorId=ficha.gravadorId;}
        if(ficha.gravadorId&&ficha.canal){
          for(let de=0;;de+=1000){
            const {data,error}=await sb.from('painel_registros').select('id,registro').eq('colecao','ativo').eq('registro->>tipo','seguranca').order('id').range(de,de+999);
            if(error)throw error;
            if((data||[]).some((r:any)=>r.id!==id&&['Câmera','Câmeras / CFTV'].includes(r.registro?.categoria)&&r.registro?.especificacao?.situacao!=='baixado'&&r.registro?.especificacao?.gravadorId===ficha.gravadorId&&String(r.registro?.especificacao?.canal||'')===String(ficha.canal)))refs.ocupadoCanal=true;
            if((data||[]).length<1000)break;
          }
        }
        if(Object.hasOwn(it,'bemId')) {
          if(typeof it.bemId!=='string')return resposta({erro:'Vínculo com inventário inválido.'},422);
          if((it.bemId||'')!==(anterior?.bemId||''))exigeInventario(sessao);
          const {data:origens,error}=await sb.from('painel_registros').select('id').eq('colecao','patrimonio').eq('registro->>origemAtivoId',id);
          if(error)throw Object.assign(new Error('Não foi possível conferir o vínculo existente.'),{status:503});
          if((origens||[]).some((r:any)=>r.id!==it.bemId))return resposta({erro:'Este equipamento já tem vínculo no inventário. Confira a ficha do bem antes de trocar ou limpar o vínculo.'},409);
        }
        // Pelo formulário, o bemId só LIGA: de vazio para um bem livre e não
        // baixado, numa ficha que aceita bem e não está baixada. Trocar de um bem
        // para outro é Desfazer e ligar de novo. Limpar segue aceito quando nenhum
        // bem aponta para a ficha (tela antiga), com evento no histórico.
        let mudouVinculo:{acao:string,bemId:string,bemCodigo:string}|null=null;
        if(Object.hasOwn(it,'bemId')&&(it.bemId||'')!==(anterior?.bemId||'')){
          if(anterior?.bemId&&it.bemId)return falhaVinculo('trocaPeloFormulario');
          if(it.bemId){
            if(!fichaAceitaBem({...(anterior||{}),tipo,categoria:anterior?.categoria??it.categoria}))return falhaVinculo('fichaNaoLiga');
            const bem=await lerRegistro('patrimonio',it.bemId);
            if(!bem)return falhaVinculo('bemNaoEncontrado');
            // Tela antiga em cache manda o bemId do vínculo legado só pelo bem em
            // toda edição: esse par já existe, então a baixa não recusa a gravação.
            const legado=bem.origemAtivoId===id;
            if(bem.situacao==='baixado'&&!legado)return falhaVinculo('bemBaixado');
            const outraFicha=bem.origemAtivoId&&bem.origemAtivoId!==id?bem.origemAtivoId:(await idsOnde('ativo','bemId',it.bemId)).find(x=>x!==id);
            if(outraFicha)return falhaVinculo('bemJaLigado',await rotuloDaFicha(outraFicha));
            if(ficha.situacao==='baixado'&&!legado)return falhaVinculo('fichaBaixada');
            mudouVinculo={acao:'vinculado',bemId:it.bemId,bemCodigo:String(bem.codigo||'')};
          } else mudouVinculo={acao:'desvinculado',bemId:anterior.bemId,bemCodigo:String((await lerRegistro('patrimonio',anterior.bemId))?.codigo||'')};
        }
        if(Object.hasOwn(it,'bemId')&&it.bemId){const {data,error}=await sb.from('painel_registros').select('registro').eq('colecao','patrimonio').eq('id',it.bemId).maybeSingle();if(error)throw error;refs.bem=!!data&&(!data.registro?.origemAtivoId||data.registro.origemAtivoId===id);}
        let campos;
        try{campos=prepararFisico(it,anterior,refs);Object.assign(campos,validarVinculoPessoa(it,anterior,refs.pessoas,'responsavel'));}
        catch(e){return resposta({erro:(e as Error).message},(e as any).status||422);}
        const agora=new Date(Math.max(Date.now(),(Date.parse(anterior?.atualizadoEm||'')||0)+1)).toISOString();
        const novo:any={...(anterior||{}),...campos,...(Object.hasOwn(it,'bemId')?{bemId:it.bemId}:{}),id,criadoEm:anterior?.criadoEm||agora,atualizadoEm:agora,atualizadoPor:quem};
        // O evento vai na mesma gravação que muda o vínculo: nada fica pela metade.
        if(mudouVinculo)novo.historicoVinculo=comEventoVinculo(anterior?.historicoVinculo,eventoVinculo({...mudouVinculo,ficha:novo,ativoId:id,sessao,via:'salvarFisico',lado:'ficha',tela:'ficha',agora}));
        const {data,error}=await sb.rpc('painel_registro_gravar',{p_colecao:'ativo',p_id:id,p_registro:novo,p_anterior:anterior});
        if(error)throw Object.assign(new Error(error.message),{code:error.code});
        return resposta({ok:true,item:equipamentoParaPatrimonio(id,data)});
      }
      case "guardarArquivoIncendio":
      case "lerArquivoIncendio": {
        if(!temPermissao(sessao,'patrimonio'))return resposta({erro:'Sem acesso ao Patrimônio.'},403);
        const id=String(corpo.id||'');
        if(!/^[a-zA-Z0-9_-]{1,180}$/.test(id))return resposta({erro:'ID inválido.'},422);
        const {data:linha,error:erroLinha}=await sb.from('painel_registros').select('registro').eq('colecao','ativo').eq('id',id).maybeSingle();
        if(erroLinha)throw erroLinha;
        const atual=linha?.registro;
        if(!atual||atual.tipo!=='predial'||!['Extintor','AVCB'].includes(atual.categoria))return resposta({erro:'Item de incêndio não encontrado.'},404);
        if(corpo.action==='lerArquivoIncendio'){
          const meta=atual.arquivoIncendio;
          if(!meta?.chave||!(String(meta.chave).startsWith(`incendio/${encodeURIComponent(id)}/`)||atual.categoria==='AVCB'&&String(meta.chave).startsWith(`documentos/${encodeURIComponent(id)}/`)))return resposta({erro:'Anexo não encontrado.'},404);
          const {data:arq,error}=await sb.storage.from(BUCKET).download(meta.chave);
          if(error||!arq)return resposta({erro:'Anexo não encontrado.'},404);
          return resposta({ok:true,base64:bytesParaB64(await arq.arrayBuffer()),mime:meta.mime,nome:meta.nome});
        }
        if(atual.arquivoIncendio)return resposta({erro:'Este item já possui anexo. Preserve o documento existente.'},409);
        const mime=String(corpo.mime||''),nome=String(corpo.nome||'').trim();
        if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(mime)||!nome||nome.length>180)return resposta({erro:'Use PDF ou imagem com nome válido.'},422);
        const b64=String(corpo.base64||'');if(!b64||b64.length>4*1024*1024)return resposta({erro:'Arquivo deve ter até 3 MB.'},413);
        let bytes;try{bytes=b64ParaBytes(b64);}catch{return resposta({erro:'Arquivo inválido.'},422);}
        const assinatura=mime==='application/pdf'?bytes[0]===37&&bytes[1]===80&&bytes[2]===68&&bytes[3]===70:
          mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:
          mime==='image/png'?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71:
          bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80;
        if(!assinatura)return resposta({erro:'O conteúdo não corresponde ao tipo do arquivo.'},422);
        const chave=`incendio/${encodeURIComponent(id)}/${crypto.randomUUID()}`;
        const {error:up}=await sb.storage.from(BUCKET).upload(chave,bytes,{contentType:mime,upsert:false});if(up)throw up;
        const meta={chave,nome,mime,criadoEm:new Date().toISOString(),criadoPor:String(sessao.sub||'')};
        const novo={...atual,arquivoIncendio:meta,atualizadoEm:new Date(Math.max(Date.now(),(Date.parse(atual.atualizadoEm)||0)+1)).toISOString(),atualizadoPor:quem};
        const {error}=await sb.rpc('painel_registro_gravar',{p_colecao:'ativo',p_id:id,p_registro:novo,p_anterior:atual});
        if(error){await sb.storage.from(BUCKET).remove([chave]);throw Object.assign(new Error(error.message),{code:error.code});}
        return resposta({ok:true,arquivoIncendio:{nome,mime}});
      }

      case "salvarTelefonia":
      case "salvarEstrutura": {
        const telefonia = corpo.action === "salvarTelefonia";
        const tipoFicha = telefonia ? "informatica" : "predial";
        if (sessao.master !== true && !perms.includes("*") && !perms.includes("patrimonio")) {
          return resposta({ erro: "Voce nao tem acesso ao Patrimônio." }, 403);
        }
        const it = corpo.item;
        if (!it || typeof it !== "object" || Array.isArray(it)) return resposta({ erro: "Item inválido." }, 400);
        if (it.tipo !== undefined && it.tipo !== tipoFicha) return resposta({ erro: "Estrutura cadastra somente itens prediais." }, 400);
        if (it.id !== undefined && it.cadastroId !== undefined) return resposta({ erro: "Informe somente o identificador da edição ou do novo cadastro." }, 400);
        const edicao = it.id !== undefined;
        const id = edicao ? it.id : it.cadastroId;
        const valido = typeof id === "string" && (edicao ? /^[a-zA-Z0-9_-]{1,180}$/.test(id) :
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));
        if (!valido) return resposta({ erro: "Identificador inválido. Reabra o cadastro." }, 400);
        const { data: ant, error: falhaLeitura } = await sb.from("painel_registros").select("registro")
          .eq("colecao", "ativo").eq("id", id).maybeSingle();
        if (falhaLeitura) throw new Error(falhaLeitura.message);
        const anterior = ant?.registro;
        if (anterior && (anterior.tipo !== tipoFicha || (telefonia && !["Telefone","Central telefônica"].includes(anterior.categoria)))) return resposta({ erro: "Este item não pertence à Estrutura." }, 403);
        if (edicao && !anterior) return resposta({ erro: "Este item foi retirado. Atualize a lista antes de continuar." }, 409);
        // Resposta perdida e duplo clique repetem a identidade, jamais a edição.
        if (!edicao && anterior) return resposta({ ok: true, item: equipamentoParaPatrimonio(id, anterior) });
        if (edicao && (typeof corpo.versao !== "string" || corpo.versao !== (anterior.atualizadoEm || ""))) {
          return resposta({ erro: "Este registro mudou durante a edição. Recarregue antes de salvar." }, 409);
        }
        if (!edicao) {
          const { data: retirado, error } = await sb.from("painel_registros").select("id")
            .eq("colecao", "ativo_lixeira").eq("id", id).maybeSingle();
          if (error) throw new Error(error.message);
          if (retirado) return resposta({ erro: "Este cadastro foi retirado. Reabra a tela para cadastrar outro item." }, 409);
        }
        let campos;
        let mudouVinculo:{acao:string,bemId:string,bemCodigo:string}|null=null;
        try {
          if(telefonia) {
            if(!String(it.nome||'').trim() || String(it.nome).length>180 || !['Telefone','Central telefônica'].includes(it.categoria)) throw new Error('Informe o nome e escolha Telefone ou Central telefônica.');
            if(anterior && anterior.categoria!==it.categoria) throw new Error('A categoria do aparelho não pode ser trocada.');
            campos={nome:String(it.nome).trim(),categoria:it.categoria,identificacao:String(it.identificacao||'').trim().slice(0,120),especificacao:limparEspec('informatica',it.especificacao,anterior?.especificacao)};
            if(Object.hasOwn(it,'bemId') && (it.bemId||'')!==(anterior?.bemId||'')) {
              exigeInventario(sessao);
              const {data:origens,error:falhaOrigem}=await sb.from('painel_registros').select('id').eq('colecao','patrimonio').eq('registro->>origemAtivoId',id);
              if(falhaOrigem) throw Object.assign(new Error('Não foi possível conferir o vínculo existente.'),{status:503});
              if((origens||[]).some((r:any)=>r.id!==it.bemId)) throw Object.assign(new Error('Este aparelho já tem vínculo no inventário. Confira a ficha do bem antes de trocar o vínculo.'),{status:409});

              // Mesma regra do salvarFisico: o formulário só liga a bem livre e
              // não baixado; trocar é Desfazer e ligar de novo.
              if(anterior?.bemId && it.bemId) return falhaVinculo('trocaPeloFormulario');
              if(it.bemId) {
                const {data:bem,error}=await sb.from('painel_registros').select('registro').eq('colecao','patrimonio').eq('id',it.bemId).maybeSingle();
                if(error) throw Object.assign(new Error('Não foi possível conferir o inventário.'),{status:503});
                if(!bem) return falhaVinculo('bemNaoEncontrado');
                const legado=bem.registro?.origemAtivoId===id;
                if(bem.registro?.situacao==='baixado' && !legado) return falhaVinculo('bemBaixado');
                const {data:ligados,error:falha}=await sb.from('painel_registros').select('id').eq('colecao','ativo').eq('registro->>bemId',it.bemId);
                if(falha) throw Object.assign(new Error('Não foi possível conferir os vínculos.'),{status:503});
                const outraFicha=bem.registro?.origemAtivoId && bem.registro.origemAtivoId!==id ? bem.registro.origemAtivoId : (ligados||[]).map((r:any)=>String(r.id)).find((x:string)=>x!==id);
                if(outraFicha) return falhaVinculo('bemJaLigado',await rotuloDaFicha(outraFicha));
                if(campos.especificacao?.situacao==='baixado' && !legado) return falhaVinculo('fichaBaixada');
                mudouVinculo={acao:'vinculado',bemId:it.bemId,bemCodigo:String(bem.registro?.codigo||'')};
              } else mudouVinculo={acao:'desvinculado',bemId:anterior.bemId,bemCodigo:String((await lerRegistro('patrimonio',anterior.bemId))?.codigo||'')};
              campos.bemId=String(it.bemId||'');
            }
          } else campos=camposEstrutura(it, anterior || {});
          Object.assign(campos,validarVinculoPessoa(it,anterior,await pessoasRH(),'responsavel'));
        }
        catch (e) { return resposta({ erro: (e as Error).message }, (e as any).status || 422); }
        // Versão sempre muda, mesmo em duas gravações no mesmo milissegundo.
        const agora = new Date(Math.max(Date.now(), (Date.parse(anterior?.atualizadoEm || "") || 0) + 1)).toISOString();
        const novo: any = { ...(anterior || {}), ...campos, id, tipo: tipoFicha,
          atualizadoEm: agora, atualizadoPor: quem, criadoEm: anterior?.criadoEm || agora };
        if (mudouVinculo) novo.historicoVinculo = comEventoVinculo(anterior?.historicoVinculo, eventoVinculo({ ...mudouVinculo, ficha: novo, ativoId: id, sessao, via: "salvarTelefonia", lado: "ficha", tela: "ficha", agora }));
        const { data, error } = await sb.rpc("painel_registro_gravar", {
          p_colecao: "ativo", p_id: id, p_registro: novo, p_anterior: anterior || null,
        });
        if (error) {
          // Dois envios do mesmo cadastro podem chegar antes da primeira gravação.
          if (!edicao && error.code === "40001") {
            const { data: existente, error: falha } = await sb.from("painel_registros").select("registro")
              .eq("colecao", "ativo").eq("id", id).maybeSingle();
            if (falha) throw new Error(falha.message);
            if (existente?.registro?.tipo === tipoFicha) return resposta({ ok: true, item: equipamentoParaPatrimonio(id, existente.registro) });
          }
          throw Object.assign(new Error(error.message), { code: error.code });
        }
        const item = equipamentoParaPatrimonio(id, data);
        if (!item) throw new Error("A gravação não retornou o item confirmado.");
        return resposta({ ok: true, item });
      }

      case "listar": {
        // Listar não apaga arquivos. Itens retirados permanecem na lixeira.
        const itens: any[] = [];
        const PASSO = 1000;
        for (let de = 0; ; de += PASSO) {
          const { data, error } = await sb.from("painel_registros").select("registro")
            .eq("colecao", "ativo").order("id").range(de, de + PASSO - 1);
          if (error) throw new Error(error.message);
          itens.push(...(data ?? []).map((r: any) => r.registro));
          if ((data ?? []).length < PASSO) break;
        }
        // Filtra pelo que a sessao pode ver: a tela ja separava por tipo,
        // mas o servidor mandava tudo -- inclusive editais e materiais de
        // marca para quem nao tem esses modulos.
        const permitidos=[];for(const item of itens)if(await podeRegistro(item))permitidos.push(retornoLegado(item));
        return resposta({ ok: true, itens: permitidos });
      }

      case "salvar": {
        const it = corpo.item ?? {};
        const tipo = String(it.tipo ?? "");
        if (!TIPOS.has(tipo)) return resposta({ erro: "tipo invalido" }, 400);
        { const b = await barraGravar(tipo); if (b) return b; }
        const comComando = Object.hasOwn(it, 'comando');
        if(comComando && (tipo!=='licitacao' || !it.id || it.cadastroId))
          return resposta({erro:'O painel de comando exige uma licitação já cadastrada.'},422);
        if (!String(it.nome ?? "").trim()) return resposta({ erro: "informe o nome" }, 400);
        if(['documento','seguro','garantia'].includes(tipo)&&Object.hasOwn(it,'usoLicitacoes'))return resposta({erro:'Altere o uso em Licitações pela ação salvarControle na pasta Documentos.'},422);

        let origemPedido:any;
        if(it.origemPesquisa!==undefined){
          if(tipo!=='licitacao')return resposta({erro:'Origem de pesquisa permitida somente em Licitações.'},422);
          if(!temPermissao(sessao,'calendario-empresa'))return resposta({erro:'Seu acesso precisa incluir Calendário da empresa.'},403);
          origemPedido=validarOrigemPesquisa(it.origemPesquisa);
          const esperado=await idAgendamentoLicitacao(origemPedido);
          if((it.id||it.cadastroId)!==esperado||(!it.id&&!it.cadastroId)||(it.id&&it.cadastroId))return resposta({erro:'Identificador do acompanhamento inválido.'},422);
          validarAgendamentoLicitacao(it);
        }

        let agora = new Date().toISOString();
        const id = it.id || it.cadastroId || crypto.randomUUID();
        const { data: ant, error: falhaLeitura } = await sb.from("painel_registros").select("registro")
          .eq("colecao", "ativo").eq("id", id).maybeSingle();

        if(falhaLeitura) throw new Error(falhaLeitura.message);
        if(Object.hasOwn(it,'preparacaoBot')&&(!ant?.registro?.preparacaoBot||JSON.stringify(it.preparacaoBot)!==JSON.stringify(ant.registro.preparacaoBot)))return resposta({erro:'A preparação do BotImpresilk é um registro de origem e não pode ser alterada pelo formulário.'},422);
        if(['documento','seguro','garantia'].includes(tipo)&&!ant?.registro&&!it.id)return await atenderDocumentos({sb,sessao,corpo:{...corpo,action:'salvarControle',item:{...it,cadastroId:id}},resposta,quem,pessoasRH,bytesParaB64,bucket:BUCKET,revalidarSessao});
        if(!await podeRegistro(ant?.registro||it))return resposta({erro:'Sem acesso a este documento.'},403);
        if(['documento','seguro','garantia'].includes(tipo)&&String(it.categoria||'').trim().toUpperCase()==='AVCB'&&String(ant?.registro?.categoria||'').toUpperCase()!=='AVCB')return resposta({erro:'Cadastre o AVCB na Prevenção contra incêndio e renove a mesma ficha.'},409);
        if(['documento','seguro','garantia'].includes(tipo)&&ant?.registro&&corpo.versao!==(ant.registro.atualizadoEm||''))return resposta({erro:'Este controle mudou. Recarregue antes de salvar.'},409);
        if(it.cadastroId && !/^[a-zA-Z0-9-]{1,180}$/.test(it.cadastroId)) return resposta({erro:"Identificador inválido."},400);

        // Conferir SO o tipo do corpo deixava a porta aberta: quem perdeu o
        // modulo Licitacoes mandava o mesmo id com tipo "documento" e o edital
        // trocava de gaveta -- passando a ser legivel por qualquer pessoa
        // logada. O que vale e o tipo JA GRAVADO, e ele nao pode mudar.
        // Mandou id de um item que nao existe mais = alguem apagou enquanto o
        // formulario estava aberto. Gravar aqui RESSUSCITARIA o registro -- so
        // que sem o arquivo, que ja foi removido do bucket junto. Melhor recusar
        // e mandar cadastrar de novo. (Item novo nunca chega com id: quem gera
        // e esta funcao, logo acima.)
        if (it.id && !ant) {
          return resposta({
            erro: "Este item foi apagado por alguem enquanto voce editava. Cadastre de novo se ainda precisar dele.",
          }, 409);
        }

        if (it.cadastroId && !ant) {
          const {data: retirado,error} = await sb.from("painel_registros").select("id").eq("colecao","ativo_lixeira").eq("id",id).maybeSingle();
          if(error) throw new Error(error.message);
          if(retirado) return resposta({erro:"Este cadastro foi retirado. Reabra a tela para cadastrar outro item."},409);
        }
        const tipoGravado = (ant?.registro as any)?.tipo;
        if(ant?.registro?.origemPesquisa&&!temPermissao(sessao,'calendario-empresa'))return resposta({erro:'Seu acesso precisa incluir Calendário da empresa para alterar este agendamento.'},403);
        if (tipoGravado) {
          { const b = await barraGravar(tipoGravado); if (b) return b; }
          if (tipoGravado !== tipo) {
            return resposta({ erro: "Nao da para mudar o tipo de um item ja cadastrado." }, 400);
          }
        }
        // Repetir Adicionar ao calendário não altera data, relatório de origem,
        // checklist ou anexo de uma ficha que já foi criada por outra sessão.
        if(origemPedido&&ant?.registro){
          if(!ant.registro.origemPesquisa||await idAgendamentoLicitacao(ant.registro.origemPesquisa)!==id)return resposta({erro:'Este identificador já pertence a outro acompanhamento.'},409);
          if(!it.id)return resposta({ok:true,item:retornoLegado(ant.registro),repetido:true});
          if(JSON.stringify(validarOrigemPesquisa(ant.registro.origemPesquisa))!==JSON.stringify(origemPedido))return resposta({erro:'A origem do acompanhamento não pode ser alterada.'},409);
        }

        if(tipo==='licitacao'&&ant?.registro&&corpo.versao!==(ant.registro.atualizadoEm||''))return resposta({erro:'Esta licitação mudou durante a edição. Releia a versão atual e confira as diferenças antes de salvar.'},409);
        if(tipo==='licitacao')agora=versaoNova(ant?.registro?.atualizadoEm);

        // O QUE NAO VEIO NO CORPO FICA COMO ESTAVA.
        //
        // Antes, `limpo` era montado so a partir de `it`: campo ausente virava
        // "" ou 0. Isso funcionava enquanto UM formulario mandava o registro
        // inteiro. Agora Manutencoes tambem cadastra veiculo e maquina, e o
        // formulario de la nao tem os campos de documento -- salvar um carro
        // por ali zerava validade (IPVA), emissao, medidor e ate o anexo do
        // CRLV, sem aviso e sem erro. Quem descobre e quem procura o documento.
        //
        // A regra fica no SERVIDOR, nao em "lembrar de espalhar ...item no
        // cliente": e o unico lugar por onde todos os formularios passam.
        // `undefined` (chave ausente) = mantem; "" explicito = limpa.
        const a = (ant?.registro ?? {}) as Record<string, unknown>;
        if(FAMILIAS_EQUIPAMENTO.includes(tipo) && !temPermissao(sessao,'inventario-valores') &&
          ['valor','nf','valorSegurado','arquivoNome','temArquivo','miniatura'].some(k=>Object.hasOwn(it,k))) exigeInventario(sessao);
        const txt = (v: unknown, antes: unknown) =>
          String((v ?? antes ?? "") as string).trim();
        const numOu = (v: unknown, antes: unknown) =>
          v === undefined ? (Number(antes) || 0) : (Number(v) || 0);

        const acompanhar = (v: any) => {
          const x = v && typeof v === "object" && !Array.isArray(v) ? v : {};
          const validarTexto=(valor:any,limite:number,rotulo:string)=>{const texto=String(valor||'');if(texto.length>limite)throw Object.assign(new Error(`${rotulo}: limite de ${limite} caracteres. O texto não foi cortado.`),{status:422});return texto;};
          const data = String(x.prazoAcao || "");
          if (data && (!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data+'T00:00:00Z'))||new Date(data+'T00:00:00Z').toISOString().slice(0,10)!==data)) throw Object.assign(new Error("Prazo inválido"),{status:422});
          const checklist=Array.isArray(x.checklist)?x.checklist:[];
          if(checklist.length>30)throw Object.assign(new Error('Checklist: limite de 30 itens. Nenhum item foi cortado.'),{status:422});
          return {...(a.acompanhamento as any||{}),proximaAcao:validarTexto(x.proximaAcao,500,'Próxima ação'),prazoAcao:data,
            decisao:validarTexto(x.decisao,2000,'Decisão'),resultado:validarTexto(x.resultado,2000,'Resultado'),
            valorContratado:(Number.isFinite(Number(x.valorContratado)) ? Math.max(0,Number(x.valorContratado)) : 0),
            checklist:checklist.map((c:any,i:number)=>({...(a.acompanhamento as any)?.checklist?.find((anterior:any)=>anterior.id===c.id),id:validarTexto(c.id||String(i),80,'Identificador do checklist'),texto:validarTexto(c.texto,300,'Descrição do checklist'),feito:c.feito===true})).filter((c:any)=>c.texto.trim()) };
        };
        // O comando só pertence ao acompanhamento por item. A ficha antiga
        // continua editável, inclusive se não houver orçamento ou contrato.
        const comando = tipo==='licitacao' && (comComando || a.comando)
          ? validarComando(it.comando, a.comando, {
              status:txt(it.status, a.status), statusAnterior:a.status,
              origemPesquisa:a.origemPesquisa, autor:quem, em:agora, acompanhamento:it.acompanhamento,
            }) : undefined;
        const acompanhamento = comComando
          ? { ...(a.acompanhamento as any || {}), ...it.acompanhamento }
          : it.acompanhamento === undefined ? a.acompanhamento : it.acompanhamento;
        let limpo = {
          ...(tipo==='licitacao'?a:{}),
          ...(comando ? { comando } : {}),
          ...Object.fromEntries(['titularId','ativoIds','origem','origemTipo','pessoalHistorico','usoLicitacoes','semVencimento','alertaDias','estado','orgaoEmissor','estabelecimento','contato','assistencia','linkOficial','fornecedor','fabricante','compra','tipoGarantia','condicoes','cobertura','obrigacaoPagamento','pagamentoSituacao','acionamentos','versoes','anexos','historicoVinculo'].filter(k=>Object.hasOwn(a,k)).map(k=>[k,a[k]])),
          ...(a.bemId ? {bemId:a.bemId} : {}),
          ...(a.arquivoIncendio ? {arquivoIncendio:a.arquivoIncendio} : {}),
          id, tipo,
          ...(tipo === "licitacao" ? { acompanhamento: acompanhar(acompanhamento) } : {}),
          ...(tipo==='licitacao'&&(origemPedido||a.origemPesquisa)?{origemPesquisa:origemPedido||a.origemPesquisa}:{}),
          ...(tipo==='licitacao'&&a.preparacaoBot?{preparacaoBot:a.preparacaoBot}:{}),
          nome: String(it.nome).trim(),
          categoria: txt(it.categoria, a.categoria),
          identificacao: txt(it.identificacao, a.identificacao),
          responsavel: txt(it.responsavel, a.responsavel),
          emissao: it.emissao === undefined ? String(a.emissao ?? "") : String(it.emissao ?? ""),
          validade: it.validade === undefined ? String(a.validade ?? "") : String(it.validade ?? ""),
          medidorAtual: numOu(it.medidorAtual, a.medidorAtual),
          medidorProximo: numOu(it.medidorProximo, a.medidorProximo),
          unidadeMedidor: txt(it.unidadeMedidor, a.unidadeMedidor),
          observacao: txt(it.observacao, a.observacao),
          // Ficha tecnica por familia: placa/ano do carro, numero de serie da
          // maquina, local da camera. Objeto proprio para nao espalhar sete
          // campos vazios no shape que tambem serve documento e licitacao.
          especificacao: ['predial','informatica','seguranca'].includes(tipo)
            ? {...((a.especificacao as any)||{}),...limparEspec(tipo,it.especificacao,a.especificacao)}
            : limparEspec(tipo, it.especificacao, a.especificacao),
          // Campos das licitacoes (vazios nos demais tipos): numero do edital,
          // link do portal, hora da sessao, situacao e valor estimado.
          edital: txt(it.edital, a.edital),
          url: txt(it.url, a.url),
          hora: txt(it.hora, a.hora),
          status: txt(it.status, a.status),
          valor: numOu(it.valor, a.valor),
          // Apolices: `identificacao` ja e o numero da apolice, `responsavel` o
          // corretor, `emissao`/`validade` a vigencia e `valor` o premio anual.
          // Sobram dois campos proprios -- de quem e a apolice e quanto ela
          // cobre. Vazios nos demais tipos.
          seguradora: txt(it.seguradora, a.seguradora),
          valorSegurado: numOu(it.valorSegurado, a.valorSegurado),
          arquivoNome: tipo==='licitacao'?String(a.arquivoNome||''):txt(it.arquivoNome, a.arquivoNome),
          // Miniatura (data URL pequena) para a tela de Marketing nao precisar
          // baixar a logomarca INTEIRA -- ate 3 MB cada -- so para desenhar um
          // quadradinho de 96 px. Fica no proprio registro, entao vem junto com
          // a listagem, sem nenhuma ida extra ao servidor. O corte em 40 mil
          // caracteres (~30 KB) e o teto: acima disso nao e mais miniatura.
          miniatura: it.miniatura === undefined
            ? String(a.miniatura ?? "")
            : String(it.miniatura ?? "").slice(0, 40000),
          temArquivo: tipo==='licitacao'?!!a.temArquivo:it.temArquivo === undefined ? !!a.temArquivo : !!it.temArquivo,
          atualizadoEm: agora,
          atualizadoPor: quem,
          criadoEm: ant?.registro?.criadoEm || agora,
        };
        if(['documento','seguro','garantia'].includes(tipo))limpo.atualizadoEm=new Date(Math.max(Date.now(),(Date.parse(String(a.atualizadoEm||''))||0)+1)).toISOString();
        if(tipo==='licitacao'&&(limpo as any).origemPesquisa)validarAgendamentoLicitacao(limpo);
        if(['documento','seguro','garantia'].includes(tipo))Object.assign(limpo,validarVinculoPessoa(it,a,await pessoasRH(),'responsavel'));
        if(tipo==='seguro')for(const chave of ['valor','valorSegurado']){const bruto=Object.hasOwn(it,chave)?it[chave]:a[chave];if(bruto==null||bruto==='')limpo[chave]=null;else if(!Number.isFinite(Number(bruto))||Number(bruto)<0)return resposta({erro:'Valor do seguro inválido.'},422);else limpo[chave]=Number(bruto);}
        else if(['documento','garantia'].includes(tipo))for(const chave of ['valor','valorSegurado']){if(Object.hasOwn(a,chave))limpo[chave]=a[chave];else delete limpo[chave];}

        if (FAMILIAS_EQUIPAMENTO.includes(tipo)) {
          if(['predial','informatica','seguranca'].includes(tipo)&&a.categoria&&it.categoria!==undefined&&it.categoria!==a.categoria)
            return resposta({erro:'Categoria física não pode mudar. Use a ficha do Patrimônio.'},409);
          Object.assign(limpo,validarVinculoPessoa(it,a,await pessoasRH(),'responsavel'));
          if (tipo==='veiculo') Object.assign(limpo.especificacao,validarVinculoPessoa(it.especificacao||{},a.especificacao,await pessoasRH(),'motorista'));
        }
        if(corpo.patrimonio) {
          exigeInventario(sessao);
          if(!sessao.master && !perms.includes('*') && !perms.includes('manutencoes')) return resposta({erro:'Sem acesso a Manutenções.'},403);
          // A tela manda a versão na edição: um formulário aberto antes de um
          // Desfazer não pode religar calado. Sem versão, segue como antes.
          if(ant?.registro && Object.hasOwn(corpo,'versao') && corpo.versao!==(a.atualizadoEm||'')) return falhaVinculo('cmVersao');
          const permitidos=['nomeGenerico','descricaoTecnica','observacao','setorSigla','nf','dataAquisicao','valor','situacao'];
          const patch=Object.fromEntries(Object.entries(corpo.patrimonio).filter(([k])=>permitidos.includes(k)));
          const {data:origens,error:falhaOrigem}=await sb.from('painel_registros').select('id').eq('colecao','patrimonio').eq('registro->>origemAtivoId',id);
          if(falhaOrigem) throw falhaOrigem;
          const idsBem=[...new Set([corpo.bemId,a.bemId,...(origens||[]).map((r:any)=>r.id)].filter(Boolean))];
          if(idsBem.length>1) return resposta({erro:'Vínculos de inventário divergentes. Confira antes de salvar.'},409);
          // Ligar a um bem que já existe: ele tem de estar no inventário e não baixado. Sem
          // esta conferência, um bem retirado com o formulário aberto renasceria só com o
          // vínculo e etiqueta nova, e o original não voltaria mais da lixeira.
          let bemEscolhido:any=null;
          if(corpo.bemId && corpo.bemId!==a.bemId && !(origens||[]).some((r:any)=>r.id===corpo.bemId)){
            const {data:bem,error:falhaBem}=await sb.from('painel_registros').select('registro').eq('colecao','patrimonio').eq('id',corpo.bemId).maybeSingle();
            if(falhaBem) throw falhaBem;
            if(!bem || (bem.registro as any)?.situacao==='baixado') return resposta({erro:'Este bem não está mais no inventário ou foi baixado. Atualize a lista e escolha de novo.'},409);
            bemEscolhido=bem.registro;
          }
          // O bem final é calculado uma vez só e serve ao evento e à gravação. O
          // `crypto` só é avaliado quando não há bem nenhum, como antes.
          const bemFinal=idsBem[0] || crypto.randomUUID();
          if(!a.bemId && !(origens||[]).length)
            (limpo as any).historicoVinculo=comEventoVinculo(a.historicoVinculo,eventoVinculo({acao:'vinculado',ficha:limpo,ativoId:id,bemId:bemFinal,bemCodigo:bemEscolhido?.codigo,sessao,via:'salvar',lado:'ambos',tela:'ficha',agora:limpo.atualizadoEm}));
          const {data,error}=await sb.rpc('painel_equipamento_gravar',{p_id:id,p_ativo:limpo,p_anterior:ant?.registro || null,p_bem_id:bemFinal,p_bem_patch:patch,p_por:quem});
          if(error) throw Object.assign(new Error(error.message),{code:error.code});
          return resposta({ok:true,item:ativoPermitido(data.item,sessao)});
        }
        // Agendar e Participar compartilham a criação atômica: uma retirada
        // entre a leitura e a gravação não pode ressuscitar a mesma ficha.
        const criarPesquisa=!!origemPedido&&!ant?.registro;
        if(tipo==='licitacao'){
          if(corpo.arquivo)limpo=await anexarEdital(limpo,corpo.arquivo);
          await revalidarSessao();
        }
        // Os bytes imutáveis não são removidos em falha: o commit pode ter sido
        // confirmado no banco antes de a resposta se perder na rede.
        const {data,error}=criarPesquisa
          ? await sb.rpc('painel_licitacao_preparar',{p_id:id,p_registro:limpo})
          : await sb.rpc('painel_registro_gravar',{p_colecao:'ativo',p_id:id,p_registro:limpo,p_anterior:ant?.registro || null});
        if(error&&origemPedido&&!it.id&&['40001','23505'].includes(error.code)){
          const vencedor=await registroDoId(id);
          if(vencedor?.id===id&&vencedor.tipo==='licitacao'&&vencedor.origemPesquisa&&await idAgendamentoLicitacao(vencedor.origemPesquisa)===id)return resposta({ok:true,item:retornoLegado(vencedor),repetido:true});
        }
        if(error) throw Object.assign(new Error(error.message),{code:error.code});
        const salvo=criarPesquisa?data?.item:data;
        if(criarPesquisa&&(!salvo||salvo.id!==id||salvo.tipo!=='licitacao'||!salvo.origemPesquisa||await idAgendamentoLicitacao(salvo.origemPesquisa)!==id))return resposta({erro:'O acompanhamento não foi confirmado. Atualize a lista antes de tentar novamente.'},503);
        if(tipo==='licitacao')await revalidarSessao();
        return resposta({ok:true,item:retornoLegado(salvo),...(criarPesquisa&&data.repetido===true?{repetido:true}:{})});
      }

      // Retirar mantém registro e arquivo recuperáveis na lixeira.
      case "remover": {
        const id = String(corpo.id ?? "");
        if (!id) return resposta({ erro: "id ausente" }, 400);
        { const b = await barraId(id); if (b) return b; }
        const tipoRemover = await tipoDoId(id);
        if (!tipoRemover) return resposta({ erro: "item nao encontrado" }, 404);
        { const b = await barraGravar(tipoRemover); if (b) return b; }
        if(tipoRemover==='licitacao'&&!temPermissao(sessao,'calendario-empresa')&&(await registroDoId(id))?.origemPesquisa)
          return resposta({erro:'Seu acesso precisa incluir Calendário da empresa para retirar este agendamento.'},403);
        if(['documento','seguro','garantia'].includes(tipoRemover))return await atenderDocumentos({sb,sessao,corpo:{...corpo,action:'removerControle'},resposta,quem,pessoasRH,bytesParaB64,bucket:BUCKET,revalidarSessao});
        if(corpo.bemId) exigeInventario(sessao);
        if(corpo.bemId && !sessao.master && !perms.includes('*') && !perms.includes('manutencoes')) return resposta({erro:'Sem acesso a Manutenções.'},403);
        // A retirada baixa o bem informado: ele tem de ser o vínculo atual da
        // ficha, dos dois lados possíveis, e nunca um bem qualquer.
        if(corpo.bemId){
          const bemPedido=String(corpo.bemId);
          if(bemPedido!==String((await registroDoId(id))?.bemId||'') && (await lerRegistro('patrimonio',bemPedido))?.origemAtivoId!==id) return falhaVinculo('removerVinculoMudou');
        }
        const {error}=await sb.rpc('painel_ativo_retirar',{p_id:id,p_bem_id:corpo.bemId || null,p_por:quem});
        if(error) throw Object.assign(new Error(error.message),{code:error.code});
        return resposta({ ok: true, lixeira: true });
      }

      case "lixeira": {
        const { data } = await sb.from("painel_registros").select("registro")
          .eq("colecao", "ativo_lixeira").order("atualizado_em", { ascending: false });
        const itens=[];for(const linha of data||[])if(await podeRegistro(linha.registro))itens.push(linha.registro);
        return resposta({ ok: true, itens:itens.map(retornoLegado) });
      }

      case "restaurar": {
        const id = String(corpo.id ?? "");
        if (!id) return resposta({ erro: "id ausente" }, 400);
        const { data: lix, error: erroLix } = await sb.from("painel_registros").select("registro")
          .eq("colecao", "ativo_lixeira").eq("id", id).maybeSingle();
        if(erroLix)throw erroLix;
        if (!lix?.registro) return resposta({ erro: "nao esta na lixeira" }, 404);
        const reg = { ...(lix.registro as any) };
        if(!await podeRegistro(reg))return resposta({erro:'Sem acesso a este documento.'},403);
        delete reg._apagadoEm;
        { const b = await barraGravar(reg?.tipo); if (b) return b; }
        // A ficha voltaria apontando para um bem excluído ou já ligado a outra
        // ficha: a cópia da lixeira é regravada sem o vínculo (com evento) e a
        // restauração usa essa cópia. Bem livre: volta ligada, como antes.
        let anteriorLixeira:any=lix.registro, vinculoDesfeito='';
        const bemDaFicha=typeof reg.bemId==='string'?reg.bemId:'';
        if(bemDaFicha){
          const bem=await lerRegistro('patrimonio',bemDaFicha);
          const outraFicha=(await idsOnde('ativo','bemId',bemDaFicha)).find(x=>x!==id);
          if(!bem || outraFicha || (bem.origemAtivoId && bem.origemAtivoId!==id)){
            const {bemId:_solto,...semBem}=lix.registro as any;
            const evento=eventoVinculo({acao:'desvinculado',ficha:reg,ativoId:id,bemId:bemDaFicha,bemCodigo:bem?.codigo,sessao,via:'restaurar',lado:'ficha',
              motivo:'restaurada sem o bem, que foi excluído ou ligado a outra ficha',agora:new Date().toISOString()});
            const novaLixeira={...semBem,historicoVinculo:comEventoVinculo((lix.registro as any).historicoVinculo,evento)};
            const {error}=await sb.rpc('painel_registro_gravar',{p_colecao:'ativo_lixeira',p_id:id,p_registro:novaLixeira,p_anterior:lix.registro});
            if(error)throw Object.assign(new Error(error.message),{code:error.code});
            anteriorLixeira=novaLixeira;vinculoDesfeito=bemDaFicha;
          }
        }
        const {error}=await sb.rpc('painel_ativo_restaurar',{p_id:id,p_anterior:anteriorLixeira});
        if(error)throw Object.assign(new Error(error.message),{code:error.code});
        return resposta(vinculoDesfeito ? { ok: true, vinculoDesfeito: true, bemId: vinculoDesfeito } : { ok: true });
      }

      case "guardarArquivo": {
        const id = String(corpo.id ?? "");
        const base64 = String(corpo.base64 ?? "");
        if (!id || !base64) return resposta({ erro: "id e base64 obrigatorios" }, 400);
        // O arquivo e anexo de alguem: sem item, ele fica no bucket sem nenhuma
        // tela que o liste, apague ou saiba que existe. Todas as telas cadastram
        // o item primeiro e so entao mandam o arquivo -- id sem item aqui e
        // sinal de que o cadastro falhou (ou de chamada torta).
        const tipoDono = await tipoDoId(id);
        {const b=await barraId(id);if(b)return b;}
        if(tipoDono && FAMILIAS_EQUIPAMENTO.includes(tipoDono)) exigeInventario(sessao);
        if (!tipoDono) return resposta({ erro: "Cadastre o item antes de anexar o arquivo." }, 400);
        { const b = await barraGravar(tipoDono); if (b) return b; }
        if(['documento','seguro','garantia'].includes(tipoDono))return await atenderDocumentos({sb,sessao,corpo:{action:'salvarControle',item:{id,tipo:tipoDono},versao:corpo.versao,arquivo:{base64,mime:corpo.mime,nome:corpo.nome}},resposta,quem,pessoasRH,bytesParaB64,bucket:BUCKET,revalidarSessao});
        if(tipoDono==='licitacao'){
          const anterior=await registroDoId(id);
          if(!anterior||corpo.versao!==(anterior.atualizadoEm||''))return resposta({erro:'Esta licitação mudou. Releia a ficha antes de anexar o edital.'},409);
          const novo=await anexarEdital({...anterior,atualizadoEm:versaoNova(anterior.atualizadoEm),atualizadoPor:quem},corpo);
          await revalidarSessao();
          const {data,error}=await sb.rpc('painel_registro_gravar',{p_colecao:'ativo',p_id:id,p_registro:novo,p_anterior:anterior});
          if(error)throw Object.assign(new Error(error.message),{code:error.code});
          await revalidarSessao();
          return resposta({ok:true,item:retornoLegado(data)});
        }
        if (base64.length > MAX_ARQUIVO) return resposta({ erro: "Arquivo muito grande (limite ~3 MB)." }, 413);

        const mime = String(corpo.mime ?? "application/pdf");
        const { error } = await sb.storage.from(BUCKET)
          .upload(id, b64ParaBytes(base64), { contentType: mime, upsert: true });
        if (error) throw new Error("upload: " + error.message);
        // mime+nome numa linha propria: o bucket guarda so os bytes, e a
        // listagem dos ativos continua leve (nao carrega megabytes de PDF).
        await sb.from("painel_registros").upsert(
          { colecao: "arquivo", id, registro: { mime, nome: String(corpo.nome ?? "documento") },
            atualizado_em: new Date().toISOString() },
          { onConflict: "colecao,id" });
        return resposta({ ok: true });
      }

      case "lerArquivo": {
        const id = String(corpo.id ?? "");
        { const b = await barraId(id); if (b) return b; }
        if(['documento','seguro','garantia'].includes(await tipoDoId(id)||''))return await atenderDocumentos({sb,sessao,corpo:{action:'lerVersaoDocumento',id},resposta,quem,pessoasRH,bytesParaB64,bucket:BUCKET,revalidarSessao});
        /* So arquivo DE ATIVO. O bucket e compartilhado com os anexos de
           conversa dos compromissos (que tem dono e regra propria no
           painel-config): sem esta trava, qualquer pessoa logada baixava o
           anexo da conversa de outra passando a chave dele aqui. */
        if (FAMILIAS_EQUIPAMENTO.includes(await tipoDoId(id) || '')) exigeInventario(sessao);
        if (!(await tipoDoId(id))) return resposta({ erro: "arquivo nao encontrado" }, 404);
        const registro=await registroDoId(id);
        const { data: meta,error:erroMeta } = await sb.from("painel_registros").select("registro")
          .eq("colecao", "arquivo").eq("id", id).maybeSingle();
        if(erroMeta)throw erroMeta;
        let anexo=registro?.tipo==='licitacao'?registro.arquivoEdital:null;
        if(corpo.arquivoId!==undefined){
          if(registro?.tipo!=='licitacao')return resposta({erro:'Versão de edital não encontrada.'},404);
          anexo=[registro.arquivoEdital,...(registro.arquivosEdital||[])].find(a=>a&&(a.id===corpo.arquivoId||(a.legado===true&&corpo.arquivoId==='legado')));
          if(!anexo)return resposta({erro:'Versão de edital não encontrada.'},404);
        }
        const { data: arq, error } = await sb.storage.from(BUCKET).download(anexo?.chave||id);
        if (error || !arq) return resposta({ erro: "arquivo nao encontrado" }, 404);
        // base64 PURO, sem prefixo data: -- o cliente faz atob() direto.
        const base64=bytesParaB64(await arq.arrayBuffer());
        if(registro?.tipo==='licitacao')await revalidarSessao();
        return resposta({ok:true,base64,mime:anexo?.mime||meta?.registro?.mime||arq.type||"application/pdf",nome:anexo?.nome||meta?.registro?.nome||"documento"});
      }

      default:
        return resposta({ erro: "acao desconhecida" }, 400);
    }
  } catch (e) {
    console.error("[painel-ativos] erro:", e);
    if ([400,401,403,404,409,413,422,503].includes((e as any)?.status)) return resposta({erro:(e as Error).message,...((e as any)?.status===401?{semSessao:true}:{})},(e as any).status);
    if ((e as any)?.code === "23503") return resposta({erro:"Este cadastro possui vínculos. Troque ou desvincule o setor, aparelho, gravador, contato técnico, unidade consumidora ou bem nas fichas relacionadas antes de retirar ou alterar."},409);
    if ((e as any)?.code === "23505") return resposta({erro:"Número, canal ou cadastro já utilizado. Confira os itens ativos antes de salvar ou restaurar; a lixeira foi preservada."},409);
    if ((e as any)?.code === "40001") return resposta({erro:"Este registro mudou durante a edição. Recarregue antes de salvar."},409);
    return resposta({ erro: "Não foi possível salvar a operação. Tente novamente." }, 500);
  }
});
