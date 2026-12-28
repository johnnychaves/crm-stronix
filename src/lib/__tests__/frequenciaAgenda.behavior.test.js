// @vitest-environment jsdom
// A aba Frequência da ficha com a agenda (antes a aba Aulas): o calendário com
// as aulas do aluno, o plano do aluno na lateral e o Pôr horário fixo pelo
// quadro de vagas, montados de verdade, com as leituras da Agenda e as
// gravações trocadas por dublês.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';
import { chaveDaAula } from '../agenda/semana.js';

const fs = vi.hoisted(() => ({ grades: [], fixos: [], aulas: [], ativos: [], titulos: null }));
const escritas = vi.hoisted(() => ({ porFixo: vi.fn(), tirarFixo: vi.fn(), cancelarReserva: vi.fn(), gravadas: vi.fn(), doAluno: vi.fn() }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    doc: (_db, ...parts) => ({ path: parts.join('/') }),
    onSnapshot: (_ref, ok) => { ok({ exists: () => false, data: () => undefined }); return () => {}; },
    getDoc: async () => ({ exists: () => false, data: () => undefined }),
  };
});
vi.mock('../firebase.js', () => ({
  appId: 'acad', LEADS_PATH: 'leads', INTERACTIONS_PATH: 'inter', CONTRACTS_PATH: 'contratos',
  AULAS_PATH: 'stronix_aulas', FREEPASS_PATH: 'stronix_freepass', TITULOS_PATH: 'titulos',
  FALTOSOS_PATH: 'stronix_faltosos', PRESENCAS_PATH: 'stronix_presencas', AGENDA_AULAS_PATH: 'stronix_agenda_aulas',
  db: {}, auth: {}, storage: {},
}));
vi.mock('../../hooks/useReferrals.js', () => ({ useReferrals: () => ({ count: 0, items: [], loading: false, reload: () => {} }) }));
vi.mock('../../hooks/useLeadFreepasses.js', () => ({ useLeadFreepasses: () => [] }));
vi.mock('../../hooks/useLeadAulas.js', () => ({ useLeadAulas: () => [] }));
vi.mock('../../hooks/useLeadTimeline.js', () => ({ useLeadTimeline: () => [] }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => ({ titulos: fs.titulos, erro: false }) }));
vi.mock('../../hooks/useGrades.js', () => ({ useGrades: ({ active }) => { fs.ativos.push(active); return { grades: fs.grades, erro: null }; } }));
vi.mock('../../hooks/useFixos.js', () => ({ useFixos: () => ({ fixos: fs.fixos, erro: null }) }));
vi.mock('../../hooks/useAulasDoAluno.js', () => ({ useAulasDoAluno: () => ({ aulas: fs.aulas, erro: null }) }));
vi.mock('../agenda/agendaWrites.js', () => ({
  porFixo: escritas.porFixo, tirarFixo: escritas.tirarFixo, cancelarReserva: escritas.cancelarReserva,
}));
vi.mock('../agenda/aulasGravadas.js', () => ({ aulasGravadasDoHorario: escritas.gravadas, aulasDoAluno: (...a) => escritas.doAluno(...a), aulasGravadasDaSemana: async () => fs.aulas }));

const { LeadProfileView } = await import('../../views/LeadProfileView.jsx');
const { FichaGestao } = await import('../../views/ficha/FichaGestao.jsx');

