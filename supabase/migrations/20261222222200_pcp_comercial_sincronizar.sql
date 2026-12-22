-- Uma única carteira completa do Comercial. A lista não passa pelo cache
-- genérico, pelo login nem pela resposta de saúde do PCP.
create table public.painel_pcp_comercial_carteira (
  unica boolean primary key default true check (unica),
  em timestamptz not null,
  ordens jsonb not null check (jsonb_typeof(ordens)='object' and ordens<>'{}'::jsonb)
);
alter table public.painel_pcp_comercial_carteira enable row level security;
revoke all on public.painel_pcp_comercial_carteira from public, anon, authenticated;
grant select,insert,update on public.painel_pcp_comercial_carteira to service_role;

create function public.painel_pcp_comercial_sincronizar(p_carteira jsonb)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  lista jsonb := p_carteira->'ordens';
  inicio timestamptz := (p_carteira->>'em')::timestamptz;
  n integer;
begin
  if p_carteira->'completa' is distinct from 'true'::jsonb
     or jsonb_typeof(lista) is distinct from 'object'
     or inicio is null or not isfinite(inicio) or inicio > now()+interval '5 minutes' then
    raise exception 'Carteira incompleta';
  end if;
  select count(*) into n from jsonb_each(lista);
  if n=0 or exists (select 1 from jsonb_each_text(lista) x
        where x.key !~ '^[0-9]{1,30}$' or x.value is null
        or x.value not in ('PRODUCAO','PENDENTE','PAUSADO','CONCLUIDO')) then
    raise exception 'Ordens inválidas';
  end if;
  -- Compare sob a trava da linha. Uma rodada atrasada ou uma queda brusca
  -- nunca substitui a última carteira aceita.
  insert into public.painel_pcp_comercial_carteira as atual (em,ordens) values(inicio,lista)
    on conflict (unica) do update set em=excluded.em, ordens=excluded.ordens
    where excluded.em>atual.em and 2*n >= (select count(*) from jsonb_object_keys(atual.ordens));
  if not found then raise exception 'Carteira anterior mantida para conferência'; end if;
  return n;
end
$$;
revoke all on function public.painel_pcp_comercial_sincronizar(jsonb) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_sincronizar(jsonb) to service_role;
