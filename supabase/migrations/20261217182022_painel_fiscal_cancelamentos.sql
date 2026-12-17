-- Aceitar a última nota cancelada só com acréscimo suficiente na mesma fonte.
create or replace function public.painel_fiscal_preservar_corte() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  fonte text;
  campo text;
begin
  if new.ate < old.ate or new.atualizado_em < old.atualizado_em then
    raise exception 'Carga fiscal regressiva. Histórico preservado.';
  end if;
  foreach fonte in array array['nfe','nfse'] loop
    campo := case when fonte = 'nfe' then 'canceladasNfe' else 'canceladasNfse' end;
    if (old.dados->>fonte)::bigint > 0 and coalesce((new.dados->>fonte)::bigint,0) = 0
      and (old.dados->>campo is null or new.dados->>campo is null or
           (new.dados->>campo)::bigint < (old.dados->>campo)::bigint + (old.dados->>fonte)::bigint) then
      raise exception 'A origem não confirmou todos os cancelamentos.';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.painel_fiscal_preservar_corte() from public, anon, authenticated;
