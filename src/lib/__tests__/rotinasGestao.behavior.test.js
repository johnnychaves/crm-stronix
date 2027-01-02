// @vitest-environment jsdom
// A tela Rotinas da STRONIX Gestão monta com os mesmos dados e as mesmas regras
// da do Stronilead: cada caso roda nas duas.
import { createElement as h } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const s = vi.hoisted(() => ({ models: [], marks: new Map() }));
vi.mock('../firebase.js', () => ({ appId: 'x', db: {}, auth: {} }));
vi.mock('../../hooks/useRoutineModels.js', () => ({ useRoutineModels: () => ({ models: s.models, loading: false, error: null }) }));
vi.mock('../../hooks/useTeamRoutineMarks.js', () => ({ useTeamRoutineMarks: () => ({ marks: s.marks, loading: false, error: null }) }));
vi.mock('../rotinasWrites.js', () => ({
  MODEL_GONE: 'modelo-sumiu', TASK_GONE: 'tarefa-sumiu', TASK_LIMIT: 'limite', taskGone: () => new Error(), taskLimit: () => new Error(),
  createModel: vi.fn(async () => 'novo'), deleteModel: vi.fn(async () => {}), duplicateModel: vi.fn(async () => 'copia'),
  setPersonModel: vi.fn(async () => {}), updateModel: vi.fn(async () => {}), dismissRotinasIntro: vi.fn(async () => {}),
}));
vi.mock('../rotinasIntro.js', async (real) => ({ ...(await real()), shouldAutoOpenRotinasIntro: () => false }));

import { RotinasView } from '../../views/RotinasView.jsx';
import { RotinasGestao } from '../../views/rotinas/RotinasGestao.jsx';
import { createModel, deleteModel, updateModel } from '../rotinasWrites.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const GESTOR = { id: 'g1', authUid: 'g1', name: 'Bia Gomes', role: 'admin', tenantId: 'acad' };
const USERS = [GESTOR, { id: 'u1', name: 'Ana Souza', role: 'consultor' }, { id: 'u2', name: 'Leo Prado', role: 'consultor' }];
const tarefa = (id, title, time, over = {}) => ({ id, title, time, how: '', days: 'all', active: true, ...over });
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };

let container;
let root;
beforeEach(() => {
  vi.clearAllMocks();
  // Uma segunda-feira, às 10h20.
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 10, 20), toFake: ['Date'] });
  s.models = [{ id: 'm1', name: 'Consultor manhã', followerIds: ['u1'], tasks: [tarefa('t1', 'Abrir a recepção', '06:30'), tarefa('t2', 'Postar o story', '09:30'), tarefa('t3', 'Ligar para quem faltou', '11:30'), tarefa('t4', 'Organizar a sala', null), tarefa('t5', 'Contar o estoque', '12:00', { active: false })] }];
  s.marks = new Map([['u1', new Map([['t1', { id: 'x', doneAt: new Date(2026, 11, 28, 6, 34), note: 'Faltou luz.' }]])]]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const texto = () => document.body.textContent;
const botao = (nome) => [...document.body.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent.trim()) === nome);
const click = async (el) => {
  expect(el).toBeTruthy();
  await act(async () => { el.click(); });
};

describe.each([['Stronilead', RotinasView], ['STRONIX Gestão', RotinasGestao]])('Rotinas, %s', (_, Tela) => {
  const render = async (props = {}) => {
    await act(async () => {
      root.render(h(MemoryRouter, { initialEntries: ['/acad/rotinas'] }, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { metaWeekdays: [1, 2, 3, 4, 5] } },
        h(Tela, { db: {}, appUser: GESTOR, usersList: USERS, tab: 'modelos', onTab: vi.fn(), tenantId: 'acad', listenersActive: true, ...props })))));
    });
  };

  it('a aba Modelos diz quem está sem rotina e leva ao modelo', async () => {
    await render();
    expect(texto()).toContain('1 de 2 consultores seguem um modelo');
    expect(texto()).toContain('Leo ainda está sem rotina.');
    expect(texto()).toContain('1 sem modelo');
    expect(texto()).toContain('Sem rotina na Meta diária');
    expect([...document.body.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/acad/rotinas/modelos/m1', '/acad/rotinas/modelos/m1']);
  });

  it('o modelo aberto mostra o dia, as sem horário e as pausadas, e excluir pergunta antes', async () => {
    await render({ modelId: 'm1' });
    expect(document.querySelector('h1').textContent).toBe('Consultor manhã');
    for (const t of ['O dia do modelo', '3h sem tarefa', 'A qualquer hora do dia', 'Pausadas', 'Quem segue', 'Ana Souza', 'Como o consultor vê']) expect(texto()).toContain(t);
    await click(botao('Excluir'));
    expect(texto()).toContain('Ana fica sem rotina até você escolher outro modelo.');
    expect(deleteModel).not.toHaveBeenCalled();
    await click(botao('Excluir modelo'));
    expect(deleteModel).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'm1' }));
  });

  it('a tarefa abre com o que está gravado e pausar grava o formulário', async () => {
    await render({ modelId: 'm1' });
    await click(botao('Editar Postar o story'));
    expect(texto()).toContain('Editar tarefa');
    expect([...document.body.querySelectorAll('input')].map((i) => i.value)).toEqual(expect.arrayContaining(['Postar o story', '09:30']));
    await click(botao('Pausar tarefa'));
    const { edit } = updateModel.mock.calls[0][0];
    expect(edit(s.models[0]).tasks.find((t) => t.id === 't2')).toMatchObject({ title: 'Postar o story', time: '09:30', active: false });
  });

  it('o modelo novo sem nome não grava', async () => {
    await render();
    await click(botao('Novo modelo'));
    await click(botao('Criar modelo'));
    expect(texto()).toContain('Escreva o nome do modelo.');
    expect(createModel).not.toHaveBeenCalled();
  });

  it('a aba Hoje mostra quem fez, o que atrasou e a observação, sem botão de check', async () => {
    await render({ tab: 'hoje' });
    expect(texto()).toMatch(/1 de 4/);
    expect(texto()).toContain('1 atrasada');
    expect(texto()).toContain('Feita às 06:34');
    expect(texto()).toContain('Faltou luz.');
    expect(texto()).toContain('Ao vivo · 10:20');
    expect(botao('Escolher modelo')).toBeTruthy();
    await click(document.getElementById('rotina-tarefa-u1-t2') ?? [...document.body.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.includes('Postar o story')));
    expect(document.body.querySelector('[aria-label="Detalhe da tarefa"]').textContent).toContain('Postar o story');
    await click(botao('Fechar'));
    expect(document.body.querySelector('[aria-label="Detalhe da tarefa"]')).toBeNull();
    expect(updateModel).not.toHaveBeenCalled();
  });
});
