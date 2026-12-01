import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// jsdom não mede largura: confere só as classes que empilham os cartões no celular.
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('cartões do passo Início da gaveta no celular', () => {
  it('empilham em contêiner estreito e abrem em colunas quando cabe', () => {
    const s = src('../../components/lancar/PassoInicio.jsx');
    expect(s).toContain('grid-cols-1');
    expect(s).toContain('@sm:grid-cols-2');
    expect(s).toContain('@lg:grid-cols-3');
    expect(s).not.toMatch(/'grid-cols-[23]'/);
  });
  it('o ContractModal não ganha as classes da gaveta', () => {
    expect(src('../../modals/ContractModal.jsx')).toContain("'grid gap-2.5', startOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'");
  });
});
