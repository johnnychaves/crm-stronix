// @vitest-environment jsdom
// O ContractOutcomeModal sabe em que contrato age (revisão de 30/09/2026): o
// último contrato (currentContractId) grava o resumo do lead como sempre; o
// contrato em uso, com a renovação marcada, grava só o bloco "em uso", nunca
// desfaz renovação e tira a marca de emendada da renovação no mesmo batch. O
// modal é renderizado de verdade em jsdom (o Dialog vai para um portal, então
// renderToString não serve), clicado, e o que vai para o commitContractPatch,
// aqui um dublê, é conferido.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');
const { CLEAR_IN_USE_BLOCK } = await import('../contracts.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };

// O Start em uso (11/10/2025 a 11/10/2026) e o Flow, a renovação emendada
// marcada para 12/10/2026. Hoje é 30/09/2026.
const start = { id: 'k1', leadId: 'l1', planName: 'Start', value: 1200, durationMonths: 12, status: 'ativo', startsAt: D(2025, 10, 11), endsAt: D(2026, 10, 11), createdAt: D(2025, 10, 9) };
const flow = { id: 'k2', leadId: 'l1', planName: 'Flow', value: 1788, durationMonths: 12, status: 'ativo', renewedFromId: 'k1', seamless: true, startsAt: D(2026, 10, 12), endsAt: D(2027, 10, 12), createdAt: D(2026, 9, 28) };
const leadCom = (atual) => ({
  id: 'l1', name: 'Ana Lima', currentContractId: atual.id, currentPlanName: atual.planName, currentContractValue: atual.value,
  currentContractStartsAt: atual.startsAt, currentContractEndsAt: atual.endsAt, currentContractStatus: atual.status, currentContractSeamless: Boolean(atual.seamless)
});

let root = null;
async function montar({ lead, contract, contratos, action, titulos = null, titulosErro = false }) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { contratos } },
        h(ContractOutcomeModal, { lead, appUser, db: {}, contract, action, titulos, titulosErro, onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.clearAllMocks();
});

const texto = () => document.body.textContent;
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (rotulo) => {
  const b = botao(rotulo);
  expect(b, `botão "${rotulo}"`).toBeTruthy();
  await act(async () => { b.click(); });
};
// O campo de data é controlado pelo React: o valor entra pelo setter nativo
// e o evento de input, que é o que o onChange ouve.
const digitarData = async (valor) => {
  const input = document.getElementById('contract-outcome-date');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, valor);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const gravado = () => {
  expect(commitContractPatch).toHaveBeenCalledTimes(1);
  return commitContractPatch.mock.calls[0][0];
};

