// Gera a migration das tabelas da STRONIX Gestão a partir de supabase/gestao/tabelas.js.
// Uso: node scripts/gerar-tabelas-gestao.js            (grava a migration)
//      node scripts/gerar-tabelas-gestao.js --falhas   (mostra a consulta que mede valores que não converteriam)
// Não fala com banco nenhum: só escreve o arquivo ou imprime a consulta.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TABELAS } from '../supabase/gestao/tabelas.js';
import { gerarMigration, sqlDasFalhas } from '../supabase/gestao/gerar.js';

export const MIGRATION = 'supabase/migrations/20261212000000_gestao_tabelas.sql';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.argv.includes('--falhas')) {
  process.stdout.write(sqlDasFalhas(TABELAS) + '\n');
} else {
  writeFileSync(join(raiz, MIGRATION), gerarMigration(TABELAS));
  console.log(`Gravado: ${MIGRATION}`);
}
