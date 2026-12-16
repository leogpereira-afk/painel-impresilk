-- A carteira é independente do cadastro do RH e do ERP. Cada gravação da
-- função autenticada acrescenta uma versão. A PK rejeita a segunda escrita
-- sobre a mesma revisão, inclusive com duas instâncias simultâneas.
create table public.painel_industrias_versoes (
  versao integer primary key check (versao > 0),
  salvo_em timestamptz not null default now(),
  autor text not null check (length(btrim(autor)) between 1 and 160),
  motivo text not null check (length(btrim(motivo)) between 1 and 240),
  documento jsonb not null check (
    jsonb_typeof(documento) = 'object'
    and documento ?& array['unidades','pessoas','equipamentos','equipes','custos']
    and (documento - array['unidades','pessoas','equipamentos','equipes','custos']) = '{}'::jsonb
    and jsonb_typeof(documento->'unidades') = 'array'
    and jsonb_typeof(documento->'pessoas') = 'array'
    and jsonb_typeof(documento->'equipamentos') = 'array'
    and jsonb_typeof(documento->'equipes') = 'array'
    and jsonb_typeof(documento->'custos') = 'object'
  )
);
alter table public.painel_industrias_versoes enable row level security;
revoke all on public.painel_industrias_versoes from public, anon, authenticated, service_role;
grant select, insert on public.painel_industrias_versoes to service_role;
comment on table public.painel_industrias_versoes is
  'Carteira industrial e referências documentais. Leitura e inclusão via painel-industrias. Sem fichas clínicas, imagens ou cópias do cadastro RH.';
