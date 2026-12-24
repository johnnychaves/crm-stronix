// Liberar por alguns dias e bloquear de novo: relê o lead e deixa a linha na ficha.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ lead: null, updates: [], sets: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', INTERACTIONS_PATH: 'inter', LEADS_PATH: 'leads', REGISTRO_PATH: 'registro' }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: (_db, ...p) => p.join('/'),
  doc: (a, ...p) => (typeof a === 'string' ? `${a}/novo` : p.join('/')),
  serverTimestamp: () => 'AGORA',
  deleteField: () => 'APAGA',
  runTransaction: async (_db, fn) => fn({
    get: async () => ({ exists: () => Boolean(m.lead), data: () => m.lead }),
    update: (ref, d) => m.updates.push([ref, d]),
    set: (ref, d) => m.sets.push([ref, d]),
  }),
}));
const { bloquearDeNovo, liberarBloqueio } = await import('../bloqueioInadimplenciaWrites.js');

const appUser = { id: 'ana', name: 'Ana', authUid: 'u1' };
const lead = { id: 'l1', name: 'Aluno' };
beforeEach(() => { m.lead = { name: 'Aluno', consultantId: 'c', consultantAuthUid: 'd1' }; m.updates = []; m.sets = []; });

describe('liberarBloqueio', () => {
  it('grava até quando, o motivo e quem liberou, com a linha na ficha', async () => {
    await liberarBloqueio({ db: {}, lead, appUser, ate: '2026-12-27', motivo: ' Paga na sexta. ', hoje: '2026-12-24' });
    expect(m.updates).toEqual([['artifacts/acad/public/data/leads/l1', {
      bloqueioLiberado: { ate: '2026-12-27', em: 'AGORA', motivo: 'Paga na sexta.', porId: 'ana', porNome: 'Ana' },
    }]]);
    expect(m.sets[0][1]).toMatchObject({
      leadId: 'l1', type: 'financeiro', actorAuthUid: 'u1',
      text: 'Bloqueio por inadimplência liberado até 27/12. Motivo: Paga na sexta.',
    });
  });

  it('vai ao Registro geral, por onde o STRONIX Catraca descobre que o aviso mudou', async () => {
    await liberarBloqueio({ db: {}, lead, appUser, ate: '2026-12-27', motivo: 'Paga na sexta', hoje: '2026-12-24' });
    expect(m.sets[1]).toEqual(['artifacts/acad/public/data/registro/novo', expect.objectContaining({
      tenantId: 'acad', leadId: 'l1', leadNome: 'Aluno', categoria: 'financeiro', tipo: 'bloqueio_liberado',
      linhas: [{ rotulo: 'Liberado até', valor: '27/12/2026' }], motivo: 'Paga na sexta', porAuthUid: 'u1', em: 'AGORA',
    })]);
  });

  it('recusa sem motivo e cliente apagado, sem gravar', async () => {
    const pedido = { db: {}, lead, appUser, ate: '2026-12-27', motivo: '', hoje: '2026-12-24' };
    await expect(liberarBloqueio(pedido)).rejects.toMatchObject({ code: 'invalido' });
    m.lead = null;
    await expect(liberarBloqueio({ ...pedido, motivo: 'x' })).rejects.toMatchObject({ code: 'sumiu' });
    expect(m.updates).toEqual([]);
    expect(m.sets).toEqual([]);
  });
});

describe('bloquearDeNovo', () => {
  it('tira a liberação e registra', async () => {
    m.lead.bloqueioLiberado = { ate: '2026-12-27' };
    await bloquearDeNovo({ db: {}, lead, appUser });
    expect(m.updates[0][1]).toEqual({ bloqueioLiberado: 'APAGA' });
    expect(m.sets[0][1].text).toContain('voltou a valer');
    expect(m.sets[1][1]).toMatchObject({ tipo: 'bloqueio_voltou', categoria: 'financeiro', leadId: 'l1' });
  });

  it('avisa quando a liberação já tinha saído em outra aba', async () => {
    await expect(bloquearDeNovo({ db: {}, lead, appUser })).rejects.toMatchObject({ code: 'ja-bloqueado' });
    expect(m.updates).toEqual([]);
  });
});
