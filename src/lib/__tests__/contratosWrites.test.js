// src/lib/__tests__/contratosWrites.test.js
// A gravação da tela Contratos, com o Firestore trocado por dublês: o contrato
// novo, a edição, o renomear que leva o nome aos leads, o que não se exclui e
// a lista de freepass.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../firebase.js', () => ({ appId: 'acad', PLANS_PATH: 'planos', LEADS_PATH: 'leads', CONFIG_PATH: 'config', CONFIG_GENERAL_ID: 'general' }));
const fs = vi.hoisted(() => ({ setDoc: vi.fn(async () => {}), addDoc: vi.fn(async () => ({ id: 'novo' })), deleteDoc: vi.fn(async () => {}) }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (col, id) => ({ path: `${col.path}/${id}` }),
  serverTimestamp: () => 'TS',
  setDoc: fs.setDoc, addDoc: fs.addDoc, deleteDoc: fs.deleteDoc,
}));
const leadsWhere = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../settingsLeads.js', () => ({ leadsWhere }));
const commitOpsInChunks = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../funnels.js', () => ({ commitOpsInChunks }));

const { gravarContrato, gravarFreepass, gravarAdicional, motivoParaNaoExcluir, excluirContrato } = await import('../contratosWrites.js');

const payload = { name: 'Start', value: 1308, durationMonths: 12 };
beforeEach(() => { vi.clearAllMocks(); leadsWhere.mockResolvedValue([]); });

describe('gravar contrato', () => {
  it('o novo entra no fim da ordem', async () => {
    const r = await gravarContrato({}, { plano: null, payload, planos: [{ order: 3 }, { order: 7 }] });
    expect(fs.addDoc).toHaveBeenCalledWith({ path: 'artifacts/acad/public/data/planos' }, { ...payload, order: 8, createdAt: 'TS', updatedAt: 'TS' });
    expect(r).toEqual({ leadsMudaram: false });
  });

  it('editar sem trocar o nome só grava o plano', async () => {
    const r = await gravarContrato({}, { plano: { id: 'p1', name: 'Start' }, payload, planos: [] });
    expect(fs.setDoc).toHaveBeenCalledWith({ path: 'artifacts/acad/public/data/planos/p1' }, { ...payload, updatedAt: 'TS' }, { merge: true });
    expect(leadsWhere).not.toHaveBeenCalled();
    expect(r).toEqual({ leadsMudaram: false });
  });

  it('renomear leva o nome novo aos leads', async () => {
    leadsWhere.mockResolvedValue([{ id: 'l1' }, { id: 'l2' }]);
    const r = await gravarContrato({}, { plano: { id: 'p1', name: 'Velho' }, payload, planos: [] });
    expect(leadsWhere).toHaveBeenCalledWith({}, 'currentPlanName', '==', 'Velho');
    expect(commitOpsInChunks).toHaveBeenCalledWith({}, [
      { ref: { path: 'artifacts/acad/public/data/leads/l1' }, data: { currentPlanName: 'Start' } },
      { ref: { path: 'artifacts/acad/public/data/leads/l2' }, data: { currentPlanName: 'Start' } },
    ], 400);
    expect(r).toEqual({ leadsMudaram: true });
  });

  it('renomear sem lead usando não regrava lead', async () => {
    const r = await gravarContrato({}, { plano: { id: 'p1', name: 'Velho' }, payload, planos: [] });
    expect(commitOpsInChunks).not.toHaveBeenCalled();
    expect(r).toEqual({ leadsMudaram: false });
  });
});

describe('excluir contrato', () => {
  it('não exclui o que está em uso ou no histórico', async () => {
    leadsWhere.mockResolvedValue([{ id: 'l1' }]);
    expect(await motivoParaNaoExcluir({}, { id: 'p1', name: 'Start' }, [])).toBe('"Start" está em uso por 1 lead. Tire da venda em vez de excluir.');
    leadsWhere.mockResolvedValue([]);
    expect(await motivoParaNaoExcluir({}, { id: 'p1', name: 'Start' }, [{ planId: 'p1' }, { planId: 'p1' }])).toBe('"Start" tem 2 contratos vendidos. Tire da venda em vez de excluir.');
    expect(await motivoParaNaoExcluir({}, { id: 'p1', name: 'Start' }, [{ planId: 'p2' }])).toBeNull();
  });

  it('exclui o plano', async () => {
    await excluirContrato({}, { id: 'p1' });
    expect(fs.deleteDoc).toHaveBeenCalledWith({ path: 'artifacts/acad/public/data/planos/p1' });
  });
});

describe('gravar freepass', () => {
  it('grava a lista inteira na configuração geral, com o padrão trocado', async () => {
    const tipos = [{ id: 'f1', name: 'A', modalidadeId: 'm1', kind: 'dias', quantity: 7, padrao: true, ativo: true }];
    await gravarFreepass({}, tipos, { id: 'f2', name: 'B', modalidadeId: 'm1', kind: 'aulas', quantity: '2', padrao: true, ativo: true });
    const [ref, dados, opcoes] = fs.setDoc.mock.calls[0];
    expect(ref).toEqual({ path: 'artifacts/acad/public/data/config/general' });
    expect(opcoes).toEqual({ merge: true });
    expect(dados.updatedAt).toBe('TS');
    expect(dados.freepassTypes.map((t) => [t.id, t.padrao, t.quantity])).toEqual([['f1', false, 7], ['f2', true, 2]]);
  });
});

describe('gravar adicional', () => {
  it('grava a lista inteira dos adicionais na configuração geral, com merge', async () => {
    const lista = [{ id: 'a1', name: 'Musculação', modalidadeId: 'm1', valorMensal: 9.9, ativo: true }];
    await gravarAdicional({}, lista, { id: 'a2', name: 'Pilates', modalidadeId: 'm2', valorMensal: 20, ativo: false });
    const [ref, dados, opcoes] = fs.setDoc.mock.calls[0];
    expect(ref).toEqual({ path: 'artifacts/acad/public/data/config/general' });
    expect(opcoes).toEqual({ merge: true });
    expect(dados.updatedAt).toBe('TS');
    expect(dados.adicionais.map((a) => [a.id, a.valorMensal, a.ativo])).toEqual([['a1', 9.9, true], ['a2', 20, false]]);
  });
});