// A aba tem dois desenhos, com as mesmas regras (useFrequenciaDaFicha): cada
// bloco roda na ficha do Stronilead e na da STRONIX Gestão.
let Ficha = LeadProfileView;
const nasDuas = (titulo, testes) => describe.each([['Stronilead', LeadProfileView], ['STRONIX Gestão', FichaGestao]])(`%s: ${titulo}`, (_, Componente) => {
  beforeEach(() => { Ficha = Componente; });
  testes();
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const CONSULTOR = { id: 'u2', name: 'Ana', role: 'consultant', tenantId: 'acad', authUid: 'auth-2', tenantModules: ['faltosos'] };
const PROFESSOR = { id: 'u3', name: 'Leo', role: 'professor', professorId: 'p1', tenantId: 'acad', authUid: 'auth-3', tenantModules: ['faltosos'] };
const ALUNO = {
  id: 'l1', name: 'Carla Mendes', whatsapp: '11988887777', status: 'Venda', lifecycleStage: 'cliente', createdAt: new Date(2026, 0, 2),
  tags: [], consultantId: 'u2', consultantName: 'Ana', clienteSince: new Date(2026, 0, 10),
  currentContractId: 'c1', currentContractStatus: 'ativo', currentPlanName: 'Flow',
  currentContractStartsAt: new Date(2026, 0, 10), currentContractEndsAt: new Date(2027, 2, 14),
};
const LEAD = { ...ALUNO, status: 'Novo', lifecycleStage: 'lead', clienteSince: null, currentContractId: null, currentContractStatus: null };
const CONTRATO = {
  id: 'c1', leadId: 'l1', status: 'ativo', planName: 'Flow', startsAt: new Date(2026, 0, 10), endsAt: new Date(2027, 2, 14),
  agendaRegra: { pilates: { aulasSemana: 3 } },
};
const CONFIG = {
  modalities: [{ id: 'pilates', name: 'Pilates' }], trialClassOptions: [1], units: [], metaWeekdays: [1, 2, 3, 4, 5], slaOverdueDays: 3,
  dailyVolumeTarget: 0, planos: [], contratos: [CONTRATO], contractThresholdDays: 30, renewalCheckpoints: [90, 60, 30],
  renewalGraceDays: 15, professores: [], dores: [], freepassTypes: [],
};
// O prazo de cancelamento longo (3000 min) deixa a aula de amanhã fora do prazo.
const GRADE = {
  id: 'g1', modalidadeId: 'pilates', name: 'Pilates', professorName: 'Leo', ativo: true, prazos: { cancelaAteMin: 3000 },
  horarios: [
    { id: 'h1', diaSemana: 1, inicio: '07:00', vagas: 4 },
    { id: 'h2', diaSemana: 4, inicio: '18:00', vagas: 4 },
    { id: 'h3', diaSemana: 4, inicio: '19:00', vagas: 1 },
  ],
};
// Uma segunda grade de pilates, com o prazo padrão, só nos testes do relógio.
const G2 = { id: 'g2', modalidadeId: 'pilates', name: 'Pilates tarde', professorName: 'Leo', ativo: true, horarios: [{ id: 'h9', diaSemana: 3, inicio: '17:10', vagas: 4 }] };
const HOJE_1710 = chaveDaAula('g2', '2026-12-02', '17:10');
const QUI = chaveDaAula('g1', '2026-12-03', '18:00');
const SEG = chaveDaAula('g1', '2026-11-30', '07:00');
const SEG_PASSADA = chaveDaAula('g1', '2026-11-23', '07:00');
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };

let root = null;
async function montar({ lead = ALUNO, tab = 'frequencia', appUser = CONSULTOR, config = CONFIG } = {}) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/acad/ficha/l1'] },
      h(ToastContext.Provider, { value: toast },
        h(LeadProfileContext.Provider, { value: profile },
          h(GeneralConfigContext.Provider, { value: config },
            h(Ficha, {
              lead, tab, onTab: () => {}, onBack: () => {}, appUser,
              statuses: [], tags: [], lossReasons: [], usersList: [appUser], db: {}, funnels: [],
            }))))));
  });
}
const abaFrequencia = () => [...document.querySelectorAll('[role="tab"]')].find((t) => t.id.endsWith('-trigger-frequencia'));
const abaAtiva = () => document.querySelector('[role="tab"][data-state="active"]')?.id.split('-trigger-').pop();
const botoes = (texto) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === texto);
const botao = (texto) => botoes(texto)[0];
const clicar = async (el) => { await act(async () => { el.click(); }); };
const status = () => document.querySelector('section[aria-label="Frequência"] > [role="status"]')?.textContent ?? '';
const dia = (d) => document.querySelector(`[data-dia="${d}"]`);
const balao = () => document.querySelector('[role="dialog"]');
const plano = (mod = 'pilates') => document.querySelector(`[data-modalidade="${mod}"]`);
const semana = (mod = 'pilates') => document.querySelector(`[data-semana="${mod}"]`).textContent;
const bloco = (rotulo) => document.querySelector(`button[aria-label="${rotulo}"]`);
const mesAnterior = () => clicar(document.querySelector('button[aria-label="Mês anterior"]'));
// Abre o quadro de vagas e escolhe a aula pelo nome lido do bloco.
async function escolherNoQuadro(rotulo) {
  if (botao('+ Pôr horário fixo')) await clicar(botao('+ Pôr horário fixo'));
  await clicar(bloco(rotulo));
}
// O jsdom não tem o pointerdown que fecha o balão aberto no navegador: o Esc
// fecha antes de abrir outro dia.
async function abrirDia(d) {
  if (balao()) {
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }
  await clicar(dia(d));
}

beforeEach(() => {
  // Quarta, 02/12/2026, 10h em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T13:00:00Z'));
  fs.grades = [GRADE];
  fs.fixos = [
    { id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', alunos: [{ leadId: 'l1', nome: 'Carla Mendes', desde: '2026-11-02' }] },
    { id: 'g1_h3', gradeId: 'g1', horarioId: 'h3', modalidadeId: 'pilates', alunos: [{ leadId: 'outro', nome: 'Bia', desde: '2026-11-02' }] },
  ];
  fs.aulas = [
    { id: SEG, gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', dia: '2026-11-30', inicio: '07:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'fixo', status: 'presente' }] },
    { id: QUI, gradeId: 'g1', horarioId: 'h2', modalidadeId: 'pilates', dia: '2026-12-03', inicio: '18:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'avulsa', status: 'marcada' }] },
    { id: SEG_PASSADA, gradeId: 'g1', horarioId: 'h1', modalidadeId: 'pilates', dia: '2026-11-23', inicio: '07:00', status: 'aberta',
      reservas: [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaNoPrazo: false }] },
  ];
  fs.ativos = [];
  Object.values(escritas).forEach((f) => { f.mockReset(); f.mockResolvedValue(undefined); });
  escritas.gravadas.mockResolvedValue(['ja-gravada']);
  escritas.doAluno.mockResolvedValue([]);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

nasDuas('quando a agenda aparece na Frequência', () => {
  it('lead não tem a aba, e o link /aulas abre a Linha do tempo', async () => {
    await montar({ lead: LEAD, tab: 'aulas' });
    expect(abaFrequencia()).toBeUndefined();
    expect(abaAtiva()).toBe('timeline');
  });

  it('sem o Stronix 2.0 não tem a aba', async () => {
    await montar({ appUser: { ...CONSULTOR, tenantModules: [] } });
    expect(abaFrequencia()).toBeUndefined();
    expect(abaAtiva()).toBe('timeline');
  });

  it('o link antigo /aulas abre a Frequência', async () => {
    await montar({ tab: 'aulas' });
    expect(abaAtiva()).toBe('frequencia');
    expect(plano()).toBeTruthy();
  });

  it('cliente sem contrato com regra de agenda tem a Frequência sem o plano do aluno, e não lê a Agenda', async () => {
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, agendaRegra: {} }] } });
    expect(abaAtiva()).toBe('frequencia');
    expect(plano()).toBeNull();
    expect(fs.ativos.some(Boolean)).toBe(false);
  });

  it('a aba fechada não lê a Agenda', async () => {
    await montar({ tab: 'timeline' });
    expect(abaFrequencia()).toBeTruthy();
    expect(fs.ativos).toEqual([]);
  });
});

