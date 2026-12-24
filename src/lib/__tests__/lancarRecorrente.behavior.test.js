// @vitest-environment jsdom
// A venda do plano com recorrência (STRONIX Pay): o passo "Cobrança no cartão"
// no lugar das Parcelas, a gravação com uma parcela por mês e a regra copiada
// do plano, e a janela do cartão do aluno, que muda sozinha quando ele entra.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../contractsWrites.js', () => ({
  commitMatricula: vi.fn(async (args) => ({ contractId: 'c1', titulos: (args.titulos || []).map((t, i) => ({ ...t, id: `t${i}` })) })),
}));
vi.mock('../../modals/ReceberTitulosModal.jsx', () => ({ ReceberTitulosModal: () => null }));
vi.mock('../pay/chamarPay.js', () => ({ chamarPay: vi.fn() }));
const { commitMatricula } = await import('../contractsWrites.js');
const { chamarPay } = await import('../pay/chamarPay.js');
const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'ana', name: 'Ana Souza', authUid: 'uid-ana', role: 'consultant', tenantModules: ['faltosos'], tenantPay: { ligado: true, ambiente: 'teste' } };
const planos = [{ id: 'ano', name: 'Anual no cartão', value: 3286.8, durationMonths: 12, active: true, order: 1, tipo: 'com_recorrencia', recorrencia: { renova: false, avisoDias: 30 } }];
const lead = { id: 'l1', name: 'Carla Dias', whatsapp: '51999990000', consultantId: 'ana', consultantName: 'Ana Souza', consultantAuthUid: 'uid-ana' };
const LINK = { id: 'x'.repeat(24), url: 'https://gestaostronix.com.br/cartao/stronix/xxxxxxxxxxxxxxxxxxxxxxxx', ate: '2026-12-31', mensagem: 'Oi, Carla!' };

let root = null;
let onDone;
const desenhar = (appUser, contratos) => act(async () => {
  root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { planos, contratos, adicionais: [], modalities: [] } },
    h(LancarContratoGaveta, { appUser, db: {}, lead, mode: 'matricula', usersList: [], onClose: vi.fn(), onDone }))));
});
async function montar(appUser = gestor) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 24, 10, 20));
  onDone = vi.fn();
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  await desenhar(appUser, []);
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});
const texto = () => document.body.textContent;
const botao = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === t) || null;
const clicar = (el) => act(async () => { el.click(); });
async function ateACobranca() {
  await clicar(document.body.querySelector('[role="combobox"]'));
  await clicar(document.body.querySelector('[role="option"]'));
  for (let i = 0; i < 3; i++) await clicar(botao('Continuar'));
}

describe('venda do plano com recorrência', () => {
  it('mostra o combinado e só tem a saída do cartão', async () => {
    await montar();
    await ateACobranca();
    const linhas = document.body.querySelector('[data-slot="cobranca-linhas"]').textContent.replace(/\s/g, ' ');
    expect(linhas).toContain('12 de R$ 273,90');
    expect(linhas).toContain('Hoje, ao cadastrar o cartão');
    expect(linhas).toContain('Todo dia 24');
    expect(linhas).toContain('24/11/2027');
    expect(linhas).toContain('Não renova');
    expect(botao('Lançar e receber depois')).toBeNull();
    expect(botao('Receber agora')).toBeNull();
  });

  it('grava 12 parcelas com a regra do plano e abre a janela do cartão', async () => {
    chamarPay.mockResolvedValue({ link: LINK });
    await montar();
    await ateACobranca();
    await clicar(botao('Lançar e cadastrar o cartão'));
    const a = commitMatricula.mock.calls[0][0];
    expect(a.titulos).toHaveLength(12);
    expect(a.titulos.every((t) => t.valorCentavos === 27390)).toBe(true);
    expect(a.contractExtra.recorrenciaRegra).toEqual({ renova: false, avisoDias: 30 });
    // O cartão, as tentativas e o bloqueio são só do servidor.
    expect(a.contractExtra).not.toHaveProperty('recorrencia');
    expect(chamarPay).toHaveBeenCalledWith('pay-cartao-link', { contratoId: 'c1' });
    expect(texto()).toContain('Peça para Carla apontar a câmera');
    expect(document.body.querySelector('svg[aria-label="QR Code do link do cartão"]')).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();

    // O aluno cadastrou: o contrato chega ao vivo e a janela muda sozinha.
    await desenhar(gestor, [{ id: 'c1', recorrencia: { status: 'ativa', cartaoId: LINK.id, cartao: { bandeira: 'visa', final: '4242', titular: 'CARLA DIAS' } } }]);
    expect(texto()).toContain('Cartão cadastrado');
    expect(texto()).toContain('Cobrança aprovada');
    expect(texto()).toContain('4242');
    await clicar(botao('Concluir'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('o link que falha avisa que a venda já está gravada e tenta de novo', async () => {
    chamarPay.mockRejectedValueOnce(new Error('A Stripe não respondeu.')).mockResolvedValueOnce({ link: LINK });
    await montar();
    await ateACobranca();
    await clicar(botao('Lançar e cadastrar o cartão'));
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('A Stripe não respondeu. A venda já está gravada.');
    await clicar(botao('Tentar de novo'));
    expect(texto()).toContain('Peça para Carla apontar a câmera');
    expect(commitMatricula).toHaveBeenCalledTimes(1);
  });

  it('com o Pay desligado, diz o que falta e não lança', async () => {
    await montar({ ...gestor, tenantPay: null });
    await ateACobranca();
    expect(texto()).toContain('Ligue o STRONIX Pay em Configurações para vender este plano.');
    expect(botao('Lançar e cadastrar o cartão').disabled).toBe(true);
  });
});
