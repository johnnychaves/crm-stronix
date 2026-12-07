// @vitest-environment jsdom
// A venda com o Stronix 2.0 (spec 2026-11-28-contratos-e-configuracoes, seção
// 4): o ContractModal copia a regra de trancamento do plano para o contrato
// (trancamentoRegra, no contractExtra do commitMatricula), na matrícula e na
// renovação, e diz se o plano parcela no cartão. Sem o módulo, nada muda.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitMatricula: vi.fn(async () => {}) }));
const { commitMatricula } = await import('../contractsWrites.js');
const { ContractModal } = await import('../../modals/ContractModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const comModulo = { id: 'u1', name: 'Bruno', authUid: 'auth-1', tenantModules: ['faltosos'] };
const semModulo = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const planos = [
  { id: 'p1', name: 'Clube+ Start', value: 1308, durationMonths: 12, active: true, order: 1, trancamento: { permite: true, maxDias: 90, maxVezes: 2 }, parcelasCartao: 12, comissaoPorVendaCentavos: 3000, percentualMeta: 50 },
  { id: 'p3', name: 'Pilates 2x', value: 500, durationMonths: 6, active: true, order: 3, modalityIds: ['pil', 'mus'], agenda: { pil: { aulasSemana: '2', noApp: true, reposicoes: { quantidade: 2, periodo: 'mes' } }, mus: { aulasSemana: null } } },
  { id: 'p2', name: 'Flex', value: 199, durationMonths: 1, active: true, order: 2 },
];

let root = null;
async function montar(appUser, props, contratos = []) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos } },
      h(ContractModal, { appUser, db: {}, onClose: () => {}, onDone: () => {}, ...props }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const plano = (nome) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes(nome));
const leadNovo = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

describe('a venda com o Stronix 2.0', () => {
  it('a matrícula copia a regra de trancamento do plano e diz que parcela', async () => {
    await montar(comModulo, { lead: leadNovo, mode: 'matricula' });
    expect(document.body.textContent).toContain('Tabela de R$ 1.308,00. Pode parcelar em até 12x no cartão.');
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    expect(commitMatricula.mock.calls[0][0].contractExtra.trancamentoRegra).toEqual({ permite: true, maxDias: 90, maxVezes: 2 });
    expect(commitMatricula.mock.calls[0][0].contractExtra.comissaoRegra).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 });
  });

  it('plano sem os campos novos grava tranca sem limite e diz só à vista', async () => {
    await montar(comModulo, { lead: leadNovo, mode: 'matricula' });
    await clicar(plano('Flex'));
    expect(document.body.textContent).toContain('Tabela de R$ 199,00. Só à vista.');
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].contractExtra.trancamentoRegra).toEqual({ permite: true, maxDias: null, maxVezes: null });
    expect(commitMatricula.mock.calls[0][0].contractExtra.comissaoRegra).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 });
  });

  it('a renovação copia a regra do plano escolhido nela', async () => {
    const inicio = D(2026, 1, 12);
    const fim = D(2027, 1, 12);
    const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p2', planName: 'Flex', value: 199, durationMonths: 1, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio };
    const lead = { id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Flex', currentContractValue: 199, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo' };
    await montar(comModulo, { lead, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, [atual]);
    await clicar(plano('Clube+ Start'));
    await clicar(botao('Confirmar renovação'));
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    expect(commitMatricula.mock.calls[0][0].mode).toBe('renovacao');
    expect(commitMatricula.mock.calls[0][0].contractExtra.trancamentoRegra).toEqual({ permite: true, maxDias: 90, maxVezes: 2 });
    expect(commitMatricula.mock.calls[0][0].contractExtra.comissaoRegra).toEqual({ geraComissao: true, comissaoPorVendaCentavos: 3000, percentualMeta: 50 });
  });

  it('a matrícula copia só as modalidades com agenda, normalizadas; plano sem agenda grava {}', async () => {
    await montar(comModulo, { lead: leadNovo, mode: 'matricula' });
    await clicar(plano('Pilates 2x'));
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].contractExtra.agendaRegra).toEqual({ pil: { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 2, periodo: 'mes' } } });
    commitMatricula.mockClear();
    await clicar(plano('Flex'));
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].contractExtra.agendaRegra).toEqual({});
  });

  it('a renovação copia a agenda do plano de hoje, não a do contrato anterior', async () => {
    const inicio = D(2026, 1, 12);
    const fim = D(2027, 1, 12);
    const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p2', planName: 'Flex', value: 199, durationMonths: 1, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio, agendaRegra: { mus: { aulasSemana: 5, noApp: true, reposicoes: { quantidade: 0, periodo: 'mes' } } } };
    const lead = { id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Flex', currentContractValue: 199, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo' };
    await montar(comModulo, { lead, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, [atual]);
    await clicar(plano('Pilates 2x'));
    await clicar(botao('Confirmar renovação'));
    expect(commitMatricula.mock.calls[0][0].contractExtra.agendaRegra).toEqual({ pil: { aulasSemana: 2, noApp: true, reposicoes: { quantidade: 2, periodo: 'mes' } } });
  });

  it('sem o módulo, o contrato não leva a regra e a frase é a de antes', async () => {
    await montar(semModulo, { lead: leadNovo, mode: 'matricula' });
    expect(document.body.textContent).toContain('Dê um desconto se foi combinado.');
    expect(document.body.textContent).not.toContain('Pode parcelar');
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].contractExtra).not.toHaveProperty('trancamentoRegra');
    expect(commitMatricula.mock.calls[0][0].contractExtra).not.toHaveProperty('comissaoRegra');
    expect(commitMatricula.mock.calls[0][0].contractExtra).not.toHaveProperty('agendaRegra');
  });
});
