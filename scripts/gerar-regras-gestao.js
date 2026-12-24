// Gera a migration das regras de acesso (RLS) da STRONIX Gestão a partir de
// supabase/gestao/regras.js. Uso: node scripts/gerar-regras-gestao.js
// Não fala com banco nenhum: só escreve o arquivo.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarRegras } from '../supabase/gestao/regras.js';

export const MIGRATION = 'supabase/migrations/20261213000000_gestao_regras.sql';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(raiz, MIGRATION), gerarRegras());
console.log(`Gravado: ${MIGRATION}`);
