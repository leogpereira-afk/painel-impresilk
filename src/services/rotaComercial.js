// A Visão geral consulta várias páginas de O.S. no banco do projeto (Oregon).
// O parâmetro oficial do Supabase evita um novo cabeçalho para CORS.
// Se a região falhar, a próxima tentativa usa a seleção automática.
// Não repetir operações, armazenar filtros ou trocar de sessão durante uma leitura.
export function criarRotaComercial(agora=Date.now){
 let automaticoAte=0;
 return async (acao,projecao,chamar,sinal)=>{
  if(acao!=='painel'||projecao!=='central-v1'||agora()<automaticoAte)return chamar('');
  try{
   const resposta=await chamar('?forceFunctionRegion=us-west-2');
   if([502,503,504].includes(resposta.status))automaticoAte=agora()+300000;
   return resposta;
  }catch(erro){
   if(!sinal?.aborted)automaticoAte=agora()+300000;
   throw erro;
  }
 };
}
