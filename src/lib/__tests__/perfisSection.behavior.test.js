// @vitest-environment jsdom
// Configurações → Perfis de acesso (spec 2026-12-01-perfis-de-acesso, PR 3), em
// jsdom: a lista com o Gestor fixo, os níveis de cada área, o ajuste fino, a
// barra de salvar, Salvar, Apagar, Duplicar e Novo perfil. A leitura e as
// gravações são dublês.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { CATALOGO_IDS, AREAS } from '../acesso.js';
import { listaDePerfis, NOMES_DAS_PERMISSOES } from '../perfis.js';

const m = vi.hoisted(() => ({ salvos: [] }));
vi.mock('../../hooks/usePerfis.js', async () => {
  const { listaDePerfis: lista } = await import('../perfis.js');
  return { usePerfis: () => ({ perfis: lista(m.salvos), erro: false }) };
});
vi.mock('../perfisApi.js', () => ({
  salvarPerfil: vi.fn(async () => ({ ok: true, perfilId: 'consultor', sessoesEncerradas: 0 })),
  apagarPerfil: vi.fn(async () => ({ ok: true })),
  atribuirPerfil: vi.fn(async () => ({ ok: true, changed: true })),
}));
const { salvarPerfil, apagarPerfil, atribuirPerfil } = await import('../perfisApi.js');
const { PerfisSection } = await import('../../views/settings/perfis/PerfisSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ESTAG = { id: 'estag', data: { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: {}, versao: 1 } };
let usersList;

let root = null;
async function montar(busca = '') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/acad/configuracoes/perfis-de-acesso${busca}`] },
      h(ToastContext.Provider, { value: toast }, h(PerfisSection, { db: {}, usersList }))));
  });
}
beforeEach(() => {
  m.salvos = [ESTAG];
  usersList = [
    { id: 'g1', name: 'Johnny', role: 'admin' },
    { id: 'a', name: 'Ana', role: 'consultant' },
    { id: 'b', name: 'Bruno', role: 'consultant' },
    { id: 'p', name: 'Heloísa', role: 'professor' },
  ];
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const nivel = (area, texto) => [...document.body.querySelectorAll(`[aria-label="Nível em ${area}"] [role="radio"]`)].find((r) => r.textContent === texto);
const chave = (nome) => document.body.querySelector(`#${[...document.body.querySelectorAll('label')].find((l) => l.textContent.startsWith(nome))?.htmlFor}`);
const status = () => document.body.querySelector('[role="status"]')?.textContent || '';

describe('Perfis de acesso', () => {
  it('a lista traz Consultor, Professor, os da academia e o Gestor fixo', async () => {
    await montar();
    const lista = document.body.querySelector('[aria-label="Perfis da academia"]').textContent;
    expect(lista).toContain('Consultor');
    expect(lista).toContain('Professor');
    expect(lista).toContain('Estagiário');
    expect(lista).toContain('Gestor');
    await clicar(botao('Gestor'));
    expect(corpo()).toContain('O Gestor sempre pode tudo');
  });

  it('"Só vê" tira as ações da área e a barra diz para quantas pessoas vale', async () => {
    await montar();
    expect(corpo()).toContain('4 de 5 ações');
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    expect(corpo()).toContain('Abre a tela, sem botões de ação');
    expect(status()).toBe('Vale para 2 pessoas. Elas vão precisar entrar de novo.');
  });

  it('o ajuste fino desliga uma ação, e nenhuma ação avisa que ainda não vale (PR 4c)', async () => {
    await montar();
    await clicar(botao('Ajustar ações'));
    await clicar(chave('Marcar perda'));
    expect(corpo()).toContain('3 de 5 ações');
    await clicar(nivel('Configurações', 'Pode'));
    await clicar(document.body.querySelector('[aria-controls="ajuste-config"]'));
    expect(corpo()).not.toContain('Só passa a valer por completo numa próxima atualização.');
  });

  it('salvar manda o rascunho; a recusa aparece no alerta', async () => {
    await montar();
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'consultor', tipo: 'vende' }));
    expect(salvarPerfil.mock.calls[0][0].permissoes).not.toContain('lead.criar');
    expect(toast.success).toHaveBeenCalledWith('Perfil salvo.');

    salvarPerfil.mockResolvedValueOnce({ erro: 'Já existe um perfil com esse nome.' });
    await clicar(nivel('Pipeline e leads', 'Vê e mexe'));
    await clicar(botao('Salvar'));
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Já existe um perfil com esse nome.');
  });

  it('apagar: sem ninguém, confirma e apaga; com gente, fica desligado com o motivo', async () => {
    await montar('?perfil=estag');
    await clicar(botao('Apagar'));
    expect(apagarPerfil).toHaveBeenCalledWith('estag');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    vi.clearAllMocks();
    usersList = [...usersList, { id: 'c', name: 'Carla', role: 'consultant', acesso: { perfilId: 'estag', permissoes: [], alcance: {}, versao: 1 } }];
    await montar('?perfil=estag');
    expect(botao('Apagar').getAttribute('aria-disabled')).toBe('true');
    expect(corpo()).toContain('Passe as pessoas para outro perfil antes de apagar.');
    await clicar(botao('Apagar'));
    expect(apagarPerfil).not.toHaveBeenCalled();
  });

  it('a troca na lista de pessoas só oferece perfis do mesmo tipo', async () => {
    await montar();
    const sel = document.body.querySelector('[aria-label="Perfil de Ana"]');
    expect([...sel.options].map((o) => o.value)).toEqual(['consultor', 'estag']);
    await act(async () => { sel.value = 'estag'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(atribuirPerfil).toHaveBeenCalledWith({ userDocId: 'a', perfilId: 'estag', allowExtra: false });
  });

  it('Duplicar abre a cópia, e Novo perfil pede o nome', async () => {
    await montar();
    await clicar(botao('Duplicar'));
    expect(document.body.querySelector('input').value).toBe('Cópia de Consultor');
    await clicar(botao('Novo perfil'));
    expect(document.body.querySelector('input').value).toBe('');
    expect(status()).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).not.toHaveBeenCalled();
  });

  it('a área Agenda traz a permissão da grade com o texto da tela', () => {
    expect(NOMES_DAS_PERMISSOES['agenda.grade']).toBe('Montar a grade de horários');
    expect(AREAS.find((a) => a.id === 'agenda').acoes).toContain('agenda.grade');
    expect(NOMES_DAS_PERMISSOES['agenda.excecao']).toBe('Marcar aula acima do limite, com exceção');
    expect(NOMES_DAS_PERMISSOES['agenda.cancelarAula']).toBe('Cancelar aula ou dia inteiro');
    expect(AREAS.find((a) => a.id === 'agenda').acoes).toEqual(['agenda.marcar', 'agenda.fixo', 'agenda.grade', 'agenda.excecao', 'agenda.cancelarAula']);
  });

  it('os nomes cobrem o catálogo inteiro', () => {
    expect(CATALOGO_IDS.filter((p) => !NOMES_DAS_PERMISSOES[p])).toEqual([]);
    expect(listaDePerfis([]).map((p) => p.id)).toEqual(['consultor', 'professor']);
  });
});
