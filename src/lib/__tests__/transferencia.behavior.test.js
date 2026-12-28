// @vitest-environment jsdom
// Transferir contrato e Dar dias (Registro geral, fase 2) no
// ContractOutcomeModal de verdade, em jsdom: a escolha de quem recebe (relida
// na hora), todos os dias ou só uma parte, as parcelas, a taxa, a parcela
// vencida que barra, e o Dar dias. As gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const D = (y, m, d, hh = 0) => new Date(y, m - 1, d, hh);
const pedro = { id: 'l2', name: 'Pedro Alves', status: 'Agendado', consultantId: 'c2', consultantAuthUid: 'u2' };

vi.mock('../contractsWrites.js', () => ({ commitContractPatch: vi.fn(async () => {}) }));
vi.mock('../transferenciaWrites.js', () => ({ gravarTransferencia: vi.fn(async () => ({ contratoId: 'kn', parcelasCanceladas: [], origemPatch: {} })) }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: vi.fn((_db, ...p) => ({ path: p.join('/') })),
  getDoc: vi.fn(async () => ({ id: 'l2', exists: () => true, data: () => { const { id: _id, ...resto } = pedro; return resto; } })),
}));
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
vi.mock('../../hooks/useLeadSearch.js', () => ({ useLeadSearch: ({ query }) => ({ candidates: query ? [pedro] : [], loading: false }) }));
const { commitContractPatch } = await import('../contractsWrites.js');
const { gravarTransferencia } = await import('../transferenciaWrites.js');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'g1', name: 'Johnny', authUid: 'auth-9', role: 'admin', tenantModules: ['faltosos'] };
const contrato = (extra) => ({
  id: 'k1', leadId: 'l1', planId: 'p1', planName: 'Musculação Anual', value: 2278.8, durationMonths: 12, status: 'ativo',
  startsAt: D(2026, 4, 26), endsAt: D(2027, 4, 26), createdAt: D(2026, 4, 25), ...extra,
});
const lead = { id: 'l1', name: 'Mariana Couto', currentContractId: 'k1', currentPlanName: 'Musculação Anual', currentContractStatus: 'ativo' };
const titulo = (id, vencimento) => ({ id, leadId: 'l1', contratoId: 'k1', rotulo: `Parcela ${id}`, ordem: 3, status: 'aberto', vencimento, valorCentavos: 18990 });

let root = null;
async function montar({ action = 'transferir', contract = contrato(), titulos = [] } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 4, 15));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { contratos: [contract] } },
      h(ContractOutcomeModal, { lead, appUser: gestor, db: {}, contract, action, titulos, onClose: () => {}, onDone: () => {} }))));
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
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (input, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
};

