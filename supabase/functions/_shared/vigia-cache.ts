import {consultarFrescor} from './frescor-painel.mjs';

// A agenda do GitHub consulta esta mesma condição, inclusive sem o Painel aberto.
// O cron interno e a conferência após a carga registram a situação real das fontes.
export async function vigiarCache(sb:any) {
  const situacao=await consultarFrescor(sb);
  const em=new Date().toISOString();
  const valor={...situacao,em,estado:situacao.ok?'atualizada':'aguardando_carga'};
  const {error}=await sb.from('painel_meta').upsert({chave:'carga_disparo',valor,atualizado_em:em},{onConflict:'chave'});
  if(error)throw new Error('Falha ao registrar a conferência das fontes.');
  return situacao;
}
