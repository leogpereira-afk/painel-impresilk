import {lerConferenciasBaixas} from './marcacoes.js';
import {dataValida} from '../lib/calc/documentos.js';
import { API } from '../lib/api.js';
import { comCracha, getSessao, getToken, podeAbrir } from '../lib/sessao.js';

function bloqueio(status = 403) {
  return Object.assign(new Error('Acesso financeiro não confirmado.'), {status});
}
export const chaveAcesso=a=>JSON.stringify([a.usuario,a.pessoas,a.fiscal,a.conferencia,a.exportar,a.documentos,a.bancos]);
const revisao = import.meta.env.MODE === 'review';
async function solicitar(sessao, parametros, signal) {
  if (!podeAbrir('financeiro', sessao)) throw bloqueio();
  if (revisao) {
    const {respostaFinanceira} = await import('../review/financeiro.js');
    return respostaFinanceira(sessao, parametros);
  }
  const token = getToken();
  if (!token || getSessao()?.usuario !== sessao.usuario) throw bloqueio();
  const resp = await comCracha(API + '/painel-financeiro', {
    method:'POST', cache:'no-store', signal,
    headers:{'Content-Type':'application/json'}, body:JSON.stringify(parametros),
  });
  if (!resp.ok) throw bloqueio(resp.status);
  const tipo = resp.headers.get('content-type') || '';
  const corpo = parametros.acao==='arquivo' && tipo.startsWith('application/pdf') ? await resp.blob() : await resp.json();
  if (token!==getToken() || getSessao()?.usuario!==sessao.usuario || signal?.aborted) throw bloqueio();
  if (parametros.acao!=='arquivo' && corpo?.acesso?.usuario !== sessao.usuario) throw bloqueio();
  return corpo;
}

export async function confirmarEquipe(sessao,signal) {
  const {acesso} = await solicitar(sessao,{acao:'acesso'},signal);
  if (!acesso?.usuario || acesso.usuario!==sessao.usuario) throw bloqueio();
  return acesso;
}
export async function consultarFinanceiro(sessao,empresa,signal) {
  const dados=await solicitar(sessao,{acao:'consulta',empresa},signal);
  if(!Array.isArray(dados.titulos) || !Array.isArray(dados.fontes) || !dados.acesso) throw bloqueio(502);
  // O servidor original filtra cada título pelo escopo da carteira comercial.
  // Nunca usar o nome do cliente para localizar uma marcação.
  if (!revisao && sessao.permissoes.includes('contas-atrasadas')) {
    const token=getToken();
    const marcacoes=await lerConferenciasBaixas().catch(()=>null);
    if (signal.aborted || token!==getToken()) throw bloqueio();
    if (marcacoes) {
      for(const t of dados.titulos) {
        const m=t.tipo==='receber'&&Object.hasOwn(marcacoes,t.id)?marcacoes[t.id]:null;
        if(m?.cobrado===true&&dataValida(m.cobradoEm)) t.ultimaCobranca=m.cobradoEm;
      }
      if (chaveAcesso(await confirmarEquipe(sessao,signal))!==chaveAcesso(dados.acesso)) throw bloqueio();
    }
  }
  return dados;
}
export async function obterArquivo(sessao,empresa,arquivoId,baixar,signal) {
  const arquivo=await solicitar(sessao,{acao:'arquivo',empresa,arquivoId,baixar},signal);
  if(arquivo instanceof Blob && arquivo.type.startsWith('application/pdf') && arquivo.size) return arquivo;
  if(/^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/view$/.test(arquivo?.drive)) return arquivo.drive;
  if(revisao && arquivo?.simulado) return null;
  throw bloqueio(404);
}
