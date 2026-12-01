// @vitest-environment jsdom
// O adicional de modalidade no Corrigir (spec 2026-11-30-adicional-de-modalidade,
// "O Corrigir"): o modal parte da parte do PLANO (sem contar o adicional em
// dobro), mostra os adicionais do contrato e os que o plano aceita, avisa do que
// o plano não aceita mais sem tirar sozinho e grava o que sobra.
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { ContractEditModal } = await import('../../modals/ContractEditModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d) => new Date(y, m - 1, d);
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MOD = ['faltosos'];
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1', tenantModules: MOD };
const catalogo = [{ id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true }];
const flow = { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] };
const linha = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 9.9, meses: 12, total: 118.8, totalTabela: 118.8 };
const contrato = {
  id: 'k1', leadId: 'l1', planId: 'flow', planName: 'Flow', value: 2878.8, listValue: 2878.8, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 10, 11), endsAt: D(2027, 10, 11), createdAt: D(2026, 10, 9), adicionais: [linha], discountMode: 'nenhum'
};
const lead = { id: 'l1', name: 'Ana Lima', currentContractId: 'k1', currentPlanName: 'Flow', currentContractValue: 2878.8 };

let root = null;
async function montar({ planos = [flow], contract = contrato, adicionais = catalogo, user = appUser, titulos } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(GeneralConfigContext.Provider, { value: { planos, contratos: [contract], adicionais } },
        h(ContractEditModal, { lead, appUser: user, db: {}, contract, titulos, onClose: () => {}, onDone: () => {} }))));
  });
}
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 30, 10, 0)); });
afterAll(() => { vi.useRealTimers(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  vi.clearAllMocks();
});

const texto = (el) => el.textContent.replace(/\s/g, ' ');
const botao = (rotulo) => [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === rotulo) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const campoAdicional = () => document.body.querySelector('input[aria-label="Valor por mês, Musculação"]');
const campoValor = () => [...document.querySelectorAll('input[type="text"]')].find((i) => !i.getAttribute('aria-label'));
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, t) => { await act(async () => { setValor.call(input, t); input.dispatchEvent(new Event('input', { bubbles: true })); }); };
const gravado = () => {
  expect(commitContractPatch).toHaveBeenCalledTimes(1);
  return commitContractPatch.mock.calls[0][0];
};

describe('o Corrigir com adicional', () => {
  it('sem o módulo, fica como era: sem bloco e com o valor gravado', async () => {
    const simples = { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 };
    await montar({ user: { ...appUser, tenantModules: [] }, contract: simples });
    expect(document.body.querySelector('[data-slot="adicional-bloco"]')).toBe(null);
    expect(campoValor().value).toBe('2760,00');
    await clicar(botao('Salvar correção'));
    expect(gravado().contractPatch.value).toBe(2760);
  });

  it('mostra os adicionais do contrato e o valor inicial é o do plano, sem o adicional', async () => {
    await montar();
    expect(campoAdicional().value).toBe('9,90');
    expect(campoValor().value).toBe('2760,00');
    expect(texto(document.body)).toContain('Plano R$ 2.760,00 + adicional R$ 118,80 = total do contrato R$ 2.878,80.');
  });

  it('salvar sem mexer não muda o valor do contrato (o adicional não conta em dobro)', async () => {
    await montar();
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.value).toBe(2878.8);
    expect(w.contractPatch.listValue).toBe(2878.8);
    expect(w.contractPatch.adicionais).toHaveLength(1);
    expect(w.contractPatch.adicionais[0]).toMatchObject({ id: 'ad-musc', valorMensal: 9.9, valorMensalTabela: 9.9, total: 118.8 });
  });

  it('o texto da correção ganha a frase do adicional', async () => {
    await montar();
    await clicar(botao('Salvar correção'));
    expect(gravado().interactionText).toContain('Inclui o adicional Musculação (R$ 9,90 por mês).');
  });

  it('o adicional que o plano não aceita mais fica marcado, com aviso, e o salvar segue liberado', async () => {
    await montar({ planos: [{ ...flow, adicionaisAceitos: [] }] });
    expect(campoAdicional()).not.toBe(null);
    expect(texto(document.body)).toContain('Este plano não aceita Musculação. Tire se ele não vale mais.');
    await clicar(botao('Salvar correção'));
    expect(gravado().contractPatch.adicionais).toHaveLength(1);
  });

  it('o plano fora do catálogo não recebe o aviso de "não aceita"', async () => {
    await montar({ contract: { ...contrato, planId: 'sumiu', planName: 'Antigo' } });
    expect(campoAdicional()).not.toBe(null);
    expect(texto(document.body)).not.toContain('não aceita');
  });

  it('adicional cuja modalidade o plano já traz bloqueia o salvar, com o motivo no rodapé', async () => {
    await montar({ planos: [{ ...flow, modalityIds: ['m-pil', 'm-musc'] }] });
    const msg = 'Musculação já está incluída neste plano. Tire o adicional para seguir.';
    expect(texto(document.body)).toContain(msg);
    expect(botao('Salvar correção').disabled).toBe(true);
    expect(texto(document.querySelector('[data-slot="edit-footer"]'))).toContain(msg);
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(botao('Salvar correção').disabled).toBe(false);
  });

  it('ao tirar o adicional que o plano não oferece mais, o foco vai para o plano', async () => {
    await montar({ planos: [{ ...flow, adicionaisAceitos: [] }] });
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    expect(document.activeElement.tagName).toBe('SELECT');
  });

  it('tirar o adicional e salvar grava o contrato sem ele e com o valor do plano', async () => {
    await montar();
    await clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.adicionais).toEqual([]);
    expect(w.contractPatch.value).toBe(2760);
    expect(w.contractPatch.listValue).toBe(2760);
  });

  it('mudar o preço do adicional pede o motivo, mesmo sem desconto no plano', async () => {
    await montar();
    await digitar(campoAdicional(), '5');
    expect(texto(document.body)).toContain('Motivo do preço do adicional');
    await clicar(botao('Salvar correção'));
    expect(commitContractPatch).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Escolha o motivo do preço do adicional.');
    await clicar(botao('Campanha'));
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.adicionais[0]).toMatchObject({ valorMensal: 5, total: 60 });
    expect(w.contractPatch.value).toBe(2820);
    expect(w.contractPatch.discountReason).toBe('Campanha');
  });

  it('um adicional que o plano aceita e o contrato não tem pode ser incluído', async () => {
    const simples = { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 };
    await montar({ contract: simples });
    expect(campoAdicional()).toBe(null);
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Incluir Musculação')));
    expect(campoAdicional().value).toBe('9,90');
    await clicar(botao('Salvar correção'));
    const w = gravado();
    expect(w.contractPatch.value).toBe(2878.8);
    expect(w.contractPatch.adicionais[0]).toMatchObject({ id: 'ad-musc', total: 118.8 });
  });
});

