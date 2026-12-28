// @vitest-environment jsdom
// O grupo CRM do menu da STRONIX Gestão (Johnny, 28/12/2026).
import { readFileSync } from 'node:fs';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../firebase.js', () => ({}));

import { GrupoCrm } from '../../components/layout/GrupoCrm.jsx';
import { CascaDaGestao } from '../../components/layout/cascaDaGestao.js';
import { TrocaDeLeads } from '../../views/leads/TrocaDeLeads.jsx';
import { acesoNoCrm, itensDoCrm, ITENS_DO_CRM, telaDoCrm } from '../menuCrm.js';
import { SCREENS } from '../routes.js';

const TUDO = { kanban: true, leads: true, mensagens: true, clube: true, feed: true, pesquisas: true };
const nomes = (nav, ligados) => itensDoCrm(nav, ligados).map((i) => i.label);

describe('os itens do CRM', () => {
  it('a ordem, com o Pipeline primeiro e as mensagens como Automações', () => {
    expect(nomes(TUDO)).toEqual(['Pipeline', 'Leads', 'Automações', 'Clube de recompensas', 'Feed', 'Pesquisas dos alunos']);
    ITENS_DO_CRM.forEach((i) => expect(SCREENS[i.id], i.id).toBeTruthy());
    expect(SCREENS.mensagens.title).toBe('Automações');
  });
  it('cada item segue a trava da própria tela, e o Clube e as Pesquisas esperam a Loja', () => {
    expect(nomes({ kanban: true, leads: true })).toEqual(['Pipeline', 'Leads']);
    expect(nomes(TUDO, { clube: false, pesquisas: false })).toEqual(['Pipeline', 'Leads', 'Automações', 'Feed']);
    expect(nomes({})).toEqual([]);
  });
  it('Leads acende também nas aulas e nas visitas', () => {
    const leads = ITENS_DO_CRM.find((i) => i.id === 'leads');
    ['leads', 'aulas', 'visitas'].forEach((t) => expect(acesoNoCrm(leads, t)).toBe(true));
    expect(telaDoCrm('visitas')).toBe(true);
    expect(telaDoCrm('clientes')).toBe(false);
  });
});

describe('na tela', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let raiz; let caixa;
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
  const menuHref = (id) => `/acad/${id}`;
  const desenhar = (el) => act(() => raiz.render(h(MemoryRouter, null, h(CascaDaGestao.Provider, { value: true }, el))));
  const montar = (el) => { caixa = document.body.appendChild(document.createElement('div')); raiz = createRoot(caixa); desenhar(el); };
  const grupo = (tela, nav = TUDO) => h(GrupoCrm, { nav, ligados: {}, tela, menuHref, onNavigate() {} });
  const aberto = () => caixa.querySelector('button').getAttribute('aria-expanded');

  it('nasce fechado, abre sozinho ao entrar numa tela dele e a pessoa pode recolher', () => {
    montar(grupo('inicio'));
    expect(aberto()).toBe('false');
    desenhar(grupo('aulas'));
    expect(aberto()).toBe('true');
    expect(caixa.querySelector('a[aria-current="page"]').textContent).toBe('Leads');
    act(() => caixa.querySelector('button').click());
    expect(aberto()).toBe('false');
  });
  it('sem nenhum item liberado, o grupo não existe', () => {
    montar(grupo('inicio', {}));
    expect(caixa.textContent).toBe('');
  });
  it('o balão "Novo" é irmão do link do submenu, nunca filho', () => {
    vi.useFakeTimers({ now: new Date('2027-01-10T12:00:00'), toFake: ['Date'] });
    montar(grupo('kanban'));
    const novos = [...caixa.querySelectorAll('button')].filter((b) => b.getAttribute('aria-label')?.startsWith('Novo'));
    vi.useRealTimers();
    expect(novos).toHaveLength(4);
    novos.forEach((b) => expect(b.closest('a')).toBeNull());
  });
  it('as três telas de leads se trocam por links, com a aberta acesa', () => {
    montar(h(TrocaDeLeads, { tela: 'aulas', menuHref }));
    expect([...caixa.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Todos os leads', '/acad/leads'], ['Aulas experimentais', '/acad/aulas'], ['Visitas', '/acad/visitas']]);
    expect(caixa.querySelector('[aria-current="page"]').textContent).toBe('Aulas experimentais');
  });
});

it('o Stronilead continua com o Pipeline e os Leads soltos', () => {
  const app = readFileSync('src/App.jsx', 'utf8');
  expect(app).toContain('{gestao && <GrupoCrm ');
  // A troca só entra nas telas da Gestão.
  expect(app.match(/<TrocaDeLeads /g)).toHaveLength(2);
  expect(app).toContain("activeTab === 'leads' && gestao && <LeadsGestao troca={<TrocaDeLeads ");
  expect(app).toContain("activeTab === 'visitas') && gestao && <CompromissosGestao key={activeTab} troca={<TrocaDeLeads ");
  expect(app).toContain('{!gestao && nav.kanban && ');
  expect(app).toContain('{!gestao && nav.leads && ');
});
