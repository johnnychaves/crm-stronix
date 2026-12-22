// @vitest-environment jsdom
// As leituras da Carreira (code review de 22/12/2026): falta de leitura nunca
// vira número, e a aula do cliente de teste não conta na conversão.
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const s = vi.hoisted(() => ({ contratos: [], clientes: [], aulas: [], failedKeys: [], falha: null }));
vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, LEADS_PATH: 'leads', PRESENCAS_PATH: 'presencas', DAILY_GOAL_HISTORY_PATH: 'historico' }));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal()),
  collection: (...partes) => ({ path: partes.slice(1).join('/') }),
  query: (col) => col,
  where: () => null,
  getDocs: async () => { if (s.falha) throw s.falha; return { docs: [] }; },
}));
vi.mock('../../contexts/GeneralConfigContext.jsx', () => ({
  useGeneralConfig: () => ({ professores: [], planos: [], contratos: s.contratos, modalities: [], metaWeekdays: [1, 2, 3, 4, 5], renewalGraceDays: 15 }),
}));
vi.mock('../../hooks/usePagedLeads.js', () => ({ usePagedLeads: () => ({ items: s.clientes, ready: true, error: null }) }));
vi.mock('../../hooks/useAulasInWindow.js', () => ({ useAulasInWindow: () => ({ aulas: s.aulas, loading: false, error: null }) }));
vi.mock('../../hooks/useCrmSources.js', () => ({ useCrmSources: () => ({ months: {}, leadsById: new Map(), loading: false, failedKeys: s.failedKeys }) }));

const { useProfessoresDados } = await import('../../hooks/useProfessoresDados.js');
const { useConsultoresDados } = await import('../../hooks/useConsultoresDados.js');
const { metaDiariaDoConsultor } = await import('../carreiraConsultor.js');

const DB = {};
const AGORA = new Date(2026, 10, 20, 12);
const JANELA = { inicioMs: new Date(2026, 9, 1).getTime(), fimMs: new Date(2026, 11, 1).getTime() };
let root;
let ultimo;
beforeEach(() => {
  Object.assign(s, { contratos: [], clientes: [], aulas: [], failedKeys: [], falha: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  root = createRoot(document.createElement('div'));
});
afterEach(() => { act(() => root.unmount()); vi.restoreAllMocks(); });
const ler = async (hook, extra = {}) => {
  const Tela = (props) => { ultimo = hook(props); return null; };
  await act(async () => { root.render(h(Tela, { db: DB, listenersActive: true, agora: AGORA, ...JANELA, ...extra })); });
  return ultimo;
};

describe('useProfessoresDados', () => {
  it('a aula do cliente de teste sai, pela marca do lead ou do contrato', async () => {
    s.contratos = [{ id: 'c1', leadId: 'teste-1', teste: true }];
    s.clientes = [{ id: 'teste-2', teste: true }, { id: 'ana' }];
    s.aulas = ['teste-1', 'teste-2', 'ana'].map((leadId) => ({ id: `a-${leadId}`, leadId }));
    expect((await ler(useProfessoresDados)).aulas.map((a) => a.leadId)).toEqual(['ana']);
  });

  it('sem os contratos do App, segue carregando', async () => {
    expect((await ler(useProfessoresDados, { contratosEstado: 'carregando' })).carregando).toBe(true);
    expect(await ler(useProfessoresDados, { contratosEstado: 'erro' })).toMatchObject({ carregando: true, erro: true });
    expect((await ler(useProfessoresDados)).carregando).toBe(false);
  });

  // As Pesquisas gravam a turma de cada professor na abertura: sem os
  // contratos, todas sairiam vazias.
  it('sem os contratos do App, as turmas das Pesquisas não estão prontas', async () => {
    expect((await ler(useProfessoresDados, { contratosEstado: 'carregando' })).clientesProntos).toBe(false);
    expect((await ler(useProfessoresDados, { contratosEstado: 'erro' })).clientesProntos).toBe(false);
    expect((await ler(useProfessoresDados)).clientesProntos).toBe(true);
  });
});

describe('useConsultoresDados', () => {
  it('sem os contratos do App, segue carregando', async () => {
    expect((await ler(useConsultoresDados, { contratosEstado: 'carregando' })).carregando).toBe(true);
    expect(await ler(useConsultoresDados)).toMatchObject({ carregando: false, erro: null });
  });

  it('o mês do CRM que falhou aparece como erro', async () => {
    s.failedKeys = ['2026-10'];
    expect((await ler(useConsultoresDados)).erro).toBe(true);
  });

  it('o histórico que falhou deixa a Meta diária sem dados, e não em 0%', async () => {
    s.falha = new Error('unavailable');
    const { erro, history } = await ler(useConsultoresDados);
    expect(erro).toBe(s.falha);
    const conta = (lista) => metaDiariaDoConsultor({ history: lista, metaWeekdays: [1, 2, 3, 4, 5], consultantId: 'ana', periodo: { inicio: new Date(JANELA.inicioMs), fim: new Date(JANELA.fimMs) }, agora: AGORA }).taxa;
    expect(conta(history)).toBeNull();
    expect(conta([])).toBe(0);
  });
});
