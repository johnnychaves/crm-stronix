// @vitest-environment jsdom
// Clientes da Gestão montada: a faixa que filtra, o risco nas três cores, o
// Limpar filtros e quem vê o convite para matricular.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { hojeEmBrasilia, somarDias } from '../faltosos/dias.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ items: [], loading: false }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', db: {}, auth: {}, storage: {} }));
vi.mock('../../hooks/usePagedLeads.js', () => ({ usePagedLeads: () => ({ items: s.items, loading: s.loading, hasMore: false, loadMore: () => {} }) }));

const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { ClientesGestao } = await import('../../views/clientes/ClientesGestao.jsx');

const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'clientes' };
const GESTOR = { id: 'u1', name: 'Johnny', role: 'admin', authUid: 'ug', tenantId: 'acad', tenantModules: ['faltosos'] };
const PROFESSOR = { id: 'p', name: 'Rafa', role: 'professor', professorId: 'x', authUid: 'up', tenantId: 'acad', tenantModules: ['faltosos'] };
const em = (dias) => new Date(Date.now() + dias * 864e5);
const hoje = hojeEmBrasilia(new Date());
const veio = (...ha) => ({ ultimoDia: somarDias(hoje, -Math.min(...ha)), dias: ha.map((n) => somarDias(hoje, -n)) });
const cliente = (id, name, dias, extra = {}) => ({
  id, name, whatsapp: '(51) 99999-0000', lifecycleStage: 'cliente', consultantId: 'u1', consultantName: 'Johnny Chaves',
  currentPlanName: 'Anual Musculação', currentContractValue: 2388, currentContractStatus: 'ativo',
  currentContractStartsAt: em(dias - 365), currentContractEndsAt: em(dias), ...extra,
});
const LISTA = () => [
  cliente('a', 'Ana Alta', 200, { presenca: veio(2), risco: { nivel: 'alto', tipo: 'queda', motivo: 'Vinha 3 e veio 1.', queda: 66, semanas: [3, 3, 2, 3, 1, 1] } }),
  cliente('b', 'Bia Sumida', 10, { presenca: veio(20) }),
  cliente('c', 'Caio Calmo', 300, { presenca: veio(1, 3) }),
  cliente('d', 'Davi Vencido', -10, { presenca: veio(30) }),
  cliente('t', 'Teste Silva', 100, { teste: true }),
];

let root = null;
async function montar({ appUser = GESTOR, url = '/acad/clientes', faltosos = null } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] },
      h(GeneralConfigContext.Provider, { value: { contractThresholdDays: 30, faltosos } },
        h(LeadProfileContext.Provider, { value: PERFIL }, h(ClientesGestao, { appUser, usersList: [GESTOR, PROFESSOR], db: {} })))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = ''; s.items = []; s.loading = false;
});

const texto = () => document.body.textContent;
const linhas = () => [...document.querySelectorAll('a[href^="/acad/ficha/"]')];
const nomes = () => linhas().map((a) => a.querySelector('.font-semibold.block').textContent);
const botao = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent));
const clicar = (el) => act(async () => { el.click(); });

describe('Clientes da Gestão', () => {
  it('quem vence antes vem primeiro, e o cliente de teste fica fora dos números', async () => {
    s.items = LISTA();
    await montar();
    expect(nomes()).toEqual(['Davi Vencido', 'Bia Sumida', 'Teste Silva', 'Ana Alta', 'Caio Calmo']);
    expect(texto()).toContain('4 clientes. Quem vence antes aparece primeiro.');
    expect(botao(/Ativos/).textContent).toMatch(/^2/);
  });

  it('o risco sai em vermelho no grave e em verde no baixo, e o vencido não tem cor', async () => {
    s.items = LISTA();
    await montar();
    const cor = (nome) => linhas().find((a) => a.textContent.includes(nome)).innerHTML.match(/text-(grave|atencao|tranquilo)-texto/)?.[1];
    expect(cor('Ana Alta')).toBe('grave');
    expect(cor('Bia Sumida')).toBe('grave');
    expect(cor('Caio Calmo')).toBe('tranquilo');
    expect(cor('Davi Vencido')).toBeUndefined();
    expect(texto()).toContain('Sem vir há 20 dias');
    expect(texto()).toContain('Caiu 66%');
  });

  it('a faixa filtra a lista, e Limpar filtros volta tudo', async () => {
    s.items = LISTA();
    await montar({ url: '/acad/clientes?risco=alto,sem_vir' });
    expect(nomes()).toEqual(['Bia Sumida', 'Ana Alta']);
    await clicar(botao(/A vencer/));
    expect(nomes()).toEqual(['Bia Sumida']);
    expect(botao(/A vencer/).getAttribute('aria-pressed')).toBe('true');
    expect(texto()).toContain('1 de 4 clientes.');
    await clicar(botao(/^Limpar filtros$/));
    expect(nomes()).toHaveLength(5);
  });

  // Revisão de 27/12/2026: os dois botões somem com o clique, e o foco caía no body.
  it('Limpar filtros e Mostrar mais não perdem o foco', async () => {
    s.items = Array.from({ length: 60 }, (_, i) => cliente(`c${i}`, `Aluno ${i}`, 40 + i));
    await montar({ url: '/acad/clientes?sit=ativo' });
    const limpar = botao(/^Limpar filtros$/);
    expect(limpar.closest('[aria-live]')).toBeNull();
    limpar.focus();
    await clicar(limpar);
    expect(document.activeElement.tagName).toBe('H1');
    const antes = linhas().length;
    await clicar(botao(/^Mostrar mais/));
    expect(document.activeElement).toBe(linhas()[antes]);
  });

  it('o motivo do risco também é lido, e não só a dica do mouse', async () => {
    s.items = LISTA();
    await montar();
    const lido = [...linhas().find((a) => a.textContent.includes('Ana Alta')).querySelectorAll('.sr-only')].map((e) => e.textContent).join();
    expect(lido).toContain('Vinha 3 e veio 1.');
  });

  // Sem passagem chegando, todo mundo passaria de 7 dias e ficaria em vermelho.
  it('com a catraca parada o risco some, com o filtro dele, e a tela diz por quê', async () => {
    s.items = LISTA();
    await montar({ url: '/acad/clientes?risco=sem_vir', faltosos: { ultimaContaCatraca: somarDias(hoje, -5), pronta: true } });
    expect(nomes()).toHaveLength(5);
    expect(texto()).toContain('a leitura da catraca parou');
    expect(texto()).not.toContain('Sem vir');
    expect(document.body.innerHTML).not.toContain('text-grave-texto');
  });

  it('o convite para matricular é de quem matricula', async () => {
    await montar();
    expect(texto()).toContain('Matricule um lead pelo Pipeline');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ appUser: PROFESSOR });
    expect(texto()).toContain('Nenhum cliente encontrado');
    expect(texto()).not.toContain('Matricule');
  });

  it('carregando não mostra o vazio', async () => {
    s.loading = true;
    await montar();
    expect(texto()).toContain('Carregando clientes…');
    expect(texto()).not.toContain('Nenhum cliente');
  });
});
