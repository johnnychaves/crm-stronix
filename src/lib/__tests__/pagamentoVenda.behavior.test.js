// @vitest-environment jsdom
// A parte Pagamento da venda (spec 2026-11-29-financeiro-do-cliente, seção 2),
// no ContractModal de verdade, em jsdom: a chave Parcelar só no plano que
// parcela, o título único sem parcelar, as parcelas com a soma conferida, a
// entrada que redistribui, o rodapé que pede a soma certa, e nada disso sem o
// módulo. O commitMatricula é um dublê.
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
  { id: 'p1', name: 'Clube+ Start', value: 1308, durationMonths: 12, active: true, order: 1, parcelasCartao: 12 },
  { id: 'p2', name: 'Flex', value: 199, durationMonths: 1, active: true, order: 2 },
];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar(appUser, onDone = () => {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos: [] } },
      h(ContractModal, { appUser, db: {}, onClose: () => {}, onDone, lead, mode: 'matricula' }))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const plano = (nome) => [...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes(nome));
const chave = () => document.body.querySelector('[role="switch"][aria-label="Parcelar"]');
const rodape = () => document.body.querySelector('[data-slot="contract-footer"]');
const valor = (rotulo) => document.body.querySelector(`input[aria-label="Valor da parcela ${rotulo}"]`);
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const escolher = async (sel, v) => { await act(async () => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); }); };
const vezesDe = () => [...document.body.querySelectorAll('label')].find((l) => l.textContent.includes('Em quantas vezes')).querySelector('select');
const trocarValor = async (input, texto) => {
  await act(async () => { input.focus(); setValor.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => { input.blur(); });
};
const titulosGravados = () => commitMatricula.mock.calls[0][0].titulos;

describe('parte Pagamento da venda, com o Stronix 2.0', () => {
  it('sem parcelar, a venda grava um título com o valor inteiro, vencendo no início', async () => {
    await montar(comModulo);
    expect(corpo()).toContain('Pagamento');
    expect(chave()).toBeTruthy();
    expect(corpo()).toContain('Um título de R$ 1.308,00, vencendo em 10/12/2026, o início do contrato.');
    await clicar(botao('Confirmar matrícula'));
    expect(titulosGravados()).toEqual([{ ordem: 0, rotulo: 'Parcela única', valorCentavos: 130800, vencimento: '2026-12-10' }]);
    expect(commitMatricula.mock.calls[0][0].contractExtra.parcelasRegra).toBe(12);
  });

  it('o plano à vista não mostra a chave', async () => {
    await montar(comModulo);
    await clicar(plano('Flex'));
    expect(chave()).toBeNull();
    expect(corpo()).toContain('Este contrato é só à vista.');
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].contractExtra.parcelasRegra).toBe(1);
  });

  it('parcelando, a soma bate, a entrada redistribui e as parcelas vão para a gravação', async () => {
    await montar(comModulo);
    await clicar(chave());
    const vezes = vezesDe();
    expect([...vezes.options].map((o) => o.value)).toEqual(['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    await escolher(vezes, '3');
    expect(corpo()).toContain('bate com o contrato');
    expect(valor('1 de 3')).toBeTruthy();
    await trocarValor(valor('1 de 3'), '300,00');
    expect(valor('Entrada').value).toBe('300,00');
    expect(valor('1 de 2').value).toBe('504,00');
    expect(corpo()).toContain('bate com o contrato');
    await clicar(botao('Confirmar matrícula'));
    expect(titulosGravados()).toEqual([
      { ordem: 0, rotulo: 'Entrada', valorCentavos: 30000, vencimento: '2026-12-10' },
      { ordem: 1, rotulo: '1 de 2', valorCentavos: 50400, vencimento: '2027-01-10' },
      { ordem: 2, rotulo: '2 de 2', valorCentavos: 50400, vencimento: '2027-02-10' },
    ]);
  });

  it('a soma que não bate trava o Confirmar e o rodapé diz por quê', async () => {
    await montar(comModulo);
    await clicar(chave());
    await escolher(vezesDe(), '2');
    await trocarValor(valor('2 de 2'), '100,00');
    expect(corpo()).toContain('faltam R$ 554,00');
    expect(rodape().textContent).toContain('A soma das parcelas não bate com o valor do contrato.');
    expect(botao('Confirmar matrícula').disabled).toBe(true);
  });
  it('valor com mais de duas casas não vira outro valor: volta ao de antes com o aviso', async () => {
    await montar(comModulo);
    await clicar(chave());
    await escolher(vezesDe(), '2');
    expect(valor('1 de 2').value).toBe('654,00');
    await trocarValor(valor('1 de 2'), '1,234');
    expect(valor('1 de 2').value).toBe('654,00');
    expect(corpo()).toContain('bate com o contrato');
    const aviso = document.getElementById(valor('1 de 2').getAttribute('aria-describedby'));
    expect(aviso.textContent).toBe('Valor não aceito: use reais com no máximo duas casas depois da vírgula.');
  });
});

describe('sem o módulo', () => {
  it('a parte Pagamento não aparece e a venda não manda títulos', async () => {
    await montar(semModulo);
    expect(chave()).toBeNull();
    expect(corpo()).not.toContain('Soma das parcelas');
    await clicar(botao('Confirmar matrícula'));
    expect(commitMatricula.mock.calls[0][0].titulos).toBeNull();
    expect(commitMatricula.mock.calls[0][0].contractExtra).not.toHaveProperty('parcelasRegra');
  });
});

describe('Confirmar e receber agora (PR 2)', () => {
  it('só aparece com título a gravar, e o de sempre fica ao lado', async () => {
    await montar(comModulo);
    expect(botao('Confirmar e receber agora')).toBeTruthy();
    expect(botao('Confirmar matrícula')).toBeTruthy();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar(semModulo);
    expect(botao('Confirmar e receber agora')).toBeNull();
    expect(botao('Confirmar matrícula')).toBeTruthy();
  });

  it('grava a venda e troca o modal pelo Receber da primeira parcela; o onDone espera o Receber fechar', async () => {
    const onDone = vi.fn();
    commitMatricula.mockResolvedValueOnce({
      contractId: 'k1',
      titulos: [
        { id: 't2', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 2', ordem: 1, valorCentavos: 65400, vencimento: '2027-01-10', status: 'aberto' },
        { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '1 de 2', ordem: 0, valorCentavos: 65400, vencimento: '2026-12-10', status: 'aberto' },
      ],
    });
    await montar(comModulo, onDone);
    await clicar(botao('Confirmar e receber agora'));
    expect(commitMatricula).toHaveBeenCalledTimes(1);
    expect(corpo()).toContain('Clube+ Start');
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    // O primeiro título vem marcado e o segundo, em aberto, aparece na lista.
    const caixa = (rotulo) => {
      const l = [...document.body.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
      return l ? document.getElementById(l.htmlFor) : null;
    };
    expect(caixa('Parcela 1 de 2').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 2 de 2').getAttribute('aria-checked')).toBe('false');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(document.body.querySelector('[data-slot="dialog-close"]'));
    expect(onDone).toHaveBeenCalledWith({ stale: false });
  });

  it('o Confirmar matrícula segue fechando na hora', async () => {
    const onDone = vi.fn();
    commitMatricula.mockResolvedValueOnce({ contractId: 'k1', titulos: [{ id: 't1', ordem: 0, rotulo: 'Parcela única', valorCentavos: 130800, vencimento: '2026-12-10', status: 'aberto' }] });
    await montar(comModulo, onDone);
    await clicar(botao('Confirmar matrícula'));
    expect(onDone).toHaveBeenCalledWith({ stale: false });
    expect(document.body.querySelector('[data-slot="receber"]')).toBeNull();
  });
});

