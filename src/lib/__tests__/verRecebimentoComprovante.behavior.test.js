// @vitest-environment jsdom
// src/lib/__tests__/verRecebimentoComprovante.behavior.test.js
// O comprovante no Ver recebimento (Financeiro C, PR 2): achado pelo título,
// com Enviar e Imprimir; o recebimento antigo ganha "Gerar comprovante"; a
// busca que falha diz isso; e o modo de desfazer esconde o bloco. As
// gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { escolherNoMenu } from './fixtures/menuDoRecebimento.js';

vi.mock('../financeiro/titulosWrites.js', () => ({ desfazerRecebimento: vi.fn(async () => {}) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(), gerarComprovante: vi.fn() }));
const { buscarComprovanteDoTitulo, gerarComprovante } = await import('../financeiro/comprovantesWrites.js');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza', whatsapp: '51999990001' };
const gestor = { id: 'g1', name: 'Johnny', role: 'admin', tenantId: 'acad' };
const pago = {
  id: 't3', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-05', status: 'pago',
  recebimento: { valorCentavos: 27390, forma: 'Pix', data: '2026-11-30', porNome: 'Bia' },
};
const COMPROVANTE = {
  id: ID, codigo: 'REC-20261130-X7K2', status: 'valido', contratoId: 'k1', plano: 'Clube+ Flow', totalCentavos: 27390,
  itens: [{ tituloId: 't3', rotulo: '3 de 10', valorCentavos: 27390, multaCentavos: 0, jurosCentavos: 0 }],
};

let root = null;
async function montar(appUser = gestor) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(VerRecebimentoModal, { db: {}, lead, appUser, titulo: pago, titulos: [pago], contrato: { planName: 'Clube+ Flow' }, onClose: vi.fn(), onDone: vi.fn() })));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const bloco = () => document.body.querySelector('[data-slot="ver-comprovante"]');

describe('Ver recebimento: o comprovante', () => {
  it('acha o comprovante pelo título e mostra o código, Enviar e Imprimir', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(COMPROVANTE);
    await montar();
    expect(buscarComprovanteDoTitulo).toHaveBeenCalledWith({ db: {}, tituloId: 't3', dono: null });
    expect(bloco().textContent).toContain('REC-20261130-X7K2');
    expect(botao('Enviar')).not.toBeNull();
    expect(botao('Imprimir')).not.toBeNull();
    expect(botao('Gerar comprovante')).toBeNull();
  });

  it('recebimento antigo: Gerar comprovante cria e mostra o código', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(null);
    gerarComprovante.mockResolvedValue(COMPROVANTE);
    await montar();
    await clicar(botao('Gerar comprovante'));
    expect(gerarComprovante).toHaveBeenCalledWith({ db: {}, lead, titulo: pago, plano: 'Clube+ Flow' });
    expect(bloco().textContent).toContain('REC-20261130-X7K2');
    expect(toast.success).toHaveBeenCalledWith('Comprovante gerado.');
  });

  it('depois do Gerar, o foco vai para o código, numa região viva que já existia', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(null);
    gerarComprovante.mockResolvedValue(COMPROVANTE);
    await montar();
    const status = bloco().querySelector('[aria-live="polite"]');
    expect(status).not.toBeNull();
    const gerarBtn = botao('Gerar comprovante');
    gerarBtn.focus();
    await clicar(gerarBtn);
    expect(bloco().querySelector('[aria-live="polite"]')).toBe(status);
    // O primeiro role="status" do pop-up continua sendo o aviso do rodapé.
    expect(bloco().querySelector('[role="status"]')).toBeNull();
    expect(status.textContent).toContain('REC-20261130-X7K2');
    expect(document.activeElement.textContent).toBe('REC-20261130-X7K2');
    expect(document.activeElement.getAttribute('tabindex')).toBe('-1');
  });

  it('a recusa do Gerar aparece na janela', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(null);
    gerarComprovante.mockRejectedValue(Object.assign(new Error('Essa parcela não está mais paga.'), { code: 'nao-pago' }));
    await montar();
    await clicar(botao('Gerar comprovante'));
    expect(corpo()).toContain('Essa parcela não está mais paga.');
  });

  it('a busca que falha diz isso, sem o Gerar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    buscarComprovanteDoTitulo.mockRejectedValue(new Error('permission-denied'));
    await montar();
    expect(bloco().textContent).toContain('Não deu para achar o comprovante agora.');
    expect(botao('Gerar comprovante')).toBeNull();
  });

  it('no modo de desfazer, o bloco do comprovante sai', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(COMPROVANTE);
    await montar();
    await escolherNoMenu('Desfazer recebimento');
    expect(bloco()).toBeNull();
  });
});
