-- Espelho contínuo, parte 2: os avisos por e-mail.
-- Spec: https://claude.ai/artifact/RQS1f3WzxG2akbRXcFLSEa (seção "Conferência diária", Alerta).
--
-- Uma linha por aviso e dia. É ela que segura um aviso de cada tipo por dia:
-- a cópia de hora em hora roda 24 vezes e não pode mandar 24 e-mails.
-- O aviso que não saiu (erro do Resend) fica sem enviado_em e é tentado de novo.
-- O destinatário não mora aqui: é o segredo ESPELHO_ALERTA_PARA da função.

create table if not exists espelho.alertas (
  id          bigint generated always as identity primary key,
  dia         date not null,                -- dia de Brasília
  chave       text not null,                -- noite, conferencia, hora, conferencia_nao_rodou, <modo>_falhou
  assunto     text not null,
  criado_em   timestamptz not null default now(),
  enviado_em  timestamptz,
  tentativas  integer not null default 1,
  erro        text,
  unique (dia, chave)
);

alter table espelho.alertas enable row level security;
revoke all on espelho.alertas from public, anon, authenticated;
