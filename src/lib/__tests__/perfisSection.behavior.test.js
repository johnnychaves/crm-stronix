// @vitest-environment jsdom
// Configurações → Perfis de acesso (spec 2026-12-01-perfis-de-acesso; tela
// dos perfis livres, PR 2), em jsdom: a lista com o Gestor fixo, o perfil no endereço,
// as áreas em linhas com o detalhe na gaveta, o Atende leads, o papel no
// STRONIX Coach, a comparação, Salvar, Apagar, Duplicar e Novo perfil. A leitura e as gravações são dublês.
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
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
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
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button, a')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { expect(el).toBeTruthy(); await act(async () => { el.click(); }); };
const teclar = async (el, tecla) => { expect(el).toBeTruthy(); await act(async () => { el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: tecla, bubbles: true })); }); };
const gaveta = () => document.body.querySelector('[data-slot="sheet-content"]');
const nivel = (area, texto) => [...document.body.querySelectorAll(`[aria-label="Nível em ${area}"] button`)].find((r) => r.textContent === texto);
const chave = (nome) => document.body.querySelector(`[role="switch"][aria-label^="${nome}"]`);
const status = () => document.body.querySelector('[role="status"]')?.textContent || '';
const linhas = () => document.body.querySelector('[aria-label="Áreas do perfil"]');
const area = (nome) => [...linhas().querySelectorAll('button')].find((b) => b.textContent.startsWith(nome)) || null;
const pronto = () => clicar(botao('Pronto'));
const nomeDoPerfil = () => document.body.querySelector('[aria-label="Nome do perfil"]');
const opcoes = () => [...document.body.querySelectorAll('[role="option"]')];
const escolher = async (nome, texto) => {
  await teclar(document.body.querySelector(`[aria-label="${nome}"]`), 'ArrowDown');
  await teclar(opcoes().find((o) => o.textContent === texto), 'Enter');
};
const menu = (nome) => teclar(document.body.querySelector(`[aria-label="Opções de ${nome}"]`), 'Enter');
const itensDoMenu = () => [...document.body.querySelectorAll('[role="menuitem"]')];
const confirmar = async (texto) => clicar([...document.body.querySelectorAll('[data-slot="dialog-content"] button')].find((b) => b.textContent === texto));
async function digitar(input, valor) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, valor); input.dispatchEvent(new Event('input', { bubbles: true })); });
}

