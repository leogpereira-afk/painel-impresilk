// Só os carimbos individuais indicam se uma carga parcial deixou algo para trás.
const fontes=['recebiveis','pagar','bancos','orcamentos','ordens','recebidos_os'];

export function situacaoFontes(linhas,agora=Date.now()){
  const idades=fontes.map(chave=>{
    const em=Date.parse(linhas.find(l=>l.chave===chave)?.atualizado_em);
    return !Number.isFinite(em)||em>agora+60000 ? Infinity : agora-em;
  });
  const atrasadas=fontes.filter((_,i)=>idades[i]>25*60000);
  // A agenda confere de 10 em 10 minutos. Não aguardar o alarme para começar.
  return {ok:!atrasadas.length,precisaAtualizar:idades.some(ms=>ms>=15*60000),fontes:atrasadas};
}

export async function consultarFrescor(sb){
  const {data,error}=await sb.from('painel_cache').select('chave,atualizado_em').in('chave',fontes);
  if(error||!Array.isArray(data))throw new Error('Falha ao verificar a atualização.');
  return situacaoFontes(data);
}
