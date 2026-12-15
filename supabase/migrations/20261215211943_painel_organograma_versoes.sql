-- Uma estrutura compartilhada pela Direção. Somente a função autenticada
-- pode acrescentar a próxima versão. A chave primária arbitra edições simultâneas.
create table public.painel_organograma_versoes (
  versao integer primary key check (versao > 0),
  salvo_em timestamptz not null default now(),
  autor text not null check (length(btrim(autor)) > 0),
  documento jsonb not null check (
    jsonb_typeof(documento) = 'object'
    and documento ?& array['schema','pessoas','setores','fora','vagas','cobertura','parametros']
    and documento->'schema' = '1'::jsonb
    and jsonb_typeof(documento->'pessoas') = 'array'
    and jsonb_typeof(documento->'setores') = 'array'
    and jsonb_typeof(documento->'fora') = 'array'
    and jsonb_typeof(documento->'vagas') = 'array'
    and jsonb_typeof(documento->'cobertura') = 'array'
    and jsonb_typeof(documento->'parametros') = 'object'
    and jsonb_array_length(documento->'pessoas') > 0
    and jsonb_array_length(documento->'setores') > 0
  )
);
alter table public.painel_organograma_versoes enable row level security;
revoke all on public.painel_organograma_versoes from public, anon, authenticated, service_role;
grant select, insert on public.painel_organograma_versoes to service_role;
comment on table public.painel_organograma_versoes is
  'Organograma Vivo. Versões da estrutura da Direção. As fichas e fotos permanecem no RH.';
