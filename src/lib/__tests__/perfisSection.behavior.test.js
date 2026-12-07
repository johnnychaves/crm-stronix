// @vitest-environment jsdom
// Configurações → Perfis de acesso (spec 2026-12-01-perfis-de-acesso; tela
// dos perfis livres, PR 2), em jsdom: a lista com o Gestor fixo, o resumo, o
// mapa das áreas com o detalhe, o Atende leads, o papel no STRONIX Coach, a
// comparação, a barra de salvar, Salvar, Apagar, Duplicar e Novo perfil com
// "Começar de". A leitura e as gravações são dublês.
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
// O Estagiário é um documento de antes da tela nova: só tem o tipo.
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
const chave = (nome) => document.body.querySelector(`#${CSS.escape([...document.body.querySelectorAll('label')].find((l) => l.textContent.startsWith(nome))?.htmlFor || 'x')}`);
const status = () => document.body.querySelector('[role="status"]')?.textContent || '';
const mapa = () => document.body.querySelector('[aria-label="Áreas do perfil"]');
const area = (nome) => [...mapa().querySelectorAll('button')].find((b) => b.textContent.startsWith(nome)) || null;
const escolher = async (sel, valor) => { await act(async () => { sel.value = valor; sel.dispatchEvent(new Event('change', { bubbles: true })); }); };
async function digitar(input, valor) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
}

