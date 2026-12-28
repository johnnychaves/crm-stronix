// @vitest-environment jsdom
// Leads, Aulas experimentais e Visitas da Gestão montadas: a faixa, os dias, o
// período, os filtros no endereço e o que a janela Exportar abre.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ items: [], loading: false }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', db: {}, auth: {}, storage: {} }));
vi.mock('firebase/firestore', async (original) => ({ ...(await original()), collection: () => ({}), query: () => ({}), where: () => ({}), getCountFromServer: async () => ({ data: () => ({ count: 9 }) }) }));
vi.mock('../../hooks/usePagedLeads.js', () => ({ specToConstraints: () => [], usePagedLeads: () => ({ items: s.items, loading: s.loading, hasMore: false, loadMore: () => {} }) }));

const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { LeadsGestao } = await import('../../views/leads/LeadsGestao.jsx');
const { CompromissosGestao } = await import('../../views/leads/CompromissosGestao.jsx');

const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'leads' };
const GESTOR = { id: 'u1', name: 'Johnny', role: 'admin', authUid: 'ug', tenantId: 'acad', tenantModules: ['faltosos'] };
const BIANCA = { id: 'u2', name: 'Bianca Reis', role: 'consultor', authUid: 'ub', tenantId: 'acad', status: 'ativo' };
const FUNIS = [{ id: 'f1', name: 'Comercial', isDefault: true }];
const FASES = [{ id: 's1', name: 'Novo', funnelId: 'f1', order: 1 }, { id: 's2', name: 'Agendado', funnelId: 'f1', order: 2 }];
const as = (dias, hora) => { const d = new Date(); d.setDate(d.getDate() + dias); d.setHours(hora, 0, 0, 0); return d; };

let root = null;
async function montar(tela, props, url) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [url] },
      h(GeneralConfigContext.Provider, { value: { contratos: [], modalities: [{ id: 'm', name: 'Pilates' }], professores: [{ id: 'p1', nome: 'Camila Luz' }] } },
        h(LeadProfileContext.Provider, { value: PERFIL }, h(tela, { appUser: GESTOR, usersList: [GESTOR, BIANCA], db: {}, ...props })))));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = ''; s.items = []; s.loading = false;
});

const texto = () => document.body.textContent;
const linhas = () => [...document.querySelectorAll('a[href^="/acad/ficha/"]')];
const nomes = () => linhas().map((a) => a.querySelector('.truncate.font-semibold').textContent);
const botao = (re) => [...document.querySelectorAll('button')].find((b) => re.test(b.textContent));
const clicar = (el) => act(async () => { el.click(); });

describe('Leads da Gestão', () => {
  const lead = (id, name, status, extra = {}) => ({ id, name, status, funnelId: 'f1', whatsapp: '(51) 99999-0000', consultantId: 'u2', consultantName: 'Bianca Reis', createdAt: as(-3, 9), ...extra });
  const LISTA = () => [lead('a', 'Ana Nova', 'Novo', { nextFollowUp: as(-2, 9), nextFollowUpType: 'mensagem' }), lead('b', 'Bruno Marcado', 'Agendado', { createdAt: as(-1, 9) }), lead('c', 'Caio Perdido', 'Perda', { createdAt: as(-9, 9) })];
  const props = { interactions: [], statuses: FASES, funnels: FUNIS, sources: [], selectedFunnelId: 'f1', setSelectedFunnelId: () => {} };

  it('mostra o mais novo primeiro, a fase e a próxima ação', async () => {
    s.items = LISTA();
    await montar(LeadsGestao, props, '/acad/leads');
    expect(nomes()).toEqual(['Bruno Marcado', 'Ana Nova', 'Caio Perdido']);
    expect(texto()).toContain('3 leads no funil Comercial.');
    expect(linhas()[1].querySelector('.text-grave-texto')).not.toBeNull();
  });

  it('a faixa filtra por fase, e Limpar filtros devolve a lista e o foco', async () => {
    s.items = LISTA();
    await montar(LeadsGestao, props, '/acad/leads');
    await clicar(botao(/^1Agendado/));
    expect(nomes()).toEqual(['Bruno Marcado']);
    expect(texto()).toContain('1 de 3 leads.');
    await clicar(botao(/^Limpar filtros$/));
    expect(nomes()).toHaveLength(3);
    expect(document.activeElement.tagName).toBe('H1');
  });

  it('enquanto carrega não diz que está vazia', async () => {
    s.loading = true;
    await montar(LeadsGestao, props, '/acad/leads');
    expect(texto()).toContain('Carregando os leads…');
    expect(texto()).not.toContain('Nenhum lead encontrado');
  });
});

