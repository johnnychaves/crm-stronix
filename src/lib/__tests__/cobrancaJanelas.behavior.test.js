// @vitest-environment jsdom
// As três janelas do Financeiro da academia (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"), em jsdom: o rodapé
// diz o que falta, a gravação recebe o que foi digitado, a recusa aparece em
// role="alert" sem fechar a janela. As gravações e a busca de cliente são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { desligado } from './fixtures/desligado.js';

vi.mock('../financeiro/titulosWrites.js', () => ({
  trocarVencimento: vi.fn(async () => {}),
  renegociar: vi.fn(async () => ({ renegociacaoId: 'r1', ids: ['n1'] })),
  lancarCobranca: vi.fn(async ({ contratoId, descricao, rotulo, valorCentavos, vencimento }) => ({
    id: 'novo',
    titulo: { id: 'novo', leadId: 'l1', contratoId: contratoId ?? null, rotulo: contratoId ? rotulo : 'Avulsa', descricao, ordem: 1, valorCentavos, vencimento, status: 'aberto' },
  })),
  receberTitulos: vi.fn(async () => {}),
}));
const paula = { id: 'l9', name: 'Paula Teixeira', whatsapp: '51999990000' };
vi.mock('../../hooks/useLeadSearch.js', () => ({ useLeadSearch: ({ query }) => ({ candidates: query ? [paula] : [], loading: false }) }));

