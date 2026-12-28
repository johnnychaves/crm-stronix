// @vitest-environment jsdom
// O Trancar e o Reativar com a regra do contrato vendido (spec
// 2026-11-28-contratos-e-configuracoes, seção 5, e 2026-12-04-trancamento), no
// ContractOutcomeModal de verdade, em jsdom: a volta com data ou até o limite,
// o consultor barrado no limite, o gestor que passa com motivo (que vai para a
// linha do tempo), a parcela vencida que barra todos, o adiamento das parcelas,
// o trancamento marcado, o contato da volta, o Mudar a volta, o Desfazer e o
// Reativar que ajusta as parcelas. O commitContractPatch é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { contractEventOf } from '../timeline.js';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const consultor = { id: 'u1', name: 'Bruno', authUid: 'auth-1', role: 'consultant' };
const gestor = { id: 'u9', name: 'Johnny', authUid: 'auth-9', role: 'admin' };
const regra = { permite: true, maxDias: 90, maxVezes: 2 };
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planName: 'Clube+ Start', value: 1308, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 1, 10), endsAt: D(2027, 1, 10), createdAt: D(2026, 1, 9), ...extra,
});
const lead = { id: 'l1', name: 'Ana Lima', currentContractId: 'k1', currentPlanName: 'Clube+ Start', currentContractStatus: 'ativo' };

let root = null;
async function montar({ appUser = consultor, contract, action = 'trancar', titulos = null, titulosCarregando = false, leadExtra = {} }) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 15));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: [contract] } },
      h(ContractOutcomeModal, { lead: { ...lead, ...leadExtra }, appUser, db: {}, contract, action, titulos, titulosCarregando, onClose: () => {}, onDone: () => {} }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.useRealTimers();
  vi.clearAllMocks();
});

