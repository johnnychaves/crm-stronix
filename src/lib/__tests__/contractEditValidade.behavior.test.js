// @vitest-environment jsdom
// A validade dentro do Corrigir (Johnny, 28/12/2026: "Eu não consigo alterar a
// data de validade de contratos, isso eu uso bastante quando trabalho com meses
// bonus" e, depois, "Coloca em corrigir contrato mesmo"). Só na Gestão e para
// quem tem a permissão.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { contractEventOf } from '../timeline.js';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractEditModal } = await import('../../modals/ContractEditModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'g1', name: 'Johnny', authUid: 'auth-9', role: 'admin', tenantModules: ['faltosos'] };
const consultor = { id: 'c1', name: 'Bruno', authUid: 'auth-1', role: 'consultant', tenantModules: ['faltosos'] };
const plano = { id: 'p1', name: 'Musculação Anual', value: 2400, durationMonths: 12, active: true, order: 1 };
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Musculação Anual', value: 2400, listValue: 2400, durationMonths: 12, status: 'ativo',
  discountMode: 'nenhum', startsAt: D(2026, 4, 26), endsAt: D(2027, 4, 26), createdAt: D(2026, 4, 25), ...extra,
});
const lead = { id: 'l1', name: 'Mariana Couto', currentContractId: 'k1', currentPlanName: 'Musculação Anual', currentContractStatus: 'ativo' };
const parcela = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: 'Parcela 1', ordem: 0, status: 'aberto', vencimento: '2027-01-10', valorCentavos: 240000 };

