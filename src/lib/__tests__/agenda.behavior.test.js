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
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ grades: [], aulas: [], fixos: [], leads: [], titulos: [], falha: false, falhaGetDocs: false }));
const grava = vi.hoisted(() => ({
  marcarAluno: vi.fn(), cancelarReserva: vi.fn(), porFixo: vi.fn(), tirarFixo: vi.fn(),
  entrarNaFila: vi.fn(), sairDaFila: vi.fn(), cancelarAulasDaAcademia: vi.fn(),
}));
// O passeio da Agenda (agendaTutorial.behavior.test.js) abriria sozinho 600 ms
// depois de o quadro carregar, por cima do que estes testes clicam.
vi.mock('../agendaTutorial.js', async (original) => ({ ...(await original()), agendaTutorialVisto: () => true }));
vi.mock('../agenda/agendaWrites.js', () => grava);
const presenca = vi.hoisted(() => ({ lerChegadas: vi.fn(), confirmarPresenca: vi.fn() }));
vi.mock('../agenda/presencaApi.js', () => presenca);
// Os pedidos ao servidor (quem confere de quem é a turma é a api, em aulaDaEquipe.test.js).
const equipe = vi.hoisted(() => ({ pedirMarcar: vi.fn(), pedirCancelar: vi.fn(), lerDestinos: vi.fn(), pedirReagendar: vi.fn() }));
vi.mock('../agenda/aulaDaEquipeApi.js', () => equipe);
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    query: (col) => col,
    where: () => null,
    getDocs: async (ref) => {
      if (fs.falhaGetDocs) throw new Error('rede');
      const lista = ref.caminho.endsWith('stronix_leads') ? fs.leads : fs.aulas;
      return { docs: lista.map((d) => ({ id: d.id, data: () => ({ ...d }) })) };
    },
    onSnapshot: (ref, ok, erro) => {
      if (fs.falha) { erro(new Error('negado')); return () => {}; }
      const lista = ref.caminho.endsWith('stronix_grades') ? fs.grades
        : ref.caminho.endsWith('stronix_agenda_fixos') ? fs.fixos
          : ref.caminho.endsWith('stronix_titulos') ? fs.titulos
            : fs.aulas;
      ok({ docs: lista.map((d) => ({ id: d.id, data: () => ({ ...d }) })) });
      return () => {};
    },
  };
});

const { AgendaGestao } = await import('../../views/agenda/gestao/AgendaGestao.jsx');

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
const professor = (professorId) => ({ id: 'u-prof', authUid: 'uid-prof', tenantId: 'acad', role: 'professor', professorId, tenantModules: ['faltosos'] });
const GESTOR = { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ appUser = GESTOR, entrada = '/acad/agenda', contratos = [], planos = [], contratosProntos = false, financeiro = null } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [entrada] }, h(ToastContext.Provider, { value: toast },
      h(Espiao),
      h(GeneralConfigContext.Provider, { value: { financeiro } }, h(AgendaGestao, {
        db: {}, appUser, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: PROFS,
        contratos, planos, contratosProntos, listenersActive: true,
      })))));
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
  fs.falhaGetDocs = false;
  presenca.lerChegadas.mockReset().mockResolvedValue({ chegadas: {}, catraca: { ligada: true, emDia: true } });
  presenca.confirmarPresenca.mockReset().mockResolvedValue({ ok: true });
  Object.values(equipe).forEach((f) => { f.mockReset(); });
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
// O Radix abre o menu pelo teclado, e a ação roda depois que ele fecha.
const itensDoMenu = async (gatilho) => {
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  return [...document.querySelectorAll('[role="menuitem"]')];
};
const escolherNoMenu = async (gatilho, texto) => {
  await clicar((await itensDoMenu(gatilho)).find((i) => i.textContent.trim() === texto));
  await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
};
const bloco = (inicio) => document.querySelector(`button[aria-label*="às ${inicio}"]`);
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');
const janela = () => document.querySelector('[data-slot="dialog-content"]');
// Os dias no alto do quadro, na ordem das colunas.
const cabeca = () => [...document.querySelectorAll('section[aria-label="Agenda da semana"] .sticky > div')].map((d) => d.textContent);
// O menu "…" do dia: o Radix abre pelo teclado, e a janela entra depois que ele fecha.
async function abrirCancelarDia(dia) {
  const gatilho = document.querySelector(`button[aria-label="Ações de ${dia}"]`);
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await act(async () => { document.querySelector('[role="menuitem"]').click(); });
  await act(async () => { await new Promise((ok) => { setTimeout(ok, 20); }); });
  return janela();
}