describe('Perfis de acesso', () => {
  it('a página é a lista, com o Gestor fixo, e cada linha abre o perfil no endereço', async () => {
    await montar();
    const itens = (lista) => [...document.body.querySelectorAll(`[aria-label="${lista}"] > li`)].map((li) => li.textContent);
    expect(itens('Perfis fixos').map((t) => t.split(' Fixo')[0])).toEqual(['Gestor', 'Consultor', 'Coordenador', 'Professor']);
    expect(itens('Perfis fixos')[1]).toContain('Meta de vendas: leads, visitas, aulas, renovações e vencidos2 pessoas');
    expect(itens('Perfis da academia')).toHaveLength(1);
    expect(itens('Perfis da academia')[0]).toContain('atende leads. Segue a Meta do Consultor');
    expect(botao('Estagiário').getAttribute('href')).toBe('/acad/configuracoes/perfis-de-acesso?perfil=estag');
    await clicar(botao('Gestor'));
    expect(corpo()).toContain('O Gestor sempre pode tudo');
    expect(corpo()).toContain('Johnny');
    await clicar(botao('Perfis de acesso'));
    expect(document.body.querySelector('[aria-label="Perfis da academia"]')).toBeTruthy();
  });

  it('o endereço com um perfil que sumiu diz isso, com a volta', async () => {
    await montar('?perfil=sumiu');
    expect(corpo()).toContain('Esse perfil não existe mais.');
    expect(botao('Perfis de acesso')).toBeTruthy();
  });

  it('o perfil diz o que abre, e cada área mostra o estado em texto', async () => {
    await montar('?perfil=consultor');
    expect(document.body.querySelector('h1').textContent).toBe('Consultor');
    expect(corpo()).toContain('2 pessoas neste perfil. Ele não pode ser excluído.');
    const itens = document.body.querySelector('[aria-label="Itens do menu"]').textContent;
    expect(itens).toContain('Pipeline e Leads');
    expect(itens).toContain('Clientes');
    expect(area('Pipeline e leads').textContent).toContain('4 de 5');
    expect(area('STRONIX Coach').textContent).toContain('Sem acesso');
    expect(area('Configurações').textContent).toContain('Desligada');
    expect(status()).toBe('');
  });

  it('"Só vê" tira as ações da área, marca a área como mudada e a barra diz para quantas pessoas vale', async () => {
    await montar('?perfil=consultor');
    await clicar(area('Pipeline e leads'));
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    expect(gaveta().textContent).toContain('Abre a tela, mas os botões de ação ficam escondidos.');
    await pronto();
    expect(area('Pipeline e leads').textContent).toContain('Só vê');
    expect(area('Pipeline e leads').textContent).toContain('mudou');
    expect(status()).toBe('1 área mudou: Pipeline e leads. Vale para 2 pessoas, que vão precisar entrar de novo.');
    expect(document.body.querySelector('[aria-label="Itens do menu"]').textContent).toContain('Pipeline e Leads (só vê)');
    await clicar(botao('Descartar'));
    expect(area('Pipeline e leads').textContent).toContain('4 de 5');
    expect(status()).toBe('');
  });

  it('uma ação se desliga sozinha, e "Ligar todas" liga a área inteira', async () => {
    await montar('?perfil=consultor');
    await clicar(area('Pipeline e leads'));
    await clicar(chave('Marcar perda'));
    expect(gaveta().textContent).toContain('Ações, 3 de 5');
    await clicar(botao('Ligar todas'));
    expect(gaveta().textContent).toContain('Ações, 5 de 5');
    await pronto();
    await clicar(area('Configurações'));
    await clicar(nivel('Configurações', 'Ligada'));
    expect(area('Configurações').textContent).toContain('7 de 7');
    await clicar(botao('Desligar todas'));
    expect(area('Configurações').textContent).toContain('Desligada');
  });

  it('o Atende leads não muda nos perfis de fábrica, e no perfil da academia sem gente muda', async () => {
    await montar('?perfil=consultor');
    await clicar(area('Pipeline e leads'));
    expect(chave('Atende leads').disabled).toBe(true);
    expect(corpo()).toContain('Nos perfis fixos, isso não muda.');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar('?perfil=estag');
    await clicar(area('Pipeline e leads'));
    expect(chave('Atende leads').disabled).toBe(false);
    await clicar(chave('Atende leads'));
    await pronto();
    expect(status()).toContain('1 área mudou: Pipeline e leads.');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'estag', atende: false, coach: 'off' }));
  });

  it('o fixo mostra a Meta diária sem deixar desligar; no da academia, quem não atende leads escolhe', async () => {
    const pilulas = () => [...document.body.querySelectorAll('[aria-label^="Meta diária de"] button')];
    await montar('?perfil=coordenador');
    expect(document.body.querySelector('[aria-label="O que tem na Meta diária"]').textContent).toContain('Querem cancelar');
    expect(pilulas()).toEqual([]);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar('?perfil=estag');
    expect(corpo()).toContain('Quem atende leads segue sempre a do Consultor.');
    await clicar(area('Pipeline e leads'));
    await clicar(chave('Atende leads'));
    await pronto();
    expect(document.body.querySelector('[aria-label="Itens do menu"]').textContent).not.toContain('Meta diária');
    await clicar(pilulas().find((b) => b.textContent === 'Professor'));
    expect(status()).toContain('A Meta diária mudou.');
    expect(document.body.querySelector('[aria-label="Itens do menu"]').textContent).toContain('Meta diária');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'estag', atende: false, meta: 'professor' }));
  });

  it('a lista apaga o perfil da academia sem ninguém; os fixos não têm menu', async () => {
    await montar();
    expect([...document.body.querySelectorAll('[aria-label^="Opções de"]')].map((b) => b.getAttribute('aria-label'))).toEqual(['Opções de Estagiário']);
    await menu('Estagiário');
    await clicar(itensDoMenu()[0]);
    await confirmar('Apagar');
    expect(apagarPerfil).toHaveBeenCalledWith('estag');
  });

  it('o papel no STRONIX Coach se escolhe na área dele e vai no salvar', async () => {
    await montar('?perfil=consultor');
    await clicar(area('STRONIX Coach'));
    await clicar([...document.body.querySelectorAll('[aria-label="Papel no STRONIX Coach"] [role="radio"]')].find((r) => r.textContent.startsWith('Coordenação')));
    await pronto();
    expect(area('STRONIX Coach').textContent).toContain('Coordenação');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: 'consultor', atende: true, coach: 'coordenacao' }));
  });

  it('comparar com outro perfil diz o que difere, na linha e no detalhe', async () => {
    await montar('?perfil=consultor');
    await escolher('Comparar com outro perfil', 'Professor');
    expect(area('Pipeline e leads').textContent).toContain('Atende leads diferente, 5 a mais em relação ao Professor');
    expect(area('STRONIX Coach').textContent).toContain('Papel diferente');
    await clicar(area('Pipeline e leads'));
    expect(gaveta().textContent).toContain('No perfil Professor, não atende.');
  });

  it('salvar manda o rascunho; a recusa aparece no alerta', async () => {
    await montar('?perfil=consultor');
    await clicar(area('Pipeline e leads'));
    await clicar(nivel('Pipeline e leads', 'Só vê'));
    await pronto();
    salvarPerfil.mockResolvedValueOnce({ erro: 'Já existe um perfil com esse nome.' });
    await clicar(botao('Salvar'));
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Já existe um perfil com esse nome.');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'consultor', atende: true, coach: 'off' }));
    expect(salvarPerfil.mock.calls[1][0].permissoes).not.toContain('lead.criar');
    expect(toast.success).toHaveBeenCalledWith('Perfil salvo.');
  });

  it('apagar: sem ninguém, pergunta, apaga e volta à lista; com gente, não aparece e a página diz o que fazer', async () => {
    await montar('?perfil=estag');
    await menu('Estagiário');
    await clicar(itensDoMenu().find((i) => i.textContent === 'Apagar'));
    expect(apagarPerfil).not.toHaveBeenCalled();
    await confirmar('Apagar');
    expect(apagarPerfil).toHaveBeenCalledWith('estag');
    expect(document.body.querySelector('[aria-label="Perfis da academia"]')).toBeTruthy();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    usersList = [...usersList, { id: 'c', name: 'Carla', role: 'consultant', acesso: { perfilId: 'estag', permissoes: [], alcance: {}, versao: 1 } }];
    await montar('?perfil=estag');
    expect(corpo()).toContain('Para apagar o perfil, passe as pessoas para outro antes.');
    await menu('Estagiário');
    expect(itensDoMenu().map((i) => i.textContent)).toEqual(['Duplicar']);
  });

  it('a troca na lista de pessoas só oferece perfis com o mesmo Atende leads e leva o "dá aula"', async () => {
    await montar('?perfil=consultor');
    await teclar(document.body.querySelector('[aria-label="Perfil de Ana"]'), 'ArrowDown');
    expect(opcoes().map((o) => o.textContent)).toEqual(['Consultor', 'Estagiário']);
    await teclar(opcoes()[1], 'Enter');
    expect(atribuirPerfil).not.toHaveBeenCalled();
    await confirmar('Trocar o perfil');
    expect(atribuirPerfil).toHaveBeenCalledWith({ userDocId: 'a', perfilId: 'estag', daAula: false, allowExtra: false });
  });

  it('a pessoa que não cabe nas vagas pergunta de novo antes de entrar como extra', async () => {
    atribuirPerfil.mockResolvedValueOnce({ extra: 49 });
    await montar('?perfil=consultor');
    await escolher('Perfil de Ana', 'Estagiário');
    await confirmar('Trocar o perfil');
    expect(corpo()).toContain('+R$ 49/mês');
    await confirmar('Confirmar');
    expect(atribuirPerfil).toHaveBeenLastCalledWith({ userDocId: 'a', perfilId: 'estag', daAula: false, allowExtra: true });
  });

  it('no Professor, a pessoa diz que dá aula', async () => {
    await montar('?perfil=professor');
    expect(corpo()).toContain('HeloísaDá aula');
  });

  it('Duplicar abre a cópia, com o que o perfil tinha', async () => {
    await montar('?perfil=consultor');
    await menu('Consultor');
    await clicar(itensDoMenu().find((i) => i.textContent === 'Duplicar'));
    expect(nomeDoPerfil().value).toBe('Cópia de Consultor');
    expect(area('Pipeline e leads').textContent).toContain('4 de 5');
  });

  it('Novo perfil começa em branco ou de um modelo e, salvo, abre no endereço dele', async () => {
    await montar();
    await clicar(botao('Novo perfil'));
    expect(nomeDoPerfil().value).toBe('');
    expect(status()).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(area('Pipeline e leads').textContent).toContain('Desligada');
    await clicar(botao('Salvar'));
    expect(salvarPerfil).not.toHaveBeenCalled();

    await clicar(botao('Coordenador'));
    expect(area('STRONIX Coach').textContent).toContain('Coordenação');
    expect(area('Agenda').textContent).toContain('5 de 5');
    await digitar(nomeDoPerfil(), 'Coordenação técnica');
    expect(status()).toBe('Ninguém está neste perfil ainda.');
    salvarPerfil.mockResolvedValueOnce({ ok: true, perfilId: 'coord', sessoesEncerradas: 0 });
    await clicar(botao('Salvar'));
    expect(salvarPerfil).toHaveBeenCalledWith(expect.objectContaining({ id: null, nome: 'Coordenação técnica', atende: false, coach: 'coordenacao', meta: 'coordenador' }));
    // A leitura ainda não trouxe o perfil: a página espera, sem dizer que sumiu.
    expect(corpo()).toContain('Abrindo o perfil…');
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
    expect(listaDePerfis([]).map((p) => p.id)).toEqual(['consultor', 'coordenador', 'professor']);
  });
});
