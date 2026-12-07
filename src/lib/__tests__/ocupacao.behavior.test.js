// @vitest-environment jsdom
// src/lib/__tests__/ocupacao.behavior.test.js
// A tela Ocupação montada de verdade (jsdom), com o Firestore falso respondendo
// as grades, os fixos e as aulas da semana: a porcentagem do cartão, o quadrinho
// que leva à Agenda, a troca de semana sem empilhar histórico, o nível no texto
// acessível, o vazio e o erro.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { aulasDaSemana } from '../agenda/semana.js';
import { ocupacaoDaSemana } from '../agenda/ocupacao.js';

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

const { OcupacaoView } = await import('../../views/agenda/OcupacaoView.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MODS = [{ id: 'm1', name: 'Pilates' }];
const GRADE = {
  id: 'g1', name: 'Pilates', modalidadeId: 'm1', professorId: 'p1', unitId: 'u1', ativo: true, order: 1,
  horarios: [
    { id: 'h1', diaSemana: 2, inicio: '18:00', duracaoMin: 50, vagas: 8 },
    { id: 'h3', diaSemana: 2, inicio: '18:30', duracaoMin: 50, vagas: 2 },
    { id: 'h2', diaSemana: 4, inicio: '07:00', duracaoMin: 50, vagas: 2 },
  ],
};
const reserva = (leadId, origem = 'avulso') => ({ leadId, nome: leadId, contractId: null, origem, status: 'marcada' });
const AULAS = [
  { id: 'g1_2026-12-08_1800', gradeId: 'g1', horarioId: 'h1', dia: '2026-12-08', inicio: '18:00', vagas: 8, status: 'aberta',
    reservas: [reserva('l2'), reserva('l3'), reserva('l4'), reserva('l5'), reserva('l6'), reserva('l7')] },
  { id: 'g1_2026-12-10_0700', gradeId: 'g1', horarioId: 'h2', dia: '2026-12-10', inicio: '07:00', vagas: 2, status: 'aberta',
    reservas: [reserva('l8'), reserva('l9')] },
];
const FIXOS = [{ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', alunos: [{ leadId: 'l1', nome: 'Ana', desde: '2026-12-01' }] }];

let root = null;
let rota = null;
function Espiao() {
  const loc = useLocation();
  rota = { pathname: loc.pathname, search: loc.search, tipo: useNavigationType() };
  return null;
}
const GESTOR = { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ appUser = GESTOR, entrada = '/acad/ocupacao', contratos = [], planos = [], contratosProntos = false } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [entrada] }, h(Espiao),
      h(OcupacaoView, { db: {}, appUser, modalities: MODS, contratos, planos, contratosProntos, listenersActive: true })));
  });
}
beforeEach(() => {
  // Terça, 08/12/2026, 10:00 em Brasília.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T13:00:00Z') });
  fs.grades = [GRADE];
  fs.aulas = AULAS;
  fs.fixos = FIXOS;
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

const quadrinho = (trecho) => [...document.querySelectorAll('a[aria-label]')].find((a) => a.getAttribute('aria-label').includes(trecho));
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('Ocupação', () => {
  it('a porcentagem do cartão bate com a conta pura', async () => {
    await montar();
    const [e] = ocupacaoDaSemana({ aulas: aulasDaSemana({ grades: [GRADE], fixos: FIXOS, docs: AULAS, segunda: '2026-12-07' }), modalities: MODS });
    expect(e.pct).toBe(Math.round((e.tomadas / e.vagas) * 100));
    const cartao = document.querySelector('section[aria-label="Pilates"]');
    expect(cartao.textContent).toContain(`${e.pct}%`);
    expect(cartao.textContent).toContain(`${e.tomadas} de ${e.vagas} vagas da semana`);
    expect(cartao.textContent).toContain('1 fixa e 8 avulsas');
    expect(document.body.textContent).toContain('7 a 13 de dezembro');
  });

  it('o aluno de contrato trancado não toma vaga', async () => {
    const INI = new Date('2026-11-01T12:00:00Z');
    const FIM = new Date('2027-05-01T12:00:00Z');
    const c = (leadId, extra = {}) => ({ id: `c-${leadId}`, leadId, planId: 'pl', agendaRegra: { m1: { aulasSemana: 3 } }, startsAt: INI, endsAt: FIM, ...extra });
    const contratos = [c('l8', { status: 'trancado', pausedAt: new Date('2026-12-01T12:00:00Z') }), ...['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l9'].map((id) => c(id))];
    await montar({ contratos, contratosProntos: true });
    expect(quadrinho('Quinta 7h').getAttribute('aria-label')).toBe('Quinta 7h, 1 de 2 vagas, com vaga');
  });

  it('sem os contratos carregados, ninguém fica fora', async () => {
    await montar({ contratos: [], contratosProntos: false });
    expect(quadrinho('Quinta 7h').getAttribute('aria-label')).toBe('Quinta 7h, 2 de 2 vagas, lotado');
  });

  it('o texto acessível diz o nível, e a célula que junta aulas diz quantas são', async () => {
    await montar();
    expect(quadrinho('Quinta 7h').getAttribute('aria-label')).toBe('Quinta 7h, 2 de 2 vagas, lotado');
    const terca = quadrinho('Terça 18h').getAttribute('aria-label');
    expect(terca).toContain('7 de 10 vagas, quase cheio');
    expect(terca).toContain('2 aulas nesse horário, abre a das 18:00');
  });

  it('o quadrinho leva à Agenda com a semana e a aula no endereço', async () => {
    await montar();
    await clicar(quadrinho('Quinta 7h'));
    expect(rota.pathname).toBe('/acad/agenda');
    const q = new URLSearchParams(rota.search);
    expect(q.get('semana')).toBe('2026-12-07');
    expect(q.get('aula')).toBe('g1_2026-12-10_0700');
  });

  it('a seta troca a semana no endereço sem empilhar histórico', async () => {
    await montar();
    await clicar(document.querySelector('button[aria-label="Próxima semana"]'));
    expect(new URLSearchParams(rota.search).get('semana')).toBe('2026-12-14');
    expect(rota.tipo).toBe('REPLACE');
    expect(document.body.textContent).toContain('14 a 20 de dezembro');
    const hoje = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Hoje');
    await clicar(hoje);
    expect(new URLSearchParams(rota.search).get('semana')).toBeNull();
    // O Hoje some com o clique, e o foco vai para a semana.
    await act(async () => { await new Promise((r) => { setTimeout(r, 0); }); });
    expect(document.activeElement.textContent).toBe('07/12 a 13/12');
  });

  it('sem grade ativa mostra o vazio com o link da Grade para o gestor', async () => {
    fs.grades = [];
    fs.aulas = [];
    await montar();
    expect(document.body.textContent).toContain('Nenhuma grade ativa');
    expect(document.querySelector('a[href="/acad/grade-de-horarios"]')).toBeTruthy();
  });

  it('a leitura que falha mostra o erro com Tentar de novo', async () => {
    fs.falha = true;
    await montar();
    expect(document.body.textContent).toContain('Não deu para carregar a ocupação.');
    const tentar = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Tentar de novo');
    fs.falha = false;
    await clicar(tentar);
    expect(document.querySelector('section[aria-label="Pilates"]')).toBeTruthy();
  });
});