const writes = await import('../financeiro/titulosWrites.js');
const { TrocarVencimentoModal } = await import('../../modals/TrocarVencimentoModal.jsx');
const { RenegociarModal } = await import('../../modals/RenegociarModal.jsx');
const { NovaCobrancaModal } = await import('../../modals/NovaCobrancaModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

// 29/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Carla Menezes' };
const appUser = { id: 'c1', name: 'Bia', role: 'consultant' };
const contrato = { id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', status: 'ativo' };

let root = null;
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, el)); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[role="dialog"]');
const botao = (texto) => [...dialogo().querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const status = () => dialogo().querySelector('footer [role="status"]').textContent;
const alerta = () => dialogo().querySelector('[role="alert"]')?.textContent || '';
const campo = (rotulo) => {
  const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
  return l ? l.control : null;
};
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
async function escrever(el, valor) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async () => {
    set.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}

describe('Trocar vencimento', () => {
  const titulo = { id: 't3', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
  const abrir = (extra = {}) => montar(h(TrocarVencimentoModal, { db: {}, lead, appUser, titulo, contrato, agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));

  it('mostra o vencimento de hoje, pede a data e o motivo, e grava', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    expect(dialogo().textContent).toContain('Carla Menezes · Clube+ Flow · Parcela 3 de 10, R$ 273,90');
    expect(dialogo().textContent).toContain('10/11/2026');
    expect(status()).toBe('Escolha o novo vencimento.');
    expect(desligado(botao('Trocar'))).toBe(true);
    await escrever(campo('Passa a vencer em'), '2026-11-28');
    expect(status()).toBe('O novo vencimento é hoje ou depois.');
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    expect(status()).toBe('Escreva o motivo.');
    await escrever(campo('Motivo'), 'Cliente recebe o salário dia 10');
    expect(status()).toBe('');
    await clicar(botao('Trocar'));
    expect(writes.trocarVencimento.mock.calls[0][0]).toMatchObject({ titulo: { id: 't3' }, para: '2026-12-10', motivo: 'Cliente recebe o salário dia 10' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a recusa do título que mudou aparece em alerta e a janela fica aberta', async () => {
    writes.trocarVencimento.mockRejectedValueOnce(Object.assign(new Error('Essa parcela mudou. Feche e abra de novo.'), { code: 'nao-aberto' }));
    const onDone = vi.fn();
    await abrir({ onDone });
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    await escrever(campo('Motivo'), 'x');
    await clicar(botao('Trocar'));
    await esperar();
    expect(alerta()).toBe('Essa parcela mudou. Feche e abra de novo.');
    expect(dialogo()).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(desligado(botao('Trocar'))).toBe(false);
  });

  it('os dias a mais contam de hoje na parcela que já venceu, e o antes e o depois aparecem', async () => {
    await abrir();
    expect(dialogo().textContent).not.toContain('Ela sai do atraso');
    await clicar(botao('7 dias'));
    expect(campo('Passa a vencer em').value).toBe('2026-12-06');
    expect(dialogo().textContent).toContain('06/12/2026');
    expect(dialogo().textContent).toContain('Ela sai do atraso');
  });

  it('o vencimento de hoje é a descrição do campo da data nova, sem rótulo solto', async () => {
    await abrir();
    const desc = document.getElementById(campo('Passa a vencer em').getAttribute('aria-describedby'));
    expect(desc.textContent).toContain('Venceu em');
    expect(desc.textContent).toContain('10/11/2026');
  });
});

describe('Renegociar', () => {
  const r5 = { id: 'r5', contratoId: 'k1', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
  const r6 = { id: 'r6', contratoId: 'k1', rotulo: '6 de 10', ordem: 6, valorCentavos: 12088, vencimento: '2026-12-15', status: 'aberto' };
  const r7 = { id: 'r7', contratoId: 'k1', rotulo: '7 de 10', ordem: 7, valorCentavos: 12088, vencimento: '2027-01-15', status: 'aberto' };
  const abrir = (extra = {}) => montar(h(RenegociarModal, { db: {}, lead, appUser, contrato, titulos: [r7, r6, r5], marcados: ['r5', 'r6'], agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));

  const mais = () => dialogo().querySelector('[aria-label="Mais uma parcela"]');
  const parcela = (n) => [...dialogo().querySelectorAll('[aria-label="Parcelas que entram"] button')].find((b) => b.textContent.startsWith(`Parcela ${n}`));
  const caixa = (n) => parcela(n).getAttribute('aria-pressed');

  it('lista as parcelas com as marcadas, e o total começa na soma e acompanha a seleção', async () => {
    await abrir();
    expect(caixa('5 de 10')).toBe('true');
    expect(caixa('6 de 10')).toBe('true');
    expect(caixa('7 de 10')).toBe('false');
    expect(dialogo().textContent).toContain('Parcela 5 de 10 Venceu 15/11');
    expect(campo('Novo total').value).toBe('241,76');
    await clicar(parcela('7 de 10'));
    expect(campo('Novo total').value).toBe('362,64');
  });

  // Desconto é de quem cancela parcela (o gestor, no perfil de fábrica), desde o review de 02/12/2026.
  it('quem vende não dá desconto: o rodapé avisa antes de gravar', async () => {
    await abrir();
    await escrever(campo('Motivo'), 'Ficou desempregado em novembro');
    await escrever(campo('Novo total'), '200,00');
    expect(status()).toBe('Só o gestor dá desconto na renegociação.');
  });

  it('pede o motivo, mostra o desconto e grava', async () => {
    const onDone = vi.fn();
    await abrir({ onDone, appUser: { id: 'g1', name: 'Gil', role: 'admin' } });
    expect(status()).toBe('Escreva o motivo.');
    await escrever(campo('Motivo'), 'Ficou desempregado em novembro');
    expect(status()).toBe('');
    await escrever(campo('Novo total'), '200,00');
    expect(status()).toBe('Desconto de R$ 41,76 na renegociação.');
    await clicar(mais());
    await clicar(mais());
    expect(dialogo().textContent).toContain('3x (R$ 66,68 e 2x de R$ 66,66)');
    expect(dialogo().textContent).toContain('De 29/11/2026 até 29/01/2027.');
    await clicar(botao('Renegociar'));
    const pedido = writes.renegociar.mock.calls[0][0];
    expect(pedido).toMatchObject({ totalCentavos: 20000, vezes: 3, primeiroVencimento: '2026-11-29', motivo: 'Ficou desempregado em novembro' });
    expect(pedido.titulos.map((t) => t.id)).toEqual(['r5', 'r6']);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('mudar em quantas ou o primeiro vencimento limpa o erro', async () => {
    writes.renegociar.mockRejectedValue(Object.assign(new Error('Essa parcela mudou.'), { code: 'nao-aberto' }));
    await abrir();
    await escrever(campo('Motivo'), 'x');
    await clicar(botao('Renegociar'));
    await esperar();
    expect(alerta()).toBe('Essa parcela mudou.');
    await clicar(mais());
    expect(alerta()).toBe('');
    await clicar(botao('Renegociar'));
    await esperar();
    expect(alerta()).toBe('Essa parcela mudou.');
    await escrever(dialogo().querySelector('[aria-label="Primeiro vencimento"]'), '2026-12-05');
    expect(alerta()).toBe('');
    writes.renegociar.mockReset();
  });

  it('sem nenhuma marcada, o botão fica desligado', async () => {
    await abrir({ marcados: [] });
    expect(status()).toBe('Marque ao menos uma parcela.');
    expect(desligado(botao('Renegociar'))).toBe(true);
  });
});

describe('Nova cobrança', () => {
  const contratos = [contrato, { id: 'k2', leadId: 'l1', planName: 'Flex antigo', status: 'cancelado' }, { id: 'k3', leadId: 'outro', planName: 'De outra pessoa', status: 'ativo' }];
  const abrir = (extra = {}) => montar(h(NovaCobrancaModal, { db: {}, lead, appUser, contratos, agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));
  const opcao = (texto) => [...dialogo().querySelectorAll('[aria-label="Entra onde?"] button')].find((x) => x.textContent.startsWith(texto)) || null;

  it('oferece os contratos do cliente que não estão cancelados, e a avulsa', async () => {
    await abrir();
    expect(opcao('Clube+ Flow')).not.toBeNull();
    expect(opcao('Avulsa, sem contrato')).not.toBeNull();
    expect(opcao('Flex antigo')).toBeNull();
    expect(opcao('De outra pessoa')).toBeNull();
    expect(status()).toBe('Informe o valor.');
    await escrever(campo('Valor'), '100');
    expect(status()).toBe('Escolha de qual contrato é a cobrança.');
  });

  it('o duplo clique lança uma vez só', async () => {
    await abrir();
    await clicar(opcao('Avulsa, sem contrato'));
    await escrever(campo('Do que é?'), 'Camiseta');
    await escrever(campo('Valor'), '8000');
    const b = botao('Só lançar');
    await act(async () => { b.click(); b.click(); });
    await esperar();
    expect(writes.lancarCobranca).toHaveBeenCalledTimes(1);
  });

  it('a avulsa pede a descrição e lança', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    await clicar(opcao('Avulsa, sem contrato'));
    await escrever(campo('Valor'), '6900');
    expect(campo('Valor').value).toBe('69,00');
    expect(status()).toBe('Diga do que é a cobrança.');
    expect(campo('Detalhe, se precisar')).toBeNull();
    await escrever(campo('Do que é?'), 'Reavaliação física');
    expect(status()).toBe('');
    await clicar(botao('Só lançar'));
    expect(writes.lancarCobranca.mock.calls[0][0]).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-29', lead: { id: 'l1' } });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('no contrato, pede o rótulo', async () => {
    await abrir();
    await escrever(campo('Valor'), '5000');
    await clicar(opcao('Clube+ Flow'));
    expect(status()).toBe('Diga do que é a cobrança.');
    await escrever(campo('Do que é?'), 'Diferença');
    await clicar(botao('Só lançar'));
    expect(writes.lancarCobranca.mock.calls[0][0]).toMatchObject({ contratoId: 'k1', rotulo: 'Diferença', valorCentavos: 5000 });
  });

  it('Lançar e receber abre o Receber com o título novo', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    await clicar(opcao('Avulsa, sem contrato'));
    await escrever(campo('Do que é?'), 'Camiseta');
    await escrever(campo('Valor'), '8000');
    await clicar(botao('Lançar e receber'));
    await esperar();
    expect(dialogo().textContent).toContain('Receber');
    expect(dialogo().textContent).toContain('Camiseta');
    expect(dialogo().textContent).toContain('R$ 80,00');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(document.body.querySelector('[data-slot="dialog-close"]'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('sem cliente, começa pela busca do cliente', async () => {
    await abrir({ lead: null });
    expect(status()).toBe('Escolha o cliente.');
    await escrever(dialogo().querySelector('[role="combobox"]'), 'Paula');
    await act(async () => { dialogo().querySelector('[role="option"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
    expect(dialogo().textContent).toContain('Paula Teixeira');
    // Os contratos de Paula (l9): nenhum, então só a avulsa.
    expect(opcao('Clube+ Flow')).toBeNull();
    expect(opcao('Avulsa, sem contrato')).not.toBeNull();
    expect(document.activeElement).toBe(opcao('Avulsa, sem contrato'));
  });
});
