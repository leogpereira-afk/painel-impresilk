// As notas ficam em memória somente durante a importação. A saída é agregada por
// emissor e mês de emissão. Não representa declaração ou pagamento de imposto.
const falha = () => { throw Error("Não foi possível validar as notas da consulta.") };
const texto = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function valor(v) {
  if ((typeof v !== 'number' && typeof v !== 'string') || String(v).trim() === '' ||
      !Number.isFinite(+v) || +v < 0 || !Number.isSafeInteger(Math.round(+v * 100))) falha();
  return Math.round((+v + Number.EPSILON)*100);
}
function iniciar(){
  return {nfe:0,nfse:0,revenda:0,producao:0,servicos:0,outras:0,retencoes:0,
    canceladas:0,canceladasNfe:0,canceladasNfse:0,excluidas:0,revisar:0,competencia:0};
}
const classe = cfop => ({5101:'producao',6101:'producao',5102:'revenda',6102:'revenda',5403:'outras',6403:'outras'})[String(cfop)] || null;
function produto(n,d){
  if (texto(n.tipo)!=='saida'||texto(n.finalidade)!=='nf-e normal') {d.excluidas++;return}
  // Um cabeçalho pode discordar dos itens. Não atribuir toda a nota ao primeiro
  // CFOP nem ratear descontos arbitrariamente entre anexos. Expor mistos à parte.
  const items=Array.isArray(n.itens)?n.itens:[];
  const grupos=new Set(items.map(i=>classe(i.cfop)));
  if (!items.length) grupos.add(classe(n.cfop));
  const incluiVenda=[...grupos].some(Boolean);
  if(!incluiVenda&&!classe(n.cfop)&&!/^venda\b/.test(texto(n.natureza_operacao))) {
    d.excluidas++;return;
  }
  const categoria=grupos.size===1&&incluiVenda?[...grupos][0]:'outras';
  const total=valor(n.valor_total);
  if(categoria==='outras'||!items.length||items.some(i=>Number(i.cfop)!==Number(n.cfop))||
     (n.valor_faturado!=null&&valor(n.valor_faturado)!==total)) d.revisar++;
  d.nfe++;
  d[categoria]+=total; // Total final do documento, sem descontar de novo.
}
function servico(n,d,mes){
  d.nfse++;
  d.servicos+=valor(n.valor_total);
  const detalhe=['iss','pis','cofins','csll','ir','inss','outros'].reduce((s,k)=>s+valor(n['valor_retencao_'+k]??0),0);
  d.retencoes+=Math.max(detalhe,valor(n.valor_retencao??0));
  if((n.data_competencia||'').slice(0,7)!==mes) d.competencia++;
  d.revisar++; // O código de serviço não define o anexo.
}
export function agregar({produtos,servicos,desde,ate}){
  const linhas=new Map(), ids=new Set(), documentos=new Set();
  for(const [tipo,lista] of [['produto',produtos],['servico',servicos]]){
    if(!Array.isArray(lista))falha();
    for(const n of lista){
      const cnpj=String(n.emitente_cnpj??'').replace(/[^0-9]/g,'');
      const dia=String(n.data_emissao??'').slice(0,10),mes=dia.slice(0,7);
      if(!/^\d{14}$/.test(cnpj)||!/^\d{4}-\d\d-\d\d$/.test(dia)||
         !Number.isFinite(Date.parse(dia))||new Date(dia).toISOString().slice(0,10)!==dia||
         dia<desde||dia>ate||!Number.isSafeInteger(+n.id)||+n.id<1||!texto(n.status))falha();
      const key=cnpj+'/'+mes;
      if(!linhas.has(key))linhas.set(key,{cnpj,mes,dados:iniciar()});
      const d=linhas.get(key).dados;
      const id=tipo+':'+n.id;
      if(ids.has(id))falha();
      ids.add(id);
      const status=texto(n.status);
      if(n.data_cancelamento||['cancelada','protocolo cancelamento'].includes(status)){d.canceladas++;d[tipo==='produto'?'canceladasNfe':'canceladasNfse']++;continue}
      if(status!=='aprovada'){d.excluidas++;continue}
      if(!n.numero) falha();
      const doc=[tipo,cnpj,n.serie||'',String(n.numero).trim()].join(':');
      if(documentos.has(doc))falha();
      documentos.add(doc);
      if(tipo==='produto')produto(n,d);else servico(n,d,mes);
    }
  }
  return {desde,ate,linhas:[...linhas.values()]};
}