nasDuas('o calendário e o plano do aluno', () => {
  it('mostra a regra, os fixos, a semana e as aulas nos dias', async () => {
    await montar();
    expect(abaAtiva()).toBe('frequencia');
    expect(fs.ativos.every(Boolean)).toBe(true);
    const lateral = plano().textContent;
    expect(lateral).toContain('Pilates esta semana');
    expect(lateral).toContain('3 aulas por semana no Flow');
    expect(lateral).toContain('Segunda 07:00');
    expect(lateral).toContain('desde 02/11');
    expect(lateral).toContain('Falta 2 horários fixos');
    // Segunda presente e quinta marcada.
    expect(semana()).toContain('2 de 3');
    // A aula marcada na quinta e a do fixo da segunda que vem, no mês de hoje.
    expect(dia('2026-12-03').getAttribute('aria-label')).toContain('aula de Pilates às 18:00 marcada');
    expect(dia('2026-12-07').getAttribute('aria-label')).toContain('aula de Pilates às 07:00 marcada');
    // O dia futuro sem aula não é botão.
    expect(dia('2026-12-08')).toBeNull();
    // A aba não repete o nome do aluno.
    expect(document.querySelector('[role="tabpanel"][id$="-content-frequencia"]').textContent).not.toContain('Carla');
  });

  it('o mês anterior mostra a aula feita e a cancelada fora do prazo, no balão do dia', async () => {
    await montar();
    await mesAnterior();
    expect(dia('2026-11-30').getAttribute('aria-label')).toContain('aula de Pilates às 07:00 feita');
    await abrirDia('2026-11-23');
    expect(balao().textContent).toContain('Cancelou a aula de Pilates às 07:00');
    expect(balao().textContent).toContain('Cancelada fora do prazo. Contou na semana.');
  });

  it('a seta vai até o mês que vem, por causa das aulas marcadas, e não passa dele', async () => {
    await montar();
    const seta = document.querySelector('button[aria-label="Próximo mês"]');
    expect(seta.getAttribute('aria-disabled')).toBe('false');
    await clicar(seta);
    expect(document.querySelector('section[aria-label="Frequência"] h3').textContent).toBe('Janeiro de 2027');
    expect(dia('2027-01-04').getAttribute('aria-label')).toContain('aula de Pilates às 07:00 marcada');
    expect(document.querySelector('button[aria-label="Próximo mês"]').getAttribute('aria-disabled')).toBe('true');
  });

  it('faltas em aula marcada aparecem com o desfecho gravado', async () => {
    fs.aulas = [...fs.aulas, { id: chaveDaAula('g1', '2026-11-26', '18:00'), gradeId: 'g1', horarioId: 'h2', modalidadeId: 'pilates', dia: '2026-11-26', inicio: '18:00',
      status: 'aberta', reservas: [{ leadId: 'l1', origem: 'avulsa', status: 'faltou' }] }];
    await montar();
    expect(document.body.textContent).toContain('Faltas em aula marcada1 em 30 dias');
  });

  it('sem desfecho gravado, as faltas não aparecem', async () => {
    fs.aulas = fs.aulas.slice(1);
    await montar();
    expect(document.body.textContent).not.toContain('Faltas em aula marcada');
  });
});

