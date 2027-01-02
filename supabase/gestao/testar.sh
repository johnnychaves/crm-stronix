#!/bin/sh
# Cria um banco local do zero, aplica as migrations do espelho e das tabelas da
# Gestão e roda o teste com dados inventados. Precisa do Postgres local rodando
# (pg_isready) e de um usuário que crie bancos. Uso: sh supabase/gestao/testar.sh
set -eu
cd "$(dirname "$0")/.."
DB=${DB:-gestao_teste}
dropdb --if-exists "$DB"
createdb "$DB"
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
run -c "do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  alter role service_role bypassrls;  -- como no Supabase
end \$\$;"
for f in migrations/*.sql; do
  # pg_net e pg_cron não existem no Postgres local; os agendamentos ficam de fora.
  case "$(basename "$f")" in
    *_espelho_agendamentos.sql|*_espelho_hora_agendamento.sql|*_gestao_agendamentos.sql) continue ;;
  esac
  grep -v '^create extension' "$f" | run -o /dev/null -f -
done
run -o /dev/null -f gestao/teste_tabelas.sql
run -o /dev/null -f gestao/teste_regras.sql
# Antes do teste do lote, que troca a regra de gravação por uma de teste no fim.
run -o /dev/null -f gestao/teste_gravacao.sql
run -o /dev/null -f gestao/teste_novas.sql
run -o /dev/null -f gestao/teste_servidor.sql
run -o /dev/null -f gestao/teste_login.sql
run -o /dev/null -f gestao/teste_lote.sql
run -o /dev/null -f gestao/teste_leitura.sql
run -o /dev/null -f gestao/teste_ensaio.sql
run -o /dev/null -f gestao/teste_so_leitura.sql
echo "Tabelas, regras de leitura e de gravação, gravação em lote, leitura, tabelas do servidor, login, academias de ensaio e trava de leitura até a virada da Gestão: migrations e testes passaram."
