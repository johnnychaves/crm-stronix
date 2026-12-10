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

const fs = vi.hoisted(() => ({ registros: [], leads: [], lidas: [] }));
vi.mock('../agenda/agendaWrites.js', () => ({}));
const tira = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../agenda/tirarDoHorarioWrites.js', () => ({ REGISTRO_MUDOU: 'REGISTRO_MUDOU', tirarDoHorario: (...a) => tira.fn(...a) }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    query: (col) => col,
    where: () => null,
    getDocs: async () => ({ docs: fs.leads.map((d) => ({ id: d.id, data: () => ({ ...d }) })) }),
    onSnapshot: (ref, ok) => {
      fs.lidas.push(ref.caminho.split('/').pop());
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
const GESTOR = { id: 'u-gestor', authUid: 'uid-gestor', tenantId: 'acad', role: 'admin', tenantModules: ['faltosos'] };
async function montar({ state = { encaixe: PEDIDO }, appUser = GESTOR, search = '?vista=exp' } = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [{ pathname: '/acad/agenda', search, state }] },
      h(ToastContext.Provider, { value: toast },
        h(GeneralConfigContext.Provider, { value: { horariosExperimental: HORARIOS, horariosVisita: [] } },
          h(Espiao),
          h(AgendaView, {
            db: {}, appUser, modalities: MODS, units: [{ id: 'u1', name: 'Sede' }], professores: [],
            contratos: [], planos: [], contratosProntos: true, listenersActive: true,
          })))));
  });
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 8, 10, 0) });
  fs.leads = [];
  fs.lidas = [];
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

  it('a barra de pesquisa da gaveta leva quem foi escolhido ao Agendar da ficha, já no horário', async () => {
    // Johnny (10/12/2026): "precisa dar a possibilidade de colocar alguém direto
    // por ali também" e "retire o botão debaixo e deixe uma barra de pesquisa".
    fs.leads = [{ id: 'l9', name: 'Lucas Martins', nameLower: 'lucas martins', status: 'Novo', lifecycleBucket: 'ativo' }];
    await montar({ state: null });
    await clicar(document.querySelector('button[aria-label*="16:00"]'));
    const gaveta = document.querySelector('[role="dialog"]');
    expect(botao('Marcar pessoa')).toBeUndefined();
    expect(gaveta.querySelector('label[for="exp-busca-pessoa"]').textContent).toBe('Marcar pessoa');
    expect(gaveta.textContent).toContain('Experimental de Pilates');
    vi.useRealTimers();
    await preencher(gaveta.querySelector('input[type="search"]'), 'Lucas');
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    const pessoa = [...gaveta.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent.includes('Lucas Martins'));
    expect(pessoa).toBeDefined();
    await clicar(pessoa);
    expect(pessoa.getAttribute('aria-pressed')).toBe('true');
    expect(gaveta.textContent).toContain('Lá você escolhe o professor e confirma.');
    await clicar(botao('Agendar Lucas'));
    expect(rota.pathname).toBe('/acad/ficha/l9');
    expect(rota.tipo).toBe('PUSH');
    expect(rota.state.encaixe).toEqual({
      tipo: 'aula', modalidade: 'Pilates', unidade: null,
      at: quinta(16, 0).toISOString(), horarioId: 'he_bbbbbbbb',
    });
  });

  it('o horário cheio não oferece a busca', async () => {
    await montar({ state: null });
    await clicar(document.querySelector('button[aria-label*="15:00"]'));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.querySelector('#exp-busca-pessoa')).toBeNull();
  });

  it('cada pessoa tem o círculo das iniciais e sai do horário pelo Cancelar, com confirmação', async () => {
    // Johnny (10/12/2026): "Não consigo remover a pessoa pela agenda diária" e
    // "quero que deixe o circulo também com as iniciais".
    tira.fn.mockResolvedValue({ slot: null });
    await montar({ state: null });
    await clicar(document.querySelector('button[aria-label*="15:00"]'));
    const gaveta = document.querySelector('[role="dialog"]');
    const linha = gaveta.querySelector('section[aria-label="Marcados"] li');
    expect(linha.querySelector('span[aria-hidden="true"]').textContent).toBe('AS');
    await clicar(gaveta.querySelector('button[aria-label="Cancelar Ana Souza"]'));
    expect(linha.textContent).toContain('Cancelar a aula experimental de Ana?');
    expect(tira.fn).not.toHaveBeenCalled();
    await clicar(botao('Manter'));
    expect(tira.fn).not.toHaveBeenCalled();
    await clicar(gaveta.querySelector('button[aria-label="Cancelar Ana Souza"]'));
    await clicar(botao('Cancelar a aula'));
    expect(tira.fn).toHaveBeenCalledTimes(1);
    expect(tira.fn.mock.calls[0][0]).toMatchObject({ registro: { id: 'r1', leadId: 'l1' }, freepassOn: true });
    expect(gaveta.querySelector('footer [role="status"]').textContent).toBe('Aula de Ana cancelada. A vaga ficou livre.');
  });

  it('o agendamento que mudou em outra tela não é tirado, e a gaveta avisa', async () => {
    tira.fn.mockRejectedValue(Object.assign(new Error('mudou'), { code: 'REGISTRO_MUDOU' }));
    await montar({ state: null });
    await clicar(document.querySelector('button[aria-label*="15:00"]'));
    const gaveta = document.querySelector('[role="dialog"]');
    await clicar(gaveta.querySelector('button[aria-label="Cancelar Ana Souza"]'));
    await clicar(botao('Cancelar a aula'));
    expect(gaveta.querySelector('footer [role="status"]').textContent).toBe('Esse agendamento mudou em outra tela. Confira a ficha.');
  });

  it('o compromisso que já passou não sai pelo Cancelar', async () => {
    fs.registros = [
      { id: 'r1', leadId: 'l1', leadName: 'Ana Souza', type: 'aula', status: 'agendada', modality: 'Pilates', scheduledFor: quinta(15, 0) },
    ];
    vi.setSystemTime(quinta(16, 30));
    await montar({ state: null });
    await clicar(document.querySelector('button[aria-label*="15:00"]'));
    expect(document.querySelector('button[aria-label="Cancelar Ana Souza"]')).toBeNull();
    expect(document.querySelector('section[aria-label="Marcados"]').textContent).toContain('Marcado');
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

// Sem o Stronix 2.0 (Johnny, 10/12/2026: a Agenda vale para todas as academias),
// a Agenda abre direto nos horários de aula experimental e de visita, sem a
// troca de vista e sem ler grades de aulas, fixos e aulas gravadas.
describe('sem o Stronix 2.0', () => {
  it('abre nas experimentais e visitas, sem a troca de vista, e só lê os agendamentos', async () => {
    await montar({ state: null, appUser: { ...GESTOR, tenantModules: [] }, search: '' });
    expect(document.querySelector('[aria-label="O que a agenda mostra"]')).toBeNull();
    expect(document.body.textContent).toContain('Pilates');
    expect(fs.lidas.every((c) => c === 'stronix_aulas')).toBe(true);
    expect(fs.lidas).toContain('stronix_aulas');
  });
  it('o clique no horário abre a gaveta mesmo sem vista no endereço, com a barra para marcar pessoa', async () => {
    // Johnny (10/12/2026): "Na agenda diária agora não consigo clicar para
    // adicionar um lead". Sem o módulo a Agenda abre na vista dos horários sem
    // o `vista=exp` no endereço, e o `bloco` sem ele era jogado fora.
    await montar({ state: null, appUser: { ...GESTOR, tenantModules: [] }, search: '' });
    await clicar(document.querySelector('button[aria-label*="16:00"]'));
    const gaveta = document.querySelector('[role="dialog"]');
    expect(gaveta).not.toBeNull();
    expect(gaveta.querySelector('#exp-busca-pessoa')).not.toBeNull();
  });
});

