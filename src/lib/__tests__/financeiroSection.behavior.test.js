// @vitest-environment jsdom
// src/lib/__tests__/financeiroSection.behavior.test.js
// Configurações → Administrativo → Financeiro (spec 2026-12-01-financeiro-c):
// multa, juros e tolerância, cada campo gravado ao sair dele, com o problema
// embaixo e sem gravar o que não passa. A gravação é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../financeiro/configWrites.js', () => ({ gravarConfigFinanceiro: vi.fn(async () => {}) }));
const lidos = vi.hoisted(() => ({ titulos: [] }));
vi.mock('../../hooks/useTitulosFinanceiro.js', async (original) => ({ ...(await original()), useTitulosVencidos: () => ({ titulos: lidos.titulos, erro: false }) }));
const { gravarConfigFinanceiro } = await import('../financeiro/configWrites.js');
const { FinanceiroSection } = await import('../../views/settings/financeiro/FinanceiroSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'g1', name: 'Johnny', role: 'admin' };

let root = null;
async function montar(financeiro, props = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, h(FinanceiroSection, { db: {}, appUser, ...props })))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : undefined;
};
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const sair = async (input) => { await act(async () => { input.focus(); input.blur(); }); };

describe('Configurações → Financeiro', () => {
  it('mostra os valores de agora e o exemplo', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    expect(campo('Multa').value).toBe('2');
    expect(campo('Juros ao mês').value).toBe('1');
    expect(document.querySelector('[data-slot="exemplo"]').textContent)
      .toBe('Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento fica R$ 102,33 (multa de R$ 2,00 e juros de R$ 0,33).');
  });

  it('a nota fiscal mora na Loja: aqui fica só o caminho até ela', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false }, { notaFiscalHref: '/acad/loja/nota-fiscal' });
    expect(document.querySelector('[data-slot="nota-na-loja"] a').getAttribute('href')).toBe('/acad/loja/nota-fiscal');
    expect(campo('CNPJ')).toBeUndefined();
  });

  it('grava o campo ao sair dele, com o número lido', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    await digitar(campo('Multa'), '2,5');
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'multaPercent', valor: 2.5, appUser }));
    expect(toast.success).toHaveBeenCalledWith('Salvo.');
  });

  it('não grava o valor que não passa, e diz o problema', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: false });
    await digitar(campo('Multa'), '25');
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 20.');
  });

  it('sem mudança não grava; vazio grava null', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    await digitar(campo('Juros ao mês'), '');
    await sair(campo('Juros ao mês'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'jurosMesPercent', valor: null }));
  });

  it('sem configuração, diz que o Receber cobra só a parcela', async () => {
    await montar({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: false });
    expect(document.querySelector('[data-slot="exemplo"]').textContent).toBe('Sem multa e sem juros, o Receber cobra só o valor da parcela.');
  });

  it('a leitura que falhou não mostra os campos', async () => {
    await montar({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: true });
    expect(document.body.textContent).toContain('Não deu para ler a configuração do Financeiro. Recarregue a página.');
    expect(document.body.querySelector('input')).toBe(null);
  });
});

describe('Configurações → Financeiro: taxa da maquininha (PR 3)', () => {
  const CFG = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { Pix: 0.99, credito: { 1: 3.2 } }, pronta: true, erro: false };

  it('mostra a taxa de cada forma e de cada vez do crédito', async () => {
    await montar(CFG);
    expect(campo('Pix').value).toBe('0,99');
    expect(campo('Dinheiro').value).toBe('');
    expect(campo('Crédito 1x').value).toBe('3,2');
    expect(campo('Crédito 12x').value).toBe('');
    expect(campo('Crédito 13x')).toBe(undefined);
  });

  it('grava a taxa da forma e a da vez ao sair do campo', async () => {
    await montar(CFG);
    await digitar(campo('Cartão de débito'), '1,2');
    await sair(campo('Cartão de débito'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'taxas.Cartão de débito', valor: 1.2 }));
    await digitar(campo('Crédito 3x'), '4,1');
    await sair(campo('Crédito 3x'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'taxas.credito.3', valor: 4.1 }));
  });

  it('não grava taxa acima de 30, e diz o problema', async () => {
    await montar(CFG);
    await digitar(campo('Pix'), '31');
    await sair(campo('Pix'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 30.');
  });
});

describe('Bloqueio por inadimplência', () => {
  const base = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: false };
  const bloqueio = { ligado: false, dias: 5, recepcao: true, app: true, equipe: true };
  const chave = (titulo) => [...document.querySelectorAll('[role="switch"]')].find((s) => document.getElementById(s.getAttribute('aria-labelledby'))?.textContent === titulo);
  const clicar = (el) => act(async () => { el.click(); });
  const naJanela = (t) => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === t);

  it('nasce desligado, e ligar confirma dizendo quantos ficam bloqueados', async () => {
    lidos.titulos = [{ leadId: 'a', status: 'aberto', vencimento: '2020-01-10', valorCentavos: 1 }, { leadId: 'a', status: 'aberto', vencimento: '2020-02-10', valorCentavos: 1 }];
    await montar({ ...base, bloqueio });
    expect(chave('Desligado').getAttribute('aria-checked')).toBe('false');
    await clicar(chave('Desligado'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Agora mesmo 1 cliente fica bloqueado.');
    await clicar(naJanela('Ligar bloqueio'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'bloqueio.ligado', valor: true }));
  });

  it('desligar também confirma, e cada lugar tem a própria chave', async () => {
    await montar({ ...base, bloqueio: { ...bloqueio, ligado: true } });
    await clicar(chave('Travar aulas no app do aluno'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'bloqueio.app', valor: false }));
    await clicar(chave('Ligado'));
    await clicar(naJanela('Voltar'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledTimes(1);
  });

  it('os dias de folga vão de 0 a 90', async () => {
    await montar({ ...base, bloqueio });
    await digitar(campo('Dias de folga'), '91');
    await sair(campo('Dias de folga'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    await digitar(campo('Dias de folga'), '0');
    await sair(campo('Dias de folga'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'bloqueio.dias', valor: 0 }));
  });
});
