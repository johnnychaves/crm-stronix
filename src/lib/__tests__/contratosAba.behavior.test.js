// @vitest-environment jsdom
// A aba Contratos com o clique de verdade: o menu dos três pontinhos, cada ação
// no contrato certo, e a setinha dos contratos anteriores (24/12/2026).
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, storage: {} }));
const { ContractsTab } = await import('../../components/profile/contracts/ContractsTab.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
beforeAll(() => {
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
});

const dia = (n) => new Date(Date.now() + n * 86400000);
const antigo = { id: 'k0', leadId: 'L', planName: 'Mensal', value: 600, durationMonths: 6, status: 'ativo', startsAt: dia(-400), endsAt: dia(-201), createdAt: dia(-400), consultantName: 'Bia' };
const atual = { id: 'k1', leadId: 'L', planName: 'Start', value: 1200, durationMonths: 12, status: 'ativo', startsAt: dia(-200), endsAt: dia(165), createdAt: dia(-200), consultantName: 'Ana' };
const proximo = { id: 'k2', leadId: 'L', planName: 'Flow', value: 1500, durationMonths: 12, status: 'ativo', renewedFromId: 'k1', seamless: true, startsAt: dia(166), endsAt: dia(531), createdAt: dia(-1), consultantName: 'Ana' };
const f = { onEnroll: vi.fn(), onRenew: vi.fn(), onEditContract: vi.fn(), onContractAction: vi.fn(), onActivate: vi.fn() };

let root = null;
async function montar(contratos, extra = {}) {
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  const ultimo = contratos[contratos.length - 1];
  await act(async () => {
    root.render(h(ContractsTab, {
      lead: { id: 'L', status: 'Venda', currentContractId: ultimo.id }, leadContracts: contratos, firstName: 'Rafa', isClient: true, isReadOnly: false, loading: false,
      contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30], freepassOn: true, pode: { transferir: true, darDias: true }, ...f, ...extra,
    }));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; vi.clearAllMocks(); });
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
const itens = () => [...document.querySelectorAll('[role=menuitem]')].map((i) => i.textContent.trim());
const pontinhos = (rotulo = 'Mais ações do contrato') => document.querySelector(`button[aria-label="${rotulo}"]`);
async function abrir(rotulo) {
  const b = pontinhos(rotulo);
  await act(async () => { b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
}
async function escolher(nome) {
  const item = [...document.querySelectorAll('[role=menuitem]')].find((i) => i.textContent.trim() === nome);
  await act(async () => { item.click(); });
  await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
}

describe('os três pontinhos do contrato ativo', () => {
  it('Renovar fica fora do menu, e as outras ações, dentro', async () => {
    await montar([antigo, atual]);
    expect(botao('Trancar')).toBeUndefined();
    await act(async () => { botao('Renovar contrato').click(); });
    expect(f.onRenew).toHaveBeenCalledTimes(1);
    await abrir();
    expect(itens()).toEqual(['Corrigir contrato', 'Trancar', 'Transferir', 'Dar dias', 'Cancelar contrato']);
  });

  it('cada item age no contrato em uso, depois de o menu fechar', async () => {
    await montar([antigo, atual]);
    await abrir();
    await escolher('Trancar');
    expect(itens()).toEqual([]);
    expect(f.onContractAction).toHaveBeenCalledWith('trancar', atual);
    await abrir();
    await escolher('Corrigir contrato');
    expect(f.onEditContract).toHaveBeenCalledWith(atual);
    expect(document.activeElement).toBe(pontinhos());
  });

  it('com a renovação marcada, cada menu mexe no seu contrato', async () => {
    await montar([atual, proximo]);
    expect(botao('Renovar contrato')).toBeUndefined();
    await abrir();
    expect(itens()).toEqual(['Trancar', 'Cancelar contrato']);
    await escolher('Cancelar contrato');
    expect(f.onContractAction).toHaveBeenLastCalledWith('cancelar', atual);
    await abrir('Mais ações do próximo contrato');
    expect(itens()).toEqual(['Corrigir contrato', 'Cancelar renovação']);
    await escolher('Cancelar renovação');
    expect(f.onContractAction).toHaveBeenLastCalledWith('cancelar', proximo);
  });

  it('quem só lê não tem botão nem pontinhos, mas abre os anteriores', async () => {
    await montar([antigo, atual], { isReadOnly: true });
    expect(botao('Renovar contrato')).toBeUndefined();
    expect(pontinhos()).toBeNull();
    expect(document.querySelectorAll('button[aria-expanded]')).toHaveLength(1);
  });
});

describe('os contratos anteriores', () => {
  it('a linha abre e fecha pela setinha', async () => {
    await montar([antigo, atual]);
    const linha = document.querySelector('h4 button[aria-expanded]');
    expect(linha.textContent).toMatch(/^MensalTerminou em \d{2}\/\d{2}\/\d{4}$/);
    expect(document.body.textContent).not.toContain('R$ 600,00');
    await act(async () => { linha.click(); });
    expect(linha.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(linha.getAttribute('aria-controls')).textContent).toContain('R$ 600,00');
    await act(async () => { linha.click(); });
    expect(document.body.textContent).not.toContain('R$ 600,00');
  });
});

describe('o pagamento no contrato ativo', () => {
  it('aparece com as parcelas lidas e some sem o Financeiro', async () => {
    const titulos = [{ id: 't1', contratoId: 'k1', status: 'pago', vencimento: '2020-01-10' }, { id: 't2', contratoId: 'k1', status: 'aberto', vencimento: '2020-02-10' }];
    await montar([atual], { titulos });
    expect(document.body.textContent).toContain('1 de 2 parcelas pagas');
    expect(document.body.textContent).toContain('1 parcela vencida');
    await act(async () => { root.unmount(); });
    await montar([atual], { titulos: null });
    expect(document.body.textContent).not.toContain('Pagamento');
  });
});
