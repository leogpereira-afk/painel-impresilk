import {API} from '../lib/api.js';
import {comCracha,mensagemDoStatus} from '../lib/sessao.js';
import {leituraComPrazo} from './leituraComPrazo.js';
import {criarRotaComercial} from './rotaComercial.js';

const porRegiao=criarRotaComercial();
export const alteracoesComerciais=new EventTarget();
const consultas=new Set([
 'painel','dashboard','dashboardDetalhe','apoioComercial','consultarPedido','consultarClientes',
 'consultarPosVenda','consultarOrdensInstalacao','contextoRelacionamento','atalhosNf','contatosEmail','mapasMentais',
]);

function painelValido(b,dados){
 // Indústrias precisa das ordens completas. A Central também aceita o contrato anterior.
 const central=dados?.projecao==='central-v1'&&b.projecao==='central-v1'&&
  b.base&&!Object.hasOwn(b.base,'ordens')&&Array.isArray(b.relatorio?.vendas);
 return b.relatorio && b.escopo && b.config && b.fontes &&
  (Array.isArray(b.base?.ordens)||central) &&
  [b.catalogo?.vendedores,b.base?.orcamentos,b.base?.acoes,b.base?.clientes,b.avisos].every(Array.isArray);
}

export async function chamarComercial(action,dados={},signal){
 const leitura=consultas.has(action);
 async function solicitar(sinal){
  const r=await porRegiao(action,dados?.projecao,sufixo=>comCracha(`${API}/painel-comercial${sufixo}`,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...dados,action}),signal:sinal
  }),sinal);
  const b=await r.json().catch(()=>null);
  if(!r.ok)throw Object.assign(new Error(b?.erro||mensagemDoStatus(r.status)),{status:r.status});
  if(!b||typeof b!=='object'||Array.isArray(b)||
     (action==='painel'&&!painelValido(b,dados))){
   throw new Error(leitura?'Resposta incompleta do Comercial. Tente novamente.':'Não foi possível confirmar a gravação. Confira os dados antes de repetir.');
  }
  if(/^(salvar|gravar|excluir|configurar|remover|concluir)/.test(action))alteracoesComerciais.dispatchEvent(new Event('alteracao'));
  return b;
 }
 if(!leitura)return solicitar(signal);
 const ms=['atalhosNf','mapasMentais'].includes(action)?20000:45000;
 return leituraComPrazo(solicitar,{signal,ms});
}
