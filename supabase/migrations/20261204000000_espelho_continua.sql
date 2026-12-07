-- Espelho contínuo, parte 1: a cópia da noite e a conferência.
-- Aplicada no stronix-2-0 em 04/12/2026, com o OK do Johnny. Os agendamentos continuam desligados.

-- Os tipos de cópia novos.
alter table espelho.copias drop constraint if exists copias_tipo_check;
alter table espelho.copias add constraint copias_tipo_check
  check (tipo in ('carga_inicial', 'continua', 'manual', 'noite', 'hora'));

-- No máximo uma cópia aberta de cada tipo. É o que impede duas chamadas
-- da noite de abrirem duas cópias ao mesmo tempo.
create unique index if not exists copias_uma_aberta_por_tipo
  on espelho.copias (tipo) where fim is null;

-- pg_net: a chamada HTTP que a cópia e a conferência usam, à mão ou pelo pg_cron.
create extension if not exists pg_net;

-- Agendamentos (pg_cron + pg_net). Ficam como comentário: só entram com o OK do Johnny.
-- O segredo vai no Vault, nunca neste arquivo.
--
-- Cópia da noite: a cada 5 minutos entre 3h00 e 3h55 de Brasília (6h UTC).
-- Cada chamada copia por até 100 s e para; a seguinte retoma do cursor.
-- select cron.schedule('espelho-noite', '*/5 6 * * *', $$
--   select net.http_post(
--     url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho?modo=noite',
--     headers := jsonb_build_object('x-espelho-segredo',
--       (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo')),
--     timeout_milliseconds := 150000);
-- $$);
--
-- Conferência: 4h30 de Brasília (7h30 UTC), depois da cópia.
-- select cron.schedule('espelho-conferir', '30 7 * * *', $$
--   select net.http_post(
--     url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho?modo=conferir',
--     headers := jsonb_build_object('x-espelho-segredo',
--       (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo')),
--     timeout_milliseconds := 150000);
-- $$);
--
-- Cópia de hora em hora (parte 2, ainda não escrita): '20 * * * *', ?modo=hora.
