// @vitest-environment jsdom
// A aba Contratos com o clique de verdade: o menu dos três pontinhos, cada ação
// no contrato certo, e a setinha dos contratos anteriores (24/12/2026). O desenho
// do Stronilead e o da STRONIX Gestão passam pelos mesmos testes: a regra é uma.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, storage: {} }));
const { ContractsTab } = await import('../../components/profile/contracts/ContractsTab.jsx');
const { ContratosDaFicha } = await import('../../views/ficha/ContratosDaFicha.jsx');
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
let Aba = ContractsTab;
async function montar(contratos, extra = {}) {
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  const ultimo = contratos[contratos.length - 1];
  await act(async () => {
    root.render(h(Aba, {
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

describe.each([['Stronilead', ContractsTab], ['STRONIX Gestão', ContratosDaFicha]])('%s', (_, Componente) => {
  beforeEach(() => { Aba = Componente; });

  describe('os três pontinhos do contrato ativo', () => {
    it('Renovar fica fora do menu, e as outras ações, dentro', async () => {
      await montar([antigo, atual]);
      expect(botao('Trancar')).toBeUndefined();
      await act(async () => { botao('Renovar contrato').click(); });
      expect(f.onRenew).toHaveBeenCalledTimes(1);
      await abrir();
      expect(itens()).toEqual(['Corrigir contrato', 'Trancar', 'Transferir', 'Mudar validade', 'Cancelar contrato']);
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
      // No Stronilead ninguém muda a validade: a permissão é só da Gestão.
      const naGestao = Componente === ContratosDaFicha;
      expect(itens()).toEqual(['Corrigir contrato', naGestao && 'Mudar validade', 'Cancelar renovação'].filter(Boolean));
      await escolher('Cancelar renovação');
      expect(f.onContractAction).toHaveBeenLastCalledWith('cancelar', proximo);
      if (!naGestao) return;
      await abrir('Mais ações do próximo contrato');
      await escolher('Mudar validade');
      expect(f.onContractAction).toHaveBeenLastCalledWith('darDias', proximo);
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
      const linha = document.querySelector('button[aria-expanded]:not([aria-haspopup])');
      expect(linha.textContent).toMatch(/^MensalTerminou em \d{2}\/\d{2}\/\d{4}$/);
      expect(document.body.textContent).not.toContain('600,00');
      await act(async () => { linha.click(); });
      expect(linha.getAttribute('aria-expanded')).toBe('true');
      expect(document.getElementById(linha.getAttribute('aria-controls')).textContent.replaceAll('\u00a0', ' ')).toContain('R$ 600,00');
      await act(async () => { linha.click(); });
      expect(document.body.textContent).not.toContain('600,00');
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
});

describe('só na STRONIX Gestão', () => {
  beforeEach(() => { Aba = ContratosDaFicha; });
  const lead = { id: 'L', status: 'Agendado' };
  const passe = { id: 'fp', leadId: 'L', kind: 'aulas', typeName: 'Passe de 2 aulas', modalidadeName: 'Funcional', total: 2, aulas: 1, status: 'correndo', contractAtStart: null, startsAt: dia(-1), endsAt: dia(20) };
  const aula = { id: 'a1', freepassId: 'fp', status: 'agendada', scheduledFor: dia(2) };

  it('o lead sem contrato lança o freepass por aqui', async () => {
    const onLaunchFreepass = vi.fn();
    await montar([{}], { lead, leadContracts: [], isClient: false, canFreepass: true, onLaunchFreepass });
    expect(document.body.textContent).toContain('Ainda sem contrato');
    await act(async () => { botao('Lançar freepass').click(); });
    expect(onLaunchFreepass).toHaveBeenCalledTimes(1);
  });

  it('o lead em Perda não lança, e quem só lê também não', async () => {
    await montar([{}], { lead: { ...lead, status: 'Perda' }, leadContracts: [], isClient: false, canFreepass: true, onLaunchFreepass: vi.fn() });
    expect(botao('Lançar freepass')).toBeUndefined();
    expect(document.body.textContent).toContain('Reative o lead');
    await act(async () => { root.unmount(); });
    await montar([{}], { lead, leadContracts: [], isClient: true, isReadOnly: true });
    expect(botao('Matricular agora')).toBeUndefined();
  });

  it('o freepass remarca a aula certa, agenda a vaga que falta e encerra', async () => {
    const g = { onRemarcarAula: vi.fn(), onAgendarAula: vi.fn(), onEndFreepass: vi.fn() };
    await montar([{}], { lead, leadContracts: [], isClient: false, canFreepass: true, canSchedule: true, freepasses: [passe], leadAulas: [aula], ...g });
    await act(async () => { document.querySelector('button[aria-label="Remarcar a aula 1"]').click(); });
    expect(g.onRemarcarAula).toHaveBeenCalledWith(aula, { number: 1, taken: [] });
    await act(async () => { botao('Agendar a aula 2').click(); });
    expect(g.onAgendarAula).toHaveBeenCalledWith(passe);
    await act(async () => { botao('Encerrar freepass').click(); });
    expect(g.onEndFreepass).toHaveBeenCalledWith(passe);
  });

  it('o contrato vencido oferece Nova matrícula e, no menu, só Mudar validade', async () => {
    await montar([antigo]);
    expect(document.body.textContent).toContain('Vencido');
    await act(async () => { botao('Nova matrícula').click(); });
    expect(f.onEnroll).toHaveBeenCalledTimes(1);
    await abrir();
    expect(itens()).toEqual(['Mudar validade']);
    await escolher('Mudar validade');
    expect(f.onContractAction).toHaveBeenLastCalledWith('darDias', antigo);
  });
});
