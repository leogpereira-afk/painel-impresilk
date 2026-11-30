-- Materiais da reunião. Somente a função autenticada lê as partes.
create table public.diario_materiais (
  codigo text primary key,
  titulo text not null,
  arquivo text not null,
  mime text not null,
  acesso text not null check (acesso in ('equipe', 'direcao')),
  tamanho integer not null check (tamanho between 1 and 41943040),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  partes integer not null check (partes between 1 and 512),
  disponivel boolean not null default false
);
create table public.diario_material_partes (
  codigo text not null references public.diario_materiais(codigo),
  indice integer not null check (indice >= 0),
  dados text not null check (length(dados) between 1 and 524288),
  primary key (codigo, indice)
);
alter table public.diario_materiais enable row level security;
alter table public.diario_material_partes enable row level security;
revoke all on public.diario_materiais, public.diario_material_partes from public, anon, authenticated;
grant select on public.diario_materiais, public.diario_material_partes to service_role;