const texto = () => document.body.textContent;
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const travado = (rotulo) => botao(rotulo).getAttribute('aria-disabled') === 'true';
const clicar = async (el) => { await act(async () => { el.click(); }); };
const campoMotivo = () => document.getElementById('tranca-motivo-acima');
const digitar = async (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('Trancar com a regra do contrato', () => {
  it('sem data, vai até o limite: mostra o que resta e quando volta sozinho', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 30, pauseHistory: [{}] }) });
    await clicar(botao('Sem dia marcado'));
    expect(texto()).toContain('Limite do contrato: 90 dias, em até 2 vezes');
    expect(texto()).toContain('2ª vez de 2');
    expect(texto()).toContain('Volta sozinho em 08/02/2027');
    expect(texto()).toContain('Este trancamento pode usar os 60 dias que restam. É a última vez.');
    expect(campoMotivo()).toBeNull();
    expect(travado('Trancar')).toBe(true);
    await clicar(botao('Viagem'));
    expect(travado('Trancar')).toBe(false);
    await clicar(botao('Trancar'));
    const { contractPatch, interactionText } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch).toMatchObject({ status: 'trancado', voltaDia: '2027-02-08', voltaTipo: 'limite' });
    expect(interactionText).toContain('Sem data de volta: volta sozinho em 08/02/2027, no fim do limite.');
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'trancamento', planName: 'Clube+ Start' });
  });

  it('com data de volta: o atalho marca a data e a linha do tempo diz quando volta', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }) });
    await clicar(botao('30 dias'));
    expect(texto()).toContain('30 dias parado');
    expect(texto()).toContain('Depois deste, restam 60 dias e 1 vez de trancamento.');
    await clicar(botao('Saúde ou lesão'));
    await clicar(botao('Trancar'));
    const { contractPatch, interactionText } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch).toMatchObject({ status: 'trancado', voltaDia: '2027-01-09', voltaTipo: 'data' });
    expect(interactionText).toContain('Volta marcada para 09/01/2027.');
  });

  it('o consultor fica barrado no limite, sem campo de motivo', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 20, pauseHistory: [{}, {}] }) });
    expect(texto()).toContain('Este contrato já usou as 2 vezes de trancamento.');
    expect(campoMotivo()).toBeNull();
    expect(botao('Trancar')).toBeUndefined();
    expect(texto()).toContain('Não dá para trancar.');
  });

  it('a volta depois do limite barra o consultor e diz até quando pode', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 70, pauseHistory: [{}] }) });
    await digitar(document.getElementById('volta-dia'), '2027-01-09');
    expect(texto()).toContain('Passa 10 dias do limite. A volta pode ser até 30/12/2026.');
    expect(travado('Trancar')).toBe(true);
  });

  it('o gestor passa do limite com o motivo, que vai para a linha do tempo', async () => {
    await montar({ appUser: gestor, contract: contrato({ trancamentoRegra: regra, pausedDaysTotal: 90, pauseHistory: [{}] }) });
    expect(texto()).toContain('Este contrato já usou os 90 dias de trancamento.');
    expect(travado('Trancar')).toBe(true);
    await clicar(botao('15 dias'));
    await clicar(botao('Viagem'));
    expect(travado('Trancar')).toBe(true);
    expect(texto()).toContain('Escreva por que vai passar do limite.');
    await digitar(campoMotivo(), 'Cirurgia com atestado');
    expect(travado('Trancar')).toBe(false);
    await clicar(botao('Trancar'));
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    const { interactionText, contractPatch, registro } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch.status).toBe('trancado');
    expect(interactionText.endsWith('Acima do limite de trancamento: Cirurgia com atestado.')).toBe(true);
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'trancamento', planName: 'Clube+ Start' });
    expect(registro).toMatchObject({ acao: 'trancar' });
  });

  it('o contrato que não tranca é recusado para todos, gestor incluído', async () => {
    await montar({ appUser: gestor, contract: contrato({ trancamentoRegra: { permite: false, maxDias: null, maxVezes: null } }) });
    expect(texto()).toContain('Este contrato não permite trancamento.');
    expect(campoMotivo()).toBeNull();
    expect(botao('Trancar')).toBeUndefined();
  });

  it('abre pedindo o dia da volta e o motivo, um de cada vez', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }) });
    expect(texto()).toContain('Escolha o dia da volta.');
    await clicar(botao('Trancar'));
    await clicar(botao('15 dias'));
    expect(texto()).toContain('Escolha o motivo.');
    await clicar(botao('Trancar'));
    expect(commitContractPatch).not.toHaveBeenCalled();
  });

  it('a gravação que falha fica dita na janela, com tudo como estava', async () => {
    commitContractPatch.mockRejectedValueOnce(new Error('offline'));
    await montar({ contract: contrato({ trancamentoRegra: regra }) });
    await clicar(botao('15 dias'));
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    expect(document.querySelector('[role="alert"]').textContent).toBe('Não foi possível salvar. Tente de novo.');
    expect(travado('Trancar')).toBe(false);
  });

  it('sem regra, tranca sem limite e sem data de volta', async () => {
    await montar({ contract: contrato({ pausedDaysTotal: 400, pauseHistory: [{}, {}, {}] }) });
    expect(texto()).not.toContain('de trancamento.');
    await clicar(botao('Sem dia marcado'));
    expect(texto()).toContain('Fica trancado até alguém reativar');
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    const { interactionText, contractPatch } = commitContractPatch.mock.calls[0][0];
    expect(interactionText).not.toContain('limite');
    expect(interactionText).toContain('Sem data de volta.');
    expect(contractPatch.voltaDia).toBeNull();
  });
});

