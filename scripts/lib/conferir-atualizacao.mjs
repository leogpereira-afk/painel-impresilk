// Nenhum dado de vendas passa por esta checagem, apenas o estado das seis fontes.
export async function verificarCarga(token,depois,consultar=fetch){
  if(!token)throw new Error('Autorização de carga ausente.');
  const resposta=await consultar('https://heveemylixartyijxewh.supabase.co/functions/v1/painel-vigia',{
    method:'POST',headers:{'content-type':'application/json','x-token':token},
    body:JSON.stringify({action:'vigiar'}),redirect:'error',signal:AbortSignal.timeout(20000),
  });
  if(!resposta.ok)throw new Error('Conferência das fontes retornou HTTP '+resposta.status);
  const dados=await resposta.json();
  if(typeof dados.precisaAtualizar!=='boolean'||!Array.isArray(dados.fontes)||
    dados.ok!==(dados.fontes.length===0)||(!dados.ok&&!dados.precisaAtualizar)){
    throw new Error('Resposta incompleta na conferência das fontes.');
  }
  if(depois&&!dados.ok)throw new Error('Fontes ainda atrasadas após a carga: '+dados.fontes.join(', '));
  return dados.precisaAtualizar;
}