describe('Perfis de acesso', () => {
  it('a lista traz Consultor, Professor, os da academia e o Gestor fixo, com o selo de quem atende leads', async () => {
    await montar();
    const itens = [...document.body.querySelectorAll('[aria-label="Perfis da academia"] li')].map((li) => li.textContent);
    expect(itens.find((t) => t.startsWith('Consultor'))).toContain('Atende leads');
    expect(itens.find((t) => t.startsWith('Estagiário'))).toContain('Atende leads');
    expect(itens.find((t) => t.startsWith('Professor'))).not.toContain('Atende leads');
    expect(itens.some((t) => t.startsWith('Gestor'))).toBe(true);
    await clicar(botao('Gestor'));
    expect(corpo()).toContain('O Gestor sempre pode tudo');
  });

  it('o resumo diz o que o perfil abre e o mapa mostra o estado de cada área', async () => {
    await montar();
    expect(corpo()).toContain('Áreas ligadas');
    expect(corpo()).toContain('Sim, ocupa vaga');
    const menu = document.body.querySelector('[aria-labelledby="menu-do-perfil"]').textContent;
    expect(menu).toContain('Pipeline e Leads');
    expect(menu).toContain('Clientes');
    expect(area('Pipeline e leads').textContent).toContain('4 de 5');
    expect(area('STRONIX Coach').textContent).toContain('Sem acesso');
    expect(area('Configurações').textContent).toContain('Desligada');
  });

  it('"Só vê" tira as ações da área, marca a área como mudada e a barra diz para quantas pessoas vale', async () => {
    await montar();
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    expect(corpo()).toContain('Abre a tela, mas os botões de ação ficam escondidos.');
    expect(area('Pipeline e leads').textContent).toContain('Só vê');
    expect(area('Pipeline e leads').textContent).toContain('(mudou)');
    expect(status()).toBe('1 área mudou: Pipeline e leads. Vale para 2 pessoas, que vão precisar entrar de novo.');
    const menu = document.body.querySelector('[aria-labelledby="menu-do-perfil"]').textContent;
    expect(menu).toContain('Pipeline e Leads(só vê)');
  });

  it('uma ação se desliga sozinha, e "Ligar todas" liga a área inteira', async () => {
    await montar();
    await clicar(chave('Marcar perda'));
    expect(corpo()).toContain('Ações, 3 de 5 ligadas');
    await clicar(botao('Ligar todas'));
    expect(corpo()).toContain('Ações, 5 de 5 ligadas');
    await clicar(area('Configurações'));
    expect(document.body.querySelector('#area-config')).toBeTruthy();
    await clicar(nivel('Configurações', 'Ligada'));
    expect(area('Configurações').textContent).toContain('7 de 7');
    await clicar(botao('Desligar todas'));
    expect(area('Configurações').textContent).toContain('Desligada');
  });

  it('o Atende leads não muda nos perfis de fábrica, e no perfil da academia sem gente muda', async () => {
    await montar();
    expect(chave('Atende leads').disabled).toBe(true);
    expect(corpo()).toContain('Nos perfis Consultor e Professor, isso não muda.');
    await clicar(botao('Estagiário'));
    expect(chave('Atende leads').disabled).toBe(false);
    await clicar(chave('Atende leads'));
    expect(status()).toContain('1 área mudou: Pipeline e leads.');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'estag', atende: false, coach: 'off' }));
  });

  it('o papel no STRONIX Coach se escolhe na área dele e vai no salvar', async () => {
    await montar();
    await clicar(area('STRONIX Coach'));
    const coord = [...document.body.querySelectorAll('[aria-label="Papel no STRONIX Coach"] [role="radio"]')].find((r) => r.textContent.startsWith('Coordenação'));
    await clicar(coord);
    expect(area('STRONIX Coach').textContent).toContain('Coordenação');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'consultor', atende: true, coach: 'coordenacao' }));
  });

  it('comparar com outro perfil marca o que difere', async () => {
    await montar();
    await escolher(document.body.querySelector('header select, label select'), 'professor');
    expect(corpo()).toContain('Em amarelo, o que muda em relação ao perfil Professor.');
    expect(area('Pipeline e leads').textContent).toContain('Atende leads diferente, 5 a mais');
    expect(area('STRONIX Coach').textContent).toContain('Papel diferente');
    expect(corpo()).toContain('No perfil Professor, não atende.');
  });

  it('salvar manda o rascunho; a recusa aparece no alerta', async () => {
    await montar();
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'consultor', atende: true, coach: 'off' }));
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
    expect(chave('Atende leads').disabled).toBe(true);
    await clicar(botao('Apagar'));
    expect(apagarPerfil).not.toHaveBeenCalled();
  });

  it('a troca na lista de pessoas só oferece perfis com o mesmo Atende leads e leva o "dá aula"', async () => {
    await montar();
    const sel = document.body.querySelector('[aria-label="Perfil de Ana"]');
    expect([...sel.options].map((o) => o.value)).toEqual(['consultor', 'estag']);
    await escolher(sel, 'estag');
    expect(atribuirPerfil).toHaveBeenCalledWith({ userDocId: 'a', perfilId: 'estag', daAula: false, allowExtra: false });
    await clicar(botao('Professor'));
    expect(document.body.querySelector('[aria-label="Perfil de Heloísa"]').closest('li').textContent).toContain('Dá aula');
    expect([...document.body.querySelector('[aria-label="Perfil de Heloísa"]').options].map((o) => o.value)).toEqual(['professor']);
  });

  it('Duplicar abre a cópia, e Novo perfil começa em branco ou de um modelo', async () => {
    await montar();
    await clicar(botao('Duplicar'));
    expect(document.body.querySelector('input').value).toBe('Cópia de Consultor');
    await clicar(botao('Novo perfil'));
    const nome = [...document.body.querySelectorAll('input')].find((i) => i.closest('label')?.textContent.startsWith('Nome'));
    expect(nome.value).toBe('');
    expect(status()).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(area('Pipeline e leads').textContent).toContain('Desligada');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).not.toHaveBeenCalled();

    await clicar(botao('Coordenação'));
    expect(area('STRONIX Coach').textContent).toContain('Coordenação');
    expect(area('Agenda').textContent).toContain('5 de 5');
    await digitar(nome, 'Coordenação técnica');
    expect(status()).toBe('Ninguém está neste perfil ainda.');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: null, nome: 'Coordenação técnica', atende: false, coach: 'coordenacao' }));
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
