// Importado exclusivamente pelo modo de desenvolvimento review.
export function amostraFiscal(){
 return Array.from({length:24},(_,i)=>{
  const mes=new Date(Date.UTC(2025,i,1)).toISOString().slice(0,7);
  const ate=i===23?'2026-12-16':new Date(Date.UTC(2025,i+1,0)).toISOString().slice(0,10);
  return ['impresilk','universo'].map((empresa,c)=>{
    const imp=c===0, atual=i===23;
    const revenda=imp?(atual?4000000:2500000):(atual?2500000:i===22?2200000:1800000);
    const producao=imp?(atual?6000000:5000000):0;
    return {mes,ate,empresa,atualizado_em:'2026-12-16T10:00:00Z',dados:{
     nfe:2,nfse:0,producao,revenda,outras:0,servicos:0,retencoes:0,revisar:0,canceladas:0,excluidas:0,competencia:0
    }};
  });
 }).flat();
}
