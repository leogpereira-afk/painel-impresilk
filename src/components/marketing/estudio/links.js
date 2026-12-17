export const paginas=[['Fachadas','fachadas'],['Letras','letras'],['Portas','portas'],['Placas e totens','placas'],['Impressão','impressao'],['Veículos','veiculos'],['DTF UV','brindes'],['Eventos','eventos']];
// Referência pública estável sem usar título, pessoa, telefone ou rótulo da conta.
const codigo=id=>{
 let h=2166136261;
 for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619);
 return (h>>>0).toString(36);
};
export function linkDeCampanha(p,rede,pagina){
 const mes=p.data?.slice(0,7)||p.mes;
 const produto=paginas[pagina-237]?.[1];
 if(!produto||!['instagram','facebook'].includes(rede)||!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)||!p.id)return '';
 const url=new URL('https://impresilk.com.br/');
 const slug=rede==='facebook'?'fb':p[rede]?.formato==='Story'?'story':'ig';
 const parametros={page_id:String(pagina),utm_source:rede,utm_medium:'organic_social',
  utm_campaign:'imp_'+mes.replace('-','_')+'_'+produto+'_'+codigo(p.projeto||p.id),
  utm_content:codigo(p.id)+'_'+slug+'_v'+((p.versao||0)+1)};
 for(const [k,v] of Object.entries(parametros))url.searchParams.set(k,v);
 return url.toString();
}
