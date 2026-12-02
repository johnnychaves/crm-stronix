// As regras de stronix_catraca_vinculos. O Johnny publica o firestore.rules à
// mão no console, e este teste lê o texto da regra e cobra: só o gestor lê, com
// o módulo ligado e a academia ativa, e o navegador não grava nem apaga. Quem
// grava é a api/ com o Admin SDK.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('regras de stronix_catraca_vinculos', () => {
  const bloco = blocoDe('stronix_catraca_vinculos');

  it('só o gestor lê, com o módulo ligado e a academia ativa', () => {
    const leitura = /allow read:([^;]*);/.exec(bloco)?.[1] ?? '';
    for (const termo of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')", "pode(appId, ['cfg.conexoes'])"]) {
      expect(leitura, termo).toContain(termo);
    }
  });

  it('o navegador não grava nem apaga', () => {
    expect(/allow write:\s*if false;/.test(bloco)).toBe(true);
    expect(/allow (create|update|delete)/.test(bloco)).toBe(false);
  });
});