nasDuas('pôr horário fixo pelo quadro de vagas', () => {
  it('o quadro troca o calendário, e o Voltar devolve', async () => {
    await montar();
    await clicar(botao('+ Pôr horário fixo'));
    expect(document.querySelector('[data-mes]')).toBeNull();
    expect(document.body.textContent).toContain('Escolher horário fixo de Pilates');
    expect(bloco('Segunda às 07:00, com Leo: já é horário fixo do aluno')).toBeTruthy();
    // Faltam 2 dos 3 horários do contrato: dá para escolher até 2 de uma vez.
    expect(document.querySelector('[data-escolha="pilates"]').textContent).toContain('Escolha até 2 aulas no quadro.');
    // A troca entra com efeito: o quadro vem da direita, o calendário volta da esquerda.
    expect(document.querySelector('[data-foco="quadro"]').closest('.animate-in.slide-in-from-right-6')).toBeTruthy();
    await clicar(botao('Voltar ao calendário'));
    expect(document.querySelector('[data-mes]')).toBeTruthy();
    expect(document.querySelector('[data-mes]').closest('.animate-in.slide-in-from-left-6')).toBeTruthy();
    // O mês desliza do lado para onde a seta andou.
    await mesAnterior();
    expect(document.querySelector('[data-mes]').closest('.animate-in.slide-in-from-left-8')).toBeTruthy();
    await clicar(document.querySelector('button[aria-label="Próximo mês"]'));
    expect(document.querySelector('[data-mes]').closest('.animate-in.slide-in-from-right-8')).toBeTruthy();
  });

  it('grava com a próxima aula do horário como início', async () => {
    await montar();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    const escolha = document.querySelector('[data-escolha="pilates"]').textContent;
    expect(escolha).toContain('Quinta, 18:00');
    expect(escolha).toContain('a partir de 03/12');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.gravadas).toHaveBeenCalledWith(expect.objectContaining({ gradeId: 'g1', horarioId: 'h2', desde: '2026-12-03' }));
    expect(escritas.porFixo).toHaveBeenCalledWith(expect.objectContaining({
      desde: '2026-12-03', aulasGravadas: ['ja-gravada'], aluno: { leadId: 'l1', nome: 'Carla Mendes' }, modalidadeNome: 'Pilates',
    }));
    expect(escritas.porFixo.mock.calls[0][0].horario.id).toBe('h2');
    expect(status()).toContain('Horário fixo posto: quinta às 18:00, a partir de 03/12.');
    // Gravou: volta ao calendário.
    expect(document.querySelector('[data-mes]')).toBeTruthy();
  });

  it('a aula sem vaga de fixo não é escolhida e diz por quê', async () => {
    // A Bia tem contrato: o fixo sem contrato não seguraria a vaga (decisão 8 do PR 3).
    await montar({ config: { ...CONFIG, contratos: [CONTRATO, { ...CONTRATO, id: 'c-bia', leadId: 'outro' }] } });
    await escolherNoQuadro('Quinta às 19:00, com Leo: sem vaga de fixo');
    expect(status()).toContain('Quinta 19:00: sem vaga de fixo.');
    expect(botao('Pôr horário fixo').getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo).not.toHaveBeenCalled();
  });

  it('a aula lotada no início oferece o dia seguinte', async () => {
    escritas.porFixo.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'AULA_LOTADA', dia: '2026-12-03', proximoDia: '2026-12-10' }));
    await montar();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    await clicar(botao('Pôr horário fixo'));
    expect(status()).toContain('A aula de 03/12 já está lotada. Comece o horário fixo em 10/12.');
    expect(document.querySelector('[data-escolha="pilates"]').textContent).toContain('a partir de 10/12');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo.mock.calls[1][0].desde).toBe('2026-12-10');
  });

  it('refaz o início no clique quando a aula do horário já começou', async () => {
    fs.grades = [GRADE, G2];
    vi.setSystemTime(new Date('2026-12-02T19:59:50Z')); // 16:59:50
    await montar();
    await escolherNoQuadro('Quarta às 17:10, com Leo: 4 vagas de fixo');
    expect(document.querySelector('[data-escolha="pilates"]').textContent).toContain('a partir de 02/12');
    vi.setSystemTime(new Date('2026-12-02T20:20:00Z')); // 17:20, a aula de hoje já começou
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo.mock.calls[0][0].desde).toBe('2026-12-09');
  });

  it('não grava quando o início novo cai fora do contrato', async () => {
    fs.grades = [GRADE, G2];
    vi.setSystemTime(new Date('2026-12-02T19:59:50Z'));
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, endsAt: new Date('2026-12-08T15:00:00Z') }] } });
    await escolherNoQuadro('Quarta às 17:10, com Leo: 4 vagas de fixo');
    vi.setSystemTime(new Date('2026-12-02T20:20:00Z'));
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo).not.toHaveBeenCalled();
    expect(status()).toContain('Contrato vencido em 08/12.');
  });

  it('com o contrato agendado, o fixo começa na primeira aula a partir do início dele', async () => {
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, startsAt: new Date('2026-12-10T12:00:00Z'), endsAt: new Date('2027-12-10T12:00:00Z') }] } });
    expect(plano().textContent).toContain('O contrato começa em 10/12.');
    // A segunda 07:00 já é fixa do aluno: o clique não escolhe.
    await escolherNoQuadro('Segunda às 07:00, com Leo: já é horário fixo do aluno');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo).not.toHaveBeenCalled();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo.mock.calls[0][0].desde).toBe('2026-12-10');
  });

  it('a Bia sem contrato não segura a vaga de fixo das 19:00', async () => {
    await montar();
    await escolherNoQuadro('Quinta às 19:00, com Leo: 1 vaga de fixo');
    await clicar(botao('Pôr horário fixo'));
    expect(escritas.porFixo.mock.calls[0][0].semContrato).toEqual(['outro']);
  });

  it('com dois professores, o quadro filtra por professor', async () => {
    fs.grades = [GRADE, { ...G2, professorName: 'Bia' }];
    await montar();
    await clicar(botao('+ Pôr horário fixo'));
    expect(bloco('Quarta às 17:10, com Bia: 4 vagas de fixo')).toBeTruthy();
    await clicar(botao('Leo'));
    expect(bloco('Quarta às 17:10, com Bia: 4 vagas de fixo')).toBeNull();
    expect(bloco('Quinta às 18:00, com Leo: 4 vagas de fixo')).toBeTruthy();
  });

  it('escolhe dois horários e põe os dois de uma vez', async () => {
    await montar();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    await clicar(bloco('Quinta às 19:00, com Leo: 1 vaga de fixo'));
    expect(bloco('Quinta às 18:00, com Leo: 4 vagas de fixo').getAttribute('aria-pressed')).toBe('true');
    expect(bloco('Quinta às 19:00, com Leo: 1 vaga de fixo').getAttribute('aria-pressed')).toBe('true');
    const escolha = document.querySelector('[data-escolha="pilates"]').textContent;
    expect(escolha).toContain('2 de 2');
    expect(escolha).toContain('Quinta, 18:00');
    expect(escolha).toContain('Quinta, 19:00');
    expect(escolha).toContain('Com eles, o contrato fecha as 3 aulas por semana.');
    await clicar(botao('Pôr 2 horários fixos'));
    expect(escritas.porFixo).toHaveBeenCalledTimes(2);
    expect(escritas.porFixo.mock.calls.map((c) => c[0].horario.id)).toEqual(['h2', 'h3']);
    expect(status()).toContain('Horários fixos postos: quinta às 18:00, a partir de 03/12 e quinta às 19:00, a partir de 03/12.');
    expect(document.querySelector('[data-mes]')).toBeTruthy();
  });

  it('não passa do que falta para o contrato, e o segundo clique tira da escolha', async () => {
    fs.grades = [GRADE, G2];
    await montar();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    await clicar(bloco('Quinta às 19:00, com Leo: 1 vaga de fixo'));
    await clicar(bloco('Quarta às 17:10, com Leo: 4 vagas de fixo'));
    expect(status()).toContain('Já escolheu 2 horários, o que falta para o contrato. Tire um para escolher outro.');
    expect(bloco('Quarta às 17:10, com Leo: 4 vagas de fixo').getAttribute('aria-pressed')).toBe('false');
    await clicar(bloco('Quinta às 18:00, com Leo: 4 vagas de fixo'));
    expect(bloco('Quinta às 18:00, com Leo: 4 vagas de fixo').getAttribute('aria-pressed')).toBe('false');
    await clicar(bloco('Quarta às 17:10, com Leo: 4 vagas de fixo'));
    expect(bloco('Quarta às 17:10, com Leo: 4 vagas de fixo').getAttribute('aria-pressed')).toBe('true');
    // O X da lateral também tira.
    await clicar(document.querySelector('button[aria-label="Tirar da escolha: quinta às 19:00"]'));
    const escolha = document.querySelector('[data-escolha="pilates"]').textContent;
    expect(escolha).toContain('1 de 2');
    expect(escolha).not.toContain('Quinta, 19:00');
    expect(botao('Pôr horário fixo')).toBeTruthy();
  });

  it('se o segundo falha, o primeiro fica posto e o que falhou continua escolhido', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    escritas.porFixo.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission-denied' }));
    await montar();
    await escolherNoQuadro('Quinta às 18:00, com Leo: 4 vagas de fixo');
    await clicar(bloco('Quinta às 19:00, com Leo: 1 vaga de fixo'));
    await clicar(botao('Pôr 2 horários fixos'));
    expect(status()).toContain('Horário fixo posto: quinta às 18:00, a partir de 03/12. Não deu para pôr quinta às 19:00. Não deu para gravar. Tente de novo.');
    const escolha = document.querySelector('[data-escolha="pilates"]').textContent;
    expect(escolha).toContain('Quinta, 19:00');
    expect(escolha).not.toContain('Quinta, 18:00');
    erro.mockRestore();
  });
});