// Regra 3 do Johnny (04/12/2026): só tranca cliente em dia. Parcela em aberto
// pode; vencida barra todo mundo, gestor incluído.
describe('Trancar só em dia', () => {
  const parcela = (id, vencimento, extra = {}) => ({
    id, leadId: 'l1', contratoId: 'k1', rotulo: `Parcela ${id}`, valorCentavos: 14900, vencimento, status: 'aberto', ...extra,
  });

  it('parcela vencida barra o gestor também', async () => {
    await montar({ appUser: gestor, contract: contrato({ trancamentoRegra: regra }), titulos: [parcela('t1', '2026-11-10'), parcela('t2', '2026-12-10')] });
    expect(texto()).toContain('Ana tem 1 parcela vencida e só pode trancar em dia.');
    expect(texto()).toContain('venceu em 10/11/2026');
    expect(botao('Receber parcela')).toBeTruthy();
    expect(campoMotivo()).toBeNull();
    expect(botao('Trancar')).toBeUndefined();
  });

  it('parcela em aberto que vence hoje não barra, e o adiamento leva as do trancamento em diante', async () => {
    const titulos = [parcela('t0', '2026-12-05', { status: 'pago' }), parcela('t1', '2026-12-10'), parcela('t2', '2027-01-10', { trocasVencimento: [{ de: 'x' }] })];
    await montar({ contract: contrato({ trancamentoRegra: regra }), titulos });
    await clicar(botao('30 dias'));
    expect(texto()).toContain('Adiar as parcelas em aberto em 30 dias');
    expect(texto()).toContain('A de 10/12 passa para 09/01.');
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    const { contractPatch, titulosAdiados } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch.adiamento).toEqual({ dias: 30, ids: ['t1', 't2'] });
    expect(titulosAdiados).toEqual([
      { id: 't1', de: '2026-12-10', para: '2027-01-09', trocasVencimento: [] },
      { id: 't2', de: '2027-01-10', para: '2027-02-09', trocasVencimento: [{ de: 'x' }] },
    ]);
  });

  it('desmarcado o adiamento, as parcelas ficam', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }), titulos: [parcela('t1', '2026-12-20')] });
    await clicar(botao('Sem dia marcado'));
    await clicar(document.querySelector('[role="switch"]'));
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    const { contractPatch, titulosAdiados } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch.adiamento).toBeNull();
    expect(titulosAdiados).toEqual([]);
  });

  it('com as parcelas ainda chegando, espera', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }), titulosCarregando: true });
    expect(texto()).toContain('Lendo as parcelas do cliente');
    expect(travado('Trancar')).toBe(true);
  });
});

describe('Trancamento marcado e contato da volta', () => {
  it('data futura marca o trancamento, sem trancar agora', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }) });
    await digitar(document.getElementById('tranca-dia'), '2026-12-20');
    await clicar(botao('30 dias'));
    expect(texto()).toContain('O contrato segue ativo até 19/12/2026. Tranca sozinho em 20/12/2026 e volta sozinho em 19/01/2027.');
    await clicar(botao('Viagem'));
    await clicar(botao('Marcar'));
    const { contractPatch, interactionText, registro, leadPatch } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch.status).toBeUndefined();
    expect(contractPatch).toMatchObject({ trancaMarcadaDia: '2026-12-20', trancaMarcada: { voltaDia: '2027-01-19', voltaTipo: 'data', motivo: 'Viagem' } });
    expect(interactionText.startsWith('Trancamento marcado para 20/12/2026 — Plano Clube+ Start — Viagem.')).toBe(true);
    expect(contractEventOf(interactionText)).toBeNull();
    expect(registro.acao).toBe('marcarTrancamento');
    expect(leadPatch).toMatchObject({ nextFollowUpType: 'Mensagem', nextFollowUpNote: 'Volta do trancamento' });
  });

  it('sem próximo contato, o dono recebe a tarefa no dia da volta, às 9h de Brasília', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }) });
    await clicar(botao('15 dias'));
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    const { leadPatch } = commitContractPatch.mock.calls[0][0];
    expect(leadPatch.nextFollowUp.toISOString()).toBe('2026-12-25T12:00:00.000Z');
    expect(leadPatch).toMatchObject({ currentContractStatus: 'trancado', nextFollowUpNote: 'Volta do trancamento', nextFollowUpOwnerId: null });
  });

  it('com próximo contato marcado, não mexe nele', async () => {
    await montar({ contract: contrato({ trancamentoRegra: regra }), leadExtra: { nextFollowUp: D(2026, 12, 12, 10), nextFollowUpType: 'Ligação' } });
    await clicar(botao('Sem dia marcado'));
    await clicar(botao('Viagem'));
    await clicar(botao('Trancar'));
    expect(commitContractPatch.mock.calls[0][0].leadPatch).toEqual({ currentContractStatus: 'trancado' });
  });
});

