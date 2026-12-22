// @vitest-environment jsdom
// Cancelar o contrato pago no cartão pergunta se a academia vai devolver o que
// falta, e só então para as notas fiscais dos repasses seguintes. As notas saem
// pelo servidor (api/__tests__/notaFiscal.test.js); aqui, a pergunta e o que a
// janela pede.
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const s = vi.hoisted(() => ({ notas: [], erro: false, ativo: null }));
vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
vi.mock('../agenda/aulasGravadas.js', () => ({ aulasDoAluno: vi.fn(async () => []) }));
vi.mock('../agenda/agendaWrites.js', () => ({ cancelarAulasDoContrato: vi.fn(async () => ({ aulas: 0 })) }));
vi.mock('../../hooks/useNotas.js', () => ({ useNotasDoLead: ({ active }) => { s.ativo = active; return { notas: active ? s.notas : null, erro: s.erro }; } }));
vi.mock('../notaFiscalApi.js', () => ({ pedirNota: vi.fn(async () => ({ paradas: 2 })) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { pedirNota } = await import('../notaFiscalApi.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'g1', name: 'Ana', authUid: 'uid-g', role: 'admin', tenantModules: ['faltosos'] };
const consultor = { ...gestor, id: 'c1', role: 'consultor' };
const contrato = { id: 'k1', leadId: 'l1', planName: 'Anual', value: 2400, durationMonths: 12, status: 'ativo', startsAt: D(2026, 9, 22), endsAt: D(2027, 9, 22), createdAt: D(2026, 9, 22) };
const lead = { id: 'l1', name: 'Marina Prado', currentContractId: 'k1', currentPlanName: 'Anual', currentContractStatus: 'ativo', currentContractStartsAt: contrato.startsAt, currentContractEndsAt: contrato.endsAt };
const nota = (parte, emitirEm, status = 'agendada', contratoId = 'k1') => ({ id: `n${parte}${contratoId}`, contratoId, parte, status, emitirEm, valorCentavos: 20000 });
const NOTAS = [nota(1, '2026-11-23', 'autorizada'), nota(2, '2026-12-22'), nota(3, '2027-01-21'), nota(4, '2027-02-20', 'aguardando'), nota(3, '2027-01-21', 'agendada', 'k9')];

let root = null;
let onDone;
async function montar({ appUser = gestor, notaFiscal = { ligada: true, desde: '2026-09-01' }, action = 'cancelar' } = {}) {
  onDone = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { contratos: [contrato], planos: [], financeiro: { notaFiscal } } },
        h(ContractOutcomeModal, { lead, appUser, db: {}, contract: contrato, action, titulos: [], onClose: () => {}, onDone }))));
  });
}
const texto = () => document.body.textContent;
const clicar = async (rotulo) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === rotulo);
  expect(b, `botão "${rotulo}"`).toBeTruthy();
  await act(async () => { b.click(); });
};
const responder = async (rotulo) => {
  const r = [...document.querySelectorAll('[role="radio"]')].find((x) => document.getElementById(x.getAttribute('aria-labelledby'))?.textContent === rotulo);
  expect(r, `opção "${rotulo}"`).toBeTruthy();
  await act(async () => { r.click(); });
};
const PERGUNTA = 'Você vai devolver o que falta no cartão?';

describe('cancelar o contrato com notas fiscais marcadas', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T15:00:00Z') }); });
  afterAll(() => { vi.useRealTimers(); });
  beforeEach(() => { s.notas = NOTAS; s.erro = false; s.ativo = null; });
  afterEach(async () => {
    await act(async () => { root?.unmount(); });
    document.body.innerHTML = '';
    root = null;
    vi.clearAllMocks();
  });

  it('pergunta só pelas notas futuras deste contrato e não cancela sem a resposta', async () => {
    await montar();
    expect(texto()).toContain(PERGUNTA);
    expect(texto()).toContain('2 notas fiscais marcadas');
    expect(texto()).toMatch(/R\$\s400,00/);
    await clicar('Financeiro');
    await clicar('Confirmar cancelamento');
    expect(commitContractPatch).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Responda se vai devolver o que falta no cartão.');
  });

  it('devolvendo, cancela o contrato e depois para as notas', async () => {
    await montar();
    await clicar('Financeiro');
    await responder('Sim, vou devolver');
    expect(texto()).toContain('A devolução do dinheiro você faz na maquininha.');
    await clicar('Confirmar cancelamento');
    expect(pedirNota).toHaveBeenCalledWith('nota-parar-contrato', { contratoId: 'k1' });
    expect(commitContractPatch.mock.invocationCallOrder[0]).toBeLessThan(pedirNota.mock.invocationCallOrder[0]);
    expect(toast.success).toHaveBeenCalledWith('2 notas fiscais futuras não vão mais sair.');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('sem devolver, as notas ficam como estão', async () => {
    await montar();
    await clicar('Financeiro');
    await responder('Não vou devolver');
    await clicar('Confirmar cancelamento');
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(pedirNota).not.toHaveBeenCalled();
  });

  it('se parar as notas falha, o contrato continua cancelado e a pessoa sabe o que fazer', async () => {
    pedirNota.mockRejectedValueOnce(new Error('caiu'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar('Financeiro');
    await responder('Sim, vou devolver');
    await clicar('Confirmar cancelamento');
    expect(toast.success).toHaveBeenCalledWith('Contrato cancelado.');
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Pare cada uma em Financeiro, na aba Notas fiscais.'));
    expect(toast.error).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    erro.mockRestore();
  });

  it('se o cancelamento falha, nenhuma nota para', async () => {
    commitContractPatch.mockRejectedValueOnce(new Error('caiu'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar('Financeiro');
    await responder('Sim, vou devolver');
    await clicar('Confirmar cancelamento');
    expect(pedirNota).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    erro.mockRestore();
  });

  it('quem não desfaz recebimento só é avisado, e cancela sem responder', async () => {
    await montar({ appUser: consultor });
    expect(texto()).not.toContain(PERGUNTA);
    expect(texto()).toContain('peça ao gestor para parar as notas');
    await clicar('Financeiro');
    await clicar('Confirmar cancelamento');
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(pedirNota).not.toHaveBeenCalled();
  });

  it('espera a leitura das notas e, se ela falha, avisa e deixa cancelar', async () => {
    s.notas = null;
    await montar();
    const botao = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Confirmar cancelamento');
    expect(botao().disabled).toBe(true);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    s.erro = true;
    await montar();
    expect(botao().disabled).toBe(false);
    expect(texto()).toContain('Não deu para ler as notas fiscais.');
  });

  it('sem nota fiscal na academia, ou ao reativar, nada é lido nem perguntado', async () => {
    await montar({ notaFiscal: { ligada: false, desde: null } });
    expect(s.ativo).toBe(false);
    expect(texto()).not.toContain(PERGUNTA);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ action: 'reativar' });
    expect(s.ativo).toBe(false);
  });
});
