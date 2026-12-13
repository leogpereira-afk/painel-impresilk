-- Aprovação do vínculo com o Google. Aditivo: três colunas nulas.
-- Nada é apagado. Quem já tem google_sub continua com o vínculo;
-- só passa a precisar de aprovação para entrar por ele.
--
-- Pendente = google_sub preenchido e google_aprovado_em nulo.
-- A conta da direção (usuario leonardo) já nasce aprovada. É a mesma
-- conta que o Painel marca como master: PAINEL_AUTH_MASTER_USUARIO,
-- cujo padrão no código é leonardo. Se um dia o ambiente apontar outro
-- nome, o próximo vínculo dessa pessoa se aprova sozinho no servidor;
-- esta migração só conhece o leonardo que a casa usa hoje.

alter table public.acesso_conta
  add column if not exists google_vinculado_em timestamptz,
  add column if not exists google_aprovado_em timestamptz,
  add column if not exists google_aprovado_por text;

update public.acesso_conta
   set google_vinculado_em = coalesce(google_vinculado_em, atualizado_em, now())
 where google_sub is not null
   and google_vinculado_em is null;

update public.acesso_conta
   set google_aprovado_em = coalesce(google_aprovado_em, now()),
       google_aprovado_por = coalesce(nullif(google_aprovado_por, ''), 'leonardo')
 where google_sub is not null
   and usuario = 'leonardo'
   and google_aprovado_em is null;

alter table public.acesso_conta drop constraint if exists acesso_conta_google_aprovacao;
alter table public.acesso_conta add constraint acesso_conta_google_aprovacao
  check (
    (
      google_sub is null
      and google_vinculado_em is null
      and google_aprovado_em is null
      and google_aprovado_por is null
    )
    or (
      google_sub is not null
      and google_vinculado_em is not null
      and (
        (google_aprovado_em is null and google_aprovado_por is null)
        or (google_aprovado_em is not null and google_aprovado_por is not null and google_aprovado_por <> '')
      )
    )
  );

comment on column public.acesso_conta.google_vinculado_em is
  'Quando a pessoa vinculou a conta Google atual. Nulo se nao ha vinculo.';

comment on column public.acesso_conta.google_aprovado_em is
  'Quando a direcao aprovou este vinculo. Nulo com google_sub preenchido = pendente, e o Google nao entra.';

comment on column public.acesso_conta.google_aprovado_por is
  'Usuario da direcao que aprovou. Na conta leonardo, o proprio vinculo ja grava leonardo.';
