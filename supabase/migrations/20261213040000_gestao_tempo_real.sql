-- Tempo real da STRONIX Gestão: etapa 4, passo 3, parte 3 do plano da divisão.
--
-- O app (src/data/supabase/) ouve as mudanças de cada tabela do schema gestao
-- pelo Realtime do Supabase e, a cada aviso, lê de novo pelo acoes.ler. O aviso
-- só serve de sinal: o que cada um vê continua com a RLS (o Realtime confere a
-- regra de leitura antes de mandar INSERT e UPDATE; o DELETE leva só a chave).
--
-- Aplicar perto da virada: antes dela o espelho regrava as tabelas de hora em hora
-- e ninguém ouve. No Postgres sem o Realtime (o teste local), a publicação não
-- existe e nada muda.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'gestao' and c.relkind = 'r'
              and not exists (select 1 from pg_publication_tables p
                               where p.pubname = 'supabase_realtime' and p.schemaname = 'gestao' and p.tablename = c.relname)
  loop
    execute format('alter publication supabase_realtime add table gestao.%I', t);
  end loop;
end $$;
