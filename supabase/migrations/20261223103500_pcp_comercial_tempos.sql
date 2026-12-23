-- A carteira é substituída por inteiro a cada carga aceita. Guardamos apenas
-- os marcos observados, por chave estável, sem escrever no PCP de instalação.
create table public.painel_pcp_comercial_amostras (
  id bigint generated always as identity primary key,
  chave text not null,
  em timestamptz not null,
  estado jsonb check (jsonb_typeof(estado) = 'object')
);
create index painel_pcp_comercial_ultima_amostra
  on public.painel_pcp_comercial_amostras (chave, id desc);
alter table public.painel_pcp_comercial_amostras enable row level security;
revoke all on public.painel_pcp_comercial_amostras from public, anon, authenticated, service_role;
grant select, insert on public.painel_pcp_comercial_amostras to service_role;

-- A mesma precedência de chave e vínculo usada em painel_pcp_comercial_fila.
-- A consulta é feita junto com a leitura da fila, no mesmo snapshot.
create function public.painel_pcp_comercial_movimentos(p_ordem jsonb, p_ultimo boolean)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
  with diario as (
    select h.registro
    from public.painel_registros h
    where h.colecao='pcp_comercial'
      and (h.id=p_ordem->>'chave' or
        (h.id=p_ordem->>'numero' and h.registro->>'origemId'=p_ordem->>'pcpId'))
    order by (h.id=p_ordem->>'chave') desc limit 1
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'em',m->>'em','de',m->>'de','para',m->>'para','chave',m->>'chave',
    'desfazerDe',m->>'desfazerDe')) order by pos),'[]'::jsonb)
  from diario d
  cross join lateral jsonb_array_elements(case
    when jsonb_typeof(d.registro->'movimentacoes') is distinct from 'array' then '[]'::jsonb
    when p_ultimo then jsonb_build_array(d.registro#>'{movimentacoes,0}')
    else d.registro->'movimentacoes' end) with ordinality as eventos(m,pos)
  where jsonb_typeof(m)='object' and p_ordem->>'ambigua' is distinct from 'true'
    and d.registro->>'origemId'=p_ordem->>'pcpId'
    and d.registro->>'origemId'=p_ordem->>'origemId'
    and d.registro->'rev'=p_ordem->'rev'
$$;
revoke all on function public.painel_pcp_comercial_movimentos(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_movimentos(jsonb,boolean) to service_role;

-- As duas propriedades aninhadas da fila contêm também quem regularizou
-- a saída e a justificativa do retrabalho. Só precisamos dos marcos.
create function public.painel_pcp_comercial_referencias(o jsonb)
returns jsonb language sql immutable security invoker set search_path=pg_catalog,public as $$
  select jsonb_strip_nulls(jsonb_build_object(
      'regularizacaoSaida',case when o ? 'regularizacaoSaida' then jsonb_build_object(
        'situacao',o#>>'{regularizacaoSaida,situacao}',
        'saidaReferencia',case when o#>'{regularizacaoSaida,saidaReferencia}' is not null then jsonb_build_object(
          'em',o#>>'{regularizacaoSaida,saidaReferencia,em}',
          'dia',o#>>'{regularizacaoSaida,saidaReferencia,dia}',
          'hora',o#>>'{regularizacaoSaida,saidaReferencia,hora}') end,
        'saidaOriginal',o#>>'{regularizacaoSaida,saidaOriginal}') end,
      'ajuste',case when o->>'origemId'=o->>'pcpId' and o->>'ambigua' is distinct from 'true' and o ? 'ajuste' then jsonb_build_object(
        'etapa',o#>>'{ajuste,etapa}','marco',o#>>'{ajuste,marco}',
        'aguardaAprovacao',o#>'{ajuste,aguardaAprovacao}') end
  ))
$$;
revoke all on function public.painel_pcp_comercial_referencias(jsonb) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_referencias(jsonb) to service_role;

-- Projeção explícita dos campos usados por origem, emVisita e marco.
-- Avisos, alterações de telefone ou anotações não reiniciam a medição.
create function public.painel_pcp_comercial_amostrar()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  instante timestamptz := clock_timestamp();
begin
  with abertas as materialized (
    select o, (o->>'pcpId'=o->>'origemId' and o->>'ambigua' is distinct from 'true') vinculo
    from jsonb_array_elements(public.painel_pcp_comercial_fila(null,current_date+1)->'ordens') as f(o)
    where o->>'abertaMubisys'='true'
  ), atuais as materialized (
    select o->>'chave' chave, jsonb_strip_nulls(jsonb_build_object(
      'statusERP',o->>'statusERP','tipo',o->>'tipo','liberadoPCP',o->'liberadoPCP',
      'retrabalho',o->'retrabalho','filhaAberta',o->'filhaAberta','retrabalhoERP',o->'retrabalhoERP',
      'osOriginal',case when nullif(o->>'osOriginal','') is not null then true end,
      'dataResolvido',o->>'dataResolvido','horaRetorno',o->>'horaRetorno','retornoEm',o->>'retornoEm',
      'horaSaida',o->>'horaSaida','saidaEm',o->>'saidaEm',
      'instalacao',jsonb_build_object('data',o#>>'{instalacao,data}','duracaoDias',o#>'{instalacao,duracaoDias}'),
      'paradoClienteEm',o->>'paradoClienteEm','avisadoEm',o->>'avisadoEm',
      'reabertaEm',o->>'reabertaEm','ambigua',o->'ambigua',
      'movimentoId',case when vinculo then public.painel_pcp_comercial_movimentos(o,true)#>>'{0,chave}' end
    )) || public.painel_pcp_comercial_referencias(o) estado from abertas
  ), anteriores as (
    select distinct on (chave) chave,em,estado
      from public.painel_pcp_comercial_amostras order by chave,id desc
  )
  insert into public.painel_pcp_comercial_amostras(chave,em,estado)
  select coalesce(a.chave,b.chave),instante,a.estado
  from atuais a full join anteriores b using(chave)
  where a.estado is distinct from b.estado or (
    -- Uma saída em curso pode mudar de etapa à meia-noite local sem nova edição.
    coalesce(nullif(a.estado->>'saidaEm',''),nullif(a.estado->>'horaSaida','')) is not null
    and coalesce(nullif(a.estado->>'retornoEm',''),nullif(a.estado->>'horaRetorno','')) is null
    and (b.em at time zone 'America/Sao_Paulo')::date < (instante at time zone 'America/Sao_Paulo')::date
  );
  return new;
exception when others then
  -- Uma indisponibilidade do histórico não pode desfazer uma carga válida.
  raise warning 'Falha ao registrar tempos do PCP (%)', sqlstate;
  return new;
end
$$;
revoke all on function public.painel_pcp_comercial_amostrar() from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_amostrar() to service_role;
create trigger painel_pcp_comercial_amostrar
  after insert or update on public.painel_pcp_comercial_carteira
  for each row execute function public.painel_pcp_comercial_amostrar();

-- O corte de data seleciona O.S. encerradas. Conservar os marcos anteriores
-- de cada O.S. selecionada para medir passagens que atravessaram o período.
create function public.painel_pcp_comercial_metricas(p_id text, p_desde date)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
  with fila as materialized (
    select public.painel_pcp_comercial_fila(p_id,p_desde) dados
  ), linhas as (
    select pos, (o-'diario'-'ajuste'-'regularizacaoSaida'-'cancelamento'-'baixaAutoERP'-'erpCarteira') ||
      public.painel_pcp_comercial_referencias(o) ||
      jsonb_strip_nulls(jsonb_build_object(
        'cancelamento',case when o ? 'cancelamento' then jsonb_build_object(
          'ativo',o#>'{cancelamento,ativo}','cancelar',o#>'{cancelamento,cancelar}',
          'motivo',case when nullif(btrim(o#>>'{cancelamento,motivo}'),'') is not null then '1' end) end,
        'baixaAutoERP',case when o ? 'baixaAutoERP' then jsonb_build_object(
          'em',o#>>'{baixaAutoERP,em}','status',o#>>'{baixaAutoERP,status}') end,
        'erpCarteira',case when o ? 'erpCarteira' then jsonb_build_object(
          'em',o#>>'{erpCarteira,em}','aberta',o#>'{erpCarteira,aberta}') end
      )) ||
      jsonb_build_object(
        'abertaEm',(select r.registro->>'criadoEm' from public.pcp_registros r
          where r.colecao='os' and r.id=o->>'pcpId' and not r.apagado),
        'amostras',coalesce((select jsonb_agg(jsonb_build_object('em',a.em,'estado',a.estado) order by a.em,a.id)
          from public.painel_pcp_comercial_amostras a where a.chave=o->>'chave'),'[]'::jsonb),
        'movimentos',public.painel_pcp_comercial_movimentos(o,false)
      ) linha
    from fila, jsonb_array_elements(dados->'ordens') with ordinality as f(o,pos)
  )
  select jsonb_set(dados,'{ordens}',coalesce((select jsonb_agg(linha order by pos) from linhas),'[]'::jsonb))
  from fila
$$;
revoke all on function public.painel_pcp_comercial_metricas(text,date) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_metricas(text,date) to service_role;
