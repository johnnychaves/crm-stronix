// @vitest-environment jsdom
// src/lib/__tests__/agendaExperimentaisGestao.behavior.test.js
// A vista "Experimentais e visitas" da Agenda diária na STRONIX Gestão, montada
// de verdade (jsdom): o Agendar em passos por cima da gaveta, o cancelar e o
// mudar o horário pelo menu da pessoa e o encaixe que vem da ficha. As regras são
// as mesmas do Stronilead (agendaEncaixe e agendaMover cobrem caso a caso).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const fs = vi.hoisted(() => ({ registros: [], leads: [], tipos: [] }));
vi.mock('../agendaTutorial.js', async (original) => ({ ...(await original()), agendaTutorialVisto: () => true }));
vi.mock('../agenda/agendaWrites.js', () => ({}));
const grava = vi.hoisted(() => ({ tirar: vi.fn(), mover: vi.fn(), agendar: vi.fn() }));
vi.mock('../agenda/tirarDoHorarioWrites.js', () => ({ REGISTRO_MUDOU: 'REGISTRO_MUDOU', tirarDoHorario: (...a) => grava.tirar(...a) }));
vi.mock('../agenda/moverHorarioWrites.js', async (original) => ({ ...(await original()), moverNoHorario: (...a) => grava.mover(...a) }));
vi.mock('../agendamentoWrites.js', async (original) => ({ ...(await original()), gravarAgendamento: (...a) => grava.agendar(...a) }));
const recados = vi.hoisted(() => ({ mandarRecado: vi.fn() }));
vi.mock('../agenda/aulaDaEquipeApi.js', () => recados);
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
  doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/'), id: p[p.length - 1] }),
  query: (col) => col,
  where: () => null,
  getDocs: async () => ({ docs: fs.leads.map((d) => ({ id: d.id, data: () => ({ ...d }) })) }),
  onSnapshot: (ref, ok) => {
    if (ref.tipo === 'doc') {
      const d = fs.leads.find((x) => x.id === ref.id);
      ok({ id: ref.id, exists: () => Boolean(d), data: () => ({ ...d }) });
    } else ok({ docs: (ref.caminho.endsWith('stronix_aulas') ? fs.registros : []).map((d) => ({ id: d.id, data: () => ({ ...d }) })) });
    return () => {};
  },
}));

const { AgendaGestao } = await import('../../views/agenda/gestao/AgendaGestao.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MODS = [{ id: 'm1', name: 'Pilates' }];
const UNIDADES = [{ id: 'u1', name: 'Sede' }];
// Quinta, 10/12/2026: 15:00 com uma vaga (já tomada) e 16:00 livre.
const HORARIOS = ['15:00', '16:00'].map((inicio, i) => ({ id: `he_${i}`, diaSemana: 4, inicio, duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] }));
const CURTO = { id: 'he_curto', diaSemana: 4, inicio: '18:00', duracaoMin: 30, vagas: 1, modalidadeIds: ['m1'] };
const VISITAS = [{ id: 'hv_0', diaSemana: 4, inicio: '17:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' }];
const PROFS = [{ id: 'p1', nome: 'Carla Dias', modalidadeIds: ['m1'] }, { id: 'p2', nome: 'Bruno Lima', modalidadeIds: ['m1'] }];
const LUCAS = { id: 'l9', name: 'Lucas Martins', nameLower: 'lucas martins', status: 'Novo', lifecycleBucket: 'ativo' };
const PEDIDO = { leadId: 'l9', nome: 'Lucas Martins', tipo: 'aula', modalidade: 'Pilates', unidade: '', ignorarIds: [] };
const quinta = (hh, mm) => new Date(2026, 11, 10, hh, mm);
const GESTOR = { id: 'u-gestor', authUid: 'uid-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };

let root = null;
let rota = null;
function Espiao() {
  const loc = useLocation();
  rota = { pathname: loc.pathname, search: loc.search, state: loc.state, tipo: useNavigationType() };
  return null;
}
async function montar({ state = null, appUser = GESTOR } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/agenda', search: '?vista=exp', state }] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { horariosExperimental: [...HORARIOS, CURTO], horariosVisita: VISITAS, modalities: MODS, units: UNIDADES, professores: PROFS, freepassTypes: fs.tipos } },
          h(Espiao),
          h(AgendaGestao, { db: {}, appUser, modalities: MODS, units: UNIDADES, professores: PROFS, contratos: [], planos: [], contratosProntos: true, listenersActive: true })))));
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 8, 10, 0) });
  fs.leads = [LUCAS];
  fs.tipos = [];
  fs.registros = [{ id: 'r1', leadId: 'l1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: quinta(15, 0) }];
  grava.agendar = vi.fn(async () => ({ ok: true, mensagem: 'ok' }));
  grava.tirar = vi.fn(async () => ({ slot: null }));
  grava.mover = vi.fn(async () => ({ slot: null }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const esperar = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms); }); });
