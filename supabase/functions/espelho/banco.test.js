import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// O postgres.js vê o parâmetro do tipo jsonb e passa o valor de novo pelo JSON.stringify.
// Como o banco.js já manda o texto pronto, o jsonb gravava uma string ("cannot set path in scalar").
// Todo parâmetro jsonb entra como texto e vira jsonb no banco.
describe('banco.js', () => {
  it('não passa parâmetro direto como jsonb', () => {
    const fonte = readFileSync(new URL('./banco.js', import.meta.url), 'utf8');
    expect(fonte).not.toMatch(/\$\d+::jsonb/);
    expect(fonte).toMatch(/\$\d+::text::jsonb/);
  });
});
