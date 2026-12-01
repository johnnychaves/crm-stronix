// @vitest-environment jsdom
// Os leads dos títulos da tela Financeiro, por id, em lotes de 30 e uma vez
// por id na sessão (a mesma memória do Gerencial), no molde do
// useGerencialLeads. Lote que falha volta a ser pedido na próxima mudança.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const s = vi.hoisted(() => ({ serverDocs: null, sessao: new Map() }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'stronix_leads' }));
vi.mock('../../hooks/monthSources.js', () => ({
  colRef: (db, path) => ({ path }),
  serverDocs: (...a) => s.serverDocs(...a),
  leadsPorIdDaSessao: s.sessao,
}));
vi.mock('firebase/firestore', () => ({
  query: (ref, ...wheres) => ({ ref, wheres }),
  where: (field, op, value) => ({ field, op, value }),
  documentId: () => '__id__',
}));
vi.mock('../leads.js', () => ({ normalizeLeadDoc: (d) => ({ id: d.id, ...d.data() }) }));

const { useLeadsPorId } = await import('../../hooks/useLeadsPorId.js');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let result = null;
const Probe = (props) => { result = useLeadsPorId(props); return null; };
const render = (props) => act(async () => { root.render(h(Probe, props)); });
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const resposta = (ids) => ids.map((id) => ({ id, data: () => ({ name: `Nome ${id}` }) }));
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; result = null; s.sessao.clear();
  document.body.innerHTML = '';
});

describe('useLeadsPorId', () => {
  it('pede em lotes de 30, guarda na sessão e não pede de novo', async () => {
    s.serverDocs = vi.fn(async (q) => resposta(q.wheres[0].value));
    root = createRoot(document.body.appendChild(document.createElement('div')));
    const ids = Array.from({ length: 35 }, (_, i) => `l${i}`);
    await render({ db: {}, ids, enabled: true });
    await esperar();
    expect(s.serverDocs).toHaveBeenCalledTimes(2);
    expect(s.serverDocs.mock.calls[0][0].wheres[0]).toMatchObject({ field: '__id__', op: 'in' });
    expect(result.get('l0')).toEqual({ id: 'l0', name: 'Nome l0' });
    expect(s.sessao.get('acad').size).toBe(35);
    await render({ db: {}, ids: [...ids].reverse(), enabled: true });
    await esperar();
    expect(s.serverDocs).toHaveBeenCalledTimes(2);
  });

  it('sem o portão aberto não pede nada', async () => {
    s.serverDocs = vi.fn(async () => []);
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await render({ db: {}, ids: ['l1'], enabled: false });
    expect(s.serverDocs).not.toHaveBeenCalled();
  });

  it('o lote que falhou volta a ser pedido', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    s.serverDocs = vi.fn(async () => { throw new Error('fora'); });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await render({ db: {}, ids: ['l1'], enabled: true });
    await esperar();
    s.serverDocs = vi.fn(async (q) => resposta(q.wheres[0].value));
    await render({ db: {}, ids: ['l1', 'l2'], enabled: true });
    await esperar();
    expect(s.serverDocs.mock.calls[0][0].wheres[0].value).toEqual(['l1', 'l2']);
    expect(result.get('l1').name).toBe('Nome l1');
    erro.mockRestore();
  });
});