const clicar = async (el) => { await act(async () => { el.click(); }); };
const preencher = async (el, valor) => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
};
const blocoDas = (hora) => document.querySelector(`button[aria-label*="${hora}"]`);
const gaveta = () => document.querySelector('[data-slot="sheet-content"]');
const janela = () => document.querySelector('[data-slot="dialog-content"]');
const botao = (texto, raiz = document) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const comTexto = (texto, raiz) => [...raiz.querySelectorAll('button')].find((b) => b.textContent.includes(texto));
const professor = (nome) => clicar([...janela().querySelectorAll('label')].find((l) => l.textContent.includes(nome)));
const escolher = async (nome, hora) => {
  await montar();
  await clicar(blocoDas(hora));
  await preencher(gaveta().querySelector('input[type="search"]'), nome);
  await esperar(400);
  await clicar(comTexto(nome, gaveta().querySelector('[aria-label="Resultados"]')));
};
const noMenuDe = async (nome, item) => {
  await clicar(blocoDas('15:00'));
  const gatilho = gaveta().querySelector(`button[aria-label="Opções de ${nome}"]`);
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await clicar([...document.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(item)));
  await esperar(20);
};

describe('Agendar no horário', () => {
  it('escolhe os professores, confere e agenda sem sair da Agenda', async () => {
    await escolher('Lucas', '16:00');
    expect(janela().textContent).toContain('Agendar aula experimental');
    expect(botao('Continuar', janela()).getAttribute('aria-disabled')).toBe('true');
    await professor('Carla Dias');
    await professor('Bruno Lima');
    await clicar(botao('Continuar', janela()));
    expect(janela().textContent).toContain('Está tudo certo?');
    expect(janela().textContent).toContain('Carla Dias e Bruno Lima');
    await clicar(botao('Agendar', janela()));
    expect(grava.agendar).toHaveBeenCalledTimes(1);
    expect(grava.agendar.mock.calls[0][1]).toMatchObject({
      typeLabel: 'Aula Experimental', date: quinta(16, 0), modalidade: 'Pilates', professorId: 'p1', professorIds: ['p1', 'p2'], soloTraining: false,
      horario: { id: 'he_1', tipo: 'aula' }, freepass: { kind: 'avulsa' },
    });
    expect(janela()).toBeNull();
    expect(rota.pathname).toBe('/acad/agenda');
    expect(gaveta().textContent).toContain('Aula de Lucas marcada.');
  });

  it('com o freepass padrão, o passo do freepass vem primeiro e já marcado', async () => {
    fs.tipos = [{ id: 't1', name: '7 dias', kind: 'dias', quantity: 7, modalidadeId: 'm1', padrao: true }];
    await escolher('Lucas', '16:00');
    expect(janela().textContent).toContain('Vai com freepass?');
    expect(comTexto('7 dias', janela().querySelector('section')).getAttribute('aria-pressed')).toBe('true');
    await clicar(botao('Continuar', janela()));
    await professor('Treina sozinho');
    await clicar(botao('Continuar', janela()));
    await clicar(botao('Agendar', janela()));
    expect(grava.agendar.mock.calls[0][1]).toMatchObject({ freepass: { kind: 'launch', typeId: 't1' }, soloTraining: true, professorIds: [] });
  });

  it('o freepass de várias aulas continua pela ficha, já no horário', async () => {
    fs.tipos = [{ id: 't2', name: '3 aulas', kind: 'aulas', quantity: 3, modalidadeId: 'm1', padrao: true }];
    await escolher('Lucas', '16:00');
    await clicar(botao('Continuar na ficha', janela()));
    expect(grava.agendar).not.toHaveBeenCalled();
    expect(rota.pathname).toBe('/acad/ficha/l9');
    expect(rota.state.encaixe).toMatchObject({ tipo: 'aula', modalidade: 'Pilates', at: quinta(16, 0).toISOString(), horarioId: 'he_1' });
  });

  it('a visita só pede a confirmação, e a recusa fica na janela', async () => {
    grava.agendar = vi.fn(async () => ({ ok: false, aviso: 'Esse horário acabou de ser ocupado. Escolha outro.' }));
    await escolher('Lucas', '17:00');
    await clicar(botao('Agendar', janela()));
    expect(grava.agendar.mock.calls[0][1]).toMatchObject({ typeLabel: 'Visita', unidade: 'Sede', horario: { id: 'hv_0', tipo: 'visita' }, freepass: null });
    expect(janela().querySelector('[role="alert"]').textContent).toBe('Esse horário acabou de ser ocupado. Escolha outro.');
  });

  it('o horário cheio não oferece a busca', async () => {
    await montar();
    await clicar(blocoDas('15:00'));
    expect(gaveta().querySelector('input[type="search"]')).toBeNull();
  });
});

