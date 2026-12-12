-- Agendamentos das tabelas da Gestão (pg_cron), ligados com o OK do Johnny em
-- 12/12/2026, depois de conferir a primeira carga.
--
-- De hora em hora, aos 40 minutos (a cópia de hora do espelho termina antes):
select cron.schedule('gestao-preencher', '40 * * * *', $$ select espelho.preencher_tabelas(false) $$);

-- Todo dia às 4h05 de Brasília (7h05 UTC), depois da cópia da noite, regravando tudo:
select cron.schedule('gestao-preencher-tudo', '5 7 * * *', $$ select espelho.preencher_tabelas(true) $$);

-- A conferência roda dentro da conferência do espelho (função espelho, ?modo=conferir,
-- 4h30 de Brasília), que manda o aviso por e-mail quando a mesma medida não bate
-- dois dias seguidos.
--
-- Para desligar: select cron.unschedule('gestao-preencher'); select cron.unschedule('gestao-preencher-tudo');
