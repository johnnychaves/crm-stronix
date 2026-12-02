// @vitest-environment jsdom
// usePagedLeads: a resposta de uma consulta antiga (trocar de mês ou de funil
// rápido) não cai na lista da consulta nova.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const pendentes = vi.hoisted(() => []);
vi.mock('../firebase.js', () => ({ appId: 'acad' }));
vi.mock('firebase/firestore', () => ({
  collection: () => ({}), query: (...a) => a, where: () => ({}), orderBy: () => ({}), limit: () => ({}), startAfter: () => ({}),
  getDocs: () => new Promise((resolve) => { pendentes.push(resolve); }),
}));

const { usePagedLeads } = await import('../../hooks/usePagedLeads.js');

const resposta = (ids) => ({ size: ids.length, docs: ids.map((id) => ({ id, data: () => ({ name: id }) })) });
let visto = null;
// db e spec fixos: o db entra nas dependências do effect do hook.
const DB = {};
const SPEC = { wheres: [], limit: 10 };
function Sonda({ specKey }) {
  visto = usePagedLeads({ db: DB, path: 'leads', spec: SPEC, specKey });
  return null;
}

let root = null;
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; pendentes.length = 0; });

describe('usePagedLeads', () => {
  it('descarta a resposta da chave antiga que chega depois da nova', async () => {
    root = createRoot(document.createElement('div'));
    await act(async () => { root.render(h(Sonda, { specKey: 'mes-10' })); });
    await act(async () => { root.render(h(Sonda, { specKey: 'mes-11' })); });
    expect(pendentes).toHaveLength(2);
    await act(async () => { pendentes[1](resposta(['novo'])); });
    await act(async () => { pendentes[0](resposta(['velho'])); });
    expect(visto.items.map((i) => i.id)).toEqual(['novo']);
    expect(visto.ready).toBe(true);
  });
});
