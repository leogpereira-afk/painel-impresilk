import { autorizar, conferirVigencia, exigir, negar, ehDirecaoTitular } from './acesso.mjs';
import { consultarFontes } from './fontes.mjs';
import { consultarDocumentos, abrirCopia } from './arquivos.mjs';

const headers = {
  'Access-Control-Allow-Origin': 'https://leogpereira-afk.github.io',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
  'Vary': 'Origin, Authorization',
  'X-Content-Type-Options': 'nosniff',
};
const json = (body,status=200) => Response.json(body,{headers,status});
const acessoNegado = () => json({erro:'Acesso financeiro não confirmado.'},403);
const expirada = () => json({erro:'Entre novamente no Painel.',semSessao:true},401);

async function parametros(req) {
  if (!req.body || Number(req.headers.get('content-length')) > 1024) return null;
  let tamanho = 0, conteudo = '';
  const dec = new TextDecoder('utf-8', {fatal:true});
  for await (const fatia of req.body) {
    tamanho += fatia.length;
    if (tamanho > 1024) return null;
    conteudo += dec.decode(fatia,{stream:true});
  }
  const obj = JSON.parse(conteudo + dec.decode());
  const {acao,empresa='todas',arquivoId,baixar=false} = obj;
  const chaves = acao === 'arquivo' ? ['acao','empresa','arquivoId','baixar'] : ['acao','empresa'];
  if (!['acesso','consulta','arquivo'].includes(acao) ||
      !['todas','impresilk','universo'].includes(empresa) ||
      !Object.keys(obj).every(k => chaves.includes(k)) ||
      (acao === 'arquivo' && (typeof arquivoId !== 'string' || !/^[\w-]{1,180}$/.test(arquivoId) ||
        typeof baixar !== 'boolean'))) return null;
  return {acao,empresa,arquivoId,baixar};
}

export async function atenderFinanceiro(req,{sb,autenticar,usuarioDirecao}) {
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
  if (req.method !== 'POST') return json({erro:'Use POST.'},405);
  if (req.headers.has('x-token')) return acessoNegado();
  try {
    const sessao = await autenticar(req);
    if (!sessao?.sub || !Number.isFinite(sessao.exp) || sessao.exp <= Date.now()/1000) return expirada();
    // Verifique já na entrada, antes de qualquer consulta ou registro de auditoria.
    if (!ehDirecaoTitular(sessao,usuarioDirecao) &&
        (!Array.isArray(sessao.perms) || !sessao.perms.includes('financeiro'))) return acessoNegado();
    const pedido = await parametros(req).catch(() => null);
    if (!pedido) return json({erro:'Consulta inválida.'},400);
    const {acao,empresa,arquivoId,baixar} = pedido;
    const escopo = await autorizar(sb,sessao,usuarioDirecao);
    const {acesso} = escopo;
    if (acao === 'acesso') return json({acesso});
    if (acao === 'arquivo' && (!acesso.documentos || (baixar && !acesso.exportar))) return acessoNegado();

    // Auditoria por login no registro existente. Sem conteúdo, nome do arquivo ou valores.
    const log = await sb.rpc('porta_registrar', {
      p_sistema:'painel',p_usuario:acesso.usuario,p_acao:'financeiro-'+(baixar?'baixar':acao),
      p_por:acesso.usuario,p_detalhe:empresa,
    });
    exigir(!log.error);
    // Dentro da mesma requisição o acervo confere a revogação a cada
    // leitura. Antes de responder, repete a validação integral da equipe.
    const conferirSessao = () => conferirVigencia(sb,sessao);
    const revalidar = async () => {
      const atual = await autorizar(sb,sessao,usuarioDirecao);
      if (JSON.stringify(atual) !== JSON.stringify(escopo)) negar();
    };
    if (acao === 'arquivo') {
      const saida = await abrirCopia(sb,empresa,arquivoId,baixar,acesso,conferirSessao);
      await revalidar();
      if (saida.drive) return json({drive:saida.drive});
      return new Response(saida.pdf,{headers:{...headers,'Content-Type':'application/pdf',
        'Content-Disposition':(baixar?'attachment':'inline')+'; filename="documento.pdf"'}});
    }

    const [dados, anexos] = await Promise.all([
      consultarFontes(sb,empresa,acesso),
      acesso.documentos ? consultarDocumentos(sb,empresa,acesso,conferirSessao).catch(() => ({
        documentos:[],veiculos:[],fonte:{nome:'Documentos',situacao:'indisponivel',
          atualizadoEm:null,detalhe:'Confira a origem antes de considerar o documento ausente.'},
      })) : {documentos:[],veiculos:[]},
    ]);
    if (anexos.fonte) dados.fontes.push(anexos.fonte);
    await revalidar();
    return json({acesso,...dados,documentos:anexos.documentos,veiculos:anexos.veiculos});
  } catch (erro) {
    // Nunca ecoar detalhes internos de consultas, documentos, logins ou arquivos.
    if (erro?.acessoNegado) return acessoNegado();
    return json({erro:'Não foi possível confirmar a consulta financeira.'},503);
  }
}
