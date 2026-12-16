-- Aproveita o verificador e a referência ao Vault que já existem neste ambiente.
-- Verifica a cada cinco minutos. A função só solicita nova carga se alguma
-- fonte tiver 15 minutos ou mais, sem outra carga ativa ou reserva recente.
-- Uma recusa de autorização mantém a vigilância em leitura por uma hora.
do $ajuste$
declare
  tarefa record;
  original text := $json$'{"action":"vigiar"}'::jsonb$json$;
  substituto text := $body$jsonb_build_object('action',
      case when exists (
        select 1 from public.painel_meta
         where chave = 'carga_agendada' and atualizado_em > now() - interval '1 hour'
           and (valor->>'http' in ('401', '403') or valor->>'estado' = 'sem_autorizacao')
      ) then 'vigiar' else 'agendar' end)$body$;
begin
  select jobid, command, schedule, active into tarefa
    from cron.job where jobname = 'painel-vigia-atualizacao';
  if not found then
    raise notice 'Verificador não configurado neste ambiente.';
    return;
  end if;
  if position(substituto in tarefa.command) > 0 then return; end if;
  if not tarefa.active or tarefa.schedule <> '13,33,53 * * * *'
     or position('/functions/v1/painel-vigia' in tarefa.command) = 0
     or position('vault.decrypted_secrets' in tarefa.command) = 0
     or position(original in tarefa.command) = 0 then
    raise exception 'Configuração de verificação divergente. Nada foi alterado.';
  end if;
  perform cron.alter_job(tarefa.jobid,
    schedule := '3,8,13,18,23,28,33,38,43,48,53,58 * * * *',
    command := replace(tarefa.command, original, substituto));
end
$ajuste$;
