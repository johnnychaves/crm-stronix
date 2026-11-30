// src/lib/__tests__/modalidadesWrites.test.js
// Renomear uma modalidade leva o nome novo ao lead, e com o Stronix 2.0 também
// ao freepass, ao resumo do freepass no lead e aos registros de aula. Sem isso,
// appointmentFreepassOf (visitante.js) não acha o freepass do lead renomeado.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'leads', AULAS_PATH: 'aulas', FREEPASS_PATH: 'freepass' }));
const getDocs = vi.hoisted(() => vi.fn(async () => ({ docs: [] })));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (col, id) => ({ path: `${col.path}/${id}` }),
  query: (col, ...conds) => ({ path: col.path, conds }),
  where: (field, op, value) => ({ field, op, value }),
  getDocs,
}));
const leadsWhere = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../settingsLeads.js', () => ({ leadsWhere }));
const commitOpsInChunks = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../funnels.js', () => ({ commitOpsInChunks }));

const { renameModalityCascade } = await import('../modalidadesWrites.js');

const base = { modalityId: 'm1', oldName: 'Pilates', newName: 'Pilates Studio' };
const docsOf = (...ids) => ({ docs: ids.map((id) => ({ id })) });
const leadRef = (id) => ({ path: `artifacts/acad/public/data/leads/${id}` });

beforeEach(() => {
  vi.clearAllMocks();
  leadsWhere.mockResolvedValue([]);
  getDocs.mockResolvedValue({ docs: [] });
});

describe('renameModalityCascade', () => {
  it('sem o módulo, só o agendamento do lead muda, como antes', async () => {
    leadsWhere.mockResolvedValue([{ id: 'l1' }]);
    const r = await renameModalityCascade({}, base);
    expect(leadsWhere).toHaveBeenCalledTimes(1);
    expect(leadsWhere).toHaveBeenCalledWith({}, 'appointmentModality', '==', 'Pilates');
    expect(getDocs).not.toHaveBeenCalled();
    expect(commitOpsInChunks).toHaveBeenCalledWith({}, [
      { ref: leadRef('l1'), data: { appointmentModality: 'Pilates Studio' } },
    ], 400);
    expect(r).toEqual({ leadsMudaram: true });
  });

  it('com o módulo, o freepass, o resumo do lead e as aulas levam o nome novo', async () => {
    leadsWhere.mockImplementation(async (_db, field) => (field === 'appointmentModality' ? [{ id: 'l1' }] : [{ id: 'l1' }, { id: 'l2' }]));
    getDocs.mockImplementation(async (q) => (q.path.endsWith('/freepass') ? docsOf('f1') : docsOf('a1', 'a2')));
    const r = await renameModalityCascade({}, { ...base, freepassOn: true });
    expect(leadsWhere).toHaveBeenCalledWith({}, 'freepassModalidadeName', '==', 'Pilates');
    const queries = getDocs.mock.calls.map(([q]) => [q.path, q.conds[0]]);
    expect(queries).toEqual([
      ['artifacts/acad/public/data/freepass', { field: 'modalidadeId', op: '==', value: 'm1' }],
      ['artifacts/acad/public/data/aulas', { field: 'modality', op: '==', value: 'Pilates' }],
    ]);
    const [, ops] = commitOpsInChunks.mock.calls[0];
    expect(ops).toEqual([
      { ref: { path: 'artifacts/acad/public/data/freepass/f1' }, data: { modalidadeName: 'Pilates Studio' } },
      { ref: { path: 'artifacts/acad/public/data/aulas/a1' }, data: { modality: 'Pilates Studio' } },
      { ref: { path: 'artifacts/acad/public/data/aulas/a2' }, data: { modality: 'Pilates Studio' } },
      // O lead que tem o agendamento e o freepass leva os dois campos numa gravação só.
      { ref: leadRef('l1'), data: { appointmentModality: 'Pilates Studio', freepassModalidadeName: 'Pilates Studio' } },
      { ref: leadRef('l2'), data: { freepassModalidadeName: 'Pilates Studio' } },
    ]);
    expect(r).toEqual({ leadsMudaram: true });
  });

  it('nada usa o nome velho: não grava nada', async () => {
    const r = await renameModalityCascade({}, { ...base, freepassOn: true });
    expect(commitOpsInChunks).not.toHaveBeenCalled();
    expect(r).toEqual({ leadsMudaram: false });
  });

  it('só freepass e aulas mudam: a lista de leads da tela não precisa reler', async () => {
    getDocs.mockResolvedValue(docsOf('x1'));
    const r = await renameModalityCascade({}, { ...base, freepassOn: true });
    expect(commitOpsInChunks).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ leadsMudaram: false });
  });
});
