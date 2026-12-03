// @vitest-environment jsdom
// As três leituras da agenda: a consulta que cada hook monta, o portão
// (`active` e o parâmetro), o null até o primeiro retorno, a troca de semana e o erro.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const s = vi.hoisted(() => ({ subs: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', AGENDA_AULAS_PATH: 'stronix_agenda_aulas', AGENDA_FIXOS_PATH: 'stronix_agenda_fixos' }));
vi.mock('firebase/firestore', () => ({
  collection: (db, ...path) => ({ path: path.join('/') }),
  where: (field, op, value) => ({ field, op, value }),
  query: (ref, ...wheres) => ({ ref, wheres }),
  onSnapshot: vi.fn((q, ok, err) => { const sub = { q, ok, err, unsub: vi.fn() }; s.subs.push(sub); return sub.unsub; }),
}));

const { useAulasDaSemana } = await import('../../hooks/useAulasDaSemana.js');
const { useFixos } = await import('../../hooks/useFixos.js');
const { useAulasDoAluno } = await import('../../hooks/useAulasDoAluno.js');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let result = null;
const montar = (hook) => {
  const Probe = (props) => { result = hook(props); return null; };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  return (props) => act(async () => { root.render(h(Probe, props)); });
};
const snap = (...ids) => ({ docs: ids.map((id) => ({ id, data: () => ({ x: id }) })) });
const ultima = () => s.subs[s.subs.length - 1];
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; result = null; s.subs.length = 0; document.body.innerHTML = '';
});

describe('useAulasDaSemana', () => {
  it('consulta o dia entre a segunda e o domingo e fica null até chegar', async () => {
    const render = montar(useAulasDaSemana);
    await render({ db: {}, segunda: '2026-12-07', active: true });
    expect(ultima().q.ref.path).toBe('artifacts/acad/public/data/stronix_agenda_aulas');
    expect(ultima().q.wheres).toEqual([{ field: 'dia', op: '>=', value: '2026-12-07' }, { field: 'dia', op: '<=', value: '2026-12-13' }]);
    expect(result).toEqual({ aulas: null, erro: false });
    await act(async () => { ultima().ok(snap('a1')); });
    expect(result.aulas).toEqual([{ id: 'a1', x: 'a1' }]);
  });

  it('a semana nova volta a null em vez de mostrar a anterior', async () => {
    const render = montar(useAulasDaSemana);
    await render({ db: {}, segunda: '2026-12-07', active: true });
    await act(async () => { ultima().ok(snap('a1')); });
    await render({ db: {}, segunda: '2026-12-14', active: true });
    expect(result.aulas).toBeNull();
    expect(s.subs[0].unsub).toHaveBeenCalled();
  });

  it('não assina sem active nem sem segunda válida', async () => {
    const render = montar(useAulasDaSemana);
    await render({ db: {}, segunda: '2026-12-07', active: false });
    await render({ db: {}, segunda: null, active: true });
    expect(s.subs).toHaveLength(0);
  });

  it('o erro do onSnapshot vira erro', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const render = montar(useAulasDaSemana);
    await render({ db: {}, segunda: '2026-12-07', active: true });
    await act(async () => { ultima().err(new Error('x')); });
    expect(result).toEqual({ aulas: null, erro: true });
  });
});

describe('useFixos', () => {
  it('lê a coleção inteira, null até chegar, e não assina sem active', async () => {
    const render = montar(useFixos);
    await render({ db: {}, active: false });
    expect(s.subs).toHaveLength(0);
    await render({ db: {}, active: true });
    expect(ultima().q.path).toBe('artifacts/acad/public/data/stronix_agenda_fixos');
    expect(result.fixos).toBeNull();
    await act(async () => { ultima().ok(snap('f1', 'f2')); });
    expect(result.fixos.map((f) => f.id)).toEqual(['f1', 'f2']);
  });

  it('o erro do onSnapshot vira erro', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const render = montar(useFixos);
    await render({ db: {}, active: true });
    await act(async () => { ultima().err(new Error('x')); });
    expect(result).toEqual({ fixos: null, erro: true });
  });
});

describe('useAulasDoAluno', () => {
  it('consulta alunoIds array-contains, null até chegar, e troca de lead volta a null', async () => {
    const render = montar(useAulasDoAluno);
    await render({ db: {}, leadId: 'l1', active: true });
    expect(ultima().q.wheres).toEqual([{ field: 'alunoIds', op: 'array-contains', value: 'l1' }]);
    expect(result.aulas).toBeNull();
    await act(async () => { ultima().ok(snap('a1')); });
    expect(result.aulas).toHaveLength(1);
    await render({ db: {}, leadId: 'l2', active: true });
    expect(result.aulas).toBeNull();
  });

  it('não assina sem leadId nem sem active, e o erro vira erro', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const render = montar(useAulasDoAluno);
    await render({ db: {}, leadId: null, active: true });
    await render({ db: {}, leadId: 'l1', active: false });
    expect(s.subs).toHaveLength(0);
    await render({ db: {}, leadId: 'l1', active: true });
    await act(async () => { ultima().err(new Error('x')); });
    expect(result).toEqual({ aulas: null, erro: true });
  });
});
