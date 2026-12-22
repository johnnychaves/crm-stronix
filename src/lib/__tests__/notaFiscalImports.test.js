// A api/ lê src/lib/notaFiscal/ (etapa 2: a emissão roda no servidor), então
// nenhum arquivo da pasta chega a pacote, ao firebase.js ou ao dailyGoal.js.
// config.js e emissor.js não importam nada; notas.js só importa ../guardian.js,
// ../financeiro/recebimento.js e ./config.js. Arquivo novo na pasta entra
// aqui.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PASTA = fileURLToPath(new URL('../notaFiscal/', import.meta.url));
const IMPORT_RE = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;
const stripComments = (text) => text
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/([^:'"`])\/\/.*$/gm, '$1');
const importsDe = (arquivo) => [...stripComments(readFileSync(PASTA + arquivo, 'utf8')).matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2]);

const PERMITIDOS = {
  'config.js': [],
  'emissor.js': [],
  'notas.js': ['../guardian.js', '../financeiro/recebimento.js', './config.js'],
};

describe('src/lib/notaFiscal só importa o que a api/ pode ler', () => {
  it('cada arquivo da pasta está na lista e importa só o permitido', () => {
    const arquivos = readdirSync(PASTA).filter((f) => f.endsWith('.js')).sort();
    expect(arquivos).toEqual(Object.keys(PERMITIDOS).sort());
    for (const f of arquivos) expect(importsDe(f).sort()).toEqual([...PERMITIDOS[f]].sort());
  });
  it('recebimento.js continua sem import', () => {
    const texto = readFileSync(fileURLToPath(new URL('../financeiro/recebimento.js', import.meta.url)), 'utf8');
    expect([...stripComments(texto).matchAll(IMPORT_RE)]).toEqual([]);
  });
});
