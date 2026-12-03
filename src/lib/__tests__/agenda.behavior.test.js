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

const fs = vi.hoisted(() => ({ grades: [], aulas: [], fixos: [], leads: [], falha: false }));
const grava = vi.hoisted(() => ({ marcarAluno: vi.fn(), cancelarReserva: vi.fn(), porFixo: vi.fn(), tirarFixo: vi.fn() }));
vi.mock('../agenda/agendaWrites.js', () => grava);
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    query: (col) => col,
    where: () => null,
    getDocs: async (ref) => {
      const lista = ref.caminho.endsWith('stronix_leads') ? fs.leads : fs.aulas;
      return { docs: lista.map((d) => ({ id: d.id, data: () => ({ ...d }) })) };
    },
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
const PROFS = [{ id: 'p1', nome: 'Rafael', modalidadeIds: ['m1'], ativo: true }, { id: 'p2', nome: 'Camila', modalidadeIds: ['m1'], ativo: true }];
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
async function montar({ appUser = GESTOR, entrada = '/acad/agenda', contratos = [], planos = [] } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [entrada] }, h(ToastContext.Provider, { value: toast },
      h(Espiao),
      h(AgendaView, {
        db: {}, appUser, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: PROFS,
        contratos, planos, listenersActive: true,
      }))));
  });
}
beforeEach(() => {
  // Terça, 08/12/2026, 10:00 em Brasília.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T13:00:00Z') });
  fs.grades = [GRADE];
  fs.aulas = AULAS;
  fs.fixos = [{ id: 'g1_h1', gradeId: 'g1', horarioId: 'h1', alunos: [{ leadId: 'l1', nome: 'Ana Souza', desde: '2026-12-01' }] }];
  fs.leads = [];
  fs.falha = false;
  Object.values(grava).forEach((f) => { f.mockReset(); f.mockResolvedValue(undefined); });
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

  it('no bloco estreito a ocupação nunca some: a fração fica sempre visível, e a hora e o "Lotada" só aparecem com largura', async () => {
    await montar();
    // O jsdom não mede contêiner: o que se confere são as classes da consulta.
    const visiveis = (b) => [...b.querySelectorAll('span, i')].filter((el) => !el.className.split(/\s+/).includes('hidden') && el.textContent);
    for (const [hora, fracao] of [['18:00', '3/4'], ['07:00', '2/2']]) {
      const b = bloco(hora);
      expect(b.className.split(/\s+/)).toContain('@container');
      expect(visiveis(b).map((el) => el.textContent)).toEqual([fracao]);
      const horaEl = [...b.querySelectorAll('span')].find((el) => el.textContent === hora);
      expect(horaEl.className).toMatch(/\bhidden\b/);
      expect(horaEl.className).toMatch(/@\[\d+px\]:inline/);
    }
    const lotada = [...bloco('07:00').querySelectorAll('i')].find((el) => el.textContent === 'Lotada');
    expect(lotada.className).toMatch(/\bhidden\b.*@\[58px\]:inline/);
    expect(bloco('18:00').getAttribute('aria-label')).toBe('Pilates, terça 08/12 às 18:00, 3 de 4 vagas');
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

  it('na virada do ano, a semana por extenso e as datas das colunas', async () => {
    await montar({ entrada: '/acad/agenda?semana=2026-12-28' });
    const texto = document.body.textContent;
    expect(texto).toContain('28 de dezembro a 3 de janeiro');
    expect(texto).toContain('28/12');
    expect(texto).toContain('01/01');
    expect(texto).toContain('03/01');
  });

  it('na virada do mês, a semana por extenso', async () => {
    await montar({ entrada: '/acad/agenda?semana=2026-11-30' });
    expect(document.body.textContent).toContain('30 de novembro a 6 de dezembro');
    expect(document.body.textContent).toContain('06/12');
  });

  it.each([
    ['de outra semana', 'g1_2026-12-15_1800'],
    ['com a chave inválida', 'lixo'],
    ['sem aula com essa chave', 'g1_2026-12-09_0900'],
  ])('aula %s no endereço não abre a gaveta', async (_c, chave) => {
    await montar({ entrada: `/acad/agenda?aula=${chave}` });
    expect(gaveta()).toBeNull();
    expect(bloco('18:00')).toBeTruthy();
  });

  it('o Tentar de novo lê de novo depois de um erro', async () => {
    fs.falha = true;
    await montar();
    expect(document.body.textContent).toContain('Não deu para carregar a agenda.');
    fs.falha = false;
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Tentar de novo'));
    expect(document.body.textContent).not.toContain('Não deu para carregar a agenda.');
    expect(bloco('18:00')).toBeTruthy();
  });

  it('o professor abre a gaveta e só tem o Fechar', async () => {
    await montar({ appUser: { id: 'u-prof', tenantId: 'acad', role: 'professor', professorId: 'p1', tenantModules: ['faltosos'] } });
    await clicar(bloco('18:00'));
    const botoes = [...gaveta().querySelectorAll('button')];
    expect(botoes.length).toBeGreaterThan(0);
    for (const b of botoes) expect(b.textContent.trim() === 'Fechar' || b.getAttribute('aria-label') === 'Fechar').toBe(true);
  });

  it('o Select de professor mostra o escolhido numa semana em que ele não tem aula', async () => {
    await montar({ entrada: '/acad/agenda?prof=p2' });
    expect(document.querySelector('[aria-label="Professor"]').textContent).toContain('Camila');
  });

  it('o Select de grade mostra a escolhida mesmo sendo a única', async () => {
    await montar({ entrada: '/acad/agenda?grade=g1' });
    expect(document.querySelector('[aria-label="Grade"]').textContent).toContain('Pilates');
  });

  it('com a modalidade no endereço, as pílulas aparecem com o Todas para limpar', async () => {
    await montar({ entrada: '/acad/agenda?mod=m1' });
    const grupo = document.querySelector('[role="group"][aria-label="Modalidade"]');
    expect(grupo).toBeTruthy();
    await clicar([...grupo.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Todas'));
    expect(new URLSearchParams(rota.search).get('mod')).toBeNull();
  });

  it('com o filtro sem aula, o quadro vazio não mostra a legenda', async () => {
    await montar({ entrada: '/acad/agenda?prof=p2' });
    expect(document.body.textContent).not.toContain('Cada bloco é uma aula');
  });
});

describe('Gaveta da aula', () => {
  const contrato = (leadId, agendaRegra = { m1: { aulasSemana: 3 } }) => ({
    id: `c-${leadId}`, leadId, planId: 'pl', agendaRegra,
    startsAt: new Date('2026-11-01T12:00:00Z'), endsAt: new Date('2027-05-01T12:00:00Z'),
  });
  const CONTRATOS = [contrato('l9'), contrato('l8'), contrato('l7', {}), contrato('l2')];
  const orfa = (dia) => ({
    id: `g1_${dia}_0900`, gradeId: 'g1', horarioId: 'hx', modalidadeId: 'm1', dia, inicio: '09:00', vagas: 4, status: 'aberta',
    reservas: [reserva('l8', 'Cauã Ferraz')],
  });
  beforeEach(() => {
    fs.leads = [
      { id: 'l9', name: 'Carla Bento', lifecycleStage: 'cliente' },
      { id: 'l8', name: 'Cauã Ferraz', lifecycleStage: 'cliente' },
      { id: 'l7', name: 'Carolina Dias', lifecycleStage: 'cliente' },
      { id: 'l6', name: 'Caetano Lead', lifecycleStage: 'lead' },
    ];
    fs.aulas = [...AULAS, orfa('2026-12-09'), orfa('2026-12-11'), orfa('2026-12-12')];
  });

  const botao = (texto) => [...gaveta().querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const status = () => gaveta().querySelector('footer [role="status"]').textContent;
  const esperar = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms); }); });
  async function digitar(el, valor) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  async function abrirMarcar(opcoes = {}) {
    await montar({ contratos: CONTRATOS, ...opcoes });
    await clicar(bloco('18:00'));
    await clicar(botao('Marcar aluno'));
    await digitar(gaveta().querySelector('input#agenda-busca-aluno'), 'Ca');
    await esperar(300);
  }
  const resultado = (nome) => [...gaveta().querySelectorAll('ul[aria-label="Resultados"] li')].find((li) => li.textContent.includes(nome));

  it('mostra os assentos, a origem de cada marcado e os cancelados', async () => {
    fs.aulas = [{ ...AULAS[0], reservas: [...AULAS[0].reservas, { ...reserva('l7', 'Carolina Dias'), status: 'cancelada', canceladaNoPrazo: false, canceladaEm: '2026-12-08T12:12:00Z' }] }, AULAS[1]];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    expect(gaveta().textContent).toContain('3de 4 vagas');
    const cancelados = gaveta().querySelector('section[aria-label="Cancelados"]');
    expect(cancelados.textContent).toContain('Carolina Dias');
    expect(cancelados.textContent).toContain('Cancelou em 08/12 às 09:12, fora do prazo.');
    expect(status()).toContain('1 vaga livre.');
  });

  it('a busca só mostra clientes, com a conta da semana, e marcar grava a reserva', async () => {
    await abrirMarcar();
    expect(resultado('Caetano')).toBeUndefined();
    expect(resultado('Carla Bento').textContent).toContain('0 de 3 nesta semana');
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar(botao('Marcar Carla'));
    expect(grava.marcarAluno).toHaveBeenCalledTimes(1);
    const arg = grava.marcarAluno.mock.calls[0][0];
    expect(arg.aluno).toEqual({ leadId: 'l9', nome: 'Carla Bento' });
    expect(arg.contractId).toBe('c-l9');
    expect(arg.aula.chave).toBe('g1_2026-12-08_1800');
    expect(status()).toBe('Aula marcada para Carla.');
  });

  it('o aluno com 3 de 3 e o contrato sem a modalidade aparecem sem botão', async () => {
    await abrirMarcar();
    expect(resultado('Cauã Ferraz').textContent).toContain('Já fez 3 de 3 nesta semana. Comece o fixo numa aula da semana que vem.');
    expect(resultado('Cauã Ferraz').querySelector('button')).toBeNull();
    expect(resultado('Carolina Dias').textContent).toContain('O contrato não tem Pilates');
    expect(resultado('Carolina Dias').querySelector('button')).toBeNull();
  });

  it('depois do fechamento do check-in mostra o aviso e o botão continua', async () => {
    fs.grades = [{ ...GRADE, prazos: { checkinAbreDias: 3, checkinFechaMin: 600, cancelaAteMin: 10 } }];
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    expect(gaveta().textContent).toContain('O check-in desta aula fechou às 08:00.');
    const marcar = botao('Marcar Carla');
    expect(marcar.getAttribute('aria-disabled')).toBeNull();
    await clicar(marcar);
    expect(grava.marcarAluno).toHaveBeenCalledTimes(1);
  });

  it('"Toda terça" chama o porFixo com o desde no dia da aula e as aulas gravadas do horário', async () => {
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    const fixo = [...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça às 18:00'));
    await clicar(fixo);
    await clicar(botao('Marcar Carla'));
    expect(grava.porFixo).toHaveBeenCalledTimes(1);
    const arg = grava.porFixo.mock.calls[0][0];
    expect(arg.desde).toBe('2026-12-08');
    expect(arg.horario.id).toBe('h1');
    expect(arg.aulasGravadas).toEqual(['g1_2026-12-08_1800']);
    expect(arg.modalidadeNome).toBe('Pilates');
    expect(grava.marcarAluno).not.toHaveBeenCalled();
  });

  it('na aula em andamento, o fixo começa no próximo dia do horário', async () => {
    vi.setSystemTime(new Date('2026-12-08T21:10:00Z')); // terça, 18:10 em Brasília
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    const fixo = [...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça'));
    expect(fixo.textContent).toContain('Toda terça às 18:00, a partir de 15/12');
    expect(fixo.textContent).toContain('Vira horário fixo a partir de 15/12');
    await clicar(fixo);
    await clicar(botao('Marcar Carla'));
    const arg = grava.porFixo.mock.calls[0][0];
    expect(arg.desde).toBe('2026-12-15');
    expect(arg.aulasGravadas).toEqual([]);
  });

  it('a aula que começa com a gaveta aberta leva o fixo para a semana seguinte no clique', async () => {
    vi.setSystemTime(new Date('2026-12-08T20:59:30Z')); // 17:59:30
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça')));
    vi.setSystemTime(new Date('2026-12-08T21:00:30Z')); // 18:00:30
    await clicar(botao('Marcar Carla'));
    expect(grava.porFixo.mock.calls[0][0].desde).toBe('2026-12-15');
  });

  it('com a aula seguinte lotada, oferece a data seguinte para o horário fixo', async () => {
    grava.porFixo.mockRejectedValueOnce(Object.assign(new Error('AULA_LOTADA'), { code: 'AULA_LOTADA', dia: '2026-12-08', proximoDia: '2026-12-15' }));
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça')));
    await clicar(botao('Marcar Carla'));
    expect(status()).toBe('A aula de 08/12 já está lotada. Comece o horário fixo em 15/12.');
    expect(gaveta().textContent).toContain('Vira horário fixo a partir de 15/12');
    await clicar(botao('Marcar Carla'));
    expect(grava.porFixo.mock.calls[1][0].desde).toBe('2026-12-15');
  });

  it('sem agenda.fixo, o "Toda terça" fica desligado com o motivo', async () => {
    const consultor = { id: 'u-c', tenantId: 'acad', role: 'consultant', tenantModules: ['faltosos'], acesso: { permissoes: ['tela.agenda', 'agenda.marcar'] } };
    await abrirMarcar({ appUser: consultor });
    await clicar(resultado('Carla Bento').querySelector('button'));
    const fixo = [...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça'));
    expect(fixo.disabled).toBe(true);
    expect(fixo.textContent).toContain('Seu acesso não põe horário fixo.');
  });

  it('cancelar fora do prazo confirma no item e grava noPrazo false', async () => {
    fs.grades = [{ ...GRADE, prazos: { checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 600 } }];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    const linha = [...gaveta().querySelectorAll('section[aria-label="Marcados"] li')].find((li) => li.textContent.includes('Bia Lima'));
    await clicar([...linha.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar'));
    expect(linha.textContent).toContain('Cancelar a aula de Bia?');
    expect(linha.textContent).toContain('Fora do prazo de cancelamento (até 08:00).');
    await clicar([...linha.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar a aula'));
    expect(grava.cancelarReserva).toHaveBeenCalledTimes(1);
    expect(grava.cancelarReserva.mock.calls[0][0]).toMatchObject({ leadId: 'l2', noPrazo: false });
    expect(status()).toBe('Aula de Bia cancelada.');
  });

  it('o prazo é o do instante do clique, e não o do relógio da tela', async () => {
    // Prazo de cancelamento às 17:30 para a aula das 18:00.
    fs.grades = [{ ...GRADE, prazos: { checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 30 } }];
    vi.setSystemTime(new Date('2026-12-08T20:30:00Z'));
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    const linha = [...gaveta().querySelectorAll('section[aria-label="Marcados"] li')].find((li) => li.textContent.includes('Bia Lima'));
    await clicar([...linha.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar'));
    expect(linha.textContent).not.toContain('Fora do prazo');
    vi.setSystemTime(new Date('2026-12-08T20:30:40Z'));
    await clicar([...linha.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar a aula'));
    const arg = grava.cancelarReserva.mock.calls[0][0];
    expect(arg.noPrazo).toBe(false);
    expect(arg.agora.toISOString()).toBe('2026-12-08T20:30:40.000Z');
  });

  it('a escolha do fixo fica quando o motivo aparece depois, e o botão recusa', async () => {
    grava.porFixo.mockRejectedValueOnce(Object.assign(new Error('AULA_LOTADA'), { code: 'AULA_LOTADA', dia: '2026-12-08', proximoDia: '2026-12-15' }));
    const curto = { ...contrato('l9'), endsAt: new Date('2026-12-12T12:00:00Z') };
    await abrirMarcar({ contratos: [curto, ...CONTRATOS.filter((c) => c.leadId !== 'l9')] });
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar([...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça')));
    await clicar(botao('Marcar Carla'));
    const fixo = [...gaveta().querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Toda terça'));
    expect(fixo.getAttribute('aria-checked')).toBe('true');
    expect(fixo.textContent).not.toContain('Vira horário fixo');
    expect(botao('Marcar Carla').getAttribute('aria-disabled')).toBe('true');
    await clicar(botao('Marcar Carla'));
    expect(grava.porFixo).toHaveBeenCalledTimes(1);
    expect(grava.marcarAluno).not.toHaveBeenCalled();
  });

  it('a aula fechada mostra só as listas, com o aviso', async () => {
    fs.aulas = [{ ...AULAS[0], status: 'fechada' }, AULAS[1]];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    expect(gaveta().textContent).toContain('Esta aula foi fechada.');
    expect(gaveta().textContent).toContain('Bia Lima');
    expect(botao('Marcar aluno')).toBeUndefined();
    expect(botao('Cancelar')).toBeUndefined();
  });

  it('o erro LOTADA vira frase no status', async () => {
    grava.marcarAluno.mockRejectedValueOnce(Object.assign(new Error('LOTADA'), { code: 'LOTADA' }));
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar(botao('Marcar Carla'));
    expect(status()).toBe('A aula lotou enquanto a tela estava aberta.');
  });

  it('o erro sem código não mostra a mensagem crua', async () => {
    grava.marcarAluno.mockRejectedValueOnce(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar(botao('Marcar Carla'));
    expect(status()).toBe('Não deu para gravar. Tente de novo.');
  });

  it('sem agenda.marcar não há botão de ação', async () => {
    const consultor = { id: 'u-c', tenantId: 'acad', role: 'consultant', tenantModules: ['faltosos'], acesso: { permissoes: ['tela.agenda'] } };
    await montar({ appUser: consultor, contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    expect(botao('Marcar aluno')).toBeUndefined();
    expect(botao('Cancelar')).toBeUndefined();
  });

  it('a aula que passou mostra só as listas', async () => {
    fs.grades = [{ ...GRADE, horarios: [...GRADE.horarios, { id: 'h3', diaSemana: 1, inicio: '06:00', duracaoMin: 50, vagas: 4 }] }];
    fs.aulas = [...AULAS, { id: 'g1_2026-12-07_0600', gradeId: 'g1', horarioId: 'h3', dia: '2026-12-07', inicio: '06:00', vagas: 4, status: 'aberta', reservas: [reserva('l9', 'Carla Bento')] }];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('06:00'));
    expect(gaveta().textContent).toContain('As aulas que passaram ganham a presença numa próxima versão.');
    expect(gaveta().textContent).toContain('Carla Bento');
    expect(botao('Marcar aluno')).toBeUndefined();
    expect(botao('Cancelar')).toBeUndefined();
  });
});
