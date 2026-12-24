// O bloqueio que veio da Next Fit: a marca, a lista e o Liberar.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({ lead: null, updates: [], sets: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'stronix_leads', INTERACTIONS_PATH: 'stronix_interactions' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => p.join('/'),
  doc: (...p) => p.filter((x) => typeof x === 'string').join('/'),
  deleteField: () => 'APAGA',
  serverTimestamp: () => 'AGORA',
  runTransaction: async (_db, fn) => fn({
    get: async () => ({ exists: () => Boolean(banco.lead), data: () => banco.lead }),
    update: (ref, v) => banco.updates.push([ref, v]),
    set: (ref, v) => banco.sets.push([ref, v]),
  }),
}));

import { bloqueadosNaNextFit, bloqueioNextFitDe, marcaDoBloqueio } from '../bloqueioNextFit.js';
import { liberarBloqueioNextFit } from '../bloqueioNextFitWrites.js';

const EM = '2026-12-22';
const marca = (over = {}) => ({ ativo: true, em: EM, devendoDesde: '2026-07-18', valorCentavos: 11980, ...over });

describe('a marca', () => {
  it('só vale ativa e com o dia da lista', () => {
    expect(bloqueioNextFitDe({ bloqueioNextFit: marca() })).toEqual({ em: EM, devendoDesde: '2026-07-18', valorCentavos: 11980 });
    expect(bloqueioNextFitDe({ bloqueioNextFit: marca({ ativo: false }) })).toBeNull();
    expect(bloqueioNextFitDe({ bloqueioNextFit: marca({ em: null }) })).toBeNull();
    expect(bloqueioNextFitDe({})).toBeNull();
  });
  it('a linha da lista vira a marca, e a que não serve é recusada sem citar a pessoa', () => {
    expect(marcaDoBloqueio({ valorCentavos: 0 }, EM)).toEqual({ ativo: true, em: EM, devendoDesde: null, valorCentavos: 0 });
    expect(() => marcaDoBloqueio({ valorCentavos: 10.5 }, EM)).toThrow('valorCentavos');
    expect(() => marcaDoBloqueio({ valorCentavos: 1, devendoDesde: '2026-12-23' }, EM)).toThrow('devendoDesde');
    expect(() => marcaDoBloqueio({ valorCentavos: 1 }, '22/12/2026')).toThrow('em');
  });
  it('a lista vai da maior dívida para a menor, sem o cliente de teste', () => {
    const l = (id, valorCentavos, over = {}) => ({ id, name: id, bloqueioNextFit: marca({ valorCentavos }), ...over });
    expect(bloqueadosNaNextFit([l('b', 5), l('a', 5), l('c', 90), l('t', 99, { teste: true }), { id: 'x' }]).map((x) => x.lead.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('Liberar', () => {
  const appUser = { id: 'u1', authUid: 'uid1', name: 'Ana' };
  beforeEach(() => { banco.updates = []; banco.sets = []; });
  it('apaga a marca e escreve na linha do tempo, sem contar como contato', async () => {
    banco.lead = { name: 'Fulano', consultantId: 'u2', bloqueioNextFit: marca() };
    await liberarBloqueioNextFit({ db: {}, lead: { id: 'l1' }, appUser });
    expect(banco.updates).toEqual([['artifacts/acad/public/data/stronix_leads/l1', { bloqueioNextFit: 'APAGA' }]]);
    expect(banco.sets).toHaveLength(1);
    expect(banco.sets[0][1]).toMatchObject({ leadId: 'l1', type: 'financeiro', text: 'Bloqueio da Next Fit liberado.', actorAuthUid: 'uid1' });
  });
  it('recusa quem outra pessoa já liberou', async () => {
    banco.lead = { name: 'Fulano' };
    await expect(liberarBloqueioNextFit({ db: {}, lead: { id: 'l1' }, appUser })).rejects.toMatchObject({ code: 'ja-liberado' });
    expect(banco.updates).toEqual([]);
    expect(banco.sets).toEqual([]);
  });
});