describe('Mudar a volta e desfazer', () => {
  const trancado = (extra) => contrato({
    status: 'trancado', pausedAt: D(2026, 11, 30), pauseReason: 'Viagem', trancamentoRegra: regra,
    voltaDia: '2026-12-30', voltaTipo: 'data', adiamento: { dias: 30, ids: ['t1'] }, ...extra,
  });
  const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 2', valorCentavos: 14900, vencimento: '2027-01-14', status: 'aberto' };

  it('mudar a volta move as parcelas adiadas pela diferença', async () => {
    await montar({ contract: trancado(), action: 'mudarVolta', titulos: [t1] });
    expect(travado('Mudar a volta')).toBe(true);
    await digitar(document.getElementById('volta-dia'), '2027-01-09');
    await clicar(botao('Mudar a volta'));
    const { contractPatch, titulosAdiados, interactionText, registro } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch).toEqual({ voltaDia: '2027-01-09', voltaTipo: 'data', adiamento: { dias: 40, ids: ['t1'] } });
    expect(titulosAdiados).toEqual([{ id: 't1', de: '2027-01-14', para: '2027-01-24', trocasVencimento: [] }]);
    expect(interactionText).toContain('Volta do trancamento mudada de 30/12/2026 para 09/01/2027 — Plano Clube+ Start.');
    expect(registro.acao).toBe('mudarVolta');
  });

  it('desfazer pede o motivo e devolve tudo como antes', async () => {
    await montar({ appUser: gestor, contract: trancado(), action: 'desfazer', titulos: [t1] });
    expect(travado('Desfazer')).toBe(true);
    await digitar(document.getElementById('tranca-desfazer-motivo'), 'Lançado no contrato errado');
    await clicar(botao('Desfazer'));
    const { contractPatch, leadPatch, titulosAdiados, interactionText, registro } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch).toEqual({ status: 'ativo', pausedAt: null, pauseReason: null, voltaDia: null, voltaTipo: null, pauseNote: null, adiamento: null });
    expect(leadPatch).toEqual({ currentContractStatus: 'ativo' });
    expect(titulosAdiados).toEqual([{ id: 't1', de: '2027-01-14', para: '2026-12-15', trocasVencimento: [] }]);
    expect(interactionText).toContain('Trancamento desfeito — Plano Clube+ Start.');
    expect(interactionText.endsWith('Motivo: Lançado no contrato errado.')).toBe(true);
    expect(registro).toMatchObject({ acao: 'desfazerTrancamento', motivo: 'Lançado no contrato errado' });
  });

  it('reativar antes da volta ajusta as parcelas adiadas aos dias parados', async () => {
    await montar({ contract: trancado(), action: 'reativar', titulos: [t1] });
    await clicar(botao('Confirmar reativação'));
    const { contractPatch, titulosAdiados } = commitContractPatch.mock.calls[0][0];
    expect(contractPatch).toMatchObject({ status: 'ativo', voltaDia: null, adiamento: null, pausedDaysTotal: 10 });
    expect(titulosAdiados).toEqual([{ id: 't1', de: '2027-01-14', para: '2026-12-25', trocasVencimento: [] }]);
  });
});

describe('Reativar com a regra do contrato', () => {
  it('nunca bloqueia, e registra quanto passou do limite', async () => {
    const trancado = contrato({ status: 'trancado', pausedAt: D(2026, 11, 20), trancamentoRegra: regra, pausedDaysTotal: 80, pauseHistory: [{}] });
    await montar({ contract: trancado, action: 'reativar' });
    expect(texto()).toContain('Passou 10 dias do limite de trancamento.');
    expect(botao('Confirmar reativação').disabled).toBe(false);
    await clicar(botao('Confirmar reativação'));
    const { interactionText } = commitContractPatch.mock.calls[0][0];
    expect(interactionText.endsWith('Passou 10 dias do limite de trancamento.')).toBe(true);
    expect(contractEventOf(interactionText)).toMatchObject({ kind: 'reativacao' });
  });

  it('dentro do limite, o texto é o de antes', async () => {
    const trancado = contrato({ status: 'trancado', pausedAt: D(2026, 11, 30), trancamentoRegra: regra, pausedDaysTotal: 30, pauseHistory: [{}] });
    await montar({ contract: trancado, action: 'reativar' });
    expect(texto()).not.toContain('do limite');
    await clicar(botao('Confirmar reativação'));
    expect(commitContractPatch.mock.calls[0][0].interactionText).not.toContain('limite');
  });
});
