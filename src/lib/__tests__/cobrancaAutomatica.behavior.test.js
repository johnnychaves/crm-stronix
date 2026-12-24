// @vitest-environment jsdom
// O cartão "Cobrança automática" da aba Financeiro da ficha (STRONIX Pay): a
// situação, quem vê cada ação, o Tentar agora, o aviso prévio de 30 dias e a
// renovação. O servidor é dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({}));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
vi.mock('../pay/chamarPay.js', () => ({ chamarPay: vi.fn(async () => ({ resultado: 'pago' })), cancelarLinksDasParcelas: vi.fn() }));
const { chamarPay } = await import('../pay/chamarPay.js');
const { FinanceiroTab } = await import('../../components/profile/financeiro/FinanceiroTab.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const AGORA = new Date(Date.UTC(2027, 2, 24, 15, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const base = { tenantId: 'acad', tenantModules: ['faltosos'], tenantPay: { ligado: true } };
const gestor = { ...base, id: 'g1', name: 'Johnny', role: 'admin' };
const semCancelar = { ...base, id: 'c1', name: 'Bia', role: 'consultant', acesso: { perfilId: 'p', atende: true, permissoes: ['tela.financeiro', 'fin.receber'] } };
const VISA = { bandeira: 'Visa', final: '4242', venceEm: '2029-08', titular: null };
const contrato = (recorrencia, extra = {}) => ({ id: 'k1', planName: 'Clube+ Flow', status: 'ativo', createdAt: new Date(2027, 0, 24), endsAt: new Date(Date.UTC(2028, 0, 24, 12)), recorrenciaRegra: { renova: true, avisoDias: 30 }, recorrencia, ...extra });
const p = (n, vencimento, status = 'aberto') => ({ id: `t${n}`, contratoId: 'k1', ordem: n, rotulo: `${n} de 12`, valorCentavos: 27390, vencimento, status, ...(status === 'pago' ? { recebimento: { valorCentavos: 27390, forma: 'Cartão de crédito', data: vencimento } } : {}) });
const TITULOS = [p(1, '2027-01-24', 'pago'), p(2, '2027-02-24', 'pago'), p(3, '2027-03-28'), p(4, '2027-04-20'), p(5, '2027-05-24')];

let root = null;
async function montar(c, { appUser = gestor, titulos = TITULOS } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(FinanceiroTab, { titulos, contratos: [c], db: {}, lead, appUser, agora: AGORA })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.clearAllMocks();
});
const cartao = () => document.querySelector('[data-slot="cobranca-automatica"]');
const dialogo = () => document.querySelector('[role="dialog"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
async function peloMenu(nome) {
  const gatilho = cartao().querySelector('[aria-label="Mais ações da cobrança automática"]');
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await clicar([...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.trim() === nome));
  await esperar();
}

describe('Cobrança automática na ficha', () => {
  it('em dia: o cartão, a próxima cobrança, quantas foram pagas e o fim do plano', async () => {
    await montar(contrato({ status: 'ativa', cartaoId: 'c', cartao: VISA }));
    const t = cartao().textContent;
    expect(t).toContain('Cobrança automática ligada');
    expect(t).toContain('Todo dia 28, no Visa final 4242.');
    expect(t).toMatch(/28\/03, R\$\s?273,90/);
    expect(t).toContain('2 de 5');
    expect(t).toContain('08/2029');
    expect(t).toContain('Renova em 24/01/2028');
    expect(botao('Trocar cartão')).toBeTruthy();
    expect(botao('Cobrar agora')).toBeNull(); // nada venceu ainda
  });

  it('contrato sem recorrência não ganha o cartão, nem o de recorrência sem o Pay ligado', async () => {
    await montar({ ...contrato(null), recorrenciaRegra: undefined });
    expect(cartao()).toBeNull();
    await act(async () => { root.unmount(); });
    await montar(contrato(null), { appUser: { ...gestor, tenantPay: null } });
    expect(cartao()).toBeNull();
  });

  it('sem cartão: pede o cadastro', async () => {
    await montar(contrato(null));
    expect(cartao().textContent).toContain('Falta o cartão');
    expect(botao('Cadastrar cartão')).toBeTruthy();
  });

  it('recusado: mostra as tentativas, e o Tentar agora conta o que o banco respondeu', async () => {
    const rec = { status: 'recusada', cartaoId: 'c', cartao: VISA, tentativa: { tituloId: 't3', n: 1, em: '2027-03-23', proximaEm: '2027-03-26', motivo: 'Sem limite no cartão' } };
    await montar(contrato(rec), { titulos: [p(3, '2027-03-23'), p(4, '2027-04-20')] });
    expect(cartao().textContent).toContain('Sem limite no cartão. Tenta de novo em 26/03.');
    expect(cartao().textContent).toContain('Entra em Clientes bloqueados');
    chamarPay.mockResolvedValueOnce({ resultado: 'recusado' });
    await clicar(botao('Tentar agora'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-cobrar', { contratoId: 'k1' });
    expect(toast.warning).toHaveBeenCalledWith('O banco recusou de novo.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('o aviso prévio pede o motivo e mostra o último dia e o que ainda será cobrado', async () => {
    await montar(contrato({ status: 'ativa', cartaoId: 'c', cartao: VISA }));
    await peloMenu('Aviso prévio de 30 dias');
    const t = dialogo().textContent;
    expect(t).toContain('23/04/2027');
    expect(t).toMatch(/2 parcelas, R\$\s?547,80/);
    expect(t).toContain('sem multa');
    expect(botao('Começar o aviso prévio').getAttribute('aria-disabled')).toBe('true');
    await clicar([...dialogo().querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Mudou de cidade') || r.closest('label')?.textContent.includes('Mudou de cidade')));
    await clicar(botao('Começar o aviso prévio'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-sair', { contratoId: 'k1', sair: true, motivo: 'Mudou de cidade' });
    expect(dialogo()).toBeNull();
  });

  it('desliga a renovação; a recusa do servidor fica na janela', async () => {
    await montar(contrato({ status: 'ativa', cartaoId: 'c', cartao: VISA }));
    await peloMenu('Não renovar');
    chamarPay.mockRejectedValueOnce(new Error('Esse contrato já acabou.'));
    await clicar(botao('Desligar a renovação'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-renova', { contratoId: 'k1', renova: false });
    expect(dialogo().textContent).toContain('Esse contrato já acabou.');
  });

  it('quem não cancela contrato não vê o menu do fim do plano', async () => {
    await montar(contrato({ status: 'ativa', cartaoId: 'c', cartao: VISA }), { appUser: semCancelar });
    expect(cartao()).toBeTruthy();
    expect(cartao().querySelector('[aria-label="Mais ações da cobrança automática"]')).toBeNull();
    expect(botao('Trocar cartão')).toBeTruthy();
  });
});
