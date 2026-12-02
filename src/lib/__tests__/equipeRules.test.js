// src/lib/__tests__/equipeRules.test.js
// A ficha da equipe guarda CPF, endereço e o motivo do desligamento: só o
// gestor da academia lê e grava (spec 2026-11-26-cadastro-da-equipe). A regra
// é publicada à mão no console; este teste cobra o texto do firestore.rules.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EQUIPE_PATH } from '../firebase.js';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function bloco() {
  const inicio = RULES.search(/match \/artifacts\/\{appId\}\/public\/data\/stronix_equipe\/\{\w+\} \{/);
  expect(inicio, 'bloco de stronix_equipe').toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('regra de stronix_equipe', () => {
  it('o caminho do app é o mesmo da regra', () => {
    expect(EQUIPE_PATH).toBe('stronix_equipe');
  });

  it('lê e grava quem tem cfg.equipe, na academia ativa; a ficha do gestor só o gestor grava (PR 4c)', () => {
    const b = bloco();
    expect(b).toMatch(/allow read: if pode\(appId, \['cfg\.equipe'\]\) && inTenant\(appId\) && tenantActive\(appId\);/);
    expect(b).toContain("allow write: if inTenant(appId) && tenantActive(appId)");
    expect(b).toContain("pode(appId, ['cfg.equipe'])");
    expect(b).toContain("request.resource.data.get('funcao', '') != 'gestor'");
    expect(b).toContain("resource.data.get('funcao', '') != 'gestor'");
  });
});
