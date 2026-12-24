// A trava do plano de carreira no cadastro da equipe (spec 2026-11-26,
// "Regras do Firestore"): a própria pessoa não troca trilhaId, nivel nem
// nivelDesde; o gestor troca pelo ramo isAdmin. Como o npsRules.test.js, este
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

describe('regra do plano de carreira em stronix_users', () => {
  it('carreiraKept compara os três campos', () => {
    const inicio = RULES.indexOf('function carreiraKept()');
    expect(inicio).toBeGreaterThan(-1);
    const fn = RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
    ['trilhaId', 'nivel', 'nivelDesde'].forEach((campo) => {
      expect(fn).toContain(`request.resource.data.get('${campo}', null) == resource.data.get('${campo}', null)`);
    });
  });

  it('o ramo da própria pessoa pede a trava; o do gestor não', () => {
    const bloco = blocoDe('stronix_users');
    const corte = bloco.indexOf('|| (request.auth.uid == userId');
    expect(corte).toBeGreaterThan(-1);
    expect(bloco.slice(corte)).toContain('carreiraKept()');
    expect(bloco.slice(bloco.indexOf('isAdmin(appId)'), corte)).not.toContain('carreiraKept()');
  });
});

// Bug de 22/12/2026: a trava existia só em stronix_users. Quem dá aula e tem
// carreira.equipe (ou cfg.equipe) no perfil subia o próprio nível pelo cadastro
// de stronix_professores.
describe('regra do plano de carreira em stronix_professores', () => {
  const bloco = blocoDe('stronix_professores').replace(/^\s*\/\/.*$/gm, '');
  const linhas = bloco.split(/(?=allow )/).slice(1);

  it('o professor de outro é o que não está ligado ao cadastro de quem grava, menos para o gestor', () => {
    const inicio = RULES.indexOf('function professorDeOutro(appId, professorId)');
    expect(inicio).toBeGreaterThan(-1);
    const fn = RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
    expect(fn).toContain('isAdmin(appId)');
    expect(fn).toContain("userDoc(appId).data.get('professorId', null) != professorId");
  });

  it('todo update que alcança a trilha ou o nível pede a trava', () => {
    const updates = linhas.filter((l) => l.startsWith('allow update'));
    expect(updates).toHaveLength(3);
    for (const l of updates) {
      const soOLink = l.includes("hasOnly(['npsCode', 'npsCodeEm'])");
      expect(soOLink || l.includes('(professorDeOutro(appId, id) || carreiraKept())'), l).toBe(true);
    }
  });

  it('nenhum allow write solto, e apagar o próprio cadastro não é atalho', () => {
    expect(bloco).not.toContain('allow write');
    const apagar = linhas.filter((l) => l.startsWith('allow delete'));
    expect(apagar).toHaveLength(1);
    expect(apagar[0]).toContain('&& professorDeOutro(appId, id)');
  });
});
