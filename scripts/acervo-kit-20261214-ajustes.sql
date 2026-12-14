-- Ajuste do acervo de Licitações depois da revisão do kit de 14/12/2026.
-- Coleção ativo de painel_registros. Não é migração e não roda sozinho.
-- Aplicar só depois que o Léo aprovar a publicação, no SQL editor do projeto
-- Supabase impresilk (heveemylixartyijxewh). Pode ser executado de novo:
-- os mesmos campos são regravados e o histórico do alvará entra uma única vez.
-- Não mexe na pasta interna nem em dado pessoal de signatário.

begin;

update public.painel_registros
set atualizado_em = timestamptz '2026-12-14T22:10:00.000Z',
    registro = registro || jsonb_build_object(
      'validade', '2027-09-10',
      'observacao', 'Renovado em set/2026.',
      'atualizadoEm', '2026-12-14T22:10:00.000Z',
      'atualizadoPor', 'kit-14-12-2026'
    )
where colecao = 'ativo'
  and id = '6fda00a0-7f81-4e18-a24f-c35a6f7e547c'
  and registro->>'kitItemId' = 'certificado-digital';

update public.painel_registros
set atualizado_em = timestamptz '2026-12-14T22:10:00.000Z',
    registro = registro || jsonb_build_object(
      'observacao', 'Vigente: 11ª alteração, que consolida o contrato, registrada na JUCEMG em 13/04/2018.',
      'atualizadoEm', '2026-12-14T22:10:00.000Z',
      'atualizadoPor', 'kit-14-12-2026'
    )
where colecao = 'ativo'
  and id = 'eb2cfb72-256a-4ea6-8a67-f41c8c8e8ea4'
  and registro->>'kitItemId' = 'contrato-social';

update public.painel_registros
set atualizado_em = timestamptz '2026-12-14T22:10:00.000Z',
    registro = registro || jsonb_build_object(
      'observacao', 'Pendente. Balanço, DRE e ECD 2025, com os índices de liquidez, pedidos à contabilidade Olis.',
      'atualizadoEm', '2026-12-14T22:10:00.000Z',
      'atualizadoPor', 'kit-14-12-2026'
    )
where colecao = 'ativo'
  and id = 'cf569139-00fb-4ab3-b17b-39c308f67027'
  and registro->>'kitItemId' = 'balanco-dre';

update public.painel_registros
set atualizado_em = timestamptz '2026-12-14T22:10:00.000Z',
    registro = registro || jsonb_build_object(
      'nome', 'Recibos SPED/DEFIS/PGDAS',
      'linkOficial', '',
      'validade', '',
      'semVencimento', false,
      'observacao', 'Não arquivado no kit.',
      'atualizadoEm', '2026-12-14T22:10:00.000Z',
      'atualizadoPor', 'kit-14-12-2026'
    )
where colecao = 'ativo'
  and id = '6f3f02db-0308-411c-975b-0871453cf8ff'
  and registro->>'kitItemId' = 'regime-tributario';

update public.painel_registros
set atualizado_em = timestamptz '2026-12-14T22:10:00.000Z',
    registro = jsonb_set(
      registro || jsonb_build_object(
        'observacao', 'Pendente. Falta o alvará 2026. O último localizado é o nº 102662 (IM 856500, definitivo), emitido em 16/04/2025 e vencido em 31/03/2026.',
        'linkOficial', '',
        'validade', '',
        'semVencimento', false,
        'atualizadoEm', '2026-12-14T22:10:00.000Z',
        'atualizadoPor', 'kit-14-12-2026'
      ),
      '{versoes}',
      case
        when exists (
          select 1
          from jsonb_array_elements(coalesce(registro->'versoes', '[]'::jsonb)) as versao
          where versao->>'id' = 'alvara-102662-2025'
        ) then coalesce(registro->'versoes', '[]'::jsonb)
        else coalesce(registro->'versoes', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'id', 'alvara-102662-2025',
          'emissao', '2025-04-16',
          'validade', '2026-03-31',
          'observacao', 'Alvará nº 102662, IM 856500, definitivo. Emitido em 16/04/2025. Vencido em 31/03/2026.',
          'anexos', '[]'::jsonb,
          'criadoEm', '2026-12-14T22:10:00.000Z',
          'criadoPor', 'histórico'
        ))
      end
    )
where colecao = 'ativo'
  and id = '7750e8c1-ae76-4eb5-8114-c44af2f6b997'
  and registro->>'kitItemId' = 'alvara';

commit;
