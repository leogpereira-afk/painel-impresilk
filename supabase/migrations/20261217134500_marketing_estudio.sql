-- Estado interno por área, sob controle de versão. Nunca é uma fila de envio externo.
create table if not exists public.painel_mkt_estudio (
  id text primary key check (id in ('pecas','respostas','oportunidades','planos','recomendacoes')),
  conteudo jsonb not null check (jsonb_typeof(conteudo)=case when id='planos' then 'object' else 'array' end),
  versao bigint not null check(versao>0),
  em timestamptz not null default now(), autor text not null
);
alter table public.painel_mkt_estudio enable row level security;
revoke all on public.painel_mkt_estudio from public, anon, authenticated, service_role;
grant select on public.painel_mkt_estudio to service_role;

create or replace function public.painel_mkt_estudio_auditar() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
 insert into public.painel_mkt_log(quem,tabela,registro_id,operacao,depois,motivo)
 values(new.autor,tg_table_name,new.id,lower(tg_op),jsonb_build_object('versao',new.versao),
 nullif(current_setting('painel.motivo',true),''));
 return null;
end $$;
drop trigger if exists painel_mkt_estudio_log on public.painel_mkt_estudio;
create trigger painel_mkt_estudio_log after insert or update on public.painel_mkt_estudio
 for each row execute function public.painel_mkt_estudio_auditar();

-- CAS único para as seções relacionadas (por exemplo, aceitar um comentário e criar a oportunidade).
create or replace function public.painel_mkt_estudio_salvar(p_patch jsonb,p_versoes jsonb,p_quem text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare x record; v bigint; saida jsonb:='{}';
begin
 if nullif(trim(p_quem),'') is null or jsonb_typeof(p_patch) is distinct from 'object'
    or jsonb_typeof(p_versoes) is distinct from 'object' then raise exception 'Registro inválido'; end if;
 perform pg_advisory_xact_lock(hashtext('mkt_estudio'));
 for x in select * from jsonb_each(p_patch) order by key loop
   select versao into v from public.painel_mkt_estudio where id=x.key for update;
   if coalesce(v,0) is distinct from (p_versoes->>x.key)::bigint then
     raise exception 'versao_estudio' using errcode='P0001';
   end if;
   insert into public.painel_mkt_estudio(id,conteudo,versao,autor) values (x.key,x.value,1,p_quem)
   on conflict (id) do update set conteudo=excluded.conteudo, versao=painel_mkt_estudio.versao+1,
     em=now(),autor=p_quem returning versao into v;
   saida:=saida||jsonb_build_object(x.key,v);
 end loop;
 return saida;
end $$;

do $$ begin
 if to_regprocedure('public.painel_mkt_exportar_anterior_estudio()') is null then
   alter function public.painel_mkt_exportar() rename to painel_mkt_exportar_anterior_estudio;
   alter function public.painel_mkt_restaurar(jsonb) rename to painel_mkt_restaurar_anterior_estudio;
 end if;
end $$;
create or replace function public.painel_mkt_exportar()
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select public.painel_mkt_exportar_anterior_estudio() || jsonb_build_object(
   'painel_mkt_estudio',(select coalesce(jsonb_agg(to_jsonb(e) order by id),'[]') from public.painel_mkt_estudio e))
$$;
create or replace function public.painel_mkt_restaurar(p jsonb)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer; k integer;
begin
 perform pg_advisory_xact_lock(hashtext('mkt_estudio'));
 n:=public.painel_mkt_restaurar_anterior_estudio(p);
 if p->'painel_mkt_estudio' is null then return n; end if;
 perform set_config('painel.motivo','Volta do backup',true);
 insert into public.painel_mkt_estudio(id,conteudo,versao,autor)
 select x.id,x.conteudo,x.versao+1,coalesce(nullif(p->>'quem',''),'backup')
 from jsonb_to_recordset(p->'painel_mkt_estudio') as x(id text, conteudo jsonb, versao bigint)
 on conflict(id) do update set conteudo=excluded.conteudo,em=now(),autor=excluded.autor,
 versao=greatest(painel_mkt_estudio.versao+1,excluded.versao);
 get diagnostics k=row_count;
 return n+k;
end $$;
revoke all on function public.painel_mkt_estudio_salvar(jsonb,jsonb,text),
 public.painel_mkt_estudio_auditar(), public.painel_mkt_exportar_anterior_estudio(),
 public.painel_mkt_restaurar_anterior_estudio(jsonb),public.painel_mkt_exportar(),public.painel_mkt_restaurar(jsonb)
 from public,anon,authenticated,service_role;
grant execute on function public.painel_mkt_estudio_salvar(jsonb,jsonb,text),
 public.painel_mkt_exportar(),public.painel_mkt_restaurar(jsonb) to service_role;
