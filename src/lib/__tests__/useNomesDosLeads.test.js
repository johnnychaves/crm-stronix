// @vitest-environment jsdom
// O nome do cliente da cobrança avulsa no aviso "Parcela vencida": o título
// não guarda o nome, então o hook lê os leads por id, em lotes de 30, só com o
// portão de ociosidade aberto.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const { pedidos } = vi.hoisted(() => ({ pedidos: [] }));

vi.mock('../firebase.js', () => ({ appId: 'app-teste', LEADS_PATH: 'stronix_leads' }));

vi.mock('firebase/firestore', () => ({
  collection: (db, ...path) => ({ path }),
  documentId: () => '__id__',
  where: (field, op, value) => ({ field, op, value }),
  query: (ref, ...wheres) => ({ ref, wheres }),
  getDocs: vi.fn(async (q) => {
    pedidos.push(q);
    const ids = q.wheres[0].value;
    return { docs: ids.map((id) => ({ id, data: () => ({ name: `Nome ${id}` }) })) };
  }),
}));

const { useNomesDosLeads } = await import('../../hooks/useNomesDosLeads.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let result = null;
function Probe(props) {
  result = useNomesDosLeads(props);
  return null;
}
async function montar(props) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(Probe, props)); });
}

afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
  result = null;
  pedidos.length = 0;
});

describe('useNomesDosLeads', () => {
  it('lê os nomes por id em lotes de 30', async () => {
    const ids = Array.from({ length: 35 }, (_, i) => `l${i}`);
    await montar({ db: {}, ids, active: true });
    expect(pedidos.map((q) => q.wheres[0].value.length)).toEqual([30, 5]);
    expect(pedidos[0].wheres[0]).toMatchObject({ field: '__id__', op: 'in' });
    expect(result.l0).toBe('Nome l0');
    expect(result.l34).toBe('Nome l34');
  });

  it('não lê com o portão fechado nem sem ids', async () => {
    await montar({ db: {}, ids: ['l1'], active: false });
    expect(pedidos).toEqual([]);
    expect(result).toEqual({});
    await act(async () => { root.render(h(Probe, { db: {}, ids: [], active: true })); });
    expect(pedidos).toEqual([]);
  });
});
