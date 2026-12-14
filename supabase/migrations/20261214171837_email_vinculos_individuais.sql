-- Somente o cadastro de caixas individuais. Não se armazenam senhas aqui.
create table public.painel_email_vinculos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null unique references public.acesso_conta(id) on delete cascade,
  colaborador_id text not null check (btrim(colaborador_id) <> ''),
  usuario text not null unique check (btrim(usuario) <> ''),
  vendedor text not null default '',
  email text not null unique check (email ~ '^[a-z0-9][a-z0-9._+-]*@impresilk[.]com[.]br$' and length(email)<=254),
  origem text not null check (origem in ('cadastro_rh','conta_mail','rh_mail','direcao')),
  habilitado boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.painel_email_vinculos enable row level security;
revoke all on public.painel_email_vinculos from public, anon, authenticated, service_role;
grant select on public.painel_email_vinculos to service_role;

-- O identificador interno, a ficha e o papel precisam continuar correspondendo.
-- Mudança de pessoa ou vendedor e suspensão da conta invalidam o vínculo.
create view public.painel_email_vinculos_ativos with (security_invoker=true) as
select v.id,v.usuario,v.vendedor,v.email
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