// Bug de 28/12/2026: "Livre" e a modalidade saíam cortados embaixo nos blocos da semana.
it('o horário livre cabe em duas linhas, e o de meia hora em uma', async () => {
  await montar();
  const linhas = (hora) => [...blocoDas(hora).children].filter((l) => !l.className.includes('hidden')).length;
  expect([linhas('16:00'), linhas('18:00')]).toEqual([2, 1]);
});

describe('quem já está marcado', () => {
  it('o cancelar do menu pergunta antes e grava', async () => {
    await montar();
    await noMenuDe('Ana Souza', 'Cancelar a aula');
    expect(gaveta().textContent).toContain('Cancelar a aula experimental de Ana?');
    expect(grava.tirar).not.toHaveBeenCalled();
    await clicar(botao('Cancelar a aula', gaveta()));
    expect(grava.tirar.mock.calls[0][0]).toMatchObject({ registro: { id: 'r1', leadId: 'l1' }, freepassOn: true });
    expect(gaveta().textContent).toContain('Aula de Ana cancelada. A vaga ficou livre.');
  });

  it('o mudar horário abre a faixa, mostra o antes e o depois e grava', async () => {
    await montar();
    await noMenuDe('Ana Souza', 'Mudar horário');
    const faixa = document.querySelector('section[aria-label="Mudar o horário"]');
    expect(gaveta()).toBeNull();
    await preencher(faixa.querySelector('select'), '2026-12-10');
    // 16:07 cai em 16:00 (de 15 em 15 minutos).
    await preencher(faixa.querySelector('input[type="time"]'), '16:07');
    await act(async () => { faixa.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(janela().textContent).toMatch(/Era.*15:00.*Fica.*16:00/);
    await clicar(botao('Mudar o horário', janela()));
    expect(grava.mover.mock.calls[0][0]).toMatchObject({ registro: { id: 'r1' }, at: quinta(16, 0), aceitos: [], freepassOn: true });
    expect(toast.success).toHaveBeenCalledWith('Horário de Ana mudado para quinta 10/12, 16:00.');
    expect(document.querySelector('section[aria-label="Mudar o horário"]')).toBeNull();
  });

  it('o professor vê quem está marcado sem o menu, e marca pela busca como na ficha', async () => {
    await montar({ appUser: { id: 'u-prof', authUid: 'uid-prof', tenantId: 'acad', role: 'professor', professorId: 'p1', tenantModules: ['faltosos'] } });
    await clicar(blocoDas('15:00'));
    expect(gaveta().textContent).toContain('Ana Souza');
    expect(gaveta().querySelector('button[aria-label="Opções de Ana Souza"]')).toBeNull();
    await clicar(blocoDas('16:00'));
    expect(gaveta().querySelector('input[type="search"]')).not.toBeNull();
  });
});

describe('o recado da aula experimental', () => {
  const professor = (professorId) => ({ id: 'u-prof', authUid: 'uid-prof', tenantId: 'acad', role: 'professor', professorId, tenantModules: ['faltosos'] });
  const depoisDaAula = (mais = {}) => {
    vi.setSystemTime(new Date(2026, 11, 10, 16, 30));
    fs.registros = [{ ...fs.registros[0], professorId: 'p1', professorIds: ['p1'], ...mais }];
    recados.mandarRecado = vi.fn(async () => ({ ok: true }));
  };
  const contar = () => gaveta().querySelector('button[aria-label^="Contar como foi"]');

  it('quem deu a aula conta se a pessoa veio e como foi', async () => {
    depoisDaAula();
    await montar({ appUser: professor('p1') });
    await clicar(blocoDas('15:00'));
    await clicar(contar());
    await clicar(botao('Enviar recado', janela()));
    expect(recados.mandarRecado).not.toHaveBeenCalled();
    await clicar(botao('Veio', janela()));
    const campo = janela().querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(campo, ' Gostou e quer voltar. ');
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clicar(botao('Enviar recado', janela()));
    expect(recados.mandarRecado).toHaveBeenCalledWith({ id: 'r1', veio: true, como: 'Gostou e quer voltar.' });
    expect(janela()).toBeNull();
    expect(gaveta().querySelector('[role="status"]').textContent).toBe('Recado enviado.');
  });

  it('o recado já dado aparece na linha e pode mudar', async () => {
    depoisDaAula({ professorDiz: { veio: true, como: 'Dor no joelho.', porNome: 'Carla Dias' } });
    await montar({ appUser: professor('p1') });
    await clicar(blocoDas('15:00'));
    expect(gaveta().textContent).toContain('Carla contou: veio. Dor no joelho.');
    expect(gaveta().querySelector('button[aria-label="Mudar o recado, Ana Souza"]')).not.toBeNull();
  });

  it('outro professor não conta, nem antes de a aula começar', async () => {
    depoisDaAula();
    await montar({ appUser: professor('p2') });
    await clicar(blocoDas('15:00'));
    expect(contar()).toBeNull();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    vi.setSystemTime(new Date(2026, 11, 10, 14, 0));
    await montar({ appUser: professor('p1') });
    await clicar(blocoDas('15:00'));
    expect(contar()).toBeNull();
  });
});

describe('encaixe que vem da ficha', () => {
  it('no horário cheio avisa, pede "assim mesmo" e volta à ficha com o horário aceito', async () => {
    await montar({ state: { encaixe: PEDIDO } });
    const faixa = document.querySelector('section[aria-label="Para encaixar"]');
    await preencher(faixa.querySelector('select'), '2026-12-10');
    await preencher(faixa.querySelector('input[type="time"]'), '15:30');
    await clicar(botao('Ver o encaixe'));
    expect(janela().querySelector('[role="alert"]').textContent).toContain('O horário das 15:00 já está com Ana S. O encaixe passa da vaga.');
    await clicar(botao('Encaixar assim mesmo', janela()));
    expect(rota.pathname).toBe('/acad/ficha/l9');
    expect(rota.state.encaixe).toEqual({ tipo: 'aula', modalidade: 'Pilates', unidade: null, at: quinta(15, 30).toISOString(), aceitos: ['he_0'] });
  });

  it('Desistir tira o pedido do histórico com replace', async () => {
    await montar({ state: { encaixe: PEDIDO, from: 'pipeline' } });
    await clicar(document.querySelector('button[aria-label="Desistir do encaixe"]'));
    expect(rota).toMatchObject({ tipo: 'REPLACE', search: '?vista=exp', state: { from: 'pipeline' } });
    expect(document.querySelector('section[aria-label="Para encaixar"]')).toBeNull();
  });
});