describe('Agenda da semana', () => {
  it('mostra a semana por extenso, as datas no quadro e as aulas nos dias certos', async () => {
    await montar();
    const texto = document.body.textContent;
    expect(texto).toContain('7 a 13 de dezembro');
    expect(cabeca()).toEqual(['Seg7', 'Ter8 (hoje)', 'Qua9', 'Qui10', 'Sex11', 'Sáb12']);
    expect(bloco('18:00').getAttribute('aria-label')).toBe('Pilates, terça 08/12 às 18:00, 3 de 4 vagas');
    expect(bloco('07:00').getAttribute('aria-label')).toContain('quinta 10/12');
  });

  it('mostra 3/4 com três marcados e Lotada com a aula cheia', async () => {
    await montar();
    expect(bloco('18:00').textContent).toContain('3/4');
    expect(bloco('07:00').textContent).toContain('Lotada');
    expect(bloco('07:00').getAttribute('aria-label')).toContain(', lotada');
  });

  it('o bloco se enche conforme as vagas ocupadas', async () => {
    await montar();
    const largura = (b) => b.querySelector('span[aria-hidden="true"]').style.width;
    expect([largura(bloco('18:00')), largura(bloco('07:00'))]).toEqual(['75%', '100%']);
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
    expect(document.body.textContent).toContain('Não deu para carregar a agenda');
  });

  it('na virada do ano, a semana por extenso e as datas das colunas', async () => {
    await montar({ entrada: '/acad/agenda?semana=2026-12-28' });
    const texto = document.body.textContent;
    expect(texto).toContain('28 de dezembro a 3 de janeiro');
    expect(cabeca()).toEqual(['Seg28', 'Ter29', 'Qua30', 'Qui31', 'Sex1', 'Sáb2']);
  });

  it('na virada do mês, a semana por extenso', async () => {
    await montar({ entrada: '/acad/agenda?semana=2026-11-30' });
    expect(document.body.textContent).toContain('30 de novembro a 6 de dezembro');
    expect(cabeca()).toEqual(['Seg30', 'Ter1', 'Qua2', 'Qui3', 'Sex4', 'Sáb5']);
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
    expect(document.body.textContent).toContain('Não deu para carregar a agenda');
    fs.falha = false;
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Tentar de novo'));
    expect(document.body.textContent).not.toContain('Não deu para carregar a agenda');
    expect(bloco('18:00')).toBeTruthy();
  });

  it('na turma de outro, o professor vê quem está marcado e só tem o Fechar', async () => {
    await montar({ entrada: '/acad/agenda?turmas=todas', appUser: professor('p2') });
    await clicar(bloco('18:00'));
    const botoes = [...gaveta().querySelectorAll('button')];
    expect(botoes.length).toBeGreaterThan(0);
    for (const b of botoes) expect(b.textContent.trim() === 'Fechar' || b.getAttribute('aria-label') === 'Fechar').toBe(true);
    expect(gaveta().textContent).toContain('Ana Souza');
    expect(gaveta().textContent).toContain('Esta turma é de Rafael. Você vê quem está marcado, mas só mexe nas suas.');
  });

  it('o Select de professor mostra o escolhido numa semana em que ele não tem aula', async () => {
    await montar({ entrada: '/acad/agenda?prof=p2' });
    expect(document.querySelector('[aria-label^="Professor"]').textContent).toContain('Camila');
  });

  it('o Select de grade mostra a escolhida mesmo sendo a única', async () => {
    await montar({ entrada: '/acad/agenda?grade=g1' });
    expect(document.querySelector('[aria-label^="Grade"]').textContent).toContain('Pilates');
  });

  it('com a modalidade no endereço, o filtro aparece com o Todas para limpar', async () => {
    await montar({ entrada: '/acad/agenda?mod=m1' });
    const filtro = document.querySelector('[aria-label^="Modalidade"]');
    expect(filtro.textContent).toContain('Pilates');
    await act(async () => { filtro.focus(); filtro.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar([...document.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent.includes('Todas as modalidades')));
    expect(new URLSearchParams(rota.search).get('mod')).toBeNull();
  });

  it('com o filtro sem aula, diz que não há aula na semana', async () => {
    await montar({ entrada: '/acad/agenda?prof=p2' });
    expect(document.body.textContent).toContain('Nenhuma aula nesta semana.');
  });
});

describe('Quadro: fila, aula e dia cancelados', () => {
  // Todos com contrato valendo nas duas modalidades, para ninguém ficar "fora".
  const comContrato = { contratosProntos: true, contratos: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9'].map((leadId) => ({
    id: `c-${leadId}`, leadId, planId: 'pl', agendaRegra: { m1: { aulasSemana: 3 }, m2: { aulasSemana: 3 } },
    startsAt: new Date('2026-11-01T12:00:00Z'), endsAt: new Date('2027-05-01T12:00:00Z'),
  })) };
  // O mesmo menu fica no alto da coluna e, no celular, em cima da lista do dia.
  const acoes = () => [...new Set([...document.querySelectorAll('button[aria-label^="Ações de"]')].map((b) => b.getAttribute('aria-label')))];
  const naTela = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  async function digitar(el, valor) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it('a aula lotada mostra o selo da fila e diz no rótulo quantos esperam', async () => {
    const fila = ['l7', 'l8', 'l9'].map((leadId) => ({ leadId, nome: leadId, entrouEm: '2026-12-08T12:00:00Z' }));
    fs.aulas = [AULAS[0], { ...AULAS[1], fila }];
    await montar();
    expect(bloco('07:00').getAttribute('aria-label')).toContain(', lotada, 3 na fila');
    expect(bloco('07:00').textContent).toContain('3 na fila');
  });

  it('o bloco cancelado diz "Cancelada", e o dia que ainda tem aula aberta não', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], status: 'cancelada', canceladaMotivo: 'feriado' }];
    await montar();
    expect(bloco('07:00').getAttribute('aria-label')).toContain('cancelada pela academia');
    expect(bloco('07:00').textContent).toContain('Cancelada');
    expect(bloco('18:00').textContent).not.toContain('Cancelada');
  });

  it('o "…" só aparece para quem pode cancelar aula e só nos dias com aula aberta e futura', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], status: 'cancelada' }];
    await montar(comContrato);
    expect(acoes()).toEqual(['Ações de terça, 08/12']);
  });

  it('antes de os contratos chegarem não há "…", porque a conta de quem está fora ainda não existe', async () => {
    await montar();
    expect(acoes()).toEqual([]);
  });

  it('sem agenda.cancelarAula não há "…"', async () => {
    await montar({ appUser: { id: 'u-c', tenantId: 'acad', role: 'consultant', tenantModules: ['faltosos'], acesso: { permissoes: ['tela.agenda', 'agenda.marcar'] } } });
    expect(acoes()).toEqual([]);
  });

  it('a confirmação do dia diz as aulas e os alunos, e o motivo vazio não grava', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], fila: [{ leadId: 'l9', nome: 'Carla', entrouEm: '2026-12-08T12:00:00Z' }] }];
    await montar(comContrato);
    const balao = await abrirCancelarDia('quinta, 10/12');
    expect(balao.textContent).toContain('Cancelar as aulas do dia?Quinta, 10/12');
    expect(balao.textContent).toContain('Cancela a aula deste dia. 2 alunos ganham crédito da academia, que não conta nas reposições do período. Quem estava na fila sai dela.');
    await clicar(naTela('Cancelar 1 aula'));
    expect(grava.cancelarAulasDaAcademia).not.toHaveBeenCalled();
    expect(balao.querySelector('[role="status"]').textContent).toBe('Escreva o motivo.');
    grava.cancelarAulasDaAcademia.mockResolvedValue({ aulas: 1, alunos: 2 });
    await digitar(balao.querySelector('input'), 'feriado');
    await clicar(naTela('Cancelar 1 aula'));
    const arg = grava.cancelarAulasDaAcademia.mock.calls[0][0];
    expect(arg.motivo).toBe('feriado');
    expect(arg.aulas.map((a) => a.chave)).toEqual(['g1_2026-12-10_0700']);
    expect(arg.foraPorAula).toEqual({ 'g1_2026-12-10_0700': {} });
    expect(toast.success).toHaveBeenCalledWith('1 aula cancelada em quinta, 10/12.');
  });

  it('com um filtro ativo, o "…" cancela o dia inteiro, de todas as modalidades', async () => {
    fs.grades = [GRADE, { id: 'g2', name: 'Funcional', modalidadeId: 'm2', professorId: 'p2', ativo: true, order: 2,
      horarios: [{ id: 'h9', diaSemana: 4, inicio: '19:00', duracaoMin: 50, vagas: 5 }] }];
    fs.aulas = [AULAS[0], AULAS[1], { id: 'g2_2026-12-10_1900', gradeId: 'g2', horarioId: 'h9', modalidadeId: 'm2', dia: '2026-12-10', inicio: '19:00', vagas: 5, status: 'aberta',
      reservas: [reserva('l6', 'Gui Dias'), reserva('l7', 'Ivo Sá'), reserva('l8', 'Jo Luz')] }];
    await montar({ entrada: '/acad/agenda?grade=g1', ...comContrato });
    expect(bloco('19:00')).toBeNull();
    const balao = await abrirCancelarDia('quinta, 10/12');
    expect(balao.textContent).toContain('Cancela as 2 aulas deste dia, de todas as modalidades. 5 alunos ganham crédito da academia');
    await digitar(balao.querySelector('input'), 'feriado');
    await clicar(naTela('Cancelar 2 aulas'));
    expect(grava.cancelarAulasDaAcademia.mock.calls[0][0].aulas.map((a) => a.chave)).toEqual(['g1_2026-12-10_0700', 'g2_2026-12-10_1900']);
  });

  it('o trancado do dia não conta como aluno marcado e vai no mapa de quem só é liberado', async () => {
    const INI = new Date('2026-11-01T12:00:00Z');
    const FIM = new Date('2027-05-01T12:00:00Z');
    const c = (leadId, extra = {}) => ({ id: `c-${leadId}`, leadId, planId: 'pl', agendaRegra: { m1: { aulasSemana: 3 } }, startsAt: INI, endsAt: FIM, ...extra });
    const trancado = c('l1', { status: 'trancado', pausedAt: new Date('2026-12-01T12:00:00Z') });
    await montar({ contratos: [trancado, c('l2'), c('l3'), c('l4'), c('l5')], contratosProntos: true });
    const balao = await abrirCancelarDia('terça, 08/12');
    expect(balao.textContent).toContain('Cancela a aula deste dia. 2 alunos ganham crédito');
    await digitar(balao.querySelector('input'), 'feriado');
    await clicar(naTela('Cancelar 1 aula'));
    expect(grava.cancelarAulasDaAcademia.mock.calls[0][0].foraPorAula).toEqual({ 'g1_2026-12-08_1800': { l1: 'trancado' } });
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
  const status = () => [...gaveta().querySelectorAll('[role="status"]')].at(-1).textContent;
  const esperar = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms); }); });
  async function digitar(el, valor) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const opcao = (texto) => [...gaveta().querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.includes(texto));
  async function abrirMarcar(opcoes = {}) {
    await montar({ contratos: CONTRATOS, ...opcoes });
    await clicar(bloco('18:00'));
    // A busca já fica aberta na gaveta, sem botão embaixo (Johnny, 10/12/2026).
    expect(botao('Marcar aluno')).toBeUndefined();
    await digitar(gaveta().querySelector('input#agenda-busca-aluno'), 'Ca');
    await esperar(300);
  }
  const resultado = (nome) => [...gaveta().querySelectorAll('ul[aria-label="Resultados"] li')].find((li) => li.textContent.includes(nome));

  it('mostra os assentos, a origem de cada marcado e os cancelados', async () => {
    fs.aulas = [{ ...AULAS[0], reservas: [...AULAS[0].reservas, { ...reserva('l7', 'Carolina Dias'), status: 'cancelada', canceladaNoPrazo: false, canceladaEm: '2026-12-08T12:12:00Z' }] }, AULAS[1]];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    expect(gaveta().textContent).toContain('3 de 4 vagas');
    const cancelados = gaveta().querySelector('section[aria-label="Cancelados"]');
    expect(cancelados.textContent).toContain('Carolina Dias');
    expect(cancelados.textContent).toContain('Cancelou em 08/12 às 09:12, fora do prazo.');
    expect(status()).toContain('1 vaga livre.');
  });

  describe('com o bloqueio por inadimplência ligado', () => {
    const financeiro = { bloqueio: { ligado: true, dias: 5 } };
    beforeEach(() => { fs.titulos = [{ id: 't1', leadId: 'l9', status: 'aberto', vencimento: '2026-11-28', valorCentavos: 100 }]; });
    afterEach(() => { fs.titulos = []; });

    it('quem deve além da folga aparece bloqueado e não é marcado; os outros entram', async () => {
      await abrirMarcar({ financeiro });
      expect(resultado('Carla Bento').textContent).toContain('Bloqueado: parcela vencida há 10 dias');
      expect(resultado('Carla Bento').querySelector('button').getAttribute('aria-disabled')).toBe('true');
      expect(resultado('Cauã Ferraz').textContent).not.toContain('Bloqueado');
    });

    it('quem está liberado é marcado normal', async () => {
      fs.leads = fs.leads.map((l) => (l.id === 'l9' ? { ...l, bloqueioLiberado: { ate: '2026-12-08' } } : l));
      await abrirMarcar({ financeiro });
      expect(resultado('Carla Bento').textContent).toContain('0 de 3 nesta semana');
      await clicar(resultado('Carla Bento').querySelector('button'));
      await clicar(botao('Marcar Carla'));
      expect(grava.marcarAluno).toHaveBeenCalledTimes(1);
    });

    it('com a chave da equipe desligada, ninguém é barrado na Agenda', async () => {
      await abrirMarcar({ financeiro: { bloqueio: { ...financeiro.bloqueio, equipe: false } } });
      expect(resultado('Carla Bento').textContent).not.toContain('Bloqueado');
    });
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

  it('a barra de pesquisa fica na gaveta: digitar troca os marcados pelos resultados, e apagar volta sem tirar o foco', async () => {
    // Johnny (10/12/2026): "retire o botão debaixo e deixe uma barra de pesquisa para procurar".
    await abrirMarcar();
    const campo = gaveta().querySelector('input#agenda-busca-aluno');
    expect(gaveta().querySelector('section[aria-label="Marcados"]')).toBeNull();
    expect(resultado('Carla Bento')).toBeDefined();
    campo.focus();
    await digitar(campo, '');
    expect(gaveta().querySelector('section[aria-label="Marcados"]')).not.toBeNull();
    expect(gaveta().querySelector('ul[aria-label="Resultados"]')).toBeNull();
    expect(gaveta().querySelector('input#agenda-busca-aluno')).toBe(campo);
    expect(document.activeElement).toBe(campo);
  });

  it('o aluno com 3 de 3 pode ser escolhido para conferir os créditos, e o contrato sem a modalidade aparece desligado', async () => {
    await abrirMarcar();
    expect(resultado('Cauã Ferraz').textContent).toContain('Já fez 3 de 3 nesta semana. Escolha para conferir os créditos.');
    expect(resultado('Cauã Ferraz').querySelector('button')).toBeTruthy();
    expect(resultado('Carolina Dias').textContent).toContain('O contrato não tem Pilates');
    expect(resultado('Carolina Dias').querySelector('button').getAttribute('aria-disabled')).toBe('true');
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
    const fixo = opcao('Toda terça às 18:00');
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
    const fixo = opcao('Toda terça');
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
    await clicar(opcao('Toda terça'));
    vi.setSystemTime(new Date('2026-12-08T21:00:30Z')); // 18:00:30
    await clicar(botao('Marcar Carla'));
    expect(grava.porFixo.mock.calls[0][0].desde).toBe('2026-12-15');
  });

  it('com a aula seguinte lotada, oferece a data seguinte para o horário fixo', async () => {
    grava.porFixo.mockRejectedValueOnce(Object.assign(new Error('AULA_LOTADA'), { code: 'AULA_LOTADA', dia: '2026-12-08', proximoDia: '2026-12-15' }));
    await abrirMarcar();
    await clicar(resultado('Carla Bento').querySelector('button'));
    await clicar(opcao('Toda terça'));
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
    const fixo = opcao('Toda terça');
    expect(fixo.getAttribute('aria-disabled')).toBe('true');
    expect(fixo.textContent).toContain('Seu acesso não põe horário fixo.');
  });

  it('cancelar fora do prazo confirma no item e grava noPrazo false', async () => {
    fs.grades = [{ ...GRADE, prazos: { checkinAbreDias: 3, checkinFechaMin: 5, cancelaAteMin: 600 } }];
    await montar({ contratos: CONTRATOS });
    await clicar(bloco('18:00'));
    const linha = [...gaveta().querySelectorAll('section[aria-label="Marcados"] li')].find((li) => li.textContent.includes('Bia Lima'));
    await escolherNoMenu(linha.querySelector('[data-cancelar]'), 'Cancelar a aula');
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
    await escolherNoMenu(linha.querySelector('[data-cancelar]'), 'Cancelar a aula');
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
    await clicar(opcao('Toda terça'));
    await clicar(botao('Marcar Carla'));
    const fixo = opcao('Toda terça');
    expect(fixo.getAttribute('aria-pressed')).toBe('true');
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
    expect(gaveta().querySelector('#agenda-busca-aluno')).toBeNull();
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
    expect(gaveta().querySelector('#agenda-busca-aluno')).toBeNull();
    expect(botao('Cancelar')).toBeUndefined();
  });

  describe('presença', () => {
    const passada = (extra = {}) => {
      fs.grades = [{ ...GRADE, horarios: [...GRADE.horarios, { id: 'h3', diaSemana: 1, inicio: '06:00', duracaoMin: 50, vagas: 4 }] }];
      fs.aulas = [...AULAS, {
        id: 'g1_2026-12-28_0600', gradeId: 'g1', horarioId: 'h3', dia: '2026-12-28', inicio: '06:00', vagas: 4, status: 'aberta', professorId: 'p1',
        reservas: [reserva('l9', 'Carla Bento'), reserva('l8', 'Davi Luz')], ...extra,
      }];
      fs.fixos = [];
    };
    const abrir = async (opcoes = {}) => {
      vi.setSystemTime(new Date('2026-12-28T13:00:00Z'));
      await montar({ contratos: CONTRATOS, ...opcoes });
      await clicar(bloco('06:00'));
    };
    const marca = (nome) => gaveta().querySelector(`button[aria-label="${nome} fez a aula"]`);

    it('a aula que passou abre com quem passou na catraca marcado, e confirmar manda os dois grupos', async () => {
      passada();
      presenca.lerChegadas.mockResolvedValue({ chegadas: { l9: '05:52' }, catraca: { ligada: true, emDia: true } });
      await abrir();
      expect(bloco('06:00').getAttribute('aria-label')).toContain('presença a conferir');
      expect(gaveta().textContent).toContain('Passou na catraca às 05:52');
      expect(marca('Carla Bento').getAttribute('aria-pressed')).toBe('true');
      expect(marca('Davi Luz').getAttribute('aria-pressed')).toBe('false');
      expect(gaveta().querySelector('#agenda-busca-aluno')).toBeNull();
      await clicar(marca('Carla Bento'));
      expect(gaveta().textContent).toContain('Passou na catraca às 05:52, mas não fez a aula');
      await clicar(marca('Davi Luz'));
      await clicar(botao('Confirmar a aula'));
      expect(presenca.confirmarPresenca).toHaveBeenCalledWith({ chave: 'g1_2026-12-28_0600', presentes: ['l8'], faltas: ['l9'], extras: [] });
    });

    it('sem a catraca avisa, ninguém vem marcado, e a recusa do servidor aparece', async () => {
      passada();
      presenca.lerChegadas.mockRejectedValue(new Error('rede'));
      presenca.confirmarPresenca.mockRejectedValue(new Error('A lista mudou.'));
      await abrir();
      expect(gaveta().textContent).toContain('Não temos as passagens da catraca');
      await clicar(botao('Confirmar a aula'));
      expect(gaveta().querySelector('[role="alert"]').textContent).toBe('A lista mudou.');
      expect(botao('Confirmar a aula')).toBeTruthy();
    });

    it('a confirmada separa quem faltou de quem só veio à academia, e dá para corrigir', async () => {
      passada({
        concluidaEm: '2026-12-28T10:00:00.000Z', concluidaPor: { nome: 'Rafael' },
        reservas: [{ ...reserva('l9', 'Carla Bento'), status: 'faltou', chegou: '05:52', veioNaAcademia: true }, { ...reserva('l8', 'Davi Luz'), status: 'faltou' }],
      });
      await abrir();
      expect(bloco('06:00').getAttribute('aria-label')).toContain('presença confirmada');
      expect(gaveta().textContent).toContain('Aula confirmada por Rafael em 28/12 às 07:00.');
      expect(gaveta().textContent).toContain('Veio à academia, mas não fez a aula');
      expect(gaveta().textContent).toContain('Faltou');
      await clicar(botao('Corrigir a presença'));
      expect(marca('Carla Bento').getAttribute('aria-pressed')).toBe('false');
    });

    it('o professor confirma a aula dele e só vê a dos outros', async () => {
      passada();
      const prof = (professorId) => ({ id: 'u-p', role: 'professor', professorId, tenantModules: ['faltosos'] });
      await abrir({ appUser: prof('p1') });
      expect(botao('Confirmar a aula')).toBeTruthy();
      await act(async () => { root.unmount(); });
      document.body.innerHTML = '';
      await abrir({ appUser: prof('p2'), entrada: '/acad/agenda?turmas=todas' });
      expect(botao('Confirmar a aula')).toBeUndefined();
      expect(gaveta().textContent).toContain('Ninguém confirmou a presença desta aula.');
    });
  });
});

