// @vitest-environment jsdom
// A janela Cartão do Mais ações (CartaoDoContratoModal) e o encerramento
// programado na janela de cancelar o contrato recorrente
// (EncerrarRecorrenteModal, pelo ContractOutcomeModal). O servidor é dublê.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../firebase.js', () => ({}));
vi.mock('../contractWrites.js', () => ({ commitContractPatch: vi.fn() }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
vi.mock('../pay/chamarPay.js', () => ({ chamarPay: vi.fn(async () => ({ resultado: 'pago' })), cancelarLinksDasParcelas: vi.fn() }));
const { chamarPay } = await import('../pay/chamarPay.js');
const { CartaoDoContratoModal } = await import('../../modals/CartaoDoContratoModal.jsx');
const { ContractOutcomeModal } = await import('../../modals/ContractOutcomeModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const base = { tenantId: 'acad', authUid: 'u', tenantModules: ['faltosos'], tenantPay: { ligado: true } };
const gestor = { ...base, id: 'g1', name: 'Johnny', role: 'admin' };
const semCancelar = { ...base, id: 'c1', name: 'Bia', role: 'consultant', acesso: { perfilId: 'p', atende: true, permissoes: ['tela.financeiro', 'fin.receber'] } };
const VISA = { bandeira: 'Visa', final: '4242', venceEm: '2029-08', titular: 'Mariana Souza' };
const contrato = (recorrencia, extra = {}) => ({
  id: 'k1', planName: 'Clube+ Flow', status: 'ativo', startsAt: new Date(Date.UTC(2027, 0, 24, 12)), createdAt: new Date(2027, 0, 24),
  endsAt: new Date(Date.UTC(2028, 0, 24, 12)), recorrenciaRegra: { renova: true, avisoDias: 30 }, recorrencia, ...extra,
});
const ATIVA = { status: 'ativa', cartaoId: 'c', cartao: VISA };
const p = (n, vencimento, status = 'aberto') => ({
  id: `t${n}`, contratoId: 'k1', ordem: n, rotulo: `${n} de 12`, valorCentavos: 27390, vencimento, status,
  ...(status === 'pago' ? { recebimento: { valorCentavos: 27390, forma: 'Cartão de crédito', data: vencimento, porId: 'stripe' }, pagamentoLink: { via: 'cartao' } } : {}),
});
const TITULOS = [p(1, '2027-01-24', 'pago'), p(2, '2027-02-24', 'pago'), p(3, '2027-03-28'), p(4, '2027-04-20'), p(5, '2027-05-24')];

let root = null;
const onClose = vi.fn();
const onDone = vi.fn();
async function montar(elemento) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, elemento)); });
}
const cartao = (c, { appUser = gestor, titulos = TITULOS } = {}) => montar(h(CartaoDoContratoModal, { contrato: c, titulos, lead, appUser, comAcoes: true, onClose }));
const cancelar = (c, extra = {}) => montar(h(ContractOutcomeModal, { action: 'cancelar', contract: c, lead, appUser: gestor, db: {}, titulos: TITULOS, onClose, onDone, ...extra }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.UTC(2027, 2, 24, 15, 0)));
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.clearAllMocks();
  vi.useRealTimers();
});
const dialogo = () => document.querySelector('[role="dialog"]');
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const opcao = (texto) => [...dialogo().querySelectorAll('[role="radio"]')].find((r) => (r.closest('label') || r).textContent.includes(texto));
const clicar = async (el) => { await act(async () => { el.click(); }); };
const escrever = async (el, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('Cartão do contrato', () => {
  it('em dia: a situação, a próxima cobrança, as últimas e o fim do plano', async () => {
    await cartao(contrato(ATIVA));
    const t = dialogo().textContent;
    expect(t).toContain('Ativo');
    expect(t).toContain('Visa final 4242');
    expect(t).toMatch(/28\/03, R\$\s?273,90/);
    expect(t).toContain('2 de 5');
    expect(t).toContain('Renova em 24/01/2028');
    expect(t.match(/Aprovada/g)).toHaveLength(2);
    expect(botao('Trocar cartão')).toBeTruthy();
    expect(botao('Cobrar agora')).toBeNull(); // nada venceu ainda
  });

  it('sem cartão: pede o cadastro', async () => {
    await cartao(contrato(null));
    expect(dialogo().textContent).toContain('Sem cartão');
    expect(botao('Cadastrar cartão')).toBeTruthy();
  });

  it('recusado: mostra o motivo, e o Tentar agora conta o que o banco respondeu', async () => {
    const rec = { status: 'recusada', cartaoId: 'c', cartao: VISA, tentativa: { tituloId: 't3', n: 1, em: '2027-03-23', proximaEm: '2027-03-26', motivo: 'Sem limite no cartão' } };
    await cartao(contrato(rec), { titulos: [p(3, '2027-03-23'), p(4, '2027-04-20')] });
    const t = dialogo().textContent;
    expect(t).toContain('Recusado');
    expect(t).toContain('23/03Sem limite no cartão');
    expect(t).toContain('Próxima tentativa26/03');
    chamarPay.mockResolvedValueOnce({ resultado: 'recusado' });
    await clicar(botao('Tentar agora'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-cobrar', { contratoId: 'k1' });
    expect(toast.warning).toHaveBeenCalledWith('O banco recusou de novo.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('muda o fim do plano; a recusa do servidor fica na janela, e fechar volta ao cartão', async () => {
    await cartao(contrato(ATIVA));
    await clicar(botao('Mudar'));
    chamarPay.mockRejectedValueOnce(new Error('Esse contrato já acabou.'));
    await clicar(botao('Desligar a renovação'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-renova', { contratoId: 'k1', renova: false });
    expect(dialogo().textContent).toContain('Esse contrato já acabou.');
    await clicar(botao('Desligar a renovação'));
    expect(botao('Trocar cartão')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('quem não cancela contrato não muda o fim do plano', async () => {
    await cartao(contrato(ATIVA), { appUser: semCancelar });
    expect(botao('Mudar')).toBeNull();
    expect(botao('Trocar cartão')).toBeTruthy();
  });

  it('com as parcelas chegando, não mostra zero', async () => {
    await cartao(contrato(ATIVA), { titulos: null });
    expect(dialogo().textContent).toContain('Lendo as parcelas');
    expect(dialogo().textContent).not.toContain('0 de 0');
  });
});

describe('Cancelar o contrato recorrente', () => {
  it('abre no aviso prévio de 30 dias, com as contas, e pede o motivo', async () => {
    await cancelar(contrato(ATIVA));
    const t = dialogo().textContent;
    expect(t).toContain('Com aviso prévio de 30 dias');
    expect(t).toContain('23/04/2027');
    expect(t).toMatch(/Ainda será cobrado2 parcelas, R\$\s?547,80/);
    expect(t).toMatch(/Deixa de ser cobrado1 parcela, R\$\s?273,90/);
    expect(botao('Programar encerramento').getAttribute('aria-disabled')).toBe('true');
    await clicar(opcao('Ficou longe'));
    await clicar(botao('Programar encerramento'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-sair', { contratoId: 'k1', sair: true, ate: '2027-04-23', motivo: 'longe', frase: '' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('programa outra data, nunca antes dos 30 dias', async () => {
    await cancelar(contrato(ATIVA));
    await clicar(opcao('Programar outra data'));
    await clicar(opcao('Ficou longe'));
    const campo = dialogo().querySelector('input[type="date"]');
    await escrever(campo, '2027-04-10');
    expect(dialogo().textContent).toContain('o último dia é a partir de 23/04/2027');
    expect(botao('Programar encerramento').getAttribute('aria-disabled')).toBe('true');
    await escrever(campo, '2027-05-31');
    expect(dialogo().textContent).toContain('Deixa de ser cobradoNada');
    await clicar(botao('Programar encerramento'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-sair', { contratoId: 'k1', sair: true, ate: '2027-05-31', motivo: 'longe', frase: '' });
  });

  it('o motivo Outro só programa com a frase', async () => {
    await cancelar(contrato(ATIVA));
    await clicar(opcao('Outro'));
    expect(botao('Programar encerramento').getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Programar encerramento'));
    expect(chamarPay).not.toHaveBeenCalled();
  });

  it('a recusa do servidor fica na janela', async () => {
    await cancelar(contrato(ATIVA));
    await clicar(opcao('Ficou longe'));
    chamarPay.mockRejectedValueOnce(new Error('O contrato mudou. Recarregue a página.'));
    await clicar(botao('Programar encerramento'));
    expect(dialogo().textContent).toContain('O contrato mudou.');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('hoje, sem aviso, segue para a janela de cancelar de sempre', async () => {
    await cancelar(contrato(ATIVA));
    await clicar(opcao('Hoje, sem aviso prévio'));
    await clicar(botao('Continuar'));
    expect(botao('Programar encerramento')).toBeNull();
    expect(document.body.textContent).toContain('Cancelar contrato');
    expect(chamarPay).not.toHaveBeenCalled();
  });

  it('faltando menos de 30 dias, diz por quê e só deixa encerrar hoje', async () => {
    await cancelar(contrato(ATIVA, { endsAt: new Date(Date.UTC(2027, 3, 10, 12)) }));
    expect(dialogo().textContent).toContain('O contrato já termina em 10/04/2027');
    expect(opcao('Com aviso prévio')).toBeUndefined();
    expect(botao('Continuar')).toBeTruthy();
  });

  it('o contrato sem recorrência, o que não começou e o sem o Pay seguem na janela de sempre', async () => {
    for (const [c, extra] of [
      [{ ...contrato(null), recorrenciaRegra: undefined }, {}],
      [contrato(ATIVA, { startsAt: new Date(Date.UTC(2027, 5, 1, 12)) }), {}],
      [contrato(ATIVA), { appUser: { ...gestor, tenantPay: null } }],
    ]) {
      await cancelar(c, extra);
      expect(document.body.textContent).not.toContain('Quando termina');
      expect(document.body.textContent).toContain('Cancelar contrato');
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
    }
  });

  it('desfaz o encerramento programado', async () => {
    await cancelar(contrato({ ...ATIVA, saida: { pedidaEm: '2027-03-24', ate: '2027-04-23' } }), { action: 'desfazerSaida' });
    await clicar(botao('Desfazer'));
    expect(chamarPay).toHaveBeenCalledWith('pay-rec-sair', { contratoId: 'k1', sair: false });
    expect(onClose).toHaveBeenCalled();
  });
});
