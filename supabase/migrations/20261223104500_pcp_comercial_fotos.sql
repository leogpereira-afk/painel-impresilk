-- Anexos exclusivos do Comercial. A chave da O.S. é estável mesmo se
-- o número mudar ou for repetido. Nenhuma FK apaga fotos ao sair da fila.
create table public.painel_pcp_comercial_fotos (
  id uuid primary key,
  chave text not null check (chave ~ '^pcp:[a-f0-9]{64}$'),
  usuario text not null,
  autor text not null,
  em timestamptz not null,
  etapa text not null,
  observacao text not null check (char_length(observacao)<=500),
  imagem bytea not null check (octet_length(imagem) between 16 and 750000)
);
create index painel_pcp_comercial_fotos_ordem
  on public.painel_pcp_comercial_fotos (chave,em desc,id);
alter table public.painel_pcp_comercial_fotos enable row level security;
revoke all on table public.painel_pcp_comercial_fotos from public,anon,authenticated,service_role;
grant select,insert on public.painel_pcp_comercial_fotos to service_role;

create function public.painel_pcp_comercial_fotos_contar(p_chaves text[])
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
  select coalesce(jsonb_object_agg(chave,total),'{}'::jsonb)
  from (
    select chave,count(*) total from public.painel_pcp_comercial_fotos
    where chave=any(p_chaves) group by chave
  ) t
$$;
revoke all on function public.painel_pcp_comercial_fotos_contar(text[]) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_fotos_contar(text[]) to service_role;

-- A função do PCP já conferiu a carteira. Revalidar a versão na gravação
-- para evitar salvar evidência em uma O.S. que mudou durante o envio.
create function public.painel_pcp_comercial_fotos_os(p_chave text,p_foto uuid,p_anexo jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  o jsonb;
  dados jsonb;
  bytes bytea;
  prefixo constant text := 'data:image/jpeg;base64,';
begin
  if p_anexo is not null then
    o := public.painel_pcp_comercial_fila(p_chave,null)#>'{ordens,0}';
    if o->>'chave' is distinct from p_chave or o->>'pcpId' is null
       or o->>'abertaMubisys' is distinct from 'true' or o->>'ambigua'='true'
       or (o ? 'origemId' and o->>'origemId' is distinct from o->>'pcpId')
       or (coalesce(o->>'carimbo','')||'|'||coalesce(o->>'rev','0')||'|'||(p_anexo->>'etapa')) is distinct from p_anexo->>'versao'
    then
      raise exception using errcode='40001', message='A O.S. mudou. Atualize a ficha.';
    end if;
    bytes := decode(substr(p_anexo->>'imagem',length(prefixo)+1),'base64');
    insert into public.painel_pcp_comercial_fotos (id,chave,usuario,autor,em,etapa,observacao,imagem)
    values (p_foto,p_chave,p_anexo->>'usuario',p_anexo->>'autor',(p_anexo->>'em')::timestamptz,
            p_anexo->>'etapa',p_anexo->>'observacao',bytes)
    on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.painel_pcp_comercial_fotos f where f.id=p_foto and f.chave=p_chave
        and f.usuario=p_anexo->>'usuario' and f.etapa=p_anexo->>'etapa'
        and f.observacao=p_anexo->>'observacao' and f.imagem=bytes
    ) then
      raise exception using errcode='40001', message='Referência da foto já utilizada.';
    end if;
    return jsonb_build_object('id',p_foto);
  end if;

  if p_foto is not null then
    select jsonb_build_object('id',id,'autor',autor,'em',em,'etapa',etapa,'observacao',observacao,
      'imagem',prefixo||translate(encode(imagem,'base64'),E'\n\r',''))
    into dados from public.painel_pcp_comercial_fotos where chave=p_chave and id=p_foto;
  else
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'autor',autor,'em',em,'etapa',etapa,
      'observacao',observacao) order by em desc,id),'[]'::jsonb)
    into dados from public.painel_pcp_comercial_fotos where chave=p_chave;
  end if;
  return dados;
end
$$;
revoke all on function public.painel_pcp_comercial_fotos_os(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.painel_pcp_comercial_fotos_os(text,uuid,jsonb) to service_role;
