// A ficha da STRONIX Gestão no desenho novo. As regras têm os testes delas; aqui
// ficam as ligações entre a regra e o desenho.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';
import { taskOwnerText } from '../schedulePatch.js';

const timeline = vi.hoisted(() => ({ atual: [] }));
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => timeline.atual }));
vi.stubGlobal('window', { location: { origin: 'https://stronilead.com.br' } });

const { FichaGestao } = await import('../../views/ficha/FichaGestao.jsx');

const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };
const LEAD = { id: 'abc123', name: 'Ana Lima', whatsapp: '51999990000', status: 'Novo', createdAt: new Date(2026, 7, 20, 10, 0) };
const CLIENTE = {
  ...LEAD, status: 'Venda', lifecycleStage: 'cliente', lifecycleBucket: 'cliente', currentContractId: 'c1',
  currentContractStatus: 'ativo', currentPlanName: 'Anual', currentContractEndsAt: new Date(2027, 5, 1),
};

const ficha = ({ lead = LEAD, registros = [], papel = 'admin', tab } = {}) => {
  timeline.atual = registros;
  return renderToString(
    createElement(MemoryRouter, { initialEntries: ['/acad/ficha/abc123'] },
      createElement(LeadProfileContext.Provider, { value: profile },
        createElement(FichaGestao, {
          lead, tab, onTab: () => {}, onBack: () => {},
          appUser: { id: 'u1', name: 'Bruno', role: papel, tenantId: 'acad', authUid: 'auth-1', tenantModules: ['faltosos'] },
          statuses: [], tags: [], lossReasons: [], usersList: [], db: {}, funnels: [],
        }))));
};

describe('ficha da Gestão', () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 8, 25, 15, 0)); });
  afterAll(() => { vi.useRealTimers(); });

  it('o telefone sai com a máscara', () => {
    expect(ficha()).toContain('(51) 9 9999-0000');
  });

  it('o cadastro não é aba: é o botão ao lado de Conversar, só de quem edita cadastro', () => {
    const html = ficha();
    expect(html).toContain('Editar cadastro');
    expect(html).not.toMatch(/role="tab"[^>]*>Cadastro</);
    expect(ficha({ papel: 'professor' })).not.toContain('Editar cadastro');
  });

  // Bug de construção: o desenho lia campos do agendamento que não existem, e a
  // unidade e quem tem a tarefa sumiam da linha.
  it('o agendamento mostra a unidade, a anotação e de quem é a tarefa', () => {
    const html = ficha({ registros: [{
      id: 'a1', type: 'note', consultantName: 'Bia', createdAt: new Date(2026, 8, 25, 9, 0),
      text: `🔔 Visita agendada (Unidade Centro) p/ 28/09/2026, 18:00${taskOwnerText('Bia')}. Obs: Vem depois do trabalho.`,
    }] });
    expect(html).toContain('>Unidade Centro, tarefa de Bia<');
    expect(html).toContain('>Vem depois do trabalho.<');
    expect(html).not.toContain('Visita agendada (');
  });

  // Bug de construção: o quadro da Frequência recebia o estado da ficha no lugar
  // da situação do contrato, e o trancado aparecia como quem falta.
  it('com o contrato trancado, a frequência fica em pausa', () => {
    const html = ficha({ lead: { ...CLIENTE, currentContractStatus: 'trancado', presenca: { ultimoDia: '2026-08-01', dias: {} } } });
    expect(html).toContain('Em pausa');
    expect(html).toContain('Suspenso');
  });
});