describe('ContractOutcomeModal: em que contrato age', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  describe('o último contrato (role current), como sempre', () => {
    it('cancelar grava o status no resumo do lead, sem contrato ligado', async () => {
      await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar' });
      expect(texto()).toContain('O contrato é encerrado em 30/09/2026 e Ana passa a contar como inativo. O histórico fica registrado.');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.contractPatch).toMatchObject({ status: 'cancelado', cancelledAt: D(2026, 9, 30), cancelReason: 'Financeiro' });
      expect(w.leadPatch).toEqual({ currentContractStatus: 'cancelado' });
      expect(w.linkedContractId).toBeNull();
      expect(w.linkedContractPatch).toBeNull();
    });

    it('cancelar a renovação que ainda não começou desfaz a renovação e devolve o fim ao contrato renovado, no mesmo batch', async () => {
      const encurtado = { ...start, endsAt: D(2026, 10, 4), originalEndsAt: D(2026, 10, 11), shortenedById: 'k2' };
      const sobreposta = { ...flow, startsAt: D(2026, 10, 5), endsAt: D(2027, 10, 5) };
      await montar({ lead: leadCom(sobreposta), contract: sobreposta, contratos: [encurtado, sobreposta], action: 'cancelar' });
      expect(texto()).toContain('Cancelar renovação');
      expect(texto()).toContain('A renovação é desfeita e Ana volta ao contrato em uso (Start, até 11/10/2026).');
      await clicar('Financeiro');
      await clicar('Cancelar renovação');
      const w = gravado();
      expect(w.contractId).toBe('k2');
      expect(w.leadPatch).toMatchObject({ currentContractId: 'k1', currentContractEndsAt: D(2026, 10, 11), currentContractStatus: 'ativo' });
      expect(w.linkedContractId).toBe('k1');
      expect(w.linkedContractPatch).toEqual({ endsAt: D(2026, 10, 11), originalEndsAt: null, shortenedById: null });
    });

    it('sem contrato recebido, age no último contrato do resumo', async () => {
      await montar({ lead: leadCom(start), contract: null, contratos: [], action: 'trancar' });
      await clicar('Sem dia marcado');
      await clicar('Viagem');
      await clicar('Trancar');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.leadPatch).toEqual({ currentContractStatus: 'trancado' });
    });

    // Decisão do Johnny (01/10/2026): com dois contratos ativos, cancelar um
    // deixa o cliente ativo pelo outro. O modal acha o contrato em uso que
    // continua (inUseReplacementOf) e o resumo do lead passa para ele.
    it('cancelar a renovação com data depois do início, com o contrato renovado ainda em uso: o resumo passa para ele', async () => {
      await montar({ lead: leadCom(flow), contract: flow, contratos: [start, flow], action: 'cancelar' });
      await digitarData('2026-10-20');
      expect(texto()).not.toContain('Cancelar renovação');
      expect(texto()).toContain('O contrato é encerrado em 20/10/2026. O cliente continua ativo pelo contrato Plano Start, que vale até 11/10/2026.');
      expect(texto()).not.toContain('passa a contar como inativo');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k2');
      expect(w.contractPatch).toMatchObject({ status: 'cancelado', cancelledAt: D(2026, 10, 20), cancelReason: 'Financeiro' });
      expect(w.leadPatch).toEqual({
        currentContractId: 'k1', currentPlanName: 'Start', currentContractValue: 1200,
        currentContractStartsAt: D(2025, 10, 11), currentContractEndsAt: D(2026, 10, 11),
        currentContractStatus: 'ativo', currentContractSeamless: false, ...CLEAR_IN_USE_BLOCK
      });
      expect(w.linkedContractId).toBeNull();
      expect(w.linkedContractPatch).toBeNull();
      expect(w.interactionText).toBe('Contrato cancelado — Plano Flow — Financeiro. Encerrado em 20/10/2026. O cliente continua com o contrato Plano Start.');
    });

    it('com o contrato que continua trancado, a prévia diz que ele está trancado, e o resumo passa trancado', async () => {
      const trancado = { ...start, status: 'trancado', pausedAt: D(2026, 9, 20), pauseReason: 'Viagem' };
      await montar({ lead: leadCom(flow), contract: flow, contratos: [trancado, flow], action: 'cancelar' });
      await digitarData('2026-10-20');
      expect(texto()).toContain('O contrato é encerrado em 20/10/2026. O cliente continua com o contrato Plano Start, que está trancado.');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      expect(gravado().leadPatch).toMatchObject({ currentContractId: 'k1', currentContractStatus: 'trancado' });
    });

    it('cancelar o contrato paralelo mais novo deixa o cliente ativo pelo outro; o de outra pessoa não conta', async () => {
      const paralelo = { id: 'k3', leadId: 'l1', planName: 'Pilates', value: 600, durationMonths: 6, status: 'ativo', startsAt: D(2026, 6, 1), endsAt: D(2026, 12, 1), createdAt: D(2026, 6, 1) };
      const deOutra = { ...start, id: 'k9', leadId: 'l2', planName: 'Alheio', startsAt: D(2026, 8, 1), endsAt: D(2027, 8, 1) };
      await montar({ lead: leadCom(paralelo), contract: paralelo, contratos: [start, paralelo, deOutra], action: 'cancelar' });
      expect(texto()).toContain('O contrato é encerrado em 30/09/2026. O cliente continua ativo pelo contrato Plano Start, que vale até 11/10/2026.');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k3');
      expect(w.leadPatch).toMatchObject({ currentContractId: 'k1', currentPlanName: 'Start', currentContractStatus: 'ativo' });
      expect(w.interactionText).toBe('Contrato cancelado — Plano Pilates — Financeiro. Encerrado em 30/09/2026. O cliente continua com o contrato Plano Start.');
    });
  });

  describe('o contrato em uso, com a renovação marcada (role inUse)', () => {
    const lead = leadCom(flow);

    it('age no contrato recebido, nunca no último: cancelar grava só o bloco "em uso" e tira a marca de emendada da renovação no mesmo batch', async () => {
      await montar({ lead, contract: start, contratos: [start, flow], action: 'cancelar' });
      expect(texto()).toContain('O contrato é encerrado em 30/09/2026. A renovação (Plano Flow) continua marcada para 12/10/2026, e até lá Ana fica sem contrato.');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.leadPatch).toEqual({ inUseContractId: 'k1', inUseContractStatus: 'cancelado', inUseContractEndsAt: D(2026, 10, 11), currentContractSeamless: false });
      expect(w.linkedContractId).toBe('k2');
      expect(w.linkedContractPatch).toEqual({ seamless: false });
      expect(w.interactionText).toBe('Contrato cancelado — Plano Start — Financeiro. Encerrado em 30/09/2026. A renovação continua marcada para 12/10/2026.');
    });

    it('nunca desfaz renovação: o em uso que é ele mesmo uma renovação, com a data no início dele, é cancelamento comum', async () => {
      const k0 = { id: 'k0', leadId: 'l1', planName: 'Mensal', status: 'ativo', startsAt: D(2024, 10, 11), endsAt: D(2025, 10, 11) };
      const renovado = { ...start, renewedFromId: 'k0' };
      await montar({ lead, contract: renovado, contratos: [k0, renovado, flow], action: 'cancelar' });
      await digitarData('2025-10-11');
      expect(texto()).not.toContain('Cancelar renovação');
      expect(texto()).toContain('O contrato é encerrado em 11/10/2025. A renovação (Plano Flow) continua marcada para 12/10/2026');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.contractPatch).toMatchObject({ status: 'cancelado', cancelledAt: D(2025, 10, 11) });
      expect(w.leadPatch).toMatchObject({ inUseContractId: 'k1', inUseContractStatus: 'cancelado' });
      expect(w.leadPatch).not.toHaveProperty('currentContractId');
      expect(w.linkedContractId).toBe('k2');
      expect(w.linkedContractPatch).toEqual({ seamless: false });
    });

    it('trancar sem data avisa que o próximo contrato espera, e não grava nada nele na hora', async () => {
      await montar({ lead, contract: start, contratos: [start, flow], action: 'trancar' });
      await clicar('Sem dia marcado');
      expect(texto()).toContain('Sem data, o contrato fica trancado até alguém reativar. O término anda pelos dias parados. O próximo contrato (Plano Flow) só começa quando este terminar: enquanto este estiver trancado, a data de início dele anda junto. As parcelas dele não mudam.');
      await clicar('Sem dia marcado');
      await clicar('Viagem');
      await clicar('Trancar');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.contractPatch).toEqual({
        status: 'trancado', pausedAt: D(2026, 9, 30), pauseReason: 'Viagem',
        voltaDia: null, voltaTipo: 'limite', pauseNote: null, adiamento: null, trancaMarcadaDia: null, trancaMarcada: null,
      });
      expect(w.leadPatch).toEqual({ inUseContractId: 'k1', inUseContractStatus: 'trancado', inUseContractEndsAt: D(2026, 10, 11) });
      expect(w.linkedContractId).toBeNull();
      expect(w.linkedContractPatch).toBeNull();
    });

    it('reativar com o fim novo passando do início do próximo leva o próximo junto; o bloco volta a ativo com o fim novo', async () => {
      const trancado = { ...start, status: 'trancado', pausedAt: D(2026, 9, 20), pauseReason: 'Viagem' };
      await montar({ lead, contract: trancado, contratos: [trancado, flow], action: 'reativar' });
      expect(texto()).toContain('10 dias parados: o término vai de 11/10/2026 para 21/10/2026. O próximo contrato (Plano Flow) passa a começar em 22/10/2026, em vez de 12/10/2026. As parcelas dele não mudam.');
      await clicar('Confirmar reativação');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.contractPatch).toMatchObject({ status: 'ativo', endsAt: D(2026, 10, 21), pausedDaysTotal: 10 });
      expect(w.leadPatch).toMatchObject({
        inUseContractId: 'k1', inUseContractStatus: 'ativo', inUseContractEndsAt: D(2026, 10, 21), currentContractStartsAt: D(2026, 10, 22),
      });
      expect(w.linkedContractId).toBe('k2');
      expect(w.linkedContractPatch).toMatchObject({ startsAt: D(2026, 10, 22) });
      expect(w.linkedContractPatch).not.toHaveProperty('value');
      expect(w.titulosAdiados).toEqual([]);
      expect(w.registro.linkedContract.id).toBe('k2');
    });

    // As prévias são texto de tela: sem travessão no meio da frase (revisão
    // final de 01/10/2026).
    it('reativar no mesmo dia do trancamento diz que nenhum dia parou, sem travessão', async () => {
      const trancado = { ...start, status: 'trancado', pausedAt: D(2026, 9, 30), pauseReason: 'Viagem' };
      await montar({ lead, contract: trancado, contratos: [trancado, flow], action: 'reativar' });
      expect(texto()).toContain('Nenhum dia parado: a vigência segue igual.');
      expect(texto()).not.toContain(' — ');
    });

    // Code review de 24/12/2026: a data era livre, e cada dia vira vigência.
    it.each([
      ['2027-09-30', 'A reativação é até hoje.'],
      ['2026-09-19', 'O contrato está trancado desde 20/09/2026.'],
    ])('reativar em %s é recusado sem gravar', async (dia, frase) => {
      const trancado = { ...start, status: 'trancado', pausedAt: D(2026, 9, 20), pauseReason: 'Viagem' };
      await montar({ lead, contract: trancado, contratos: [trancado, flow], action: 'reativar' });
      await digitarData(dia);
      expect(texto()).toContain(frase);
      await clicar('Confirmar reativação');
      expect(commitContractPatch).not.toHaveBeenCalled();
    });

    it('cancelar para um dia futuro avisa que o contrato já fica cancelado hoje', async () => {
      await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar' });
      expect(texto()).not.toContain('A data ainda não chegou');
      await digitarData('2026-10-05');
      expect(texto()).toContain('A data ainda não chegou, mas o contrato já fica como cancelado a partir de hoje.');
    });

    it('sem nome do plano, o próximo contrato aparece sem parênteses', async () => {
      const semNome = { ...flow, planName: null };
      await montar({ lead: leadCom(semNome), contract: start, contratos: [start, semNome], action: 'trancar' });
      await clicar('Sem dia marcado');
      expect(texto()).toContain('O próximo contrato só começa quando este terminar');
      expect(texto()).not.toContain('(Plano');
    });

    // Revisão final (01/10/2026): a renovação cancelada (o último contrato,
    // cancelado com a data depois do início) não é "marcada": nada de "A
    // renovação continua marcada", sem patch nela e sem mexer na marca.
    it('a renovação cancelada é ignorada: o cancelamento do em uso é comum, no bloco', async () => {
      const cancelada = { ...flow, status: 'cancelado', cancelledAt: D(2026, 10, 20), cancelReason: 'Financeiro' };
      await montar({ lead: leadCom(cancelada), contract: start, contratos: [start, cancelada], action: 'cancelar' });
      expect(texto()).not.toContain('A renovação');
      expect(texto()).toContain('O contrato é encerrado em 30/09/2026 e Ana passa a contar como inativo. O histórico fica registrado.');
      await clicar('Financeiro');
      await clicar('Confirmar cancelamento');
      const w = gravado();
      expect(w.contractId).toBe('k1');
      expect(w.leadPatch).toEqual({ inUseContractId: 'k1', inUseContractStatus: 'cancelado', inUseContractEndsAt: D(2026, 10, 11) });
      expect(w.linkedContractId).toBeNull();
      expect(w.linkedContractPatch).toBeNull();
      expect(w.interactionText).toBe('Contrato cancelado — Plano Start — Financeiro. Encerrado em 30/09/2026.');
    });
  });
});

