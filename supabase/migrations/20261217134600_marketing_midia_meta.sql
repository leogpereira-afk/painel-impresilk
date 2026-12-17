-- Mídia identificada na origem. Posts manuais e coletas antigas seguem sem
-- formato presumido. Um ID Graph é texto, inclusive quando só tem dígitos.
alter table public.painel_mkt_publicacoes
  add column if not exists meta_conta_id text,
  add column if not exists meta_midia_id text,
  add column if not exists meta_tipo_midia text,
  add column if not exists meta_produto text;
create unique index if not exists painel_mkt_publicacoes_meta_identidade
  on public.painel_mkt_publicacoes (canal_id, meta_conta_id, meta_midia_id)
  where meta_midia_id is not null;

-- Mantém os critérios de 20261012a para números, retiradas e títulos.
create or replace function public.painel_mkt_api_publicacoes(p_linhas jsonb, p_quem text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; l jsonb; canal uuid; d date; link text; tit text; vals jsonb; k text; t text; ruim text;
        conta text; midia text; tipo text; produto text; por_midia uuid; por_url uuid;
        u public.painel_mkt_publicacoes; veio boolean; vira_api boolean;
        n_alc int; n_imp int; n_eng int; n_cli int; n_lea int; novo_titulo text;
        ins int := 0; atu int := 0; iguais int := 0; ret int := 0; ign jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Linhas inválidas' using errcode = '22023'; end if;
  perform set_config('painel.quem', coalesce(p_quem, ''), true);
  perform set_config('painel.motivo', 'Coleta da API', true);
  perform pg_advisory_xact_lock(hashtextextended('painel:mkt:importar', 0));
  for r in select e.valor, e.posicao - 1 as indice from jsonb_array_elements(p_linhas) with ordinality as e(valor, posicao) loop
    l := r.valor;
    if jsonb_typeof(l) is distinct from 'object' then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', null, 'url', null, 'motivo', 'linha_invalida'));
      continue;
    end if;
    select c.id into canal from public.painel_mkt_canais c where c.codigo = l->>'canal';
    if not found then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', left(l->>'canal', 60), 'url', left(l->>'url', 500), 'motivo', 'canal_inexistente'));
      continue;
    end if;
    conta := l->>'meta_conta_id'; midia := l->>'meta_midia_id';
    tipo := l->>'meta_tipo_midia'; produto := l->>'meta_produto';
    if coalesce(midia, conta, tipo, produto) is not null and (
         l->>'canal' not in ('instagram','facebook')
         or jsonb_typeof(l->'meta_conta_id') is distinct from 'string'
         or jsonb_typeof(l->'meta_midia_id') is distinct from 'string'
         or conta !~ '^[A-Za-z0-9_]{1,80}$' or midia !~ '^[A-Za-z0-9_]{1,80}$'
         or tipo !~ '^[A-Za-z0-9_]{1,80}$' or produto !~ '^[A-Za-z0-9_]{1,80}$') then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', l->>'canal', 'motivo', 'midia_invalida'));
      continue;
    end if;
    link := btrim(l->>'url');
    if (link is null and (midia is null or produto is distinct from 'STORY'))
       or link !~* '^https?://' or length(link) > 500 then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', l->>'canal', 'url', left(link, 500), 'motivo', 'url_invalida'));
      continue;
    end if;
    begin d := (l->>'data')::date; exception when others then d := null; end;
    if d is null then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', l->>'canal', 'url', link, 'motivo', 'data_invalida'));
      continue;
    end if;
    vals := '{}'::jsonb; ruim := null;
    foreach k in array array['alcance', 'impressoes', 'engajamento', 'cliques', 'leads'] loop
      -- A leitura do Story ao longo das 24 horas não é um total consolidado.
      exit when produto = 'STORY';
      t := l->>k;
      continue when t is null;
      if t !~ '^[0-9]{1,10}$' or t::bigint > 1000000000 then ruim := k; exit; end if;
      vals := vals || jsonb_build_object(k, t::int);
    end loop;
    if ruim is not null then
      ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', l->>'canal', 'url', link, 'motivo', 'numero_invalido', 'campo', ruim));
      continue;
    end if;
    -- Título: o da tabela vai até 200 letras; o da API (texto de post do
    -- Facebook, por exemplo) pode ser bem maior e é cortado em vez de recusado.
    tit := left(nullif(btrim(l->>'titulo'), ''), 200);
    veio := vals <> '{}'::jsonb;

    -- Um link corrigido não cria outro registro. Um link já vinculado a
    -- outra mídia ou conta nunca transfere métricas ou vínculos comerciais.
    select id into por_midia from public.painel_mkt_publicacoes
      where canal_id = canal and meta_conta_id = conta and meta_midia_id = midia;
    select id into por_url from public.painel_mkt_publicacoes where canal_id = canal and url = link;
    select * into u from public.painel_mkt_publicacoes where id = coalesce(por_midia, por_url) for update;
    if found then
      if (por_midia is not null and por_url is not null and por_midia <> por_url)
         or (u.meta_midia_id is not null and midia is not null and (u.meta_conta_id,u.meta_midia_id) <> (conta,midia)) then
        ign := ign || jsonb_build_array(jsonb_build_object('indice', r.indice, 'canal', l->>'canal', 'motivo', 'midia_conflitante'));
        continue;
      end if;
      link := coalesce(link,u.url);
      conta := coalesce(conta,u.meta_conta_id); midia := coalesce(midia,u.meta_midia_id);
      tipo := coalesce(tipo,u.meta_tipo_midia); produto := coalesce(produto,u.meta_produto);
      if produto = 'STORY' then vals := '{}'::jsonb; veio := false; end if;
      if u.retirada_em is not null then
        ret := ret + 1;
        continue;
      end if;
      n_alc := coalesce((vals->>'alcance')::int, u.alcance); n_imp := coalesce((vals->>'impressoes')::int, u.impressoes);
      n_eng := coalesce((vals->>'engajamento')::int, u.engajamento); n_cli := coalesce((vals->>'cliques')::int, u.cliques);
      n_lea := coalesce((vals->>'leads')::int, u.leads);
      novo_titulo := coalesce(tit, u.titulo);
      vira_api := veio and ((n_alc, n_imp, n_eng, n_cli, n_lea) is distinct from (u.alcance, u.impressoes, u.engajamento, u.cliques, u.leads)
                            or u.fonte <> 'api');
      if not vira_api and (d, novo_titulo, link, conta, midia, tipo, produto) is not distinct from
        (u.data, u.titulo, u.url, u.meta_conta_id, u.meta_midia_id, u.meta_tipo_midia, u.meta_produto) then
        iguais := iguais + 1;
        continue;
      end if;
      update public.painel_mkt_publicacoes set
        data = d, titulo = novo_titulo, url = link,
        meta_conta_id = conta, meta_midia_id = midia, meta_tipo_midia = tipo, meta_produto = produto,
        alcance = n_alc, impressoes = n_imp, engajamento = n_eng, cliques = n_cli, leads = n_lea,
        fonte = case when vira_api then 'api' else u.fonte end,
        coletado_em = case when vira_api then now() else u.coletado_em end,
        versao = u.versao + 1, atualizado_em = now(), atualizado_por = p_quem
      where id = u.id;
      atu := atu + 1;
      continue;
    end if;
    insert into public.painel_mkt_publicacoes (canal_id, data, titulo, url, alcance, impressoes, engajamento, cliques, leads,
                                              fonte, criado_por, atualizado_por, meta_conta_id, meta_midia_id, meta_tipo_midia, meta_produto)
    values (canal, d, tit, link, (vals->>'alcance')::int, (vals->>'impressoes')::int, (vals->>'engajamento')::int,
            (vals->>'cliques')::int, (vals->>'leads')::int, 'api', p_quem, p_quem, conta, midia, tipo, produto);
    ins := ins + 1;
  end loop;
  return jsonb_build_object('inseridas', ins, 'atualizadas', atu, 'iguais', iguais, 'retiradas', ret, 'ignoradas', ign);
end $$;

revoke all on function public.painel_mkt_api_publicacoes(jsonb,text) from public,anon,authenticated;
grant execute on function public.painel_mkt_api_publicacoes(jsonb,text) to service_role;

-- A exportação já inclui todos os campos da linha via to_jsonb. A restauração
-- original insere todos os campos mas, para IDs existentes, só atualiza os
-- campos conhecidos em 20261011a. Completar o passo interno preservando os
-- wrappers públicos do Estúdio e aceitando cópias anteriores sem esses campos.
do $$ begin
  if to_regprocedure('public.painel_mkt_restaurar_anterior_meta(jsonb)') is null then
    alter function public.painel_mkt_restaurar_anterior_estudio(jsonb) rename to painel_mkt_restaurar_anterior_meta;
  end if;
end $$;
create or replace function public.painel_mkt_restaurar_anterior_estudio(p jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('painel:mkt:importar', 0));
  n := public.painel_mkt_restaurar_anterior_meta(p);
  update public.painel_mkt_publicacoes v
    set meta_conta_id = f.meta_conta_id, meta_midia_id = f.meta_midia_id,
        meta_tipo_midia = f.meta_tipo_midia, meta_produto = f.meta_produto
    from jsonb_populate_recordset(null::public.painel_mkt_publicacoes, coalesce(p->'painel_mkt_publicacoes','[]'::jsonb)) f
    where v.id = f.id and f.meta_midia_id is not null and f.meta_conta_id is not null
      and (v.meta_conta_id,v.meta_midia_id,v.meta_tipo_midia,v.meta_produto) is distinct from
          (f.meta_conta_id,f.meta_midia_id,f.meta_tipo_midia,f.meta_produto);
  return n;
end $$;
revoke all on function public.painel_mkt_restaurar_anterior_meta(jsonb),
  public.painel_mkt_restaurar_anterior_estudio(jsonb) from public, anon, authenticated, service_role;