nasDuas('tirar e cancelar', () => {
  it('tirar pede confirmação e chama o tirarFixo', async () => {
    await montar();
    await clicar(botao('Tirar'));
    expect(document.body.textContent).toContain('Tirar o horário fixo de segunda às 07:00?');
    await clicar(botao('Tirar o horário'));
    expect(escritas.tirarFixo).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'l1', modalidadeNome: 'Pilates' }));
    expect(escritas.tirarFixo.mock.calls[0][0].horario.id).toBe('h1');
  });

  it('o erro da gravação vira frase, sem a mensagem crua', async () => {
    escritas.tirarFixo.mockRejectedValueOnce(Object.assign(new Error('FirebaseError: denied'), { code: 'permission-denied' }));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar(botao('Tirar'));
    await clicar(botao('Tirar o horário'));
    expect(status()).toContain('Não deu para gravar. Tente de novo.');
    expect(status()).not.toContain('denied');
    erro.mockRestore();
  });

  it('cancelar pelo balão do dia, fora do prazo, avisa e grava com noPrazo false', async () => {
    await montar();
    await abrirDia('2026-12-03');
    expect(balao().textContent).toContain('Aula marcada: Pilates às 18:00');
    await clicar(document.querySelector(`[data-cancelar="${QUI}"]`));
    expect(balao().textContent).toContain('Fora do prazo de cancelamento');
    await clicar(botao('Confirmar o cancelamento'));
    expect(escritas.cancelarReserva).toHaveBeenCalledWith(expect.objectContaining({ leadId: 'l1', noPrazo: false }));
    expect(escritas.cancelarReserva.mock.calls[0][0].aula.chave).toBe(QUI);
    expect(status()).toContain('Aula de Quinta, 03/12 às 18:00 cancelada.');
  });

  it('o Manter fecha a confirmação sem gravar', async () => {
    await montar();
    await abrirDia('2026-12-03');
    await clicar(document.querySelector(`[data-cancelar="${QUI}"]`));
    await clicar(botao('Manter'));
    expect(document.querySelector(`[data-cancelar="${QUI}"]`)).toBeTruthy();
    expect(escritas.cancelarReserva).not.toHaveBeenCalled();
  });

  it('cancelar confere o prazo no clique, não no relógio da tela', async () => {
    // Aula às 17:10, com o cancelamento até 17:00 (padrão de 10 min).
    fs.grades = [GRADE, G2];
    fs.aulas = [...fs.aulas, { id: HOJE_1710, gradeId: 'g2', horarioId: 'h9', modalidadeId: 'pilates', dia: '2026-12-02', inicio: '17:10',
      status: 'aberta', reservas: [{ leadId: 'l1', origem: 'avulsa', status: 'marcada' }] }];
    vi.setSystemTime(new Date('2026-12-02T19:59:50Z')); // 16:59:50 em Brasília
    await montar();
    await abrirDia('2026-12-02');
    await clicar(document.querySelector(`[data-cancelar="${HOJE_1710}"]`));
    expect(document.body.textContent).not.toContain('Fora do prazo de cancelamento');
    vi.setSystemTime(new Date('2026-12-02T20:00:40Z')); // 17:00:40
    await clicar(botao('Confirmar o cancelamento'));
    const chamada = escritas.cancelarReserva.mock.calls[0][0];
    expect(chamada.noPrazo).toBe(false);
    expect(chamada.agora.getTime()).toBe(new Date('2026-12-02T20:00:40Z').getTime());
  });

  it('cancelar com fila passa quem sobe e o mapa de quem está fora', async () => {
    const fila = [{ leadId: 'f1', nome: 'Fabi Rios', entrouEm: '2026-12-01T12:00:00Z' }];
    fs.aulas = [fs.aulas[0], { ...fs.aulas[1], vagas: 1, fila }, fs.aulas[2]];
    escritas.cancelarReserva.mockResolvedValue({ subiu: { leadId: 'f1', nome: 'Fabi Rios', origem: 'checkin' } });
    await montar({ config: { ...CONFIG, contratos: [CONTRATO, { ...CONTRATO, id: 'c-f1', leadId: 'f1' }] } });
    await abrirDia('2026-12-03');
    await clicar(document.querySelector(`[data-cancelar="${QUI}"]`));
    await clicar(botao('Confirmar o cancelamento'));
    const arg = escritas.cancelarReserva.mock.calls[0][0];
    expect(arg.promover).toEqual([{ leadId: 'f1', contractId: 'c-f1', origem: 'checkin', creditoUsado: null }]);
    expect(arg.fora).toEqual({});
    expect(status()).toContain('Fabi saiu da fila e entrou na aula.');
  });

  it('cancelar com a leitura do saldo da fila falhando não promove ninguém e avisa', async () => {
    const fila = [{ leadId: 'f1', nome: 'Fabi Rios', entrouEm: '2026-12-01T12:00:00Z' }];
    // A Fabi tem 1 aula por semana e já fez a de segunda: está no limite e precisa do saldo.
    fs.aulas = [{ ...fs.aulas[0], reservas: [...fs.aulas[0].reservas, { leadId: 'f1', origem: 'checkin', status: 'presente' }] },
      { ...fs.aulas[1], vagas: 1, fila }, fs.aulas[2]];
    escritas.doAluno.mockRejectedValue(new Error('rede'));
    escritas.cancelarReserva.mockResolvedValue({ subiu: null });
    const fabi = { ...CONTRATO, id: 'c-f1', leadId: 'f1', agendaRegra: { pilates: { aulasSemana: 1, reposicoes: { quantidade: 1, periodo: 'mes' } } } };
    await montar({ config: { ...CONFIG, contratos: [CONTRATO, fabi] } });
    await abrirDia('2026-12-03');
    await clicar(document.querySelector(`[data-cancelar="${QUI}"]`));
    await clicar(botao('Confirmar o cancelamento'));
    expect(escritas.doAluno).toHaveBeenCalled();
    expect(escritas.cancelarReserva.mock.calls[0][0].promover).toEqual([]);
    expect(status()).toContain('Não deu para conferir a fila. A vaga ficou aberta.');
  });
});

