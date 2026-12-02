// src/lib/__tests__/financeiroConfigWrites.test.js
// A gravação da configuração do Financeiro: um campo por vez, com merge, na
// regra geral de stronix_config. O que não passa na validação não grava.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ sets: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config', CONFIG_FINANCEIRO_ID: 'financeiro' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  serverTimestamp: () => 'SERVIDOR',
  setDoc: async (ref, data, opts) => { m.sets.push({ path: ref.path, data, opts }); },
}));
const { gravarConfigFinanceiro } = await import('../financeiro/configWrites.js');

beforeEach(() => { m.sets.length = 0; });

describe('gravarConfigFinanceiro', () => {
  it('grava o campo com merge, quem gravou e a hora do servidor', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'multaPercent', valor: 2, appUser: { id: 'g1' } });
    expect(m.sets).toEqual([{
      path: 'artifacts/acad/public/data/stronix_config/financeiro',
      data: { multaPercent: 2, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' },
      opts: { merge: true },
    }]);
  });

  it('o valor vazio grava null (não cobra)', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'jurosMesPercent', valor: null, appUser: { id: 'g1' } });
    expect(m.sets[0].data.jurosMesPercent).toBe(null);
  });

  it('o valor fora da faixa é recusado sem gravar', async () => {
    await expect(gravarConfigFinanceiro({ db: {}, campo: 'multaPercent', valor: 25, appUser: {} })).rejects.toMatchObject({ code: 'invalido', message: 'Use um número de 0 a 20.' });
    expect(m.sets).toHaveLength(0);
  });

  it('a taxa vai aninhada, só a da forma ou a da vez (PR 3)', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'taxas.credito.3', valor: 4.1, appUser: { id: 'g1' } });
    expect(m.sets).toEqual([{
      path: 'artifacts/acad/public/data/stronix_config/financeiro',
      data: { taxas: { credito: { 3: 4.1 } }, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' },
      opts: { merge: true },
    }]);
  });

  it('a taxa acima de 30 é recusada sem gravar', async () => {
    await expect(gravarConfigFinanceiro({ db: {}, campo: 'taxas.Pix', valor: 31, appUser: {} })).rejects.toMatchObject({ code: 'invalido', message: 'Use um número de 0 a 30.' });
    expect(m.sets).toHaveLength(0);
  });
});
