-- Vínculo opcional com uma conta Google, para o login do Painel.
--
-- Aditivo e vazio: as duas colunas nascem nulas. Ninguém é vinculado sozinho
-- e nenhuma linha existente muda. Quem vincula é a própria pessoa, já entrada
-- com usuário e senha (painel-auth, vincularGoogle). A direção pode apagar o
-- vínculo; não grava o e-mail de outra pessoa por ela.
--
-- google_sub é o identificador estável que o Google manda no ID token (não
-- muda quando o e-mail muda). email_google é o e-mail verificado desse token,
-- em minúsculas. Os dois andam juntos: ou a conta está vinculada, ou não está.
-- Cada um é único: uma conta Google abre uma pessoa só.

alter table public.acesso_conta
  add column if not exists google_sub text,
  add column if not exists email_google text;

alter table public.acesso_conta drop constraint if exists acesso_conta_google_par;
alter table public.acesso_conta add constraint acesso_conta_google_par
  check (
    (google_sub is null and email_google is null)
    or (google_sub is not null and email_google is not null)
  );

alter table public.acesso_conta drop constraint if exists acesso_conta_google_sub_formato;
alter table public.acesso_conta add constraint acesso_conta_google_sub_formato
  check (
    google_sub is null
    or (char_length(google_sub) between 1 and 255 and google_sub !~ '[[:space:]]')
  );

alter table public.acesso_conta drop constraint if exists acesso_conta_email_google_formato;
alter table public.acesso_conta add constraint acesso_conta_email_google_formato
  check (
    email_google is null
    or (
      char_length(email_google) between 3 and 254
      and email_google = lower(email_google)
      and email_google ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    )
  );

create unique index if not exists acesso_conta_google_sub_unico
  on public.acesso_conta (google_sub)
  where google_sub is not null;

create unique index if not exists acesso_conta_email_google_unico
  on public.acesso_conta (lower(email_google))
  where email_google is not null;

comment on column public.acesso_conta.google_sub is
  'sub do ID token do Google, gravado quando a propria pessoa vincula a conta. Nulo = nao vinculada. Unico.';

comment on column public.acesso_conta.email_google is
  'E-mail verificado da conta Google vinculada, em minusculas. Nao recupera senha. Nulo = nao vinculada. Unico.';
