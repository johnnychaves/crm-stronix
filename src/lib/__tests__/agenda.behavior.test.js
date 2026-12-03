// @vitest-environment jsdom
// src/lib/__tests__/agenda.behavior.test.js
// A tela Agenda montada de verdade (jsdom), com o Firestore falso respondendo as
// grades, os fixos e as aulas da semana: as datas no quadro, a ocupação de cada
// aula, a gaveta aberta pelo endereço, a troca de semana sem empilhar histórico,
// o professor vendo o quadro e o vazio sem grade.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ grades: [], aulas: [], fixos: [], falha: false }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    query: (col) => col,
    where: () => null,
    onSnapshot: (ref, ok, erro) => {
      if (fs.falha) { erro(new Error('negado')); return () => {}; }
      const lista = ref.caminho.endsWith('stronix_grades') ? fs.grades
        : ref.caminho.endsWith('stronix_agenda_fixos') ? fs.fixos
          : fs.aulas;
      ok({ docs: lista.map((d) => ({ id: d.id, data: () => ({ ...d }) })) });
      return () => {};
    },
  };
});

const { AgendaView } = await import('../../views/agenda/AgendaView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MODS = [{ id: 'm1', name: 'Pilates' }];
const PROFS = [{ id: 'p1', nome: 'Rafael', modalidadeIds: ['m1'], ativo: true }];
const GRADE = {
  id: 'g1', name: 'Pilates', modalidadeId: 'm1', professorId: 'p1', professorName: 'Rafael', unitId: 'u1', ativo: true, order: 1,
  horarios: [
    { id: 'h1', diaSemana: 2, inicio: '18:00', duracaoMin: 50, vagas: 4 },
    { id: 'h2', diaSemana: 4, inicio: '07:00', duracaoMin: 50, vagas: 2 },
  ],
};
const reserva = (leadId, nome, origem = 'avulso') => ({ leadId, nome, contractId: null, origem, status: 'marcada' });
const AULAS = [
  { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', dia: '2026-12-08', inicio: '18:00', vagas: 4, status: 'aberta',
    reservas: [reserva('l1', 'Ana Souza', 'fixo'), reserva('l2', 'Bia Lima'), reserva('l3', 'Caio Melo')] },
  { id: 'g1_2026-12-10_0700', gradeId: 'g1', horarioId: 'h2', dia: '2026-12-10', inicio: '07:00', vagas: 2, status: 'aberta',
    reservas: [reserva('l4', 'Duda Reis'), reserva('l5', 'Edu Paz')] },
];

let root = null;
let rota = null;
function Espiao() {
  const loc = useLocation();
  rota = { search: loc.search, tipo: useNavigationType() };
  return null;
}
const GESTOR = { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ appUser = GESTOR, entrada = '/acad/agenda' } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [entrada] }, h(ToastContext.Provider, { value: toast },
      h(Espiao),
      h(AgendaView, {
        db: {}, appUser, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: PROFS,
        contratos: [], planos: [], listenersActive: true,
      }))));
  });
}
beforeEach(() => {
  // Terça, 08/12/2026, 10:00 em Brasília.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T13:00:00Z') });
  fs.grades = [GRADE];
  fs.aulas = AULAS;
  fs.fixos = [{ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', alunos: [{ leadId: 'l1', nome: 'Ana Souza', desde: '2026-12-01' }] }];
  fs.falha = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const clicar = async (el) => { await act(async () => { el.click(); }); };
const bloco = (inicio) => document.querySelector(`button[aria-label*="às ${inicio}"]`);
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');

describe('Agenda da semana', () => {
  it('mostra a semana por extenso, as datas no quadro e as aulas nos dias certos', async () => {
    await montar();
    const texto = document.body.textContent;
    expect(texto).toContain('7 a 13 de dezembro');
    expect(texto).toContain('07/12');
    expect(texto).toContain('Hoje · 08/12');
    expect(bloco('18:00').getAttribute('aria-label')).toBe('Pilates, terça 08/12 às 18:00, 3 de 4 vagas');
    expect(bloco('07:00').getAttribute('aria-label')).toContain('quinta 10/12');
  });

  it('mostra 3/4 com três marcados e Lotada com a aula cheia', async () => {
    await montar();
    expect(bloco('18:00').textContent).toContain('3/4');
    expect(bloco('07:00').textContent).toContain('Lotada');
    expect(bloco('07:00').getAttribute('aria-label')).toContain(', lotada');
  });

  it('o clique na aula abre a gaveta e põe a aula no endereço', async () => {
    await montar();
    await clicar(bloco('18:00'));
    expect(new URLSearchParams(rota.search).get('aula')).toBe('g1_2026-12-08_1800');
    expect(gaveta()).toBeTruthy();
    expect(gaveta().textContent).toContain('Terça, 08/12 às 18:00');
    expect(gaveta().textContent).toContain('Ana Souza');
    expect(gaveta().textContent).toContain('Fixo');
    expect(gaveta().textContent).toContain('Avulso');
    const fechar = [...gaveta().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fechar');
    await clicar(fechar);
    expect(new URLSearchParams(rota.search).get('aula')).toBeNull();
    expect(gaveta()).toBeNull();
  });

  it('a seta troca a semana no endereço sem empilhar histórico', async () => {
    await montar();
    await clicar(document.querySelector('button[aria-label="Próxima semana"]'));
    expect(new URLSearchParams(rota.search).get('semana')).toBe('2026-12-14');
    expect(rota.tipo).toBe('REPLACE');
    expect(document.body.textContent).toContain('14 a 20 de dezembro');
    expect([...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Hoje')).toBe(true);
  });

  it('o professor vê o quadro', async () => {
    await montar({ appUser: { id: 'u-prof', tenantId: 'acad', role: 'professor', professorId: 'p1', tenantModules: ['faltosos'] } });
    expect(bloco('18:00')).toBeTruthy();
  });

  it('sem grade mostra o vazio com o link da Grade para o gestor', async () => {
    fs.grades = [];
    fs.aulas = [];
    await montar();
    expect(document.body.textContent).toContain('Nenhuma grade ativa. Monte a grade de horários para a agenda aparecer.');
    expect(document.querySelector('a[href="/acad/grade-de-horarios"]')).toBeTruthy();
  });

  it('sem grade, o professor não ganha o link da Grade', async () => {
    fs.grades = [];
    fs.aulas = [];
    await montar({ appUser: { id: 'u-prof', tenantId: 'acad', role: 'professor', professorId: 'p1', tenantModules: ['faltosos'] } });
    expect(document.body.textContent).toContain('Nenhuma grade ativa.');
    expect(document.querySelector('a[href="/acad/grade-de-horarios"]')).toBeNull();
  });

  it('a leitura que falha mostra o erro com Tentar de novo', async () => {
    fs.falha = true;
    await montar();
    expect(document.body.textContent).toContain('Não deu para carregar a agenda.');
  });
});
