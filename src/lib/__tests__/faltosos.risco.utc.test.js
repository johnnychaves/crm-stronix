// O risco de abandono no fuso UTC, o da Vercel. O fuso entra no processo antes
// de importar, como no relatoriosLeads.porDia.utc.test.js.
import { vi, afterAll, it, expect } from 'vitest';

const fusoDaMaquina = vi.hoisted(() => {
  const antes = globalThis.process.env.TZ;
  globalThis.process.env.TZ = 'UTC';
  return antes;
});

import { casosRisco } from './riscoCasos.js';

afterAll(() => {
  if (fusoDaMaquina === undefined) delete globalThis.process.env.TZ;
  else globalThis.process.env.TZ = fusoDaMaquina;
});

it('o fuso do processo é UTC de verdade', () => {
  expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(0);
});

casosRisco('UTC');
