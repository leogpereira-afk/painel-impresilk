// Contrato da leitura. A API não envia CNPJs, notas, textos do ERP ou dados de clientes.
// Só entram valores inteiros em centavos e contagens validadas, sem um mês fictício.
const integerFields = ['nfe','nfse','producao','revenda','outras','servicos','retencoes','revisar','canceladas','excluidas','competencia'];
const companies=['impresilk','universo'];
export function prepararBase(meses) {
  const erro=()=>{throw Error('Histórico fiscal incompleto. Confira a atualização do Mubisys.')};
  if (!Array.isArray(meses) || !meses.length) erro();
  const docs=[{},{}], log=[];
  for (const linha of meses) {
    const {mes,empresa,ate,dados,atualizado_em}=linha;
    const c=companies.indexOf(empresa);
    if(c<0 || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes) || docs[c][mes] ||
       !/^20\d\d-\d\d-\d\d$/.test(ate) || !ate.startsWith(mes) || !Number.isFinite(Date.parse(ate)) ||
       new Date(ate).toISOString().slice(0,10)!==ate ||
       !Number.isFinite(Date.parse(atualizado_em)) || !dados ||
       integerFields.some(k=>!Number.isSafeInteger(dados[k]) || dados[k]<0))erro();
    docs[c][mes]={...Object.fromEntries(integerFields.map(k=>[k,dados[k]])),ate};
    log.push(Date.parse(atualizado_em));
  }
  const periodos=Object.keys(docs[0]).sort();
  if(periodos.length!==Object.keys(docs[1]).length || periodos[0]!=='2025-01')erro();
  for (const [i,p] of periodos.entries()){
    const previsto=new Date(Date.UTC(2025,i,1)).toISOString().slice(0,7);
    const fim=new Date(Date.UTC(2025,i+1,0)).toISOString().slice(0,10);
    if (p!==previsto || docs[0][p].ate!==docs[1][p]?.ate ||
       (i<periodos.length-1 && docs[0][p].ate!==fim))erro();
  }
  const base=docs.map(grupo=>Object.fromEntries(periodos.map(mes=>{
    const a=grupo[mes];
    // Em 2027, a produção depende da NCM e do tratamento do IPI.
    // Serviços, notas mistas e operações especiais exigem classificação humana.
    const producao=mes<'2027-01'?a.producao:0;
    return [mes,{I:a.revenda/100,II:producao/100,III:0,IV:0,V:0,
      pendente:(a.servicos+a.outras+a.producao-producao)/100}];
  })));
  return {docs,base,periodos,atualizacao:new Date(Math.max(...log)).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})};
}