// As parcelas do Financeiro no cancelamento do contrato (Stronix 2.0, spec
// 2026-11-29-financeiro-do-cliente, seção 5).
describe('ContractOutcomeModal: as parcelas em aberto no cancelamento', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 30, 10, 0)); });
  afterAll(() => { vi.useRealTimers(); });
  const titulos = [
    { id: 'a', contratoId: 'k1', status: 'aberto', valorCentavos: 27390 },
    { id: 'b', contratoId: 'k1', status: 'aberto', valorCentavos: 27390 },
    { id: 'c', contratoId: 'k1', status: 'pago', valorCentavos: 24900 },
    { id: 'd', contratoId: 'k9', status: 'aberto', valorCentavos: 10000 },
  ];

  it('mostra as parcelas em aberto do contrato, já marcadas, e as cancela no mesmo lote', async () => {
    await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar', titulos });
    expect(texto()).toContain('Cancelar essas parcelas');
    expect(texto()).toContain('2 parcelas em aberto, R$ 547,80. As parcelas pagas não mudam.');
    expect(document.querySelector('[role="checkbox"]').getAttribute('aria-checked')).toBe('true');
    await clicar('Financeiro');
    await clicar('Confirmar cancelamento');
    expect(gravado().titulosCancelados).toEqual(['a', 'b']);
  });

  it('desmarcado, nenhuma parcela é cancelada', async () => {
    await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar', titulos });
    await act(async () => { document.querySelector('[role="checkbox"]').click(); });
    await clicar('Financeiro');
    await clicar('Confirmar cancelamento');
    expect(gravado().titulosCancelados).toEqual([]);
  });

  it('sem os títulos (sem o módulo), nada muda', async () => {
    await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar' });
    expect(texto()).not.toContain('Cancelar essas parcelas');
    await clicar('Financeiro');
    await clicar('Confirmar cancelamento');
    expect(gravado().titulosCancelados).toEqual([]);
  });

  it('a leitura das parcelas que falhou não vira "sem parcelas": avisa e não deixa cancelar', async () => {
    await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'cancelar', titulos: null, titulosErro: true });
    expect(texto()).toContain('Não deu para ler as parcelas deste contrato. Recarregue a página antes de cancelar.');
    expect(texto()).not.toContain('Cancelar essas parcelas');
    await clicar('Financeiro');
    expect(botao('Confirmar cancelamento').disabled).toBe(true);
    await act(async () => { botao('Confirmar cancelamento').click(); });
    expect(commitContractPatch).not.toHaveBeenCalled();
  });

  it('trancar não mexe nas parcelas', async () => {
    await montar({ lead: leadCom(start), contract: start, contratos: [start], action: 'trancar', titulos });
    expect(texto()).not.toContain('Cancelar essas parcelas');
  });
});

