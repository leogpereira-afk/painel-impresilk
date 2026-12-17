export const reais = n => n == null ? 'Sem medição' : n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const numero = n => n == null ? 'Sem medição' : n.toLocaleString('pt-BR');
export const dataCurta = d => d ? d.slice(0,10).split('-').reverse().join('/') : 'A confirmar';
export const mesRotulo = m => new Date(m+'-15T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
export const canal = c => ({google_ads:'Google Ads',instagram:'Instagram',facebook:'Facebook',google:'Perfil da Empresa',site:'Site',ligacao:'Ligação',email:'E-mail',newsletter:'Newsletter',whatsapp:'WhatsApp',linkedin:'LinkedIn',pinterest:'Pinterest',visita:'Visita',offline:'Offline',desconhecida:'A identificar'})[c]||c;
export function origem(o) {
  return !o || !o.evidencia || ['desconhecida','conflitante'].includes(o.origem)?'desconhecida':o.canal;
}
export const opcoesCanal = painel => [...new Set(['google_ads',...painel.canais.map(c=>c.codigo),'whatsapp','ligacao','site','visita','offline','desconhecida'])];
export const passo = (o,base) => o.ordemIds.some(id=>base.ordens.some(v=>v.id===id&&!v.cancelada&&v.data))?'Venda aprovada':
  o.motivoPerda?'Perdido':o.envioConfirmadoEm?'Envio confirmado':o.aceiteEm?'Pedido aceito':o.tipoEntrada==='interesse'?'Interesse':'Conversa';
export function mesRelativo(m,n){
 const [a,b]=m.split('-').map(Number);
 return new Date(Date.UTC(a,b-1+n,1)).toISOString().slice(0,7);
}
export function exportarCsv(linhas,mes){
 const clean = x => {
   let s=x==null?'':typeof x==='number'?String(x).replace('.',','):String(x);
   if (/^\s*[=+@-]/.test(s)) s="'"+s;
   return '"'+s.replaceAll('"','""')+'"';
 };
 const tabela=[['Mês','Origem','Gasto','Conversas','Aceitos','Envios no mês','Qualificados da captação','Vendas aprovadas','Valor das O.S.','Custo por orçamento','Retorno atribuído','Cliques','Custo por clique','CTR (%)','Pendentes','Ganhos','Perdas','Taxa sobre encerradas (%)','Apoios'],
  ...linhas.map(x=>[mes,canal(x.canal),x.gasto,x.conversas,x.pedidos,x.qualificados,x.qualificadosCoorte,x.vendas,x.valor,x.custo,x.roas,x.cliques,x.cpc,x.ctr,x.pendentes,x.ganhos,x.perdas,x.taxaEncerradas,x.assistencias])];
 const url=URL.createObjectURL(new Blob(['\uFEFF'+tabela.map(row=>row.map(clean).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 const a=document.createElement('a');a.href=url;a.download='Marketing-'+mes+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
