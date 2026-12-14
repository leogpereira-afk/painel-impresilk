-- Apenas uma referência opaca. Não muda o titular, o remetente nem as permissões.
-- Os vínculos anteriores mantêm a configuração já provisionada no servidor.
alter table public.painel_email_vinculos add column credencial_id uuid;
update public.painel_email_vinculos set credencial_id=id where credencial_id is null;
alter table public.painel_email_vinculos
  alter column credencial_id set default gen_random_uuid(),
  alter column credencial_id set not null;

create or replace view public.painel_email_vinculos_ativos with (security_invoker=true) as
select v.id,v.usuario,v.vendedor,v.email,v.credencial_id
from public.painel_email_vinculos v
join public.acesso_conta c on c.id=v.conta_id and c.colaborador_id=v.colaborador_id
join public.acesso_papel p on p.conta_id=c.id and p.sistema='painel'
join public.painel_contas pc on pc.usuario=v.usuario
where v.habilitado and c.ativo and p.ativo
  and (c.valido_ate is null or c.valido_ate>=current_date)
  and v.usuario=coalesce(nullif(p.login,''),c.usuario)
  and v.vendedor=coalesce(p.vendedor_id::text,'')
  and v.vendedor=coalesce(pc.vendedor_id::text,'');
revoke all on public.painel_email_vinculos_ativos from public, anon, authenticated, service_role;
grant select on public.painel_email_vinculos_ativos to service_role;
