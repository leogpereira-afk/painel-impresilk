-- Projeção privada para a função do Comercial. Uma única leitura consistente,
-- sem consultar itens, fotos, valores, documentos ou anotações operacionais.
create function public.painel_pcp_comercial_fila(p_id text, p_desde date)
returns jsonb language sql stable security invoker
set search_path = pg_catalog, public
as $$
with origem as materialized (
  select id, btrim(registro->>'numero') numero, registro r, atualizado_em, apagado
  from public.pcp_registros
  where colecao='os' and nullif(btrim(registro->>'numero'),'') is not null
), filhas as (
  select r->>'osOriginal' mae, bool_or(nullif(r->>'finalizadaEm','') is null
    and not coalesce(r->'cancelamento'->>'ativo'='true',false)) pendente
  from origem where not apagado and nullif(r->>'osOriginal','') is not null group by 1
), vigentes as (
  select *, count(*) over(partition by numero) n
  from origem where not apagado and (p_id is null or numero=p_id)
), pcp as materialized (
  select distinct on (numero) id,numero,r,atualizado_em,n
  from vigentes
  where p_desde is null or coalesce(r->>'finalizadaEm','')=''
     or left(r->>'finalizadaEm',10)>=to_char(p_desde,'YYYY-MM-DD')
  order by numero, (coalesce(r->>'finalizadaEm','')='') desc, atualizado_em desc,id
), faltantes as (
  -- Somente uma confirmação explícita de situação aberta cria uma linha
  -- provisória. O desaparecimento da janela comercial não é uma baixa.
  select distinct o.numero
  from public.painel_cache c
  cross join lateral jsonb_each(c.valor->'entregasPorId') d
  join public.painel_ordens o on o.id=d.key and o.numero=d.value->>'numero'
  where c.chave='cobranca' and (p_id is null or o.numero=p_id)
    and d.value->>'statusOS' in ('Ordem de serviço','Em produção','Pausada','Concluída')
    and nullif(d.value->>'entregueEm','') is null
    and nullif(d.value->>'conferidaEm','')::timestamptz >= now()-interval '48 hours'
    and coalesce(o.comercial->>'cancelada','false')<>'true'
    and lower(coalesce(o.comercial->>'tipo','')) <> 'parcial'
    and not exists (select 1 from origem p where p.numero=o.numero)
), numeros as (select numero from pcp union select numero from faltantes),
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
  select n.numero, p.id, p.r, p.atualizado_em, f.pendente,
         coalesce(p.n,1)>1 or coalesce(e.principais>1 or e.vendedores>1 or e.clientes>1,false) ambigua,
         e.cliente_id, e.cliente, e.vendedor, e.retrabalho, e.cancelada
    from numeros n left join pcp p using(numero) left join erp e using(numero)
    left join filhas f on f.mae=n.numero
), contatos as (
  select c.key, c.value->>'telefone' telefone
  from public.painel_cache ca cross join lateral jsonb_each(ca.valor->'clientes') c
  where ca.chave='crm_clientes' and ca.valor->>'completo'='true' and c.key=c.value->>'id'
    and c.key in (select cliente_id from base where not ambigua and nullif(btrim(r->>'whatsapp'),'') is null)
), linhas as (
  select b.numero, jsonb_strip_nulls(jsonb_build_object(
    'numero',b.numero,'pcpId',b.id,'carimbo',b.atualizado_em,'ambigua',b.ambigua,
    'cliente',coalesce(nullif(b.r->>'cliente',''),b.cliente),
    'vendedor',b.r->>'vendedor','vendedorERP',b.vendedor,
    'whatsapp',case when not b.ambigua then coalesce(nullif(btrim(b.r->>'whatsapp'),''),ct.telefone) end,
    'canceladaERP',b.cancelada,'filhaAberta',b.pendente,'retrabalhoERP',b.retrabalho,
    'statusERP',b.r->>'statusERP','tipo',b.r->>'tipo',
    'liberadoPCP',b.r->'liberadoPCP','retrabalho',b.r->'retrabalho',
    'osOriginal',b.r->>'osOriginal','dataResolvido',b.r->>'dataResolvido',
    'paradoClienteEm',b.r->>'paradoClienteEm','avisadoEm',b.r->>'avisadoEm',
    'horaSaida',b.r->>'horaSaida','saidaEm',b.r->>'saidaEm',
    'horaRetorno',b.r->>'horaRetorno','retornoEm',b.r->>'retornoEm',
    'regularizacaoSaida',b.r->'regularizacaoSaida',
    'instalacao',jsonb_build_object('data',b.r->'instalacao'->>'data','duracaoDias',b.r->'instalacao'->'duracaoDias'),
    'erpSaiuDaCarteiraEm',b.r->>'erpSaiuDaCarteiraEm','erpComSaldo',b.r->'erpComSaldo',
    'finalizadaEm',b.r->>'finalizadaEm','finalizadoPor',b.r->>'finalizadoPor',
    'baixaAutoERP',b.r->'baixaAutoERP','cancelamento',b.r->'cancelamento',
    'reabertaEm',b.r->>'reabertaEm','reabertaPor',b.r->>'reabertaPor',
    'erpCarteira',b.r->'erpCarteira',
    'totalObservacoes',coalesce(jsonb_array_length(j.registro->'observacoes'),0),
    'ajuste',j.registro->'ajuste','rev',j.registro->'rev','origemId',j.registro->>'origemId'
  )) || case when p_id is null then '{}'::jsonb else jsonb_build_object('diario',j.registro) end as dados
  from base b left join contatos ct on ct.key=b.cliente_id and not b.ambigua
  left join public.painel_registros j on j.colecao='pcp_comercial' and j.id=b.numero
)
select jsonb_build_object(
 'ordens',coalesce((select jsonb_agg(dados order by numero) from linhas),'[]'::jsonb),
 'sincronizacao',(select jsonb_build_object('ok',valor->'ok','completa',valor->'carteiraCompleta',
   'em',coalesce(valor->>'ultimaCarteiraCompleta',valor->'ultimoSucesso'->>'em'))
   from public.pcp_meta where chave='sync_status'),
 'temBase',exists(select 1 from origem where not apagado)
)
$$;
revoke all on function public.painel_pcp_comercial_fila(text,date) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_fila(text,date) to service_role;

-- A linha do PCP é somente lida. A trava garante que a conferência de origem
-- e o controle de concorrência do diário ocorram na mesma transação.
create function public.painel_pcp_comercial_gravar(
 p_id text, p_pcp_id text, p_carimbo timestamptz, p_registro jsonb, p_anterior jsonb
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  perform 1 from public.pcp_registros
   where colecao='os' and id=p_pcp_id and not apagado and btrim(registro->>'numero')=p_id
     and atualizado_em=p_carimbo for share;
  if not found then
    raise exception using errcode='40001', message='O PCP mudou. Atualize a fila.';
  end if;
  return public.painel_registro_gravar('pcp_comercial',p_id,p_registro,p_anterior);
end
$$;
revoke all on function public.painel_pcp_comercial_gravar(text,text,timestamptz,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_gravar(text,text,timestamptz,jsonb,jsonb) to service_role;