let root = null;
async function montar({ contract = contrato(), user = gestor, titulos = [parcela] } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos: [plano], contratos: [contract] } },
      h(ContractEditModal, { lead, appUser: user, db: {}, contract, titulos, onClose: () => {}, onDone: () => {} }))));
  });
}
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 4, 15)); });
afterAll(() => { vi.useRealTimers(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.clearAllMocks();
});

const texto = () => document.body.textContent.replace(/\s/g, ' ');
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const digitar = async (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const campoValidade = () => document.getElementById('corrigir-validade');
const campoValor = () => document.querySelector('input[aria-label="Valor do plano"]');
const travado = () => botao('Salvar correção').getAttribute('aria-disabled') === 'true';
const salvar = () => clicar(botao('Salvar correção'));
const gravado = () => commitContractPatch.mock.calls.at(-1)[0];

describe('a validade no Corrigir', () => {
  it('dá um mês bônus num toque e grava só a validade', async () => {
    await montar();
    expect(campoValidade().value).toBe('2027-04-26');
    expect(texto()).toContain('Nada mudou ainda.');
    expect(travado()).toBe(true);
    await clicar(botao('+1 mês'));
    expect(campoValidade().value).toBe('2027-05-26');
    expect(texto()).toContain('As parcelas não mudam.');
    expect(texto()).toContain('Escolha o motivo.');
    expect(travado()).toBe(true);
    await clicar(botao('Mês bônus'));
    await salvar();
    const args = gravado();
    expect(args.contractPatch).toMatchObject({ endsAt: D(2027, 5, 26), diasAjustados: 30 });
    // Preço, plano, início e parcelas ficam como estavam.
    expect(Object.keys(args.contractPatch).sort()).toEqual(['diasAjustados', 'diasDados', 'endsAt']);
    expect(args.titulosCorrigidos).toBeUndefined();
    expect(args.leadPatch.currentContractEndsAt).toEqual(D(2027, 5, 26));
    expect(args.registro).toMatchObject({ acao: 'darDias', motivo: 'Mês bônus' });
    expect(toast.success).toHaveBeenCalledWith('O contrato agora vai até 26/05/2027.');
  });

  it('tocar de novo no atalho desfaz a escolha', async () => {
    await montar();
    await clicar(botao('+1 mês'));
    await clicar(botao('+1 mês'));
    expect(campoValidade().value).toBe('2027-04-26');
    expect(travado()).toBe(true);
  });

  it('aceita qualquer data, também antes do fim de hoje, e a falha fica na janela', async () => {
    await montar();
    expect([campoValidade().min, campoValidade().max]).toEqual(['2026-12-04', '2028-04-26']);
    await digitar(campoValidade(), '2026-12-01');
    await clicar(botao('Correção'));
    expect(texto()).toContain('A nova data precisa ser a partir de 04/12/2026.');
    expect(travado()).toBe(true);
    await digitar(campoValidade(), '2027-04-16');
    expect(texto()).toContain('10 dias a menos.');
    commitContractPatch.mockRejectedValueOnce(new Error('sem rede'));
    await salvar();
    expect(document.querySelector('[role="alert"]')).toBeTruthy();
    await salvar();
    expect(gravado().contractPatch).toMatchObject({ endsAt: D(2027, 4, 16), diasAjustados: -10 });
  });

  it('junto com outra correção grava as duas de uma vez, uma linha só na ficha', async () => {
    await montar();
    await digitar(document.getElementById('corrigir-inicio'), '2026-05-01');
    expect(campoValidade().value).toBe('2027-05-01');
    await clicar(botao('+1 mês'));
    await clicar(botao('Mês bônus'));
    await salvar();
    expect(commitContractPatch).toHaveBeenCalledTimes(1);
    const args = gravado();
    expect(args.contractPatch).toMatchObject({ startsAt: D(2026, 5, 1), endsAt: D(2027, 6, 1), value: 2400, diasAjustados: 31 });
    expect(args.leadPatch.currentContractEndsAt).toEqual(D(2027, 6, 1));
    expect(args.registro).toMatchObject({ acao: 'corrigir', motivo: 'Mês bônus' });
    expect(args.interactionText).toContain('O término vai de 01/05/2027 para 01/06/2027.');
    expect(contractEventOf({ type: 'contract', text: args.interactionText })?.kind)
      .toBe(contractEventOf({ type: 'contract', text: args.interactionText.split(' Validade mudada')[0] })?.kind);
  });

  it('o contrato importado, sem plano, muda só a validade e fica com o valor dele', async () => {
    await montar({ contract: contrato({ planId: null, value: 0, listValue: null, durationMonths: null, endsAt: D(2027, 1, 20) }), titulos: [] });
    expect(campoValidade().value).toBe('2027-01-20');
    await clicar(botao('+2 meses'));
    await clicar(botao('Mês bônus'));
    await salvar();
    expect(gravado().contractPatch.endsAt).toEqual(D(2027, 3, 20));
    expect(gravado().contractPatch).not.toHaveProperty('value');
  });

  it('no vencido a janela é só a validade, e o contrato volta a valer', async () => {
    await montar({ contract: contrato({ startsAt: D(2025, 11, 20), endsAt: D(2026, 11, 20) }) });
    expect(campoValor()).toBe(null);
    expect(document.getElementById('corrigir-inicio')).toBe(null);
    expect(texto()).toContain('Escolha a nova data.');
    await clicar(botao('+1 mês'));
    await clicar(botao('Mês bônus'));
    await salvar();
    expect(gravado().contractPatch.endsAt).toEqual(D(2026, 12, 20));
  });

  it('o recorrente ganha dias, mas não termina antes por aqui', async () => {
    await montar({ contract: contrato({ recorrenciaRegra: { renova: true, avisoDias: 30 }, recorrencia: { status: 'ativa' } }) });
    await digitar(campoValidade(), '2027-04-16');
    await clicar(botao('Correção'));
    expect(travado()).toBe(true);
    await clicar(botao('+1 mês'));
    expect(travado()).toBe(false);
  });

  it('sem a permissão, e no Stronilead, a validade não aparece', async () => {
    await montar({ user: consultor });
    expect(campoValidade()).toBe(null);
    expect(botao('+1 mês')).toBeUndefined();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ user: { ...gestor, tenantModules: [] } });
    expect(botao('+1 mês')).toBeUndefined();
    expect(travado()).toBe(false);
  });
});
