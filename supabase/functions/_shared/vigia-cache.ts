import {consultarFrescor} from './frescor-painel.mjs';
import {agendarCarga} from './agendar-carga.mjs';

async function registrar(sb:any,chave:string,valor:object,em:string){
  const {error}=await sb.from('painel_meta').upsert({chave,valor,atualizado_em:em},{onConflict:'chave'});
  if(error)throw new Error('Falha ao registrar a conferência das fontes.');
}

async function reservar(sb:any,em:string){
  const chave='carga_reserva';
  const {data,error}=await sb.from('painel_meta').select('atualizado_em').eq('chave',chave).maybeSingle();
  if(error)throw new Error('Falha ao consultar reserva.');
  if(data && Date.parse(em)-Date.parse(data.atualizado_em)<4*60000)return false;
  const registro={chave,valor:{em},atualizado_em:em};
  const gravar=data
    ? sb.from('painel_meta').update(registro).eq('chave',chave).eq('atualizado_em',data.atualizado_em)
    : sb.from('painel_meta').insert(registro);
  const r=await gravar.select('chave').maybeSingle();
  if(r.error?.code==='23505')return false;
  if(r.error)throw new Error('Falha ao preservar reserva.');
  return Boolean(r.data);
}

export async function vigiarCache(sb:any,agendar=false) {
  const situacao=await consultarFrescor(sb);
  const em=new Date().toISOString();
  const valor={...situacao,em,estado:situacao.ok?'atualizada':'aguardando_carga'};
  await registrar(sb,'carga_disparo',valor,em);
  if(!agendar)return situacao;
  const agenda=await agendarCarga({
    precisaAtualizar:situacao.precisaAtualizar,
    token:Deno.env.get('PAINEL_GH_ACTIONS_TOKEN')||'',
    reservar:()=>reservar(sb,em),
  });
  await registrar(sb,'carga_agendada',{...agenda,em},em);
  return {...situacao,agenda};
}
