-- E-mail do Google na conta que já existe.
--
-- A entrada única passa a aceitar o ID token do Google, mas só para quem já
-- tem conta. Este campo é o vínculo: o e-mail que o Google confirma no token
-- tem de ser exatamente o que está aqui (minúsculo, aparado). Vazio significa
-- que a pessoa continua entrando só com usuário e senha.
--
-- Não cria usuário, não apaga coluna, não reescreve linha. O índice único
-- impede duas contas com o mesmo Gmail — senão um e-mail abriria a conta
-- errada, que é a pior falha possível numa porta.

alter table public.acesso_conta add column if not exists email_google text;

comment on column public.acesso_conta.email_google is
  'E-mail da conta Google que pode entrar no lugar da senha. Opcional e único. Vazio = esta pessoa só entra com usuário e senha. Não há cadastro automático.';

create unique index if not exists acesso_conta_email_google_unico
  on public.acesso_conta (lower(email_google))
  where email_google is not null and btrim(email_google) <> '';

alter table public.acesso_conta drop constraint if exists acesso_conta_email_google_formato;
alter table public.acesso_conta add constraint acesso_conta_email_google_formato
  check (
    email_google is null
    or (
      char_length(email_google) <= 254
      and email_google = lower(btrim(email_google))
      and email_google ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    )
  );