describe('Aulas e Visitas da Gestão', () => {
  // A lista põe primeiro o que ainda vai acontecer, então a ordem depende da hora:
  // o relógio fica nas 8h, antes das aulas de hoje.
  beforeEach(() => { const oito = new Date(); oito.setHours(8, 0, 0, 0); vi.useFakeTimers({ toFake: ['Date'], now: oito }); });
  afterEach(() => { vi.useRealTimers(); });

  const aula = (id, name, quando, extra = {}) => ({ id, name, status: 'Agendado', funnelId: 'f1', whatsapp: '(51) 98888-0000', dor: 'Dor nas costas', consultantId: 'u2', consultantName: 'Bianca Reis', appointmentType: 'aula_experimental', appointmentScheduledFor: quando, appointmentModality: 'Pilates', appointmentProfessorId: 'p1', appointmentProfessorName: 'Camila Luz', ...extra });
  const LISTA = () => [aula('a', 'Ana Hoje', as(0, 9), { appointmentOutcome: 'compareceu' }), aula('b', 'Bruno Ontem', as(-1, 10)), aula('c', 'Caio Sozinho', as(0, 11), { appointmentSoloTraining: true, appointmentProfessorId: null, appointmentProfessorName: null })];

  it('abre em hoje e troca de dia', async () => {
    s.items = LISTA();
    await montar(CompromissosGestao, { appointmentType: 'aula_experimental' }, '/acad/leads/aulas');
    expect(nomes()).toEqual(['Ana Hoje', 'Caio Sozinho']);
    expect(linhas()[0].textContent).toContain('com Camila Luz');
    await clicar(botao(/^Ontem1/));
    expect(nomes()).toEqual(['Bruno Ontem']);
    expect(linhas()[0].textContent).toContain('Sem desfecho');
  });

  it('o filtro de professor vem do endereço e se limpa', async () => {
    s.items = LISTA();
    await montar(CompromissosGestao, { appointmentType: 'aula_experimental' }, '/acad/leads/aulas?prof=p1');
    expect(nomes()).toEqual(['Ana Hoje']);
    await clicar(botao(/^Limpar filtros$/));
    expect(nomes()).toHaveLength(2);
  });

  it('o período sem as duas datas é recusado e não fecha o balão', async () => {
    await montar(CompromissosGestao, { appointmentType: 'visita' }, '/acad/leads/visitas');
    expect(texto()).toContain('Nenhuma visita por aqui');
    await clicar(botao(/^Período$/));
    await clicar(botao(/^Ver período$/));
    expect(document.querySelector('[role=alert]').textContent).toBe('Informe início e fim.');
  });

  it('Exportar abre a janela, e só as aulas têm professor e modalidade', async () => {
    await montar(CompromissosGestao, { appointmentType: 'visita' }, '/acad/leads/visitas');
    await clicar(botao(/^Exportar$/));
    const janela = document.querySelector('[role=dialog]');
    expect(janela.textContent).toContain('Toda a equipe');
    expect(janela.textContent).toContain('Todos os desfechos');
    expect(janela.textContent).not.toContain('Todos os professores');
  });
});
