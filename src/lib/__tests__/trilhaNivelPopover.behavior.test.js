// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { TrilhaNivelPopover } = await import('../../views/professores/TrilhaNivelPopover.jsx');
const { trilhasDe } = await import('../carreira/trilhas.js');
const { toDateInputValue } = await import('../dates.js');

const trilhas = trilhasDe(null).filter((t) => t.base === 'professor');
let root;
let box;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = () => {};
  box = document.createElement('div');
  document.body.appendChild(box);
  root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); document.body.innerHTML = ''; });

const abrir = async (props) => {
  await act(async () => { root.render(h(TrilhaNivelPopover, props)); });
  await act(async () => { box.querySelector('button').click(); });
};
const radio = (texto) => [...document.querySelectorAll('[role="radio"]')].find((el) => el.textContent.includes(texto));
const pressionar = async (el) => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
};

describe('Trilha e nível', () => {
  it('abre na trilha e no nível de agora, com a sugerida marcada', async () => {
    await abrir({ trilhas, trilhaId: 'professor', nivel: 'pleno', sugeridaId: 'professor', onSalvar: vi.fn() });
    expect(box.querySelector('button').textContent).toBe('Trilha e nível');
    expect(radio('Professor').getAttribute('aria-checked')).toBe('true');
    expect(radio('Professor').textContent).toContain('sugerida');
    expect(radio('Pleno').getAttribute('aria-checked')).toBe('true');
  });

  it('trocar a trilha pede o nível de novo', async () => {
    const onSalvar = vi.fn().mockResolvedValue(true);
    await abrir({ trilhas, trilhaId: 'professor', nivel: 'pleno', sugeridaId: 'professor', onSalvar });
    await pressionar(radio('Estagiário'));
    expect(radio('Estagiário I')).toBeTruthy();
    expect(document.querySelector('[role="status"]').textContent).toBe('Escolha o nível.');
    expect(document.querySelector('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
    await pressionar(radio('Estagiário II'));
    await act(async () => { document.querySelector('form').requestSubmit(); });
    expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ trilhaId: 'estagiario', nivel: 'estagiario2' }));
    expect(onSalvar.mock.calls[0][0].desde).toBeInstanceOf(Date);
  });

  // Code review de 22/12/2026: abrir e salvar sem mudar nada trocava a data para
  // hoje e zerava o tempo no nível.
  const data = () => document.querySelector('input[type="date"]');
  const hoje = () => toDateInputValue(new Date());
  const noPleno = (onSalvar = vi.fn().mockResolvedValue(true)) => ({ trilhas, trilhaId: 'professor', nivel: 'pleno', nivelDesde: new Date(2026, 2, 1), sugeridaId: 'professor', onSalvar });

  it('no mesmo nível, a data é a gravada, e salvar não a muda', async () => {
    const onSalvar = vi.fn().mockResolvedValue(true);
    await abrir(noPleno(onSalvar));
    expect(data().value).toBe('2026-03-01');
    await act(async () => { document.querySelector('form').requestSubmit(); });
    expect(toDateInputValue(onSalvar.mock.calls[0][0].desde)).toBe('2026-03-01');
  });

  it('nível novo começa hoje, e voltar ao de antes devolve a data dele', async () => {
    await abrir(noPleno());
    await pressionar(radio('Sênior'));
    expect(data().value).toBe(hoje());
    await pressionar(radio('Pleno'));
    expect(data().value).toBe('2026-03-01');
  });

  it('data depois de hoje não salva', async () => {
    await abrir(noPleno());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(data(), '2099-01-01');
      data().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.querySelector('[role="status"]').textContent).toBe('A data não pode ser depois de hoje.');
    expect(document.querySelector('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  });

  it('sem trilha nem nível, o botão diz Definir', async () => {
    await act(async () => { root.render(h(TrilhaNivelPopover, { trilhas, trilhaId: null, nivel: null, sugeridaId: null, onSalvar: vi.fn() })); });
    expect(box.querySelector('button').textContent).toBe('Definir trilha e nível');
  });
});
