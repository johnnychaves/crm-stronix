// src/lib/__tests__/comprovantesWrites.test.js
// A busca do comprovante de um título e o "Gerar comprovante" de um
// recebimento feito antes do comprovante (Financeiro C, PR 2), contra um
// Firestore falso em memória.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({ appId: 'acad', TITULOS_PATH: 'stronix_titulos', COMPROVANTES_PATH: 'stronix_comprovantes' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (parent, ...p) => {
    if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
    return { id: p[p.length - 1], path: p.join('/') };
  },
  serverTimestamp: () => 'SERVIDOR',
  query: (col, ...condicoes) => ({ col, condicoes }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDocs: async (q) => {
    const prefixo = `${q.col.path}/`;
    const docs = [...m.store.entries()]
      .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/')
        && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
      .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
    return { docs };
  },
  runTransaction: async (_db, fn) => {
    const pend = [];
    await fn({
      get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
      set: (ref, data) => { pend.push({ path: ref.path, data }); },
    });
    pend.forEach((w) => { m.writes.push(w); m.store.set(w.path, w.data); });
  },
}));

const { buscarComprovanteDoTitulo, gerarComprovante } = await import('../financeiro/comprovantesWrites.js');
const { idDoComprovanteGerado, ID_COMPROVANTE_RE } = await import('../financeiro/comprovante.js');
const ID_T2 = 't2000000000000000000';

const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const C = (id) => `artifacts/acad/public/data/stronix_comprovantes/${id}`;
const lead = { id: 'l1', name: 'Mariana Souza' };
const recebimento = { valorCentavos: 13080, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-11-25', porId: 'c9', porNome: 'Bia', registradoEm: 'TS', restanteId: null };
const pago = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', ordem: 2, valorCentavos: 13080, vencimento: '2026-11-20', status: 'pago', recebimento };

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.seq = 0; });

describe('gerarComprovante', () => {
  it('grava a cópia do recebimento antigo e a devolve com o id', async () => {
    m.store.set(T('t2'), pago);
    const c = await gerarComprovante({ db: {}, lead, titulo: { id: 't2' }, plano: 'Clube+ Start' });
    expect(c).toMatchObject({
      id: ID_T2, codigo: 'REC-20261125-T200', leadId: 'l1', contratoId: 'k1', plano: 'Clube+ Start', aluno: 'Mariana Souza',
      recebidoPorId: 'c9', recebidoPorNome: 'Bia', tituloIds: ['t2'], totalCentavos: 13080, status: 'valido',
    });
    expect(m.store.get(C(ID_T2))).toMatchObject({ status: 'valido', criadoEm: 'SERVIDOR', cancelamento: null });
    expect('id' in m.store.get(C(ID_T2))).toBe(false);
  });

  it('duas abas não duplicam: o id sai do título, e o segundo Gerar devolve o que já existe', async () => {
    m.store.set(T('t2'), pago);
    const a = await gerarComprovante({ db: {}, lead, titulo: { id: 't2' } });
    const b = await gerarComprovante({ db: {}, lead, titulo: { id: 't2' } });
    expect(b).toEqual({ ...a, criadoEm: 'SERVIDOR' });
    expect(m.writes).toHaveLength(1);
  });

  it('o id gerado tem o formato do link público, também no título importado da Next Fit', () => {
    expect(idDoComprovanteGerado('AbCdEfGhIjKlMnOpQrSt')).toBe('AbCdEfGhIjKlMnOpQrSt');
    const nf = idDoComprovanteGerado(`nf-${'a1'.repeat(20)}`);
    expect(nf).toMatch(ID_COMPROVANTE_RE);
    expect(nf.startsWith('nfa1a1')).toBe(true);
  });

  it('com o comprovante gerado já cancelado, cria outro com id automático', async () => {
    m.store.set(T('t2'), pago);
    m.store.set(C(ID_T2), { status: 'cancelado', tituloIds: ['t2'] });
    const c = await gerarComprovante({ db: {}, lead, titulo: { id: 't2' } });
    expect(c.id).toBe('novo1');
    expect(m.store.get(C('novo1')).status).toBe('valido');
  });

  it('recusa o título que não está pago, sem gravar', async () => {
    m.store.set(T('t2'), { ...pago, status: 'aberto', recebimento: undefined });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'nao-pago' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa a mensalidade do STRONIX Fit, que não é recebimento da recepção', async () => {
    m.store.set(T('t2'), { ...pago, contratoId: null, origem: 'fit' });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'fit' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o título de outro cliente', async () => {
    m.store.set(T('t2'), { ...pago, leadId: 'l2' });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'outro-lead' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o recebimento sem forma ou sem data', async () => {
    m.store.set(T('t2'), { ...pago, recebimento: { ...recebimento, data: undefined } });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'invalido', message: 'Esse recebimento não tem os dados do comprovante.' });
    m.store.set(T('t2'), { ...pago, recebimento: { ...recebimento, forma: null } });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('buscarComprovanteDoTitulo', () => {
  it('devolve o válido com o id e ignora o cancelado', async () => {
    m.store.set(C('a'), { status: 'cancelado', tituloIds: ['t2'] });
    m.store.set(C('b'), { status: 'valido', tituloIds: ['t1', 't2'], codigo: 'REC-X' });
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't2' })).toEqual({ id: 'b', status: 'valido', tituloIds: ['t1', 't2'], codigo: 'REC-X' });
  });

  it('sem comprovante válido, null', async () => {
    m.store.set(C('a'), { status: 'cancelado', tituloIds: ['t2'] });
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't2' })).toBe(null);
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't9' })).toBe(null);
  });
});