const escolherPedro = async () => {
  await digitar(document.querySelector('[role="combobox"]'), 'Pedro');
  await act(async () => { document.querySelector('[role="option"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
};
const campo = (rotulo) => [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith(rotulo)).querySelector('input');
const travado = (rotulo) => botao(rotulo).getAttribute('aria-disabled') === 'true';

describe('Transferir contrato', () => {
  it('escolhe quem recebe, mostra o que muda para os dois e grava com o motivo', async () => {
    await montar({ titulos: [titulo('a', '2026-12-10')] });
    expect(texto()).toContain('Mariana tem 143 dias de Musculação Anual, até 26/04/2027');
    expect(travado('Passar 143 dias')).toBe(true);
    await escolherPedro();
    expect(texto()).toContain('Lead · Agendado');
    expect(texto()).toContain('Pedro treina de 04/12/2026 a 26/04/2027, no mesmo plano e sem valor.');
    expect(texto()).toContain('Mariana fica sem este contrato a partir de hoje, e as aulas marcadas liberam a vaga.');
    expect(texto()).toContain('A parcela em aberto');
    expect(texto()).toMatch(/R\$\s189,90, a próxima em 10\/12\/2026/);
    expect(travado('Passar 143 dias')).toBe(true);
    expect(texto()).toContain('Escreva o motivo da transferência.');
    await digitar(document.getElementById('tr-motivo'), 'Mudou de cidade.');
    await clicar(botao('Pedro paga'));
    await clicar(botao('Passar 143 dias'));
    const args = gravarTransferencia.mock.calls[0][0];
    expect(args).toMatchObject({ modo: 'todos', parcelas: 'passam', motivo: 'Mudou de cidade.' });
    expect(args.destinoLead).toMatchObject({ id: 'l2', name: 'Pedro Alves' });
    expect(args.plano).toMatchObject({ problema: null, dias: 143 });
    expect(toast.success).toHaveBeenCalledWith('Contrato transferido para Pedro.');
  });

  it('só uma parte: diz com quanto cada um fica', async () => {
    await montar();
    await escolherPedro();
    await clicar(botao('Só uma parte'));
    expect(travado('Passar os dias')).toBe(true);
    await digitar(campo('Dias que passam'), '60');
    expect(texto()).toContain('Mariana fica com 83 dias, até 25/02/2027');
    expect(texto()).toContain('Pedro treina de 04/12/2026 a 02/02/2027');
    await digitar(document.getElementById('tr-motivo'), 'Dividiu com o irmão.');
    await clicar(botao('Passar 60 dias'));
    expect(gravarTransferencia.mock.calls[0][0]).toMatchObject({ modo: 'parte', plano: { dias: 60 } });
  });

  it('a taxa entra em reais e vira cobrança de quem paga', async () => {
    await montar();
    await escolherPedro();
    await clicar(document.querySelector('[role="switch"]'));
    expect(texto()).toContain('Informe o valor da taxa.');
    await digitar(campo('Valor da taxa'), '5000');
    expect(campo('Valor da taxa').value).toBe('50,00');
    await clicar(botao('Pedro paga'));
    await digitar(document.getElementById('tr-motivo'), 'x');
    await clicar(botao('Passar 143 dias'));
    expect(gravarTransferencia.mock.calls[0][0].taxa).toEqual({ ligada: true, centavos: 5000, quem: 'destino' });
  });

  it('parcela vencida barra e oferece receber', async () => {
    await montar({ titulos: [titulo('v', '2026-11-10')] });
    expect(texto()).toContain('Mariana tem parcela vencida. Para transferir, o contrato precisa estar em dia.');
    expect(texto()).toContain('venceu em 10/11/2026');
    expect(botao('Receber parcela')).toBeTruthy();
    expect(document.querySelector('[role="combobox"]')).toBeNull();
  });

  it('o Esc na busca limpa o que foi digitado e não fecha a janela; o X troca a pessoa', async () => {
    await montar();
    const busca = () => document.querySelector('[role="combobox"]');
    await digitar(busca(), 'Pedro');
    await act(async () => { busca().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    expect(busca().value).toBe('');
    await escolherPedro();
    await clicar(document.querySelector('[aria-label="Trocar a pessoa"]'));
    expect(busca()).toBeTruthy();
    expect(document.activeElement).toBe(busca());
  });
});

// Johnny, 28/12/2026: "Eu não consigo alterar a data de validade de contratos,
// isso eu uso bastante quando trabalho com meses bonus".
describe('Mudar validade', () => {
  it('dá um mês bônus num toque, e grava com o registro', async () => {
    await montar({ action: 'darDias' });
    expect(texto()).toContain('Escolha a nova data.');
    expect(travado('Mudar validade')).toBe(true);
    await clicar(botao('+1 mês'));
    expect(texto()).toContain('26/05/2027');
    expect(texto()).toContain('As parcelas não mudam.');
    expect(texto()).toContain('Escolha o motivo.');
    await clicar(botao('Mês bônus'));
    await clicar(botao('Mudar validade'));
    const args = commitContractPatch.mock.calls[0][0];
    expect(args.contractPatch).toMatchObject({ endsAt: D(2027, 5, 26), diasAjustados: 30 });
    expect(args.registro).toMatchObject({ acao: 'darDias', motivo: 'Mês bônus' });
  });

  it('aceita qualquer data, também antes do fim de hoje, e a falha fica na janela', async () => {
    await montar({ action: 'darDias' });
    await clicar(botao('Escolher a data'));
    await clicar(botao('Correção'));
    expect(travado('Mudar validade')).toBe(true);
    const data = document.querySelector('input[type="date"]');
    expect([data.min, data.max]).toEqual(['2026-12-04', '2028-04-26']);
    await digitar(data, '2026-12-01');
    expect(texto()).toContain('A nova data precisa ser a partir de 04/12/2026.');
    expect(travado('Mudar validade')).toBe(true);
    await digitar(data, '2027-04-16');
    expect(texto()).toContain('10 dias a menos.');
    commitContractPatch.mockRejectedValueOnce(new Error('sem rede'));
    await clicar(botao('Mudar validade'));
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para salvar');
    await clicar(botao('Mudar validade'));
    expect(commitContractPatch.mock.calls[1][0].contractPatch).toMatchObject({ endsAt: D(2027, 4, 16), diasAjustados: -10 });
  });
});
