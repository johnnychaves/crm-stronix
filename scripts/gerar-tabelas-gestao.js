// Gera as migrations das tabelas da STRONIX Gestão a partir de supabase/gestao/tabelas.js.
// Uso: node scripts/gerar-tabelas-gestao.js            (grava a migration)
//      node scripts/gerar-tabelas-gestao.js --falhas   (mostra a consulta que mede valores que não converteriam)
// Não fala com banco nenhum: só escreve o arquivo ou imprime a consulta.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TABELAS, TABELAS_NOVAS, TABELAS_SERVIDOR } from '../supabase/gestao/tabelas.js';
import { gerarMigration, gerarMigrationEnsaio, gerarMigrationNovas, gerarMigrationServidor, sqlDasFalhas } from '../supabase/gestao/gerar.js';

export const MIGRATION = 'supabase/migrations/20261212000000_gestao_tabelas.sql';
export const MIGRATION_SERVIDOR = 'supabase/migrations/20261213050000_gestao_tabelas_servidor.sql';
export const MIGRATION_ENSAIO = 'supabase/migrations/20261213080000_gestao_ensaio.sql';
export const MIGRATION_NOVAS = 'supabase/migrations/20270102000000_gestao_tabelas_novas.sql';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv.includes('--falhas')) {
  process.stdout.write(sqlDasFalhas(TABELAS) + '\n');
} else {
  writeFileSync(join(raiz, MIGRATION), gerarMigration(TABELAS));
  writeFileSync(join(raiz, MIGRATION_SERVIDOR), gerarMigrationServidor(TABELAS_SERVIDOR));
  writeFileSync(join(raiz, MIGRATION_ENSAIO), gerarMigrationEnsaio());
  writeFileSync(join(raiz, MIGRATION_NOVAS), gerarMigrationNovas(TABELAS_NOVAS));
  console.log(`Gravado: ${MIGRATION}, ${MIGRATION_SERVIDOR}, ${MIGRATION_ENSAIO} e ${MIGRATION_NOVAS}`);
}
