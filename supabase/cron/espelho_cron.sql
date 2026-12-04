-- Agenda da Edge Function `espelho` (cópia completa das 3h e conferência).
-- NÃO está aplicado. Só roda no Supabase com o OK escrito do Johnny,
-- depois de publicar a função e salvar os segredos (ver supabase/functions/espelho/README.md).
--
-- A cada 2 minutos entre 3h e 4h58 de Brasília (6h e 7h58 UTC). Cada chamada
-- anda até 100 s e para; a seguinte continua de onde parou. Depois que a
-- passada da noite fecha, as chamadas seguintes não fazem nada.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- O segredo vai no Vault, nunca no texto do agendamento. O valor é o mesmo do
-- segredo ESPELHO_CRON_SEGREDO da função; troque <SEGREDO> antes de rodar.
-- select vault.create_secret('<SEGREDO>', 'espelho_cron_segredo');

select cron.schedule('espelho-copia-completa', '*/2 6-7 * * *', $$
  select net.http_post(
    url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-espelho-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_cron_segredo')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000)
$$);

-- Para desligar: select cron.unschedule('espelho-copia-completa');
