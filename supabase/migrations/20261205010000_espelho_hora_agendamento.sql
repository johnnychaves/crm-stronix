-- Espelho contínuo, parte 2: liga a cópia de hora em hora.
-- Só entra com o OK do Johnny. O segredo vem do Vault na hora de cada chamada.
--
-- Aos 20, 25 e 30 minutos de cada hora. A primeira chamada copia (uns 7 mil
-- documentos, menos de 100 s); as outras continuam se ela não terminou, e
-- senão só respondem "feita". Durante a cópia da noite (3h de Brasília) a de
-- hora responde "pulada".

select cron.schedule('espelho-hora', '20,25,30 * * * *', $$
  select net.http_post(
    url := 'https://aymyomyahicgjrdoiioj.supabase.co/functions/v1/espelho?modo=hora',
    headers := jsonb_build_object('x-espelho-segredo',
      (select decrypted_secret from vault.decrypted_secrets where name = 'espelho_segredo')),
    timeout_milliseconds := 150000);
$$);

-- Para desligar: select cron.unschedule('espelho-hora');
