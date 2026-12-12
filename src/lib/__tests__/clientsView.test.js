// A tela Clientes no desenho da carteira (mockup A, 16/10/2026): o filtro de
// situação mora na faixa da carteira, e a barra do cabeçalho tem só as pílulas
// de Consultor e Plano, as mesmas do Pipeline e dos Relatórios. Renderizada em
// node, como em clientsProfessor.test.js.
import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';

const h = vi.hoisted(() => ({ items: [] }));

vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/usePagedLeads.js', () => ({
  usePagedLeads: () => ({ items: h.items, loading: false, hasMore: false, loadMore: () => {} }),
}));

const { ClientsView } = await import('../../views/ClientsView.jsx');

const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: 'clientes' };
const GESTOR = { id: 'u1', name: 'Bruno', role: 'admin', tenantId: 'acad', authUid: 'auth-1' };

const DAY = 864e5;
const em = (dias) => new Date(Date.now() + dias * DAY);
const cliente = (id, name, dias, extra = {}) => ({
  id, name, whatsapp: '11999990000', lifecycleStage: 'cliente', consultantId: 'u1', consultantName: 'Bruno',
  currentPlanName: 'Anual Musculação', currentContractValue: 2388, currentContractStatus: 'ativo',
  currentContractStartsAt: em(dias - 365), currentContractEndsAt: em(dias), ...extra,
});
const TRES = () => [cliente('a', 'Ana Ativa', 200), cliente('b', 'Bia Avencer', 10), cliente('c', 'Caio Vencido', -10)];

const DIEGO = { id: 'u9', name: 'Diego Prado', role: 'consultant', tenantId: 'acad', authUid: 'auth-9' };

const render = (url = '/acad/clientes', usersList = [GESTOR]) => renderToString(
  createElement(MemoryRouter, { initialEntries: [url] },
    createElement(LeadProfileContext.Provider, { value: profile },
      createElement(ClientsView, { appUser: GESTOR, usersList, db: {} }))));

describe('Clientes: a carteira e a barra de filtros', () => {
  it('a barra tem só Consultor e Plano, e a situação mora na faixa da carteira', () => {
    h.items = TRES();
    const html = render();
    expect(html).toContain('aria-label="Consultor"');
    expect(html).toContain('aria-label="Plano"');
    expect(html).not.toContain('aria-label="Situação"');
    expect(html).toContain('Situação da carteira');
  });

  it('o cabeçalho conta os clientes, e cada linha diz quanto falta do contrato', () => {
    h.items = TRES();
    const html = render();
    expect(html).toContain('3 clientes, do vencimento mais próximo');
    expect(html).toContain('vence em 10 dias');
    expect(html).toContain('venceu há 10 dias');
  });

  it('o cliente de teste aparece na lista e fica fora dos números', () => {
    h.items = [...TRES(), cliente('j', 'Johnny Teste', 200, { teste: true })];
    const html = render();
    expect(html).toContain('Johnny Teste');
    expect(html).toContain('3 clientes, do vencimento mais próximo');
    // Ativos na faixa: só a Ana, um terço dos três que contam.
    expect(html).toMatch(/Ativo<\/span><span[^>]*>1<\/span><span[^>]*>33(<!-- -->)?%/);
  });

  it('a situação do endereço recorta a lista e acende o botão da faixa', () => {
    h.items = TRES();
    const html = render('/acad/clientes?sit=a_vencer');
    expect(html).toContain('Bia Avencer');
    expect(html).not.toContain('Ana Ativa');
    expect(html).not.toContain('Caio Vencido');
    expect(html).toMatch(/aria-pressed="true"(?:(?!<\/button>)[\s\S])*A vencer/);
    expect(html).toContain('1 de 3 clientes');
  });

  it('com situação no endereço e o recorte vazio, a faixa fica para limpar o filtro', () => {
    h.items = TRES();
    // Diego não tem cliente: sem a pílula de Situação, a faixa é o único jeito de tirar a situação.
    const html = render('/acad/clientes?sit=a_vencer&resp=u9', [GESTOR, DIEGO]);
    expect(html).toContain('Nenhum cliente encontrado');
    expect(html).toContain('Situação da carteira');
    expect(html).toContain('Limpar filtro');
  });

  it('sem cliente nenhum não há faixa da carteira', () => {
    h.items = [];
    expect(render()).not.toContain('Situação da carteira');
  });
});

describe('Clientes: o risco de abandono (Stronix 2.0)', () => {
  const COM_MODULO = { ...GESTOR, tenantModules: ['faltosos'] };
  const ALTO = { nivel: 'alto', tipo: 'queda', motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.', antes: 6, agora: 2, queda: 66, semanas: [3, 3, 2, 4, 2, 0] };
  const MEDIO = { nivel: 'medio', tipo: 'novo', motivo: 'Matriculou há 40 dias e veio 1 vez nas últimas 2 semanas.', antes: null, agora: 1, queda: null, semanas: [0, 0, 0, 1, 1, 0] };
  const comRisco = () => [
    cliente('a', 'Ana Ativa', 200, { risco: ALTO }),
    cliente('b', 'Bia Avencer', 10, { risco: MEDIO }),
    cliente('c', 'Caio Calmo', 300),
  ];
  const renderCom = (url, appUser = COM_MODULO) => renderToString(
    createElement(MemoryRouter, { initialEntries: [url] },
      createElement(LeadProfileContext.Provider, { value: profile },
        createElement(ClientsView, { appUser, usersList: [GESTOR], db: {} }))));

  it('com o módulo, a coluna Risco mostra a pílula e a barra ganha a pílula Risco', () => {
    h.items = comRisco();
    const html = renderCom('/acad/clientes');
    expect(html).toContain('aria-label="Risco"');
    expect(html).toContain('>Risco</span>');
    expect(html).toContain('Risco alto · −66%');
    expect(html).toContain('Risco médio · aluno novo');
    // A pílula na linha é span: a linha inteira já é link.
    expect(html).not.toMatch(/<button[^>]*data-slot="risco-pilula"/);
  });

  it('o risco do endereço recorta a lista', () => {
    h.items = comRisco();
    const html = renderCom('/acad/clientes?risco=alto');
    expect(html).toContain('Ana Ativa');
    expect(html).not.toContain('Bia Avencer');
    expect(html).not.toContain('Caio Calmo');
    expect(html).toContain('1 de 3 clientes');
  });

  it('sem o módulo não há coluna, pílula nem recorte', () => {
    h.items = comRisco();
    const html = renderCom('/acad/clientes?risco=alto', GESTOR);
    expect(html).not.toContain('aria-label="Risco"');
    expect(html).not.toContain('Risco alto');
    expect(html).toContain('Bia Avencer');
  });
});