nasDuas('contrato trancado, vencido e reposição', () => {
  it('só com o contrato trancado não oferece o Pôr, e o Tirar continua', async () => {
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, status: 'trancado' }] } });
    expect(plano().textContent).toContain('Contrato trancado. O horário fixo volta a ser possível quando ele for reativado.');
    // O fixo ganha o selo, e a semana diz Trancado no lugar da conta.
    expect(plano().textContent).toContain('Segunda 07:00Trancado');
    expect(semana()).toContain('Pilates esta semanaTrancado');
    expect(botao('+ Pôr horário fixo')).toBeUndefined();
    expect(botao('Tirar')).toBeTruthy();
    // O fixo trancado não vira aula marcada no calendário.
    expect(dia('2026-12-07')).toBeNull();
  });

  it('Move vencido com fixo no funcional: o plano fica, com o Tirar e sem o Pôr', async () => {
    fs.grades = [{ id: 'gf', modalidadeId: 'funcional', name: 'Funcional', ativo: true, horarios: [{ id: 'hf', diaSemana: 2, inicio: '07:00', vagas: 5 }] }];
    fs.fixos = [{ id: 'gf_hf', gradeId: 'gf', horarioId: 'hf', modalidadeId: 'funcional', alunos: [{ leadId: 'l1', nome: 'Carla Mendes', desde: '2026-06-02' }] }];
    fs.aulas = [];
    await montar({ config: {
      ...CONFIG, modalities: [{ id: 'funcional', name: 'Funcional' }],
      contratos: [{ id: 'm1', leadId: 'l1', status: 'ativo', planName: 'Move', startsAt: new Date('2025-11-20T12:00:00Z'), endsAt: new Date('2026-11-20T12:00:00Z'), agendaRegra: { funcional: { aulasSemana: 3 } } }],
    } });
    expect(abaAtiva()).toBe('frequencia');
    expect(plano('funcional').textContent).toContain('Contrato vencido em 20/11.');
    expect(botao('Tirar')).toBeTruthy();
    expect(botao('+ Pôr horário fixo')).toBeUndefined();
    // Sem contrato valendo hoje, a semana mostra só o que foi usado (o fixo
    // de terça continua gerando a aula até ser tirado).
    expect(semana('funcional')).toContain('1 aula');
    expect(semana('funcional')).not.toContain(' de ');
  });

  it('a Reposição mostra o saldo, o crédito livre e o perdido com a explicação', async () => {
    const regra = { pilates: { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'mes' } } };
    const aula = (d, inicio, horarioId, reservas) => ({ id: `g1_${d}_${inicio.replace(':', '')}`, gradeId: 'g1', horarioId, modalidadeId: 'pilates', dia: d, inicio, status: 'aberta', reservas });
    const cancelouNoPrazo = { leadId: 'l1', origem: 'checkin', status: 'cancelada', canceladaNoPrazo: true };
    const veio = { leadId: 'l1', origem: 'avulsa', status: 'presente' };
    // Sem horário fixo: o crédito do fixo cancelado nunca se perde (teste abaixo).
    fs.fixos = [];
    fs.aulas = [
      // Semana de 09/11: o crédito de segunda não fica, porque quinta teve as duas aulas.
      aula('2026-11-09', '07:00', 'h1', [cancelouNoPrazo]),
      aula('2026-11-12', '18:00', 'h2', [veio]),
      aula('2026-11-12', '19:00', 'h3', [veio]),
      // Semana de 16/11: o crédito fica.
      aula('2026-11-16', '07:00', 'h1', [cancelouNoPrazo]),
      aula('2026-11-19', '18:00', 'h2', [veio]),
    ];
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, agendaRegra: regra }] } });
    const repo = document.querySelector('[data-reposicao="pilates"]').textContent;
    expect(repo).toContain('1 crédito · 0 de 1 reposição usada em dezembro');
    expect(repo).toContain('Cancelou a aula de 16/11 no prazo');
    expect(repo).toContain('O crédito de segunda, 09/11 não ficou: marcou a quinta, 12/11 na mesma semana, então só usou as aulas que tinha.');
  });

  // Johnny, 12/12/2026: o horário fixo cancelado dá um crédito que pode ser usado a qualquer momento.
  it('o crédito do horário fixo cancelado fica mesmo com a semana cheia e não conta nas reposições', async () => {
    const regra = { pilates: { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'mes' } } };
    const aula = (d, inicio, horarioId, reservas) => ({ id: `g1_${d}_${inicio.replace(':', '')}`, gradeId: 'g1', horarioId, modalidadeId: 'pilates', dia: d, inicio, status: 'aberta', reservas });
    const veio = { leadId: 'l1', origem: 'avulsa', status: 'presente' };
    fs.aulas = [
      aula('2026-11-09', '07:00', 'h1', [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaNoPrazo: true }]),
      aula('2026-11-12', '18:00', 'h2', [veio]),
      aula('2026-11-12', '19:00', 'h3', [veio]),
    ];
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, agendaRegra: regra }] } });
    const repo = document.querySelector('[data-reposicao="pilates"]').textContent;
    expect(repo).toContain('1 crédito · 0 de 1 reposição usada em dezembro');
    expect(repo).toContain('Cancelou a aula do horário fixo de 09/11 no prazoNão conta nas reposições do período.');
    expect(repo).not.toContain('não ficou');
  });

  it('o crédito de uma aula futura cancelada não aparece como disponível hoje', async () => {
    const regra = { pilates: { aulasSemana: 2, reposicoes: { quantidade: 1, periodo: 'mes' } } };
    fs.aulas = [{ id: chaveDaAula('g1', '2026-12-10', '18:00'), gradeId: 'g1', horarioId: 'h2', modalidadeId: 'pilates', dia: '2026-12-10', inicio: '18:00',
      status: 'aberta', reservas: [{ leadId: 'l1', origem: 'checkin', status: 'cancelada', canceladaNoPrazo: true }] }];
    await montar({ config: { ...CONFIG, contratos: [{ ...CONTRATO, agendaRegra: regra }] } });
    const repo = document.querySelector('[data-reposicao="pilates"]').textContent;
    expect(repo).toContain('0 créditos · 0 de 1 reposição usada em dezembro');
    expect(repo).toContain('Mais 1 crédito a partir de 10/12.');
    expect(repo).not.toContain('Cancelou a aula de 10/12 no prazo');
  });

  it('a aula cancelada pela academia aparece no dia, sem o Cancelar, e a reposição com exceção', async () => {
    fs.aulas = [
      { ...fs.aulas[0], reservas: [{ leadId: 'l1', origem: 'reposicao', status: 'presente', creditoUsado: 'aluno', excecao: { motivo: 'x' } }] },
      { ...fs.aulas[1], status: 'cancelada', reservas: [{ leadId: 'l1', origem: 'avulsa', status: 'cancelada', canceladaComo: 'academia', creditoDaAcademia: true }] },
      { ...fs.aulas[2], status: 'cancelada', reservas: [{ leadId: 'l1', origem: 'fixo', status: 'cancelada', canceladaComo: 'academia', creditoDaAcademia: true }] },
    ];
    await montar();
    expect(dia('2026-12-03').getAttribute('aria-label')).toContain('cancelada pela academia');
    await abrirDia('2026-12-03');
    expect(balao().textContent).toContain('Aula de Pilates às 18:00 cancelada pela academia');
    expect(document.querySelector(`[data-cancelar="${QUI}"]`)).toBeNull();
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await mesAnterior();
    await abrirDia('2026-11-30');
    expect(balao().textContent).toContain('Fez a aula de Pilates às 07:00');
    expect(balao().textContent).toContain('Reposição, com exceção');
  });

  it('o balão diz o trancado, o contrato cancelado e só põe "no prazo" com true', async () => {
    const r = (extra) => ({ leadId: 'l1', origem: 'fixo', status: 'cancelada', ...extra });
    fs.aulas = [
      { ...fs.aulas[0], reservas: [r({ canceladaComo: 'trancado', canceladaNoPrazo: null })] },
      { ...fs.aulas[2], reservas: [r({ canceladaComo: 'contrato', canceladaNoPrazo: null })] },
      { ...fs.aulas[2], id: 'g1_2026-11-16_0700', dia: '2026-11-16', reservas: [r({ canceladaNoPrazo: null })] },
    ];
    await montar();
    await mesAnterior();
    await abrirDia('2026-11-30');
    expect(balao().textContent).toContain('Contrato trancado.');
    await abrirDia('2026-11-23');
    expect(balao().textContent).toContain('Contrato cancelado.');
    await abrirDia('2026-11-16');
    expect(balao().textContent).toContain('Cancelou a aula de Pilates às 07:00');
    expect(balao().textContent).not.toContain('no prazo');
  });

  it('o professor vê tudo, sem botões de gravar', async () => {
    await montar({ appUser: PROFESSOR });
    expect(semana()).toContain('2 de 3');
    expect(botao('Tirar')).toBeUndefined();
    expect(botao('+ Pôr horário fixo')).toBeUndefined();
    await abrirDia('2026-12-03');
    expect(document.querySelector(`[data-cancelar="${QUI}"]`)).toBeNull();
  });
});

