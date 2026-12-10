// @vitest-environment jsdom
// src/lib/__tests__/agendaEncaixe.behavior.test.js
// A Agenda diária na vista "Experimentais e visitas", montada de verdade
// (jsdom): o quadro dos horários com a ocupação, a bandeja "Para encaixar"
// que chega da ficha, o encaixe fora da lista que cruza um horário cheio (aviso
// e "Encaixar assim mesmo") e a volta para a ficha com o pedido pronto, e o
// "Desistir" que tira o pedido do histórico sem empilhar entrada.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const fs = vi.hoisted(() => ({ registros: [] }));
vi.mock('../agenda/agendaWrites.js', () => ({}));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    query: (col) => col,
    where: () => null,
    getDocs: async () => ({ docs: [] }),
    onSnapshot: (ref, ok) => {
      const lista = ref.caminho.endsWith('stronix_aulas') ? fs.registros : [];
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
const PEDIDO = { leadId: 'l9', nome: 'Lucas Martins', tipo: 'aula', modalidade: 'Pilates', unidade: '', ignorarIds: [] };

let root = null;
let rota = null;
function Espiao() {
  const loc = useLocation();
  rota = { pathname: loc.pathname, search: loc.search, state: loc.state, tipo: useNavigationType() };
  return null;
}
const GESTOR = { id: 'u-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ state = { encaixe: PEDIDO } } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/agenda', search: '?vista=exp', state }] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { horariosExperimental: HORARIOS, horariosVisita: [] } },
          h(Espiao),
          h(AgendaView, {
            db: {}, appUser: GESTOR, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: [],
            contratos: [], planos: [], contratosProntos: true, listenersActive: true,
          })))));
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 8, 10, 0) });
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
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);

describe('Agenda diária, Experimentais e visitas', () => {
  it('o clique no horário abre a gaveta ao lado, como a das aulas, e o Fechar devolve o foco ao bloco', async () => {
    // Johnny (10/12/2026): a lista nascia embaixo do quadro, fora da tela, e o
    // clique parecia não abrir nada. "Abre ao lado, como é os outros."
    await montar({ state: null });
    const bloco = document.querySelector('button[aria-label*="15:00"]');
    bloco.focus();
    await clicar(bloco);
    const gaveta = document.querySelector('[role="dialog"]');
    expect(gaveta).not.toBeNull();
    expect(gaveta.textContent).toContain('Experimental de Pilates');
    expect(gaveta.textContent).toContain('Ana Souza');
    expect(document.activeElement.textContent).toBe('Experimental de Pilates');
    vi.useRealTimers();
    await clicar(gaveta.querySelector('button[aria-label="Fechar"]'));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('button[aria-label*="15:00"]'));
  });

  it('mostra os horários da semana e a bandeja do lead que veio da ficha', async () => {
    await montar();
    expect(document.querySelector('button[aria-label*="15:00"]')).not.toBeNull();
    expect(document.querySelector('button[aria-label*="16:00"]')).not.toBeNull();
    const bandeja = document.querySelector('section[aria-label="Para encaixar"]');
    expect(bandeja.textContent).toContain('Lucas Martins');
    expect(bandeja.textContent).toContain('Aula experimental · Pilates');
  });

  it('sem o pedido da ficha não há bandeja', async () => {
    await montar({ state: null });
    expect(document.querySelector('section[aria-label="Para encaixar"]')).toBeNull();
  });

  it('o encaixe das 15:30 avisa do horário cheio e volta para a ficha com o horário aceito', async () => {
    await montar();
    const [dia] = document.querySelectorAll('section[aria-label="Para encaixar"] select');
    const hora = document.querySelector('section[aria-label="Para encaixar"] input[type="time"]');
    await preencher(dia, '2026-12-10');
    await preencher(hora, '15:30');
    await clicar(botao('Ver o encaixe'));
    const alerta = document.querySelector('[role="dialog"] [role="alert"]');
    expect(alerta).not.toBeNull();
    expect(alerta.textContent).toContain('O horário das 15:00 já está com Ana S. O encaixe passa da vaga.');
    expect(botao('Encaixar')).toBeUndefined();
    await clicar(botao('Encaixar assim mesmo'));
    expect(rota.pathname).toBe('/acad/ficha/l9');
    expect(rota.tipo).toBe('PUSH');
    expect(rota.state.encaixe).toEqual({
      tipo: 'aula', modalidade: 'Pilates', unidade: null,
      at: quinta(15, 30).toISOString(), aceitos: ['he_aaaaaaaa'],
    });
  });

  it('o encaixe que só cruza horário livre confirma sem aviso', async () => {
    await montar();
    const [dia] = document.querySelectorAll('section[aria-label="Para encaixar"] select');
    const hora = document.querySelector('section[aria-label="Para encaixar"] input[type="time"]');
    await preencher(dia, '2026-12-10');
    await preencher(hora, '16:30');
    await clicar(botao('Ver o encaixe'));
    expect(document.querySelector('[role="dialog"] [role="alert"]')).toBeNull();
    await clicar(botao('Encaixar'));
    expect(rota.state.encaixe.aceitos).toEqual([]);
    expect(rota.state.encaixe.at).toBe(quinta(16, 30).toISOString());
  });

  it('Desistir tira o pedido do histórico com replace e mantém a vista', async () => {
    await montar({ state: { encaixe: PEDIDO, from: 'pipeline' } });
    await clicar(document.querySelector('button[aria-label="Desistir do encaixe"]'));
    expect(rota.tipo).toBe('REPLACE');
    expect(rota.search).toBe('?vista=exp');
    expect(rota.state).toEqual({ from: 'pipeline' });
    expect(document.querySelector('section[aria-label="Para encaixar"]')).toBeNull();
  });
});
