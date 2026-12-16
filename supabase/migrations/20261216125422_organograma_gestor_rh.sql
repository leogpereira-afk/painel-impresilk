-- A função do Painel confere a sessão da Direção e resolve p_autor pela conta.
-- A chefia pertence ao RH. O mapa só informa a versão e quem está inativo.
create or replace function public.painel_organograma_gestor(
  p_pessoa text, p_gestor text, p_anterior text, p_versao integer, p_versao_rh bigint, p_autor text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, pg_temp
as $$
declare
  ficha jsonb;
  revisao bigint;
  versao_mapa integer;
  fora jsonb;
  autor_nome text;
  anterior text;
  proximo text := p_gestor;
  visitados text[] := array[p_pessoa];
  instante text;
  evento text;
  alteracao jsonb;
  resultado jsonb;
  auditoria jsonb;
begin
  if p_pessoa is null or p_autor is null or p_versao is null or p_versao < 0
     or p_versao_rh is null or p_versao_rh < 0 or p_pessoa = p_gestor
     or p_pessoa !~ '^[a-zA-Z0-9_.:-]{1,100}$' or p_gestor !~ '^[a-zA-Z0-9_.:-]{1,100}$' then
    return '{"status":422}';
  end if;

  -- A mesma ordem de travas de rh_gravar_seguro. Serializar as trocas impede
  -- que duas propostas simultâneas criem um ciclo entre chefias diferentes.
  perform pg_advisory_xact_lock(hashtextextended('painel:organograma:gestor', 0));
  lock table public.registros in row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('rh:registro:colaboradores::' || p_pessoa, 0));

  select r.registro, r.rh_versao into ficha, revisao
  from public.registros r
  where r.colecao = 'colaboradores' and r.id = p_pessoa and not r.apagado
  for update;
  if not found or ficha->>'id' is distinct from p_pessoa then
    return '{"status":422}';
  end if;
  if revisao is distinct from p_versao_rh then return '{"status":409}'; end if;

  -- Mesmo recorte de equipe.mjs. A ficha pode apontar para um gestor antigo
  -- que já saiu do quadro e por isso aparece como ausente na consulta.
  anterior := nullif(btrim(ficha->>'gestorId'), '');
  with ativos as (
    select r.id, r.registro->>'nome' as nome
    from public.registros r
    where r.colecao = 'colaboradores' and not r.apagado
      and r.id in (p_pessoa, p_gestor, p_autor, anterior)
      and coalesce(r.registro->>'empresa','') in ('Impresilk','')
      and coalesce(btrim(r.registro->>'statusId'),'') <> 'inativo'
      and coalesce(r.registro->>'dataDesligamento','') = ''
    for share
  )
  select a.nome, g.id into autor_nome, anterior
  from ativos a
  join public.perfis p on p.colaborador_id = a.id and p.perfil = 'ADMIN_RH' and p.ativo
  left join ativos g on g.id = anterior and g.id <> p_pessoa
  where a.id = p_autor and exists (select from ativos where id = p_pessoa)
    and (p_gestor is null or exists (select from ativos where id = p_gestor))
  for share of p;
  if not found then return '{"status":422}'; end if;
  if anterior is distinct from p_anterior then return '{"status":409}'; end if;

  -- Verificar a cadeia inteira, inclusive elos fora do recorte da tela.
  while proximo is not null loop
    if proximo = any(visitados) then return '{"status":422}'; end if;
    visitados := array_append(visitados, proximo);
    select nullif(btrim(r.registro->>'gestorId'), '') into proximo
    from public.registros r
    where r.colecao = 'colaboradores' and r.id = proximo and not r.apagado
    for share;
  end loop;

  select versao, documento->'fora' into versao_mapa, fora
  from public.painel_organograma_versoes order by versao desc limit 1;
  if coalesce(versao_mapa, 0) <> p_versao then return '{"status":409}'; end if;
  if fora ? p_pessoa or fora ? p_gestor or anterior is not distinct from p_gestor then
    return '{"status":422}';
  end if;

  -- Nunca devolver a ficha presente em uma resposta de conflito do sync.
  instante := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  resultado := public.rh_gravar_seguro('colaboradores', p_pessoa,
    ficha || jsonb_build_object('gestorId', p_gestor, 'atualizadoEm', instante),
    revisao, null, false);
  if resultado->>'conflito' = 'true' then return '{"status":409}'; end if;
  if resultado->>'ok' is distinct from 'true' or (resultado->>'versao')::bigint is distinct from revisao + 1 then
    raise exception 'O RH não confirmou a edição do gestor.';
  end if;

  -- A gravação só se completa com a entrada no histórico do RH.
  evento := gen_random_uuid()::text;
  alteracao := jsonb_build_object(
    'id', evento, 'criadoEm', instante, 'atualizadoEm', instante,
    'usuarioColaboradorId', p_autor, 'usuarioNome', coalesce(autor_nome, p_autor),
    'perfil', 'ADMIN_RH', 'acao', 'ALTEROU', 'colecao', 'colaboradores',
    'recurso', 'Colaborador: ' || coalesce(ficha->>'nome', p_pessoa),
    'registroId', p_pessoa, 'colaboradorId', p_pessoa,
    'detalhe', 'Gestor direto alterado pelo Organograma Vivo.', 'totalCampos', 1,
    'mudancas', jsonb_build_array(jsonb_build_object(
      'campo', 'Gestor', 'de', coalesce(nullif(ficha->>'gestorId',''),'—'), 'para', coalesce(p_gestor,'—')
    ))
  );
  auditoria := public.rh_gravar_seguro('alteracoes', evento, alteracao, 0, null, false);
  if auditoria->>'ok' is distinct from 'true' then
    raise exception 'O RH não confirmou o histórico do gestor.';
  end if;
  return jsonb_build_object('status', 200, 'pessoaId', p_pessoa, 'gestorId', p_gestor,
    'versaoRH', (resultado->>'versao')::bigint);
end;
$$;

revoke all on function public.painel_organograma_gestor(text,text,text,integer,bigint,text)
  from public, anon, authenticated;
grant execute on function public.painel_organograma_gestor(text,text,text,integer,bigint,text)
  to service_role;
