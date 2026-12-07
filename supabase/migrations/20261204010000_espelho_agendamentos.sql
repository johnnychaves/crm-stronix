-- Espelho contínuo: liga os agendamentos da cópia da noite e da conferência.
-- Aplicada no stronix-2-0 em 04/12/2026, com o OK do Johnny (cartão de decisão).
-- O segredo vem do Vault na hora de cada chamada, nunca deste arquivo.

create extension if not exists pg_cron;

-- Cópia da noite: a cada 5 minutos entre 3h00 e 3h55 de Brasília (6h UTC).
-- Cada chamada copia por até 100 s; a seguinte retoma do cursor e, terminada, só responde "feita".
select cron.schedule('espelho-noite', '*/5 6 * * *', $$
  select net.http_post(
    url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho?modo=noite',
    headers := jsonb_build_object('x-espelho-segredo',
      (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo')),
    timeout_milliseconds := 150000);
$$);

-- Conferência: 4h30 de Brasília (7h30 UTC), depois da cópia.
select cron.schedule('espelho-conferir', '30 7 * * *', $$
  select net.http_post(
    url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho?modo=conferir',
    headers := jsonb_build_object('x-espelho-segredo',
      (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo')),
    timeout_milliseconds := 150000);
$$);

-- Para desligar: select cron.unschedule('espelho-noite'); select cron.unschedule('espelho-conferir');
