// @vitest-environment jsdom
// src/lib/__tests__/agendaTutorial.behavior.test.js
// O tutorial em balões da Agenda diária (Johnny, 11/12/2026: "igual como é
// feito no STRONIX Coach", "poucos passos, apenas o necessário"), montado de
// verdade (jsdom) na vista dos horários do Stronilead e nas aulas da grade.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { passosDaAgenda } from '../agendaTutorial.js';

const dispensas = vi.hoisted(() => []);
vi.mock('../rotinasWrites.js', () => ({ dismissIntro: (args) => { dispensas.push(args); return Promise.resolve(); } }));
vi.mock('../agenda/agendaWrites.js', () => ({}));
const GRADE = vi.hoisted(() => ({
  id: 'g1', tipo: 'aula', name: 'Pilates manhã', modalidadeId: 'm1', unitId: '', professorId: '', professorName: '', ativo: true, order: 0,
  prazos: { checkinAbreMin: 10080, checkinFechaMin: 0, cancelamentoMin: 120, filaFechaMin: 30 },
  horarios: [{ id: 'h_aaaaaaaa', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 4 }],
}));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/'), id: p[p.length - 1] }),
    query: (col) => col,
    where: () => null,
    getDocs: async () => ({ docs: [] }),
    onSnapshot: (ref, ok) => {
      const lista = ref.caminho?.endsWith('stronix_grades') ? [GRADE] : [];
      ok({ docs: lista.map((d) => ({ id: d.id, data: () => ({ ...d }) })) });
      return () => {};
    },
  };
});

const { AgendaView } = await import('../../views/agenda/AgendaView.jsx');
const { AgendaGestao } = await import('../../views/agenda/gestao/AgendaGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MODS = [{ id: 'm1', name: 'Pilates' }];
const HORARIOS = [{ id: 'he_aaaaaaaa', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 2, modalidadeIds: ['m1'] }];
const STRONILEAD = { id: 'u-gestor', authUid: 'uid-gestor', tenantId: 'acad', role: 'admin', tenantModules: [] };

let root = null;
async function montar({ appUser = STRONILEAD, search = '' } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/agenda', search }] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { horariosExperimental: HORARIOS, horariosVisita: [], modalities: MODS, units: [], professores: [] } },
          h(appUser.tenantModules.length ? AgendaGestao : AgendaView, {
            db: {}, appUser, modalities: MODS, units: [], professores: [],
            contratos: [], planos: [], contratosProntos: true, listenersActive: true,
          })))));
  });
}
const passar = async (ms) => { await act(async () => { vi.advanceTimersByTime(ms); }); };
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const teclar = async (key) => {
  await act(async () => { document.querySelector('[data-slot="passeio"]').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
};

// Cada teste usa um usuário novo: a marca de "já viu" também fica na sessão.
let n = 0;
const novo = (base) => ({ ...base, id: `u-${n += 1}` });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 10, 0) });
  dispensas.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('os passos', () => {
  it('no Stronilead é um só: o clique no horário (a legenda do quadro já explica o resto)', () => {
    expect(passosDaAgenda({ vista: 'exp' }).map((p) => p.id)).toEqual(['bloco']);
  });
  it('nas aulas da grade entram o "…" do dia e a troca de vista quando aparecem', () => {
    expect(passosDaAgenda({ vista: 'aulas', cancelaDia: true, trocaVista: true }).map((p) => p.id)).toEqual(['bloco', 'dia', 'vista']);
    expect(passosDaAgenda({ vista: 'aulas' }).map((p) => p.id)).toEqual(['bloco']);
  });
});

describe('Agenda diária no Stronilead', () => {
  it('abre sozinho na primeira vez, acende o primeiro horário que não passou, e fechar grava a marca', async () => {
    const user = novo(STRONILEAD);
    await montar({ appUser: user });
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
    await passar(700);
    expect(document.querySelector('[data-slot="passeio"]')).not.toBeNull();
    expect(document.body.textContent).toContain('agendar alguém ali mesmo');
    expect(document.querySelector('[data-tutorial="agenda-bloco"]').getAttribute('aria-label')).toContain('15:00');
    await clicar(botao('Entendi'));
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
    expect(dispensas).toEqual([{ db: {}, userId: user.id, introId: 'agenda-diaria' }]);
  });

  it('quem já viu não vê de novo sozinho, mas o "Como usar" mostra, e o Esc fecha sem gravar outra vez', async () => {
    await montar({ appUser: { ...novo(STRONILEAD), introsDismissed: { 'agenda-diaria': true } } });
    await passar(1000);
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
    await clicar(botao('Como usar'));
    await passar(200);
    expect(document.querySelector('[data-slot="passeio"]')).not.toBeNull();
    await teclar('Escape');
    expect(document.querySelector('[data-slot="passeio"]')).toBeNull();
    expect(dispensas).toEqual([]);
  });
});

describe('Agenda diária com o Stronix 2.0', () => {
  it('nas aulas da grade fala da aula, do "…" do dia e da troca para as experimentais', async () => {
    await montar({ appUser: novo({ ...STRONILEAD, tenantModules: ['faltosos'] }) });
    await passar(700);
    expect(document.body.textContent).toContain('1 de 3');
    expect(document.body.textContent).toContain('pôr na fila quando lotar');
  });
});

async function clicar(el) { await act(async () => { el.click(); }); }
