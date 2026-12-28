// @vitest-environment jsdom
// O Agendar da ficha da STRONIX Gestão (AgendarDaFicha.jsx), de ponta a ponta na
// tela: um passo por vez, qualquer data e o Freepass sozinho (pedido do Johnny,
// 27/12/2026). A gravação é a de sempre e tem os testes dela; aqui se confere o
// pedido que chega nela.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { hrefFor } from '../routes.js';

const m = vi.hoisted(() => ({ freepasses: [], aulas: [], registros: [], dias: [], resposta: null }));
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos', AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useLeadFreepasses.js', () => ({ useLeadFreepasses: () => m.freepasses }));
vi.mock('../../hooks/useLeadAulas.js', () => ({ useLeadAulas: () => m.aulas }));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => [] }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: null, erro: false }) }));
vi.mock('../../hooks/useRegistrosDosHorarios.js', () => ({ useRegistrosDosHorarios: ({ dias }) => { m.dias.push(dias); return { registros: m.registros, erro: null }; } }));
const gravarAgendamento = vi.fn(async () => m.resposta || { ok: true, mensagem: 'Agendado.' });
vi.mock('../agendamentoWrites.js', async (original) => ({ ...(await original()), gravarAgendamento: (ctx, pedido) => gravarAgendamento(ctx, pedido) }));
const writeFreepassLaunch = vi.fn(async () => {});
vi.mock('../freepassWrites.js', () => ({ writeFreepassLaunch: (a) => writeFreepassLaunch(a), writeFreepassEnd: vi.fn() }));
vi.mock('../agenda/horariosExpWrites.js', async (original) => ({ ...(await original()), conferirVaga: async () => ({ n: 1 }) }));
const writeFreepassAulaMove = vi.fn(async () => ({ refused: null }));
vi.mock('../freepassAgendaWrites.js', async (original) => ({ ...(await original()), writeFreepassAulaMove: (a) => writeFreepassAulaMove(a) }));

