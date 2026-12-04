#!/bin/sh
# Confere o SQL da Edge Function `espelho` num Postgres local, do zero:
# cria o banco, aplica a migration do espelho e roda a cópia contra o
# Firestore falso dos testes, com o banco.js de verdade.
# Uso (da raiz do crm-stronix, com um Postgres local respondendo ao psql):
#   PG_DIR=<pasta com node_modules/pg> sh supabase/tests/espelho.sh
# PG_DIR existe porque o `pg` não é dependência do app.
set -eu
cd "$(dirname "$0")/../.."
DB=espelho_test
dropdb --if-exists "$DB"
createdb "$DB"
psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -d "$DB" <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
SQL
psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/20261203000000_espelho_base.sql
ESPELHO_TEST_DB="$DB" node supabase/tests/espelho_pg.mjs