// As parcelas já geradas (aba Financeiro) não são regeradas pelo Corrigir: o modal só
// avisa, quando o valor total ou os adicionais mudam e o contrato tem parcela viva.
describe('o Corrigir avisa das parcelas já geradas', () => {
  const AVISO = 'As parcelas já geradas continuam com o valor de antes. Ajuste pela aba Financeiro.';
  const parcela = (extra = {}) => ({ id: 't1', contratoId: 'k1', leadId: 'l1', valorCentavos: 239900, status: 'aberto', vencimento: '2026-11-11', ...extra });
  const aviso = () => document.body.querySelector('[data-slot="titulos-aviso"]');
  const tirar = () => clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));

  it('com parcela do contrato e o adicional tirado, o aviso aparece', async () => {
    await montar({ titulos: [parcela()] });
    expect(aviso()).toBe(null);
    await tirar();
    expect(texto(aviso())).toContain(AVISO);
  });

  it('com parcela paga também avisa, e a mudança de valor do plano conta', async () => {
    await montar({ titulos: [parcela({ status: 'pago' })] });
    await digitar(campoValor(), '2700');
    expect(aviso()).not.toBe(null);
  });

  it('o preço do adicional trocado conta como mudança', async () => {
    await montar({ titulos: [parcela()] });
    await digitar(campoAdicional(), '5');
    expect(aviso()).not.toBe(null);
  });

  it('sem mudar o valor nem os adicionais, não avisa (correção só de data)', async () => {
    await montar({ titulos: [parcela()] });
    const data = document.body.querySelector('input[type="date"]');
    await digitar(data, '2026-10-12');
    expect(aviso()).toBe(null);
  });

  it('sem parcela viva do contrato, não avisa', async () => {
    await montar({ titulos: [parcela({ status: 'cancelado' }), parcela({ id: 't2', contratoId: 'outro' })] });
    await tirar();
    expect(aviso()).toBe(null);
  });

  it('sem a lista de títulos, ou sem o módulo, não avisa', async () => {
    await montar({ titulos: null });
    await tirar();
    expect(aviso()).toBe(null);
    await act(async () => { root?.unmount(); });
    document.body.innerHTML = '';
    const simples = { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 };
    await montar({ titulos: [parcela()], user: { ...appUser, tenantModules: [] }, contract: simples });
    await digitar(campoValor(), '2700');
    expect(aviso()).toBe(null);
  });
});
