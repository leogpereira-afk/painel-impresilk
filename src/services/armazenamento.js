import {API} from '../lib/api.js';
import {comCracha, getToken} from '../lib/sessao.js';

export async function consultarMedicao({registrar=false,atualizar=false,signal}={}){
  if(import.meta.env.MODE==='review'){
    const {medicaoExemplo}=await import('../review/armazenamento.mjs');
    return medicaoExemplo(registrar);
  }
  const token=getToken();
  const resp=await comCracha(API+'/painel-backup',{
    method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',signal,
    body:JSON.stringify({action:registrar?'registrarMedicao':'armazenamento',atualizar})
  });
  const corpo=await resp.json().catch(()=>null);
  if(resp.status===403||resp.status===401||token!==getToken())throw Error('O acesso da Direção precisa ser validado novamente.');
  const m=corpo?.medicao;
  if(!resp.ok||!corpo?.ok||m?.versao!==1||!Array.isArray(m.objetos)||!Array.isArray(m.tabelas)||
     !Array.isArray(m.historico)||!Number.isFinite(m.bancoBytes)||!Number.isFinite(Date.parse(m.coletadoEm))){
    throw Error('Medição indisponível. Confira a conexão e se o serviço de armazenamento está atualizado.');
  }
  return m;
}
