// @vitest-environment jsdom
// A leitura dos títulos pagos do mês (Metas e Comissões): em erro devolve null,
// e não lista vazia, para o fechamento de Comissões não congelar zero.
import { describe, it, expect, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const m = vi.hoisted(() => ({ cb: null, err: null }));
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  where: () => ({}),
  query: () => ({}),
  onSnapshot: (_q, ok, erro) => { m.cb = ok; m.err = erro; return () => {}; },
}));
vi.mock('../firebase.js', () => ({ appId: 'app', TITULOS_PATH: 'stronix_titulos' }));
const { useTitulosPagosDoMes } = await import('../../hooks/useTitulosPagosDoMes.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('useTitulosPagosDoMes', () => {
  it('devolve a lista lida e, na falha da leitura, null', async () => {
    let valor;
    const Probe = () => { valor = useTitulosPagosDoMes({ db: {}, mes: '2026-11', active: true }); return null; };
    const root = createRoot(document.createElement('div'));
    await act(async () => { root.render(h(Probe)); });
    expect(valor).toBeNull();
    await act(async () => { m.cb({ docs: [{ id: 't1', data: () => ({ status: 'pago' }) }] }); });
    expect(valor).toEqual([{ id: 't1', status: 'pago' }]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { m.err(new Error('permission-denied')); });
    expect(valor).toBeNull();
    root.unmount();
  });
});
