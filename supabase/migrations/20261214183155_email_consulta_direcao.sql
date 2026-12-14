-- A autorização é individual e começa vazia. Não basta ter acesso ao Comercial.
-- Apenas a administração do banco pode conceder ou revogar o vínculo autorizado.
create table public.painel_email_direcao (
  vinculo_id uuid primary key references public.painel_email_vinculos(id) on delete cascade,
  exclusivo boolean not null default true unique check (exclusivo),
  concedido_em timestamptz not null default now()
);
alter table public.painel_email_direcao enable row level security;
revoke all on public.painel_email_direcao from public, anon, authenticated, service_role;
grant select on public.painel_email_direcao to service_role;

-- Revalidar tanto o leitor quanto a caixa solicitada em cada operação.
create view public.painel_email_caixas_direcao with (security_invoker=true) as
select leitor.usuario as diretor, leitor.vendedor as vendedor_diretor,
       leitor.id as leitor_id, alvo.id, alvo.email, alvo.credencial_id,
       coalesce(nullif(btrim(c.nome),''), alvo.usuario) as nome
from public.painel_email_direcao d
join public.painel_email_vinculos_ativos leitor on leitor.id=d.vinculo_id
cross join public.painel_email_vinculos_ativos alvo
join public.painel_email_vinculos v on v.id=alvo.id
join public.acesso_conta c on c.id=v.conta_id;

revoke all on public.painel_email_caixas_direcao from public, anon, authenticated, service_role;
grant select on public.painel_email_caixas_direcao to service_role;

-- Registro mínimo de abertura da caixa e de mensagens, sem assunto nem conteúdo.
create table public.painel_email_consultas (
  id uuid primary key default gen_random_uuid(),
  leitor_id uuid not null,
  caixa_id uuid not null check (caixa_id<>leitor_id),
  acao text not null check (acao in ('pastas','ler','buscar','listar')),
  consultado_em timestamptz not null default now()
);
alter table public.painel_email_consultas enable row level security;
revoke all on public.painel_email_consultas from public, anon, authenticated, service_role;
grant insert (leitor_id,caixa_id,acao) on public.painel_email_consultas to service_role;
