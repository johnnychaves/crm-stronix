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
async function montar({ appUser = GESTOR, url = '/acad/clientes' } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] },
      h(LeadProfileContext.Provider, { value: PERFIL }, h(ClientesGestao, { appUser, usersList: [GESTOR, PROFESSOR], db: {} }))));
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
