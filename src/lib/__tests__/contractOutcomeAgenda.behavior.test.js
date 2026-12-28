// @vitest-environment jsdom
// A cascata do contrato cancelado na Agenda (Tarefa 12 do PR 3 das Agendas):
// cancelar o contrato tira o aluno das aulas marcadas depois do fim, só com o
// Stronix 2.0, e a falha da Agenda nunca desfaz nem esconde o cancelamento. A
// liberação da reserva em si está no agendaWrites.test.js; aqui, o que o modal
// manda para ela e o que ele faz quando ela falha.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
vi.mock('../agenda/aulasGravadas.js', () => ({ aulasDoAluno: vi.fn(async () => []) }));
vi.mock('../agenda/agendaWrites.js', () => ({ cancelarAulasDoContrato: vi.fn(async () => ({ aulas: 1 })) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { aulasDoAluno } = await import('../agenda/aulasGravadas.js');
const { cancelarAulasDoContrato } = await import('../agenda/agendaWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const comModulo = { id: 'u1', name: 'Bruno', authUid: 'auth-1', tenantModules: ['faltosos'] };
const semModulo = { id: 'u1', name: 'Bruno', authUid: 'auth-1', tenantModules: [] };

const regraFunc = { 'mod-func': { aulasSemana: 2 } };
const move = { id: 'k1', leadId: 'l1', planName: 'Move', planId: 'p-move', agendaRegra: regraFunc, value: 1200, durationMonths: 12, status: 'ativo', startsAt: D(2026, 1, 10), endsAt: D(2027, 1, 10), createdAt: D(2026, 1, 9) };
const flow = { id: 'k9', leadId: 'l1', planName: 'Flow', value: 1788, durationMonths: 12, status: 'ativo', startsAt: D(2026, 3, 1), endsAt: D(2027, 3, 1), createdAt: D(2026, 3, 1) };
const deOutro = { ...flow, id: 'x1', leadId: 'l2' };
const planos = [{ id: 'p-move', name: 'Move' }];
const lead = {
  id: 'l1', name: 'Ana Lima', currentContractId: 'k1', currentPlanName: 'Move', currentContractValue: 1200,
  currentContractStartsAt: move.startsAt, currentContractEndsAt: move.endsAt, currentContractStatus: 'ativo'
};
const aulas = [
  { id: 'g1_2026-09-29_1800', dia: '2026-09-29', status: 'aberta' },
  { id: 'g1_2026-09-30_1800', dia: '2026-09-30', status: 'aberta' },
  { id: 'g1_2026-10-01_1800', dia: '2026-10-01' },
  { id: 'g1_2026-10-02_1800', dia: '2026-10-02', status: 'cancelada' },
  { id: 'g2_2026-10-06_0700', dia: '2026-10-06', status: 'aberta' },
];

let root = null;
let onDone;
async function montar({ appUser = comModulo, contract = move, contratos = [move, flow, deOutro], lead: l = lead, action = 'cancelar' } = {}) {
  onDone = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { contratos, planos } },
        h(ContractOutcomeModal, { lead: l, appUser, db: { fake: true }, contract, action, onClose: () => {}, onDone }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.clearAllMocks();
});

const clicar = async (rotulo) => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === rotulo);
  expect(b, `botão "${rotulo}"`).toBeTruthy();
  await act(async () => { b.click(); });
};
// O Stronilead continua com os motivos de antes; a lista única é só da Gestão.
const cancelar = async (motivo = 'Preço', botao = 'Cancelar contrato') => { await clicar(motivo); await clicar(botao); };

describe('ContractOutcomeModal: cancelar o contrato tira o aluno das aulas da Agenda', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  it('com o módulo, libera as aulas abertas a partir do dia seguinte ao cancelamento, sem o contrato cancelado nos que ficam', async () => {
    aulasDoAluno.mockResolvedValueOnce(aulas);
    await montar();
    await cancelar();
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(aulasDoAluno).toHaveBeenCalledWith({ db: { fake: true }, leadId: 'l1' });
    expect(cancelarAulasDoContrato).toHaveBeenCalledTimes(1);
    const a = cancelarAulasDoContrato.mock.calls[0][0];
    expect(a.leadId).toBe('l1');
    expect(a.aPartirDe).toBe('2026-10-01');
    expect(a.chaves).toEqual(['g1_2026-10-01_1800', 'g2_2026-10-06_0700']);
    expect(a.contratoCancelado).toMatchObject({ id: 'k1', planId: 'p-move', agendaRegra: regraFunc, status: 'cancelado', cancelledAt: D(2026, 9, 30) });
    // O Flow, que fica, segura a aula da modalidade dele; o contrato de outro aluno não entra.
    expect(a.contratosQueFicam.map((c) => c.id)).toEqual(['k9']);
    expect(a.planos).toBe(planos);
    expect(a.appUser).toBe(comModulo);
    expect(toast.success).toHaveBeenCalledWith('Contrato cancelado.');
    expect(toast.warning).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('sem contrato recebido, acha o cancelado pelo resumo do lead', async () => {
    aulasDoAluno.mockResolvedValueOnce(aulas);
    await montar({ contract: null });
    await cancelar();
    expect(cancelarAulasDoContrato.mock.calls[0][0].contratoCancelado).toMatchObject({ id: 'k1', agendaRegra: regraFunc, status: 'cancelado' });
  });

  it('sem aula aberta depois do fim, não abre transação', async () => {
    aulasDoAluno.mockResolvedValueOnce(aulas.slice(0, 2));
    await montar();
    await cancelar();
    expect(aulasDoAluno).toHaveBeenCalledTimes(1);
    expect(cancelarAulasDoContrato).not.toHaveBeenCalled();
  });

  it('se a Agenda falha, o contrato continua cancelado: sucesso, aviso e onDone, sem o "Não foi possível salvar"', async () => {
    aulasDoAluno.mockResolvedValueOnce(aulas);
    cancelarAulasDoContrato.mockRejectedValueOnce(Object.assign(new Error('permission-denied'), { code: 'permission-denied' }));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await cancelar();
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Contrato cancelado.');
    expect(toast.warning).toHaveBeenCalledWith('O contrato foi cancelado, mas as aulas marcadas depois do fim continuam na Agenda. Cancele pela aba Frequência da ficha.');
    expect(toast.error).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    // O registro do erro não leva o nome do aluno.
    expect(JSON.stringify(erro.mock.calls.map((c) => String(c)))).not.toContain('Ana');
    erro.mockRestore();
  });

  it('se a leitura das aulas falha, o mesmo aviso, e o contrato fica cancelado', async () => {
    aulasDoAluno.mockRejectedValueOnce(new Error('unavailable'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await cancelar();
    expect(toast.success).toHaveBeenCalledWith('Contrato cancelado.');
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    console.error.mockRestore();
  });

  it('sem o módulo, nada da Agenda é lido', async () => {
    await montar({ appUser: semModulo });
    await cancelar('Financeiro', 'Confirmar cancelamento');
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(aulasDoAluno).not.toHaveBeenCalled();
    expect(cancelarAulasDoContrato).not.toHaveBeenCalled();
  });

  it('desfazer a renovação que não começou não mexe na Agenda', async () => {
    const start = { ...move, id: 'k0', planName: 'Start', startsAt: D(2025, 10, 11), endsAt: D(2026, 10, 11) };
    const renov = { ...move, id: 'k2', renewedFromId: 'k0', seamless: true, startsAt: D(2026, 10, 12), endsAt: D(2027, 10, 12) };
    const l = { ...lead, currentContractId: 'k2', currentContractStartsAt: renov.startsAt, currentContractEndsAt: renov.endsAt };
    await montar({ contract: renov, contratos: [start, renov], lead: l });
    await clicar('Preço');
    await clicar('Cancelar a renovação');
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(aulasDoAluno).not.toHaveBeenCalled();
  });

  it('trancar não mexe na Agenda', async () => {
    await montar({ action: 'trancar' });
    await clicar('Sem dia marcado');
    await clicar('Viagem');
    await clicar('Trancar');
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    expect(aulasDoAluno).not.toHaveBeenCalled();
  });
});
