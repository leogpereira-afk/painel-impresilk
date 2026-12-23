// A chave da ficha distingue homônimos. O retrato do vínculo é guardado no
// diário para que uma transferência ou saída do RH não altere o histórico.
const campos={
  status:'id,contaComoAtivo:registro->>contaComoAtivo',
  areas:'id,nome:registro->>nome',
  cargos:'id,nome:registro->>nome',
  colaboradores:['id','nome','empresa','statusId','dataDesligamento','ehDirecao','areaId',
    'cargoId','cargoLivre','setor'].map(k=>k==='id'?k:k+':registro->>'+k).join(','),
};
const texto=v=>typeof v==='string'?v.trim().slice(0,180):'';
const nomes=linhas=>new Map(linhas.map(p=>[p.id,texto(p.nome)]));

async function ler(sb,colecao,id){
  const linhas=[];
  for(let inicio=0;;inicio+=500){
    let q=sb.from('registros').select(campos[colecao]).eq('colecao',colecao).eq('apagado',false);
    if(colecao==='colaboradores'){
      q=q.eq('registro->>empresa','Impresilk');
      if(id)q=q.eq('id',id);
    }
    const {data,error}=await q.order('id').range(inicio,inicio+499);
    if(error||!Array.isArray(data))throw Error('Consulta ao RH incompleta.');
    linhas.push(...data);
    if(data.length<500)return linhas;
  }
}
export async function equipePcp(sb,id){
  const [status,areas,cargos,colaboradores]=await Promise.all(
    Object.keys(campos).map(k=>ler(sb,k,id)));
  const ativos=new Set(status.filter(s=>String(s.contaComoAtivo)==='true').map(s=>s.id));
  if(!ativos.size)throw Error('Situações indisponíveis.');
  const area=nomes(areas),cargo=nomes(cargos),ids=new Set(),pessoas=[];
  for(const c of colaboradores){
    if(c.empresa!=='Impresilk'||c.dataDesligamento||c.statusId==='inativo'||(id&&c.id!==id))continue;
    if(!ativos.has(c.statusId)&&c.statusId!=='direcao'&&String(c.ehDirecao)!=='true')continue;
    const nome=texto(c.nome);
    if(!texto(c.id)||!nome||ids.has(c.id))throw Error('Ficha inválida ou repetida.');
    ids.add(c.id);
    pessoas.push({id:c.id,nome,area:area.get(c.areaId)||texto(c.setor),cargo:cargo.get(c.cargoId)||texto(c.cargoLivre)});
  }
  return pessoas.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')||a.id.localeCompare(b.id));
}
