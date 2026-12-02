import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// A api/ lê src/lib/perfis.js direto. Um import que chegue a pacote derruba o
// admin-users.js na Vercel, como no rotinasImports.test.js.
describe('perfis.js não importa pacote', () => {
  it('só importa acesso.js', () => {
    const texto = readFileSync(fileURLToPath(new URL('../perfis.js', import.meta.url)), 'utf8');
    const imports = [...texto.matchAll(/^import [\s\S]*? from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./acesso.js']);
  });
});
