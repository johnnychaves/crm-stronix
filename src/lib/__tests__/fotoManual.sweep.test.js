import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// A foto do lead só é gravada na ficha (upload e remoção). As duas gravações
// marcam photoSource 'manual', senão o programa da catraca troca a foto que
// alguém escolheu (api/_catracaFoto.js, decidirFoto).
const FICHA = readFileSync(new URL('../../views/LeadProfileView.jsx', import.meta.url), 'utf8');

describe('foto do lead posta à mão', () => {
  it('o upload e a remoção gravam photoSource manual e limpam o endereço da Next Fit', () => {
    const gravacoes = FICHA.match(/\{ photoUrl: [^}]*\}/g) || [];
    expect(gravacoes).toHaveLength(2);
    for (const g of gravacoes) {
      expect(g).toContain("photoSource: 'manual'");
      expect(g).toContain('photoSourceUrl: null');
    }
  });
});