describe('Gaveta: reposição, exceção, fila e aula cancelada', () => {
  const INI = new Date('2026-11-01T12:00:00Z');
  const FIM = new Date('2027-05-01T12:00:00Z');
  const contrato = (leadId, agendaRegra = { m1: { aulasSemana: 3 } }, extra = {}) => ({ id: `c-${leadId}`, leadId, planId: 'pl', agendaRegra, startsAt: INI, endsAt: FIM, ...extra });
  const COM_REPO = { m1: { aulasSemana: 3, reposicoes: { quantidade: 2, periodo: 'mes' } } };
  const orfa = (dia, leadId = 'l8', nome = 'Cauã Ferraz') => ({
    id: `g1_${dia}_0900`, gradeId: 'g1', horarioId: 'hx', modalidadeId: 'm1', dia, inicio: '09:00', vagas: 4, status: 'aberta',
    reservas: [reserva(leadId, nome)],
  });
  // Uma aula da semana passada que o aluno cancelou no prazo: um crédito.
  const credito = (dia, leadId = 'l8', nome = 'Cauã Ferraz') => ({
    id: `g1_${dia}_1000`, gradeId: 'g1', horarioId: 'hy', modalidadeId: 'm1', dia, inicio: '10:00', vagas: 4, status: 'aberta',
    reservas: [{ ...reserva(leadId, nome), status: 'cancelada', canceladaNoPrazo: true }],
  });
  const LIMITE_CAUA = [orfa('2026-12-09'), orfa('2026-12-11'), orfa('2026-12-12')];
  const CONSULTOR = (permissoes) => ({ id: 'u-c', tenantId: 'acad', role: 'consultant', tenantModules: ['faltosos'], acesso: { permissoes } });

  beforeEach(() => {
    fs.leads = [
      { id: 'l9', name: 'Carla Bento', lifecycleStage: 'cliente' },
      { id: 'l8', name: 'Cauã Ferraz', lifecycleStage: 'cliente' },
    ];
  });

  const botao = (texto) => [...gaveta().querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const status = () => [...gaveta().querySelectorAll('[role="status"]')].at(-1).textContent;
  const esperar = (ms = 0) => act(async () => { await new Promise((r) => { setTimeout(r, ms); }); });
  async function digitar(el, valor) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const resultado = (nome) => [...gaveta().querySelectorAll('ul[aria-label="Resultados"] li')].find((li) => li.textContent.includes(nome));
  async function escolher(hora, acao, nome, opcoes = {}) {
    await montar(opcoes);
    await clicar(bloco(hora));
    expect(gaveta().querySelector('label[for="agenda-busca-aluno"]').textContent).toBe(acao);
    await digitar(gaveta().querySelector('input#agenda-busca-aluno'), 'Ca');
    await esperar(300);
    await clicar(resultado(nome).querySelector('button'));
    await esperar();
  }

  it('o aluno no limite com crédito entra como reposição, com o saldo antes e depois', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA, credito('2026-12-01'), credito('2026-12-02')];
    await escolher('18:00', 'Marcar aluno', 'Cauã Ferraz', { contratos: [contrato('l8', COM_REPO)] });
    const texto = gaveta().textContent;
    expect(texto).toContain('2 créditos · 0 de 2 reposições usadas em dezembro');
    expect(resultado('Cauã Ferraz').textContent).toContain('Já fez 3 de 3 nesta semana.');
    expect(resultado('Cauã Ferraz').textContent).not.toContain('Escolha para conferir os créditos');
    expect(texto).toContain('Só nesta aula, como reposição');
    expect(texto).toContain('Créditos 2 → 1 · Reposições de dezembro 0 de 2 → 1 de 2');
    expect(status()).toBe('Cauã entra como reposição e usa 1 crédito.');
    await clicar(botao('Marcar Cauã'));
    expect(grava.marcarAluno).toHaveBeenCalledTimes(1);
    expect(grava.marcarAluno.mock.calls[0][0]).toMatchObject({ origem: 'reposicao', creditoUsado: 'aluno', contractId: 'c-l8', excecao: null });
  });

  it('o gestor marca com exceção o aluno sem crédito, e o motivo vazio não grava', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA];
    await escolher('18:00', 'Marcar aluno', 'Cauã Ferraz', { contratos: [contrato('l8')] });
    expect(gaveta().textContent).toContain('Já fez 3 de 3 nesta semana e não tem crédito de reposição.');
    expect(gaveta().textContent).toContain('Dá para marcar com exceção.');
    await clicar(botao('Marcar com exceção'));
    expect(gaveta().textContent).toContain('Fica na linha do tempo da ficha de Cauã, com o seu nome e o motivo. Não gasta crédito de reposição.');
    const gravarExc = gaveta().querySelector('button[data-exc="gravar"]');
    await clicar(gravarExc);
    expect(grava.marcarAluno).not.toHaveBeenCalled();
    expect(status()).toBe('Escreva o motivo.');
    await digitar(gaveta().querySelector('textarea#agenda-motivo-excecao'), 'Faltou na terça por consulta médica');
    expect(status()).toBe('Cauã entra com exceção. O motivo vai para a ficha.');
    await clicar(gravarExc);
    expect(grava.marcarAluno).toHaveBeenCalledTimes(1);
    expect(grava.marcarAluno.mock.calls[0][0]).toMatchObject({ origem: 'checkin', excecao: { motivo: 'Faltou na terça por consulta médica' }, modalidadeNome: 'Pilates' });
  });

  it('o consultor sem a permissão vê o aviso e nenhum botão de exceção', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA];
    await escolher('18:00', 'Marcar aluno', 'Cauã Ferraz', { contratos: [contrato('l8')], appUser: CONSULTOR(['tela.agenda', 'agenda.marcar']) });
    expect(gaveta().textContent).toContain('A exceção é de quem tem a permissão.');
    expect(botao('Marcar com exceção')).toBeUndefined();
  });

  it('o consultor com perfil que tem agenda.excecao vê o botão', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA];
    await escolher('18:00', 'Marcar aluno', 'Cauã Ferraz', { contratos: [contrato('l8')], appUser: CONSULTOR(['tela.agenda', 'agenda.marcar', 'agenda.excecao']) });
    expect(botao('Marcar com exceção')).toBeTruthy();
  });

  it('na aula lotada, o "Pôr na fila" grava entrarNaFila para o aluno abaixo do limite', async () => {
    await escolher('07:00', 'Pôr na fila', 'Carla Bento', { contratos: [contrato('l9')] });
    expect(gaveta().textContent).toContain('Entrar na fila pede o mesmo que marcar, menos a vaga, e não conta nas aulas da semana.');
    expect(status()).toBe('Carla entra na fila em 1º lugar.');
    await clicar(botao('Pôr Carla na fila'));
    expect(grava.entrarNaFila).toHaveBeenCalledTimes(1);
    expect(grava.entrarNaFila.mock.calls[0][0].aluno).toEqual({ leadId: 'l9', nome: 'Carla Bento' });
  });

  it('o aluno no limite com crédito entra na fila como reposição', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA, credito('2026-12-01')];
    await escolher('07:00', 'Pôr na fila', 'Cauã Ferraz', { contratos: [contrato('l8', COM_REPO)] });
    expect(gaveta().textContent).toContain('Entra na fila como reposição. O crédito só é gasto se a vaga abrir.');
    await clicar(botao('Pôr Cauã na fila'));
    expect(grava.entrarNaFila).toHaveBeenCalledTimes(1);
  });

  it('o aluno no limite sem crédito não entra na fila, nem pelo gestor', async () => {
    fs.aulas = [...AULAS, ...LIMITE_CAUA];
    await escolher('07:00', 'Pôr na fila', 'Cauã Ferraz', { contratos: [contrato('l8')] });
    expect(gaveta().textContent).toContain('Já fez 3 de 3 nesta semana e não tem crédito de reposição.');
    expect(botao('Pôr Cauã na fila').getAttribute('aria-disabled')).toBe('true');
    expect(botao('Marcar com exceção')).toBeUndefined();
    await clicar(botao('Pôr Cauã na fila'));
    expect(grava.entrarNaFila).not.toHaveBeenCalled();
  });

  describe('o Cancelar com fila promove o primeiro que cabe', () => {
    const FILA = [
      { leadId: 'l2', nome: 'Bia Lima', entrouEm: '2026-12-08T12:14:00Z' },
      { leadId: 'l3', nome: 'Caio Melo', entrouEm: '2026-12-08T12:20:00Z' },
    ];
    // Bia tem 1 aula por semana e já fez a das 18:00; Caio tem 3 e fez 1.
    const BIA = contrato('l2', { m1: { aulasSemana: 1, reposicoes: { quantidade: 1, periodo: 'mes' } } });
    async function cancelarDuda(extraAulas = []) {
      fs.aulas = [AULAS[0], { ...AULAS[1], fila: FILA }, ...extraAulas];
      await montar({ contratos: [BIA, contrato('l3'), contrato('l4'), contrato('l5')] });
      await clicar(bloco('07:00'));
      expect(gaveta().querySelector('section[aria-label="Fila de espera"]').textContent).toContain('Na fila2');
      expect(gaveta().textContent).toContain('Se uma vaga abrir até as 06:30, o primeiro da fila que ainda couber entra sozinho.');
      expect(status()).toBe('Aula lotada. 2 na fila.');
      const linha = [...gaveta().querySelectorAll('section[aria-label="Marcados"] li')].find((li) => li.textContent.includes('Duda Reis'));
      await escolherNoMenu(linha.querySelector('[data-cancelar]'), 'Cancelar a aula');
      await clicar([...linha.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar a aula'));
      await esperar();
      return grava.cancelarReserva.mock.calls[0][0];
    }

    it('com a Bia no limite e com crédito, ela sobe como reposição', async () => {
      grava.cancelarReserva.mockResolvedValue({ subiu: { leadId: 'l2', nome: 'Bia Lima', origem: 'reposicao' } });
      const arg = await cancelarDuda([credito('2026-12-01', 'l2', 'Bia Lima')]);
      expect(arg.leadId).toBe('l4');
      expect(arg.promover).toEqual([
        { leadId: 'l2', contractId: 'c-l2', origem: 'reposicao', creditoUsado: 'aluno' },
        { leadId: 'l3', contractId: 'c-l3', origem: 'checkin', creditoUsado: null },
      ]);
      expect(status()).toBe('Aula de Duda cancelada. Bia saiu da fila e entrou na aula como reposição.');
    });

    it('com a leitura do saldo da Bia falhando, ninguém sobe e a tela avisa', async () => {
      grava.cancelarReserva.mockResolvedValue({ subiu: null });
      fs.falhaGetDocs = true;
      const arg = await cancelarDuda();
      expect(arg.promover).toEqual([]);
      expect(status()).toBe('Aula de Duda cancelada. Não deu para conferir a fila. A vaga ficou aberta.');
    });

    it('com a Bia sem crédito, o Caio sobe como aula comum', async () => {
      const arg = await cancelarDuda();
      expect(arg.promover).toEqual([{ leadId: 'l3', contractId: 'c-l3', origem: 'checkin', creditoUsado: null }]);
    });
  });

  it('o "Tirar da fila" grava sairDaFila', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], fila: [{ leadId: 'l9', nome: 'Carla Bento', entrouEm: '2026-12-08T12:14:00Z' }] }];
    await montar({ contratos: [contrato('l9')] });
    await clicar(bloco('07:00'));
    expect(gaveta().textContent).toContain('Entrou em 08/12 às 09:14. 0 de 3 nesta semana');
    await clicar(gaveta().querySelector('button[aria-label="Tirar Carla Bento da fila"]'));
    expect(grava.sairDaFila.mock.calls[0][0]).toMatchObject({ leadId: 'l9' });
  });

  it('o trancado vai para "Não ocupam vaga", e a ocupação do bloco conta sem ele', async () => {
    const trancado = contrato('l1', { m1: { aulasSemana: 2 } }, { status: 'trancado', pausedAt: new Date('2026-12-01T12:00:00Z') });
    await montar({ contratos: [trancado, contrato('l2'), contrato('l3'), contrato('l4'), contrato('l5')], contratosProntos: true });
    expect(bloco('18:00').getAttribute('aria-label')).toContain('2 de 4 vagas');
    await clicar(bloco('18:00'));
    const fora = gaveta().querySelector('section[aria-label="Não ocupam vaga"]');
    expect(fora.textContent).toContain('Ana Souza');
    expect(fora.textContent).toContain('Contrato trancado. O horário fica guardado e a vaga abriu para outro aluno.');
    expect(gaveta().querySelector('section[aria-label="Marcados"]').textContent).not.toContain('Ana Souza');
  });

  it('trancado e vencido avulsos em "Não ocupam vaga": selos e frase sem horário fixo', async () => {
    const trancado = contrato('l3', { m1: { aulasSemana: 3 } }, { status: 'trancado', pausedAt: new Date('2026-12-01T12:00:00Z') });
    const vencido = contrato('l2', { m1: { aulasSemana: 3 } }, { endsAt: new Date('2026-12-05T12:00:00Z') });
    await montar({ contratos: [contrato('l1'), vencido, trancado], contratosProntos: true });
    await clicar(bloco('18:00'));
    const linhas = [...gaveta().querySelectorAll('section[aria-label="Não ocupam vaga"] li')];
    const bia = linhas.find((li) => li.textContent.includes('Bia Lima')).textContent;
    const caio = linhas.find((li) => li.textContent.includes('Caio Melo'));
    expect(bia).toContain('Contrato vencido');
    expect(bia).toContain('Contrato venceu em 05/12. A vaga abriu para outro aluno.');
    expect(bia).not.toContain('Sem contrato valendo');
    expect(caio.textContent).toContain('Trancado');
    expect(caio.textContent).toContain('Contrato trancado. A vaga abriu para outro aluno.');
    expect(caio.textContent).not.toContain('horário');
    expect(caio.querySelector('svg.lucide-lock')).toBeTruthy();
  });

  it('o fixo trancado ganha o selo Trancado e a frase do horário guardado', async () => {
    const trancado = contrato('l1', { m1: { aulasSemana: 3 } }, { status: 'trancado', pausedAt: new Date('2026-12-01T12:00:00Z') });
    await montar({ contratos: [trancado, contrato('l2'), contrato('l3')], contratosProntos: true });
    await clicar(bloco('18:00'));
    const ana = gaveta().querySelector('section[aria-label="Não ocupam vaga"] li').textContent;
    expect(ana).toContain('Trancado');
    expect(ana).toContain('Contrato trancado. O horário fica guardado e a vaga abriu para outro aluno.');
  });

  it('na fila, quem vai ser pulado tem só o avatar apagado', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], fila: [{ leadId: 'l9', nome: 'Carla Bento', entrouEm: '2026-12-08T12:14:00Z' }] }];
    await montar({ contratos: [] });
    await clicar(bloco('07:00'));
    const li = gaveta().querySelector('section[aria-label="Fila de espera"] li');
    expect(li.className).not.toContain('opacity-60');
    expect(li.querySelector('.opacity-60')).toBeTruthy();
    expect(li.querySelector('button[aria-label="Tirar Carla Bento da fila"]').closest('.opacity-60')).toBeNull();
  });

  it('o Cancelar de cada marcado diz o nome no aria-label', async () => {
    await montar({ contratos: [contrato('l1'), contrato('l2'), contrato('l3')], contratosProntos: true });
    await clicar(bloco('18:00'));
    const cancelar = [...gaveta().querySelectorAll('section[aria-label="Marcados"] [data-cancelar]')];
    expect(cancelar.map((b) => b.getAttribute('aria-label'))).toEqual(['Opções de Ana Souza', 'Opções de Bia Lima', 'Opções de Caio Melo']);
  });

  it('"Cancelar esta aula" só com a permissão, com os números e o motivo', async () => {
    fs.aulas = [AULAS[0], { ...AULAS[1], fila: [{ leadId: 'l9', nome: 'Carla Bento', entrouEm: '2026-12-08T12:14:00Z' }] }];
    await montar();
    await clicar(bloco('07:00'));
    await clicar(botao('Cancelar esta aula'));
    expect(janela().textContent).toContain('Cancelar esta aula?Pilates, quinta, 10/12 às 07:00');
    expect(janela().textContent).toContain('Os 2 marcados ganham 1 crédito da academia, que não conta nas reposições do período. O 1 da fila sai dela.');
    const confirmar = [...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar a aula');
    await clicar(confirmar);
    expect(grava.cancelarAulasDaAcademia).not.toHaveBeenCalled();
    expect(janela().querySelector('[role="status"]').textContent).toBe('Escreva o motivo.');
    await digitar(janela().querySelector('input'), 'professora doente');
    await clicar(confirmar);
    const arg = grava.cancelarAulasDaAcademia.mock.calls[0][0];
    expect(arg.motivo).toBe('professora doente');
    expect(arg.aulas.map((a) => a.chave)).toEqual(['g1_2026-12-10_0700']);
  });

  it('sem agenda.cancelarAula não há "Cancelar esta aula"', async () => {
    await montar({ appUser: CONSULTOR(['tela.agenda', 'agenda.marcar']) });
    await clicar(bloco('18:00'));
    expect(botao('Cancelar esta aula')).toBeUndefined();
  });

  it('a aula cancelada mostra quem cancelou, o motivo e quem ganhou crédito, sem Marcar', async () => {
    const r = (leadId, nome, origem) => ({ ...reserva(leadId, nome, origem), status: 'cancelada', canceladaNoPrazo: null, canceladaComo: 'academia', creditoDaAcademia: true });
    fs.aulas = [{
      ...AULAS[0], status: 'cancelada', canceladaPor: { uid: 'u1', nome: 'Johnny' }, canceladaMotivo: 'feriado',
      atualizadoEm: { toDate: () => new Date('2026-12-02T19:40:00Z') },
      reservas: [r('l1', 'Ana Souza', 'fixo'), r('l2', 'Bia Lima'), r('l3', 'Caio Melo')],
    }, AULAS[1]];
    await montar();
    await clicar(bloco('18:00'));
    const texto = gaveta().textContent;
        expect(texto).toContain('Johnny cancelou em 02/12 às 16:40. Motivo: feriado.');
    expect(texto).not.toContain('Ganharam crédito da academia');
    const marcados = gaveta().querySelector('section[aria-label="Estavam marcados"]').textContent;
    expect(marcados).toContain('Estavam marcados');
    expect(marcados).toContain('Cada um ganha 1 crédito da academia, que só fica se as outras aulas da semana não completarem as aulas do contrato.');
    expect(texto).toContain('Bia Lima');
    expect(status()).toBe('Esta aula não aceita marcação.');
    expect(gaveta().querySelector('#agenda-busca-aluno')).toBeNull();
    expect(botao('Cancelar esta aula')).toBeUndefined();
  });
});