describe('a ficha de quem está bloqueado por inadimplência', () => {
  const config = { ...CONFIG, financeiro: { pronta: true, bloqueio: { ligado: true, dias: 5, recepcao: true, app: true, equipe: true } } };
  const faixa = () => document.querySelector('[data-slot="bloqueio-banner"]');
  beforeEach(() => {
    Ficha = LeadProfileView;
    fs.titulos = [{ id: 't1', leadId: 'l1', status: 'aberto', vencimento: '2026-11-20', valorCentavos: 100, ordem: 0 }];
  });
  afterEach(() => { fs.titulos = null; });

  it('mostra a faixa, o Liberar, e não deixa pôr horário fixo', async () => {
    await montar({ config });
    expect(faixa().textContent).toContain('Bloqueado por inadimplência.');
    expect(faixa().textContent).toContain('Parcela vencida em 20/11');
    expect(faixa().textContent).toContain('aparece bloqueado na recepção, não marca aula pelo app e a equipe também não marca');
    expect(botao('Bloqueado')).toBeDefined();
    expect(botao('+ Pôr horário fixo')).toBeUndefined();
    await clicar(botao('Liberar por alguns dias'));
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Por quanto tempo');
  });

  it('liberado, a faixa diz até quando e por quê, e o horário fixo volta', async () => {
    await montar({ config, lead: { ...ALUNO, bloqueioLiberado: { ate: '2027-01-05', motivo: 'Paga na sexta' } } });
    expect(faixa().textContent).toContain('Liberado até 05/01.');
    expect(faixa().textContent).toContain('Motivo: Paga na sexta');
    expect(botao('Bloquear de novo')).toBeDefined();
    expect(botao('+ Pôr horário fixo')).toBeDefined();
  });

  it('com o bloqueio desligado, a ficha é a de antes', async () => {
    await montar();
    expect(faixa()).toBeNull();
    expect(botao('Parcela vencida')).toBeDefined();
    expect(botao('+ Pôr horário fixo')).toBeDefined();
  });

  // Na Gestão não há faixa: o motivo e os botões abrem na situação, ao lado do nome.
  it('na Gestão, o motivo abre em Bloqueado, e a equipe não põe horário fixo', async () => {
    Ficha = FichaGestao;
    await montar({ config });
    expect(faixa()).toBeNull();
    expect(botao('+ Pôr horário fixo')).toBeUndefined();
    expect(plano().textContent).toContain('Não dá para pôr horário fixo.');
    await clicar(botao('Bloqueado'));
    expect(balao().textContent).toContain('Parcela vencida em 20/11');
    expect(balao().textContent).toContain('não marca aula pelo app e a equipe também não marca');
    await clicar(botao('Liberar por alguns dias'));
    expect(document.body.textContent).toContain('Por quanto tempo');
  });

  it('na Gestão, o liberado volta a pôr horário fixo, e a situação diz até quando', async () => {
    Ficha = FichaGestao;
    await montar({ config, lead: { ...ALUNO, bloqueioLiberado: { ate: '2027-01-05', motivo: 'Paga na sexta' } } });
    expect(botao('+ Pôr horário fixo')).toBeDefined();
    await clicar(botao('Ativo'));
    expect(balao().textContent).toContain('Liberado até 05/01. Motivo: Paga na sexta');
    expect(botao('Bloquear de novo')).toBeDefined();
  });
});