const { FichaGestao } = await import('../../views/ficha/FichaGestao.jsx');
const { ScheduleWizard } = await import('../../components/profile/ScheduleWizard.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ANA = { id: 'u2', name: 'Ana Consultora', role: 'consultant', tenantId: 'acad', authUid: 'auth-2', introsDismissed: { 'novidade-registro-geral': true }, tenantModules: ['faltosos'] };
const BIA = { ...ANA, id: 'u3', name: 'Bia Souza', authUid: 'auth-3' };
const GESTOR = { ...ANA, id: 'u1', name: 'Gil Gestor', role: 'admin', authUid: 'auth-1' };
const LEAD = { id: 'l1', name: 'Rafaela Souza', whatsapp: '11988887777', status: 'Novo', createdAt: new Date(2026, 8, 1), tags: [], consultantId: 'u2', consultantName: 'Ana Consultora' };
const T3 = { id: 't3', name: 'Funcional 3 aulas', modalidadeId: 'm1', kind: 'aulas', quantity: 3, padrao: true, ativo: true };
const T7 = { id: 't7', name: 'Funcional 7 dias', modalidadeId: 'm1', kind: 'dias', quantity: 7, ativo: true };
const FP = { id: 'f1', leadId: 'l1', kind: 'aulas', total: 3, aulas: 2, typeName: 'Funcional 3 aulas', modalidadeId: 'm1', modalidadeName: 'Funcional', status: 'correndo', startsAt: new Date(2026, 9, 10), endsAt: null, contractAtStart: null };
const HORARIOS = [1, 2, 3, 4, 5].flatMap((d) => ['09:00', '18:00'].map((inicio) => ({ id: `h${d}-${inicio}`, diaSemana: d, inicio, duracaoMin: 50, vagas: 1, modalidadeIds: ['m1'] })));
const CONFIG = {
  modalities: [{ id: 'm1', name: 'Funcional' }, { id: 'm2', name: 'Pilates' }], units: [{ id: 'n1', name: 'Centro', address: 'Rua dos Andradas, 1234' }],
  professores: [{ id: 'p1', nome: 'Leonardo', modalidadeIds: ['m1'] }, { id: 'p2', nome: 'Lívia', modalidadeIds: ['m1', 'm2'] }], freepassTypes: [T3, T7],
  horariosExperimental: HORARIOS, horariosVisita: [], metaWeekdays: [1, 2, 3, 4, 5], planos: [], contratos: [], dores: [], renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15, contractThresholdDays: 30,
};

let root = null;
async function montar({ lead = LEAD, appUser = ANA, tab = 'timeline', state = null } = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/ficha/l1', state }] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null } },
          h(GeneralConfigContext.Provider, { value: CONFIG },
            h(FichaGestao, { lead, tab, onTab: () => {}, onBack: () => {}, appUser, statuses: [], tags: [], lossReasons: [], usersList: [ANA, BIA], db: {}, funnels: [] }))))));
  });
}
const janela = () => document.querySelector('[role="dialog"]');
const botao = (texto, em = janela()) => [...em.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { expect(el, 'controle não encontrado').toBeTruthy(); await act(async () => { el.click(); }); };
const dia = async (iso) => clicar(janela().querySelector(`[data-dia="${iso}"]`));
const mesSeguinte = async () => clicar(janela().querySelector('[aria-label="Próximo mês"]'));
const marcar = async (nome) => clicar([...janela().querySelectorAll('label')].find((l) => l.textContent.startsWith(nome))?.querySelector('input'));
const abrir = async (tipo) => { await clicar(botao('Agendar', document.body)); await clicar(botao(tipo)); };
const passoDe = () => janela().querySelector('[aria-current="step"]')?.textContent;
const pedido = () => gravarAgendamento.mock.calls[0][1];

beforeEach(() => {
  // Sexta, 16/10/2026, 10h.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 16, 10, 0));
  Object.assign(m, { freepasses: [], aulas: [], registros: [], dias: [], resposta: null });
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  for (const f of [gravarAgendamento, writeFreepassLaunch, writeFreepassAulaMove, ...Object.values(toast)]) f.mockClear();
  vi.useRealTimers();
});

describe('Agendar da Gestão', () => {
  it('visita em qualquer data: seis meses à frente, sem limite de cinco dias', async () => {
    await montar();
    await abrir('Visita');
    await clicar(botao('Centro'));
    for (let i = 0; i < 6; i += 1) await mesSeguinte();
    await dia('2027-04-30');
    await clicar(botao('10:00'));
    await clicar(botao('Continuar'));
    expect(janela().textContent).toContain('Sexta-feira, 30/04, às 10:00');
    await clicar(botao('Agendar'));
    expect(pedido()).toMatchObject({ typeLabel: 'Visita', unidade: 'Centro', date: new Date(2027, 3, 30, 10, 0), horario: null, freepass: null });
    expect(janela()).toBe(null);
  });

  it('o pedido tem as mesmas chaves do Agendar do Stronilead', async () => {
    await montar();
    await abrir('Visita');
    await clicar(botao('Centro'));
    await dia('2026-10-19');
    await clicar(botao('10:00'));
    await clicar(botao('Continuar'));
    await clicar(botao('Agendar'));
    const daGestao = Object.keys(pedido()).sort();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '<div id="w"></div>';
    root = createRoot(document.getElementById('w'));
    const onConfirm = vi.fn(async () => true);
    await act(async () => { root.render(h(GeneralConfigContext.Provider, { value: CONFIG }, h(ScheduleWizard, { onConfirm, initialTypeId: 'visita', freepassOn: true }))); });
    await clicar(botao('Centro', document.body));
    await clicar(botao('Segunda', document.body));
    await clicar(botao('Confirmar', document.body));
    expect(Object.keys(onConfirm.mock.calls[0][0]).sort()).toEqual(daGestao);
  });

  it('aula com freepass de 3 aulas: marca uma, repete por semana e vai com dois professores', async () => {
    await montar();
    await abrir('Aula experimental');
    await clicar(botao('Funcional'));
    await clicar(botao('Funcional 3 aulas'));
    expect(janela().textContent).toContain('Marque as 3 aulas');
    await dia('2026-10-20');
    await clicar(botao('09:00'));
    expect(janela().textContent).toContain('Faltam 2 aulas.');
    await clicar(botao('Repetir na mesma hora'));
    await clicar(botao('Continuar'));
    await marcar('Leonardo');
    await marcar('Lívia');
    await clicar(botao('Continuar'));
    await clicar(botao('Dar o freepass e agendar'));
    expect(pedido()).toMatchObject({ modalidade: 'Funcional', professorId: 'p1', professorIds: ['p1', 'p2'], freepass: { kind: 'launch', typeId: 't3' } });
    expect(pedido().freepass.aulas.map((a) => [a.date, a.horarioId, a.professorIds])).toEqual([20, 27].map((d) => [new Date(2026, 9, d, 9, 0), 'h2-09:00', ['p1', 'p2']]).concat([[new Date(2026, 10, 3, 9, 0), 'h2-09:00', ['p1', 'p2']]]));
  });

  it('freepass por dias sozinho começa num dia lá na frente e não marca aula', async () => {
    await montar();
    await abrir('Freepass');
    await clicar(botao('Funcional'));
    await clicar(botao('Funcional 7 dias'));
    await mesSeguinte(); await mesSeguinte();
    await dia('2026-12-10');
    expect(janela().textContent).toContain('16/12');
    await clicar(botao('Continuar'));
    await clicar(botao('Dar o freepass'));
    expect(writeFreepassLaunch).toHaveBeenCalledTimes(1);
    expect(writeFreepassLaunch.mock.calls[0][0]).toMatchObject({ type: { id: 't7' }, modalidadeName: 'Funcional', startsAt: new Date(2026, 11, 10) });
    expect(gravarAgendamento).not.toHaveBeenCalled();
    expect(janela()).toBe(null);
  });

  it('o Dar freepass da aba Contratos abre direto na modalidade e marca as aulas', async () => {
    await montar({ tab: 'contratos' });
    await clicar([...document.querySelectorAll('button')].find((b) => /freepass/i.test(b.textContent)));
    expect(janela().textContent).toContain('Freepass de qual modalidade?');
    await clicar(botao('Funcional'));
    await clicar(botao('Funcional 3 aulas'));
    await dia('2026-10-19');
    await clicar(botao('18:00'));
    await clicar(botao('Repetir na mesma hora'));
    await clicar(botao('Continuar'));
    await marcar('Treina sozinho');
    await clicar(botao('Continuar'));
    await clicar(botao('Dar o freepass e agendar'));
    expect(pedido().freepass).toMatchObject({ kind: 'launch', typeId: 't3', via: 'contratos', fresh: true });
    expect(pedido().freepass.aulas).toHaveLength(3);
    expect(pedido()).toMatchObject({ professorId: null, soloTraining: true });
  });

  it('quem já teve freepass: o consultor é barrado e o gestor dá outro com aviso', async () => {
    m.freepasses = [{ ...FP, status: 'encerrado' }];
    await montar();
    await abrir('Freepass');
    await clicar(botao('Funcional'));
    expect(janela().textContent).toContain('Só o gestor libera outro.');
    expect(botao('Funcional 7 dias')).toBe(null);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ appUser: GESTOR });
    await abrir('Freepass');
    await clicar(botao('Funcional'));
    await clicar(botao('Funcional 7 dias'));
    await clicar(botao('Continuar'));
    await clicar(botao('Dar mesmo assim'));
    expect(writeFreepassLaunch).toHaveBeenCalledTimes(1);
  });

  it('lead em Perda não recebe freepass: nem a opção, nem o passo', async () => {
    await montar({ lead: { ...LEAD, status: 'Perda' } });
    await clicar(botao('Agendar', document.body));
    expect(botao('Freepass')).toBe(null);
    await clicar(botao('Aula experimental'));
    await clicar(botao('Funcional'));
    expect(passoDe()).toContain('Dia e horário');
  });

  it('horário lotado fica fechado, com o nome de quem ocupa', async () => {
    m.registros = [{ id: 'r1', leadId: 'x', leadName: 'Otávio Lemos', type: 'aula', modality: 'Funcional', status: 'agendada', scheduledFor: new Date(2026, 9, 19, 9, 0) }];
    await montar();
    await abrir('Aula experimental');
    await clicar(botao('Funcional'));
    await clicar(botao('Só a aula'));
    await dia('2026-10-19');
    expect(botao('09:00')).toMatchObject({ disabled: true });
    expect(botao('09:00').getAttribute('aria-label')).toContain('Otávio L.');
    expect(botao('18:00').disabled).toBe(false);
  });

  it('mês depois dos 60 dias: a leitura dos horários ocupados cresce até ele', async () => {
    await montar();
    await abrir('Aula experimental');
    await clicar(botao('Funcional'));
    await clicar(botao('Só a aula'));
    expect(Math.max(...m.dias)).toBe(60);
    for (let i = 0; i < 4; i += 1) await mesSeguinte();
    // De 16/10/2026 a 28/02/2027.
    expect(Math.max(...m.dias)).toBe(136);
  });

  it('Remarcar abre no Dia e horário, com o resto pronto, e vai direto para conferir', async () => {
    const at = new Date(2026, 9, 20, 18, 0);
    m.freepasses = [FP];
    m.aulas = [{ id: 'pend', leadId: 'l1', type: 'aula', status: 'agendada', freepassId: 'f1', modality: 'Funcional', professorId: 'p2', professorIds: ['p2', 'p1'], scheduledFor: at }];
    // A aula que está sendo movida não ocupa o próprio horário.
    m.registros = m.aulas;
    await montar({ lead: { ...LEAD, currentAulaId: 'pend', appointmentType: 'aula_experimental', appointmentModality: 'Funcional', appointmentScheduledFor: at, nextFollowUp: at, nextFollowUpType: 'Aula Experimental' } });
    await clicar(botao('Remarcar', document.body));
    expect(passoDe()).toContain('Dia e horário');
    expect(janela().textContent).toContain('Hoje está marcado para 20/10, às 18:00.');
    await dia('2026-10-20');
    expect(botao('18:00').disabled).toBe(false);
    await dia('2026-10-22');
    await clicar(botao('09:00'));
    await clicar(botao('Continuar'));
    expect(passoDe()).toContain('Conferir');
    await clicar(botao('Remarcar'));
    expect(pedido()).toMatchObject({ date: new Date(2026, 9, 22, 9, 0), professorIds: ['p2', 'p1'], freepass: { kind: 'use', freepassId: 'f1', moving: true }, horario: { id: 'h4-09:00' } });
  });

  it('mudar uma aula do freepass que não é a da vez leva os professores escolhidos', async () => {
    m.freepasses = [{ ...FP, aulas: 3 }];
    m.aulas = [20, 27].map((d, i) => ({ id: `a${i}`, leadId: 'l1', type: 'aula', status: 'agendada', freepassId: 'f1', modality: 'Funcional', professorId: 'p1', scheduledFor: new Date(2026, 9, d, 18, 0) }));
    await montar({ tab: 'contratos', lead: { ...LEAD, currentAulaId: 'a0', appointmentType: 'aula_experimental', appointmentModality: 'Funcional', appointmentScheduledFor: m.aulas[0].scheduledFor } });
    await clicar([...document.querySelectorAll('button')].filter((b) => b.textContent.startsWith('Remarcar'))[1]);
    expect(janela().textContent).toContain('Remarcar a 2ª aula');
    // O dia da outra aula do freepass não se escolhe.
    expect(janela().querySelector('[data-dia="2026-10-20"]').disabled).toBe(true);
    await mesSeguinte();
    await dia('2026-11-03');
    await clicar(botao('18:00'));
    await clicar(botao('Continuar'));
    await marcar('Lívia');
    await clicar(botao('Continuar'));
    await clicar(botao('Remarcar'));
    expect(writeFreepassAulaMove).toHaveBeenCalledTimes(1);
    expect(writeFreepassAulaMove.mock.calls[0][0]).toMatchObject({
      aula: { id: 'a1' }, fields: { scheduledFor: new Date(2026, 10, 3, 18, 0), professorId: 'p1', professorIds: ['p1', 'p2'], professorNames: ['Leonardo', 'Lívia'] },
    });
    expect(janela()).toBe(null);
  });

  it('se a gravação recusa, a janela fica aberta com tudo o que foi escolhido', async () => {
    m.resposta = { ok: false, aviso: 'Esse horário acabou de ser ocupado. Escolha outro.' };
    await montar();
    await abrir('Mensagem');
    await clicar(botao('Em 1 mês'));
    await clicar(botao('11:00'));
    await clicar(botao('Continuar'));
    await clicar(botao('Bia Souza'));
    await clicar(botao('Agendar'));
    expect(pedido()).toMatchObject({ typeLabel: 'Mensagem', date: new Date(2026, 10, 16, 11, 0), contactOwnerId: 'u3', contactOwnerName: 'Bia Souza' });
    expect(toast.warning).toHaveBeenCalledWith('Esse horário acabou de ser ocupado. Escolha outro.');
    expect(janela().textContent).toContain('Está tudo certo?');
  });

  it('a volta do encaixe da Agenda já traz o dia e a hora, fora da lista', async () => {
    const at = new Date(2026, 9, 19, 9, 30);
    await montar({ state: { encaixe: { tipo: 'visita', unidade: 'Centro', at: at.toISOString(), aceitos: ['h1'] } } });
    expect(passoDe()).toContain('Conferir');
    await clicar(botao('Agendar'));
    expect(pedido()).toMatchObject({ typeLabel: 'Visita', date: at, horario: null, encaixe: { tipo: 'visita', aceitos: ['h1'] } });
  });

  it('trocar a modalidade limpa o que dependia dela', async () => {
    await montar();
    await abrir('Aula experimental');
    await clicar(botao('Funcional'));
    await clicar(botao('Só a aula'));
    await dia('2026-10-19');
    await clicar(botao('09:00'));
    await clicar(janela().querySelector('[aria-label^="Passo 2"]'));
    await clicar(botao('Pilates'));
    await clicar(botao('Aula sem freepass'));
    expect(janela().querySelector('[data-dia][aria-pressed="true"]')).toBe(null);
  });
});
