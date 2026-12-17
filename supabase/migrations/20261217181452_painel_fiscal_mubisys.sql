-- Sem documentos fiscais, identificadores de clientes ou chaves do ERP.
-- O cadastro dos emissores é privado e independente do código.
create table public.painel_fiscal_emitentes (
  empresa text primary key check (empresa in ('impresilk', 'universo')),
  cnpj text not null unique check (cnpj ~ '^[0-9]{14}$')
);
create table public.painel_fiscal_meses (
  empresa text not null references public.painel_fiscal_emitentes(empresa),
  mes text not null check (mes ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  ate date not null check (to_char(ate,'YYYY-MM') = mes),
  dados jsonb not null check (jsonb_typeof(dados) = 'object'),
  atualizado_em timestamptz not null default now(),
  primary key (empresa, mes)
);
alter table public.painel_fiscal_emitentes enable row level security;
alter table public.painel_fiscal_meses enable row level security;
revoke all on public.painel_fiscal_emitentes, public.painel_fiscal_meses from public, anon, authenticated, service_role;
grant select on public.painel_fiscal_emitentes to service_role;
grant select, insert, update on public.painel_fiscal_meses to service_role;

-- Garantia adicional contra duas cargas concorrentes em ordem inversa.
create function public.painel_fiscal_preservar_corte() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.ate < old.ate or new.atualizado_em < old.atualizado_em or
    ((old.dados->>'nfe')::bigint > 0 and coalesce((new.dados->>'nfe')::bigint,0) = 0) or
    ((old.dados->>'nfse')::bigint > 0 and coalesce((new.dados->>'nfse')::bigint,0) = 0) then
    raise exception 'Carga fiscal regressiva. Histórico preservado.';
  end if;
  return new;
end;
$$;
revoke all on function public.painel_fiscal_preservar_corte() from public, anon, authenticated;
create trigger fiscal_preservar_corte before update on public.painel_fiscal_meses
for each row execute function public.painel_fiscal_preservar_corte();
