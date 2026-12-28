// @vitest-environment jsdom
// O Mudar fase da ficha da Gestão, em janela, com as regras do useMudarFase.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, storage: {} }));
const { MudarFaseDaFicha } = await import('../../views/ficha/MudarFaseDaFicha.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const FUNIS = [{ id: 'f1', name: 'Comercial' }, { id: 'f2', name: 'Indicações', systemKind: 'referral' }];
const FASES = [
  { id: 's1', funnelId: 'f1', name: 'Novo', order: 1 }, { id: 's2', funnelId: 'f1', name: 'Agendado', order: 2 },
  { id: 's3', funnelId: 'f1', name: 'Negociação', order: 3 }, { id: 's4', funnelId: 'f2', name: 'Convidado', order: 1 },
];
const LEAD = { id: 'l1', name: 'Ana Souza', status: 'Agendado', funnelId: 'f1' };
let root = null;
async function montar(ficha = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  const tudo = {
    isClient: false, firstName: 'Ana', upgradeFunnel: null, phaseChangerLead: LEAD, phaseChangerFunnels: FUNIS,
    handlePhaseConfirm: vi.fn(), closeComposer: vi.fn(), loading: false, matriculaOpen: false, lossModalOpen: false, ...ficha,
  };
  const props = { ficha: tudo, db: {}, statuses: FASES, onTab: vi.fn() };
  await act(async () => { root.render(h(MudarFaseDaFicha, props)); });
  return { ...props, mudar: (p) => act(async () => { root.render(h(MudarFaseDaFicha, { ...props, ficha: { ...tudo, ...p } })); }) };
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.startsWith(texto) || b.getAttribute('aria-label') === texto);
const clicar = (texto) => act(async () => { botao(texto).click(); });
const pilula = (texto) => [...document.querySelectorAll('[role=radio], button, label')].find((b) => b.textContent === texto);
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; });

describe('Mudar fase na ficha da Gestão', () => {
  it('sem fase escolhida não grava, e a de agora não se escolhe', async () => {
    const { ficha } = await montar();
    expect(document.body.textContent).toContain('Ana Souza · em Agendado');
    expect(document.body.textContent).toContain('Escolha a fase.');
    await clicar('Agendado');
    await clicar('Mudar');
    expect(ficha.handlePhaseConfirm).not.toHaveBeenCalled();
  });

  it('grava a fase com a observação', async () => {
    const { ficha } = await montar();
    await clicar('Negociação');
    expect(document.body.textContent).toContain('Avança 1 etapa');
    await act(async () => {
      const campo = document.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(campo, 'Pediu proposta');
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clicar('Mudar');
    expect(ficha.handlePhaseConfirm).toHaveBeenCalledWith({ funnelId: 'f1', targetStatus: 'Negociação', note: 'Pediu proposta', referrer: null });
  });

  it('a ida para o funil de Indicações pede quem indicou', async () => {
    const { ficha } = await montar();
    await act(async () => { pilula('Indicações').click(); });
    await clicar('Convidado');
    expect(document.body.textContent).toContain('Quem indicou?');
    await clicar('Mudar');
    expect(ficha.handlePhaseConfirm).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Escolha quem indicou.');
  });

  it('Venda e Perda dão lugar à janela delas, e a escolha continua na volta', async () => {
    const { ficha, mudar } = await montar();
    await clicar('Perda');
    await clicar('Dizer o motivo');
    expect(ficha.handlePhaseConfirm).toHaveBeenCalledWith(expect.objectContaining({ targetStatus: 'Perda' }));
    await mudar({ lossModalOpen: true });
    expect(document.querySelector('[role=dialog]')).toBeNull();
    await mudar({ lossModalOpen: false });
    expect(botao('Dizer o motivo')).toBeTruthy();
  });
});
