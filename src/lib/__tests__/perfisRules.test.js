// A cópia do perfil (stronix_users.acesso) e os perfis (stronix_perfis) só
// mudam pelo servidor (spec 2026-12-01). Como o carreiraRules.test.js, este
// teste lê o texto da regra, que o Johnny publica à mão no console.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('regras dos perfis de acesso', () => {
  it('acessoKept compara o acesso', () => {
    const inicio = RULES.indexOf('function acessoKept()');
    expect(inicio).toBeGreaterThan(-1);
    expect(RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio)))
      .toContain("request.resource.data.get('acesso', null) == resource.data.get('acesso', null)");
  });

  it('o update de stronix_users pede a trava antes dos ramos do gestor e da pessoa', () => {
    const bloco = blocoDe('stronix_users');
    const update = bloco.slice(bloco.indexOf('allow update'));
    expect(update.indexOf('acessoKept()')).toBeGreaterThan(-1);
    expect(update.indexOf('acessoKept()')).toBeLessThan(update.indexOf('isAdmin(appId)'));
  });

  it('stronix_perfis: lê quem é da academia com o módulo, ninguém grava', () => {
    const bloco = blocoDe('stronix_perfis');
    expect(bloco).toContain("allow read: if inTenant(appId) && hasModule(appId, 'faltosos');");
    expect(bloco).toContain('allow write: if false;');
  });
});
