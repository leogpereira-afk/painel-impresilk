-- Exceções de carteira do PCP, sem alterar papéis ou perfis do Comercial.
-- A conta ainda precisa estar ativa, ter acesso ao Comercial e vendedor vinculado.
create table public.painel_pcp_comercial_visao (
  conta_id uuid primary key references public.acesso_conta(id) on delete cascade,
  autorizado_em timestamptz not null default now()
);
alter table public.painel_pcp_comercial_visao enable row level security;
revoke all on public.painel_pcp_comercial_visao from public,anon,authenticated,service_role;
grant select on public.painel_pcp_comercial_visao to service_role;
