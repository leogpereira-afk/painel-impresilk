-- Leitura da Direção. Somente o botão "Registrar medição" grava, por dia local.
-- Não guarda conteúdo, caminhos de arquivo, usuários ou erros de provedores.
begin;
create table if not exists public.painel_armazenamento_dias (
  dia date primary key,
  coletado_em timestamptz not null,
  banco_bytes bigint not null check (banco_bytes >= 0),
  arquivos_bytes bigint check (arquivos_bytes >= 0),
  por_sistema jsonb not null
);
alter table public.painel_armazenamento_dias enable row level security;
revoke all on public.painel_armazenamento_dias from public, anon, authenticated, service_role;
grant select, insert on public.painel_armazenamento_dias to service_role;

create or replace function public.painel_armazenamento_ler(p_registrar boolean default false)
returns jsonb language plpgsql security invoker
set search_path = ''
set statement_timeout = '4s'
as $funcao$
declare
  momento timestamptz := statement_timestamp();
  hoje date := (momento at time zone 'America/Sao_Paulo')::date;
  banco bigint := pg_catalog.pg_database_size(current_database());
  arquivos bigint;
  tabelas jsonb;
  objetos jsonb;
  passado jsonb;
  gravacoes jsonb;
  situacao jsonb;
  salvo integer := 0;
begin
  -- O total do banco inclui os índices. A lista é uma composição parcial.
  with inventario as (
    select c.oid,
      case
        when c.relname in ('registros','meta') then 'rh'
        when c.relname ~ '^(painel_|diario_|virada_|gestao_)' then 'painel'
        when c.relname ~ '^(pcp_|dre_|compras_|brief_|vof_|pops_|rh_)' then split_part(c.relname, '_', 1)
        else 'outros' end sistema,
      case when c.relname in ('painel_ordens','painel_registros','diario_material_partes',
          'painel_cache','pcp_registros','registros','pops_registros','brief_registros',
          'vof_registros','dre_registros','compras_registros','pcp_demandas')
        then c.relname end as tabela
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
  ), grupos as (
    select sistema,tabela,count(*) quantidade,sum(pg_catalog.pg_total_relation_size(oid)) bytes,
      sum(pg_catalog.pg_indexes_size(oid)) indices
    from inventario group by sistema,tabela
  )
  select coalesce(jsonb_agg(to_jsonb(g) order by g.bytes desc), '[]'::jsonb) into tabelas from grupos g;

  -- As versões e marcas de exclusão não integram o total dos objetos ativos.
  with itens as (
    select case
        when b.id in ('painel-arquivos','painel-publico','virada-evidencias') then 'painel'
        when b.id='arquivos' then 'rh'
        when b.id in ('pcp-arquivos','pcp-demandas','pops-arquivos','pops-escola-letras','pops-escola-documentos',
          'brief-arquivos','vof-arquivos','compras-arquivos','dre-arquivos') then b.id
        else 'outros' end as chave,
      b.id as origem, o.id,
      o.archived_at is not null anterior,coalesce(o.is_delete_marker,false) excluido,
      case when o.metadata->>'size' ~ '^[0-9]{1,18}$' then (o.metadata->>'size')::bigint end bytes,
      case when o.metadata->>'mimetype' like 'image/%' then 'imagem'
           when o.metadata->>'mimetype' like 'video/%' then 'video'
           when o.metadata->>'mimetype'='application/pdf' then 'pdf' else 'outros' end tipo
    from storage.buckets b left join storage.objects o on o.bucket_id=b.id
  ), agregados as (
    select split_part(chave,'-',1) sistema, case when chave<>'outros' then origem end pasta, tipo,
      count(id) filter(where not anterior and not excluido) quantidade,
      count(id) filter(where not anterior and not excluido and bytes is null) sem_medida,
      coalesce(sum(bytes) filter(where not anterior and not excluido),0) bytes,
      max(bytes) filter(where not anterior and not excluido) maior,
      count(id) filter(where anterior and not excluido) versoes,
      coalesce(sum(bytes) filter(where anterior and not excluido),0) bytes_versoes,
      count(id) filter(where excluido) excluidos
    from itens group by 1,2,3
  )
  select coalesce(jsonb_agg(to_jsonb(g) order by g.bytes desc),'[]'::jsonb),
    case when coalesce(sum(sem_medida),0)=0 then coalesce(sum(bytes),0)::bigint end
    into objetos,arquivos from agregados g;

  -- O carimbo é uma alteração na tabela de registros, não uma prova de sincronização do aparelho.
  with registros(sistema,ultima) as (
    select 'painel', max(atualizado_em) from public.painel_registros union all
    select 'pcp', max(atualizado_em) from public.pcp_registros union all
    select 'rh', max(atualizado_em) from public.registros union all
    select 'dre', max(atualizado_em) from public.dre_registros union all
    select 'brief', max(atualizado_em) from public.brief_registros union all
    select 'compras', max(atualizado_em) from public.compras_registros union all
    select 'pops', max(atualizado_em) from public.pops_registros union all
    select 'vof', max(atualizado_em) from public.vof_registros
  )
  select jsonb_object_agg(sistema,ultima) into gravacoes from registros;

  select jsonb_object_agg(k,jsonb_build_object(
    'ok',v->'ok','em',v->'em','ultimoValido',v->'ultimoValido','emAndamento',v->'emAndamento',
    'registros',v->'registros','arquivos',v->'arquivos','bytes',v->'bytes',
    'fora',case when jsonb_typeof(v->'colecoesForaDoBackup')='array' then jsonb_array_length(v->'colecoesForaDoBackup') end))
    into situacao from public.painel_meta p
    cross join lateral jsonb_each(p.valor::jsonb->'sistemas') j(k,v)
    where p.chave='backup_status' and k in ('rh','pcp','painel','dre','compras','brief','pops','vof');

  if p_registrar then
    insert into public.painel_armazenamento_dias(dia,coletado_em,banco_bytes,arquivos_bytes,por_sistema)
    select hoje,momento,banco,arquivos,coalesce(jsonb_object_agg(sistema,total),'{}'::jsonb)
      from (select x->>'sistema' sistema,
              case when sum((x->>'sem_medida')::int)=0 then sum((x->>'bytes')::numeric) end total
            from jsonb_array_elements(objetos) x group by 1) totais
    on conflict (dia) do nothing;
    get diagnostics salvo=row_count;
  end if;
  select coalesce(jsonb_agg(to_jsonb(h) order by h.dia),'[]'::jsonb) into passado
    from public.painel_armazenamento_dias h where h.dia in (hoje, hoje-7, hoje-30);
  return jsonb_build_object('versao',1,'coletadoEm',momento,'dia',hoje,
    'bancoBytes',banco,'arquivosBytes',arquivos,'tabelas',tabelas,'objetos',objetos,
    'alteracoes',gravacoes,'backups',coalesce(situacao,'{}'::jsonb),
    'historico',passado,'registrou',salvo=1);
end $funcao$;
revoke all on function public.painel_armazenamento_ler(boolean) from public, anon, authenticated;
grant execute on function public.painel_armazenamento_ler(boolean) to service_role;
commit;
