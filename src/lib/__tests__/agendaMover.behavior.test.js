// @vitest-environment jsdom
// src/lib/__tests__/agendaMover.behavior.test.js
// Mudar o horário na Agenda diária (Johnny, 18/12/2026: "pegar um horário
// criado e arrastar para mudar o horário mudando de 15 em 15min"), montada de
// verdade (jsdom): o bloco de uma pessoa se arrasta, o "Mudar horário" da
// gaveta abre a faixa com o formulário, a confirmação mostra o antes e o
// depois com o aviso do horário cheio e do professor ocupado, e o Confirmar
// grava pelo moverNoHorario. Quem não marca na agenda não vê nada disso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const fs = vi.hoisted(() => ({ registros: [], leads: [], freepasses: [], lidas: [] }));
// O passeio da Agenda (agendaTutorial.behavior.test.js) abriria sozinho 600 ms
// depois de o quadro carregar, por cima do que estes testes clicam.
vi.mock('../agendaTutorial.js', async (original) => ({ ...(await original()), agendaTutorialVisto: () => true }));
vi.mock('../agenda/agendaWrites.js', () => ({}));
const tira = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../agenda/tirarDoHorarioWrites.js', () => ({ REGISTRO_MUDOU: 'REGISTRO_MUDOU', tirarDoHorario: (...a) => tira.fn(...a) }));
const agenda = vi.hoisted(() => ({ fn: vi.fn() }));
const mover = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../agenda/moverHorarioWrites.js', async (original) => ({ ...(await original()), moverNoHorario: (...a) => mover.fn(...a) }));
vi.mock('../agendamentoWrites.js', async (original) => ({ ...(await original()), gravarAgendamento: (...a) => agenda.fn(...a) }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/'), id: p[p.length - 1] }),
    query: (col) => col,
    where: () => null,
    getDocs: async () => ({ docs: fs.leads.map((d) => ({ id: d.id, data: () => ({ ...d }) })) }),
    onSnapshot: (ref, ok) => {
      // O lead escolhido na gaveta, ao vivo (useLeadAoVivo).
      if (ref.tipo === 'doc') {
        const d = fs.leads.find((x) => x.id === ref.id);
        ok({ id: ref.id, exists: () => Boolean(d), data: () => ({ ...d }) });
        return () => {};
      }
      fs.lidas.push(ref.caminho.split('/').pop());
      const lista = ref.caminho.endsWith('stronix_aulas') ? fs.registros
        : ref.caminho.endsWith('stronix_freepass') ? fs.freepasses : [];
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
// Quinta, 10/12/2026: 15:00 com uma vaga (já tomada) e 16:00 livre.
const HORARIOS = [
  { id: 'he_aaaaaaaa', diaSemana: 4, inicio: '15:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
  { id: 'he_bbbbbbbb', diaSemana: 4, inicio: '16:00', duracaoMin: 60, vagas: 1, modalidadeIds: ['m1'] },
];
const quinta = (hh, mm) => new Date(2026, 11, 10, hh, mm);
const UNIDADES = [{ id: 'u1', name: 'Sede' }];
const VISITAS = [{ id: 'hv_cccccccc', diaSemana: 4, inicio: '17:00', duracaoMin: 60, vagas: 1, unidadeId: 'u1' }];
const PROFS = [
  { id: 'p1', nome: 'Carla Dias', modalidadeIds: ['m1'] },
  { id: 'p2', nome: 'Bruno Lima', modalidadeIds: ['m1'] },
];
const PEDIDO = { leadId: 'l9', nome: 'Lucas Martins', tipo: 'aula', modalidade: 'Pilates', unidade: '', ignorarIds: [] };

let root = null;
const GESTOR = { id: 'u-gestor', authUid: 'uid-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ state = { encaixe: PEDIDO }, appUser = GESTOR, search = '?vista=exp' } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/agenda', search, state }] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { horariosExperimental: HORARIOS, horariosVisita: VISITAS, modalities: MODS, units: UNIDADES, professores: PROFS, freepassTypes: fs.tipos } },
          h(AgendaView, {
            db: {}, appUser, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: [],
            contratos: [], planos: [], contratosProntos: true, listenersActive: true,
          })))));
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 8, 10, 0) });
  fs.leads = [];
  fs.freepasses = [];
  fs.lidas = [];
  fs.tipos = [];
  agenda.fn = vi.fn(async () => ({ ok: true, mensagem: 'ok' }));
  mover.fn = vi.fn(async () => ({ slot: null }));
  fs.registros = [{ id: 'r1', leadId: 'l1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: quinta(15, 0) }];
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
const preencher = async (el, valor) => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, valor);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
};