describe('A agenda do professor e o Reagendar', () => {
  const linhaDe = (nome) => [...gaveta().querySelectorAll('section[aria-label="Marcados"] li')].find((li) => li.textContent.includes(nome));
  const janela = () => document.querySelector('[data-slot="dialog-content"]');
  const naJanela = (texto) => [...janela().querySelectorAll('button')].find((b) => b.textContent.includes(texto));
  const recusa = (message, motivo) => Object.assign(new Error(message), { code: 'SERVIDOR', motivo });
  const status = () => gaveta().querySelector('[role="status"]').textContent;
  const destino = (dia, inicio, mais = {}) => ({ chave: `g1_${dia}_${inicio.replace(':', '')}`, dia, inicio, professor: 'Rafael', ocupadas: 1, vagas: 4, pode: true, origem: 'avulso', texto: '', ...mais });
  const comDestinos = (mais = {}) => equipe.lerDestinos.mockImplementation(async ({ segunda }) => ({
    ok: true, segunda, noPrazo: true, aviso: '', ...mais,
    aulas: segunda === '2026-12-07'
      ? [destino('2026-12-10', '07:00', { ocupadas: 2, vagas: 2, pode: false, texto: 'Aula lotada.' }), destino('2026-12-11', '19:00')]
      : [destino('2026-12-15', '18:00', { origem: 'reposicao' })],
  }));

  it('abre só nas turmas dele, e "Todas" mostra as dos outros', async () => {
    await montar({ appUser: professor('p2') });
    expect(bloco('18:00')).toBeFalsy();
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Todas'));
    expect(new URLSearchParams(rota.search).get('turmas')).toBe('todas');
    expect(bloco('18:00')).toBeTruthy();
  });

  it('cancelar na turma dele vai pelo servidor, sem gravar pelo navegador', async () => {
    equipe.pedirCancelar.mockResolvedValue({ ok: true, noPrazo: true, subiu: null, filaFalhou: false });
    await montar({ appUser: professor('p1') });
    await clicar(bloco('18:00'));
    await escolherNoMenu(linhaDe('Bia Lima').querySelector('[data-cancelar]'), 'Cancelar a aula');
    await clicar([...linhaDe('Bia Lima').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancelar a aula'));
    expect(equipe.pedirCancelar.mock.calls[0][0]).toMatchObject({ chave: 'g1_2026-12-08_1800', leadId: 'l2' });
    expect(grava.cancelarReserva).not.toHaveBeenCalled();
    expect(status()).toBe('Aula de Bia cancelada.');
  });

  it('reagendar mostra esta semana e a outra, e troca as duas aulas num pedido só', async () => {
    comDestinos();
    equipe.pedirReagendar.mockResolvedValue({ ok: true, noPrazo: true, subiu: null, filaFalhou: false });
    await montar({ appUser: professor('p1') });
    await clicar(bloco('18:00'));
    await escolherNoMenu(linhaDe('Bia Lima').querySelector('[data-cancelar]'), 'Reagendar');
    expect(janela().textContent).toContain('Sai de Pilates, terça, 08/12 às 18:00');
    expect(equipe.lerDestinos.mock.calls.map(([d]) => d.segunda)).toEqual(['2026-12-07', '2026-12-14']);
    expect(naJanela('Quinta, 10/12').textContent).toContain('Aula lotada.');
    expect(naJanela('Quinta, 10/12').getAttribute('aria-disabled') === 'true' || naJanela('Quinta, 10/12').disabled).toBe(true);
    expect(naJanela('Terça, 15/12').textContent).toContain('usa a reposição');
    // Sem escolher, o botão não manda nada.
    await clicar([...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Reagendar'));
    expect(equipe.pedirReagendar).not.toHaveBeenCalled();
    await clicar(naJanela('Sexta, 11/12'));
    await clicar([...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Reagendar'));
    expect(equipe.pedirReagendar.mock.calls[0][0]).toEqual({ chave: 'g1_2026-12-08_1800', para: 'g1_2026-12-11_1900', leadId: 'l2', foraDoPrazo: false });
    expect(janela()).toBeNull();
    expect(status()).toBe('Bia foi para sexta, 11/12 às 19:00.');
  });

  it('fora do prazo avisa antes, e a recusa deixa a janela aberta com a lista relida', async () => {
    comDestinos({ noPrazo: false, aviso: 'Fora do prazo de cancelamento. A aula de hoje conta como feita.' });
    equipe.pedirReagendar.mockRejectedValue(recusa('Essa aula lotou agora.', 'lotada'));
    await montar({ appUser: professor('p1') });
    await clicar(bloco('18:00'));
    await escolherNoMenu(linhaDe('Bia Lima').querySelector('[data-cancelar]'), 'Reagendar');
    expect(janela().textContent).toContain('A aula de hoje conta como feita.');
    await clicar(naJanela('Sexta, 11/12'));
    await clicar([...janela().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Reagendar'));
    expect(equipe.pedirReagendar.mock.calls[0][0].foraDoPrazo).toBe(true);
    expect(janela().querySelector('[role="alert"]').textContent).toContain('Essa aula lotou agora.');
    expect(equipe.lerDestinos).toHaveBeenCalledTimes(4);
  });

  it('se as aulas não puderem ser lidas, diz isso e oferece tentar de novo', async () => {
    equipe.lerDestinos.mockRejectedValue(recusa('Sem conexão agora. Tente de novo.'));
    await montar({ appUser: professor('p1') });
    await clicar(bloco('18:00'));
    await escolherNoMenu(linhaDe('Bia Lima').querySelector('[data-cancelar]'), 'Reagendar');
    expect(janela().textContent).toContain('Sem conexão agora.');
    comDestinos();
    await clicar(naJanela('Tentar de novo'));
    expect(naJanela('Sexta, 11/12')).toBeTruthy();
  });
});
