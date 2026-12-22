-- Todas em aberto acompanha a carteira do Mubisys. Cada número aparece
-- uma vez, inclusive quando há uma baixa local anterior. Somente baixas
-- reais fora dessa carteira podem entrar em Finalizado.
create or replace function public.painel_pcp_comercial_fila(p_id text, p_desde date)
returns jsonb language sql stable security invoker
set search_path = pg_catalog, public
as $$
with carteira as materialized (
  select em,ordens from public.painel_pcp_comercial_carteira where unica
), abertas as materialized (
  select key numero,value situacao from carteira, jsonb_each_text(ordens)
), origem as materialized (
  select id, coalesce(btrim(registro->>'numero'),'') numero, registro r, atualizado_em,
         'pcp:' || encode(sha256(convert_to(id,'UTF8')),'hex') as chave
  from public.pcp_registros
  where colecao='os' and not apagado
), filhas as (
  select btrim(r->>'osOriginal') mae, bool_or(nullif(r->>'finalizadaEm','') is null
    and not (coalesce(r->'cancelamento'->>'ativo'='true',false)
        and coalesce(btrim(r->'cancelamento'->>'motivo'),'')<>'')) pendente
  from origem where nullif(btrim(r->>'osOriginal'),'') is not null group by 1
), vinculos as (
  select *,count(*) over(partition by numero) n,
    count(*) filter(where r->>'origemMubisys'='true') over(partition by numero) importadas
  from origem
), vigentes as (
  -- Se o vínculo não for único, mostrar só a referência do ERP. Nunca
  -- associar o contato ou o diário de um retrabalho a outra ordem.
  select v.id,a.numero,v.r,v.atualizado_em,
    coalesce(v.chave,'mubi:'||a.numero) chave,coalesce(v.n,1) n,a.situacao
  from abertas a left join vinculos v on v.numero=a.numero
    and (v.n=1 or (v.importadas=1 and v.r->>'origemMubisys'='true'))
  union all
  select v.id,v.numero,v.r,v.atualizado_em,v.chave,v.n,null::text
  from vinculos v
  where nullif(v.r->>'finalizadaEm','') is not null
    and (p_desde is null or left(v.r->>'finalizadaEm',10)>=to_char(p_desde,'YYYY-MM-DD'))
    and not exists (select 1 from abertas a where a.numero=v.numero)
), pcp as materialized (
  select * from vigentes where p_id is null or chave=p_id
), numeros as (
  -- Só um vínculo único por número permite completar dados pelo ERP.
  select numero from pcp where numero<>'' and n=1
),
erp as (
  select o.numero, count(*) filter (where lower(coalesce(o.comercial->>'tipo',''))<>'parcial') principais,
         count(distinct lower(btrim(o.vendedor))) vendedores,
         count(distinct nullif(o.comercial->>'clienteId','')) clientes,
         min(nullif(o.comercial->>'clienteId','')) cliente_id,
         min(o.cliente) cliente, min(o.vendedor) vendedor,
         bool_or(o.comercial->>'tipo'='Retrabalho') retrabalho,
         bool_and(coalesce(o.comercial->>'cancelada','false')='true') cancelada
    from public.painel_ordens o join numeros using(numero) group by o.numero
), base as materialized (
  select p.numero, p.id, p.chave, p.situacao, p.numero<>'' and p.n>1 as repetido,
         coalesce(p.r,'{}'::jsonb) as r, p.atualizado_em, f.pendente,
         coalesce(e.principais>1 or e.vendedores>1 or e.clientes>1,false) ambigua,
         e.cliente_id, e.cliente, e.vendedor, e.retrabalho, e.cancelada
    from pcp p left join erp e using(numero)
    left join filhas f on f.mae=p.numero and p.n=1
), sem_telefone as materialized (
  select distinct cliente_id from base
   where not ambigua and cliente_id is not null and nullif(btrim(r->>'whatsapp'),'') is null
), cadastro as materialized (
  -- Expande o documento pesado uma única vez, mesmo para o histórico completo.
  select valor->'clientes' clientes from public.painel_cache
   where chave='crm_clientes' and valor->>'completo'='true' and exists (select 1 from sem_telefone)
), contatos as materialized (
  select s.cliente_id as key, c.clientes->s.cliente_id->>'telefone' telefone
  from sem_telefone s cross join cadastro c
  where c.clientes->s.cliente_id->>'id'=s.cliente_id
), linhas as (
  select b.numero, jsonb_strip_nulls(jsonb_build_object(
    'chave',b.chave,'numero',b.numero,'numeroRepetido',b.repetido,'pcpId',b.id,'carimbo',b.atualizado_em,'ambigua',b.ambigua,
    'cliente',coalesce(nullif(b.r->>'cliente',''),b.cliente),
    'vendedor',b.r->>'vendedor','vendedorERP',b.vendedor,
    'whatsapp',case when not b.ambigua then coalesce(nullif(btrim(b.r->>'whatsapp'),''),ct.telefone) end,
    'canceladaERP',b.cancelada,'filhaAberta',b.pendente,'retrabalhoERP',b.retrabalho,
    'abertaMubisys',b.situacao is not null,'statusERP',coalesce(b.situacao,b.r->>'statusERP'),'tipo',b.r->>'tipo',
    'liberadoPCP',b.r->'liberadoPCP','retrabalho',b.r->'retrabalho',
    'osOriginal',b.r->>'osOriginal','dataResolvido',b.r->>'dataResolvido',
    'paradoClienteEm',b.r->>'paradoClienteEm','avisadoEm',b.r->>'avisadoEm',
    'horaSaida',b.r->>'horaSaida','saidaEm',b.r->>'saidaEm',
    'horaRetorno',b.r->>'horaRetorno','retornoEm',b.r->>'retornoEm',
    'regularizacaoSaida',b.r->'regularizacaoSaida',
    'instalacao',jsonb_build_object('data',b.r->'instalacao'->>'data','duracaoDias',b.r->'instalacao'->'duracaoDias'),
    'erpSaiuDaCarteiraEm',b.r->>'erpSaiuDaCarteiraEm','erpComSaldo',b.r->'erpComSaldo',
    'finalizadaEm',case when b.situacao is null then b.r->>'finalizadaEm' end,
    'baixaLocalEm',case when b.situacao is not null then nullif(b.r->>'finalizadaEm','') end,
    'finalizadoPor',b.r->>'finalizadoPor',
    'baixaAutoERP',b.r->'baixaAutoERP','cancelamento',b.r->'cancelamento',
    'reabertaEm',b.r->>'reabertaEm','reabertaPor',b.r->>'reabertaPor',
    'erpCarteira',b.r->'erpCarteira',
    'totalObservacoes',coalesce(jsonb_array_length(j.registro->'observacoes'),0),
    'ajuste',j.registro->'ajuste','rev',j.registro->'rev','origemId',j.registro->>'origemId'
  )) || case when p_id is null then '{}'::jsonb else jsonb_build_object('diario',j.registro) end as dados
  from base b left join contatos ct on ct.key=b.cliente_id and not b.ambigua
  left join lateral (
    select h.registro from public.painel_registros h
    where h.colecao='pcp_comercial' and (h.id=b.chave
       or (h.id=b.numero and h.registro->>'origemId'=b.id))
    order by (h.id=b.chave) desc limit 1
  ) j on b.id is not null
)
select jsonb_build_object(
 'ordens',coalesce((select jsonb_agg(dados order by numero,dados->>'chave') from linhas),'[]'::jsonb),
 'sincronizacao',(select jsonb_build_object('ok',true,'completa',true,'em',em) from carteira),
 'temBase',exists(select 1 from carteira)
)
$$;
revoke all on function public.painel_pcp_comercial_fila(text,date) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_fila(text,date) to service_role;