const blocoDas = (hora) => document.querySelector(`button[aria-label*="${hora}"]`);
async function abrirFaixa() {
  await clicar(blocoDas('15:00'));
  const gaveta = document.querySelector('[role="dialog"]');
  await clicar(gaveta.querySelector('button[aria-label="Mudar o horário de Ana Souza"]'));
  return document.querySelector('section[aria-label="Mudar o horário"]');
}
async function verMudanca(faixa, dia, hora) {
  await preencher(faixa.querySelector('select'), dia);
  await preencher(faixa.querySelector('input[type="time"]'), hora);
  await act(async () => { faixa.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  return document.querySelector('[role="dialog"]');
}

describe('Mudar o horário na Agenda diária', () => {
  it('o bloco de uma pessoa que ainda não começou se arrasta', async () => {
    await montar({ state: null });
    expect(blocoDas('15:00').getAttribute('draggable')).toBe('true');
    expect(blocoDas('15:00').title).toBe('Arraste para mudar o horário');
    // O horário livre não tem quem mudar.
    expect(blocoDas('16:00').getAttribute('draggable')).toBeNull();
  });

  it('pela gaveta e pelo formulário: confirma com o antes e o depois e grava', async () => {
    await montar({ state: null });
    const faixa = await abrirFaixa();
    expect(faixa).not.toBeNull();
    expect(faixa.textContent).toContain('Ana Souza');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    // 16:07 cai em 16:00 (de 15 em 15 minutos).
    const janela = await verMudanca(faixa, '2026-12-10', '16:07');
    expect(janela.textContent).toContain('Mudar o horário de Ana Souza');
    expect(janela.textContent).toContain('Era');
    expect(janela.textContent).toContain('15:00');
    expect(janela.textContent).toContain('16:00');
    const confirmar = [...janela.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Mudar o horário');
    await clicar(confirmar);
    expect(mover.fn).toHaveBeenCalledTimes(1);
    const arg = mover.fn.mock.calls[0][0];
    expect(arg.registro.id).toBe('r1');
    expect(arg.at).toEqual(quinta(16, 0));
    expect(arg.aceitos).toEqual([]);
    expect(arg.freepassOn).toBe(true);
    expect(arg.config.horariosExperimental).toBe(HORARIOS);
    expect(toast.success).toHaveBeenCalledWith('Horário de Ana mudado para quinta 10/12, 16:00.');
    expect(document.querySelector('section[aria-label="Mudar o horário"]')).toBeNull();
  });

  it('no horário cheio e com o professor ocupado, avisa e grava com "Mudar assim mesmo"', async () => {
    fs.registros = [
      { id: 'r1', leadId: 'l1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: quinta(15, 0), professorId: 'p1', professorName: 'Carla Dias' },
      { id: 'r2', leadId: 'l2', leadName: 'Diego Prado', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: quinta(16, 0), professorId: 'p1', professorName: 'Carla Dias' },
    ];
    await montar({ state: null });
    const faixa = await abrirFaixa();
    const janela = await verMudanca(faixa, '2026-12-10', '16:00');
    expect(janela.textContent).toContain('Diego P.');
    expect(janela.textContent).toContain('Carla Dias já tem a aula experimental de Diego P. às 16:00. Dá para mudar assim mesmo.');
    const confirmar = [...janela.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Mudar assim mesmo');
    await clicar(confirmar);
    expect(mover.fn.mock.calls[0][0].aceitos).toEqual(['he_bbbbbbbb']);
  });

  it('a recusa da gravação vira aviso e a janela fica', async () => {
    mover.fn = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'REGISTRO_MUDOU' }); });
    await montar({ state: null });
    const faixa = await abrirFaixa();
    const janela = await verMudanca(faixa, '2026-12-10', '16:00');
    await clicar([...janela.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Mudar o horário'));
    expect(toast.error).toHaveBeenCalledWith('Esse agendamento mudou enquanto você arrastava. Confira a Agenda.');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('o "Desistir" tira a faixa sem gravar', async () => {
    await montar({ state: null });
    const faixa = await abrirFaixa();
    await clicar(faixa.querySelector('button[aria-label="Desistir de mudar o horário"]'));
    expect(document.querySelector('section[aria-label="Mudar o horário"]')).toBeNull();
    expect(mover.fn).not.toHaveBeenCalled();
  });

  it('quem não marca na agenda não arrasta nem vê o "Mudar horário"', async () => {
    await montar({ state: null, appUser: { id: 'u-prof', authUid: 'uid-prof', tenantId: 'acad', role: 'professor', professorId: 'p1', tenantModules: ['faltosos'] } });
    expect(blocoDas('15:00').getAttribute('draggable')).toBeNull();
    await clicar(blocoDas('15:00'));
    expect(document.querySelector('button[aria-label="Mudar o horário de Ana Souza"]')).toBeNull();
  });

  it('o agendamento que já passou não se muda', async () => {
    vi.setSystemTime(new Date(2026, 11, 10, 15, 30));
    await montar({ state: null });
    expect(blocoDas('15:00').getAttribute('draggable')).toBeNull();
  });
});
