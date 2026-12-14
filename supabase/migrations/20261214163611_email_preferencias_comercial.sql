-- Somente preferências da caixa individual. Os e-mails permanecem no IMAP.
create table if not exists public.painel_email_preferencias (
  usuario text not null,
  vendedor text not null,
  valor jsonb not null check (jsonb_typeof(valor)='object' and octet_length(valor::text) <= 480000),
  versao integer not null default 1 check (versao>0),
  atualizado_em timestamptz not null default now(),
  primary key(usuario,vendedor)
);
alter table public.painel_email_preferencias enable row level security;
-- Remover também permissões automáticas do esquema antes de conceder o necessário.
revoke all on public.painel_email_preferencias from public, anon, authenticated, service_role;
grant select, insert, update on public.painel_email_preferencias to service_role;
