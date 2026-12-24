// O Firestore do Admin SDK sobre o banco da Gestão (api/_bancoGestao.js), contra o
// banco falso em memória do tradutor do navegador.
import { describe, it, expect, vi } from 'vitest';
import { bancoDaGestao, CODIGO, FieldValue, Timestamp, transporteRest } from '../_bancoGestao.js';
import { bancoFalso } from '../../src/data/supabase/__tests__/bancoFalso.js';

const montar = () => {
  const falso = bancoFalso();
  return { falso, db: bancoDaGestao(falso) };
};
const leads = (db) => db.collection('artifacts').doc('h1').collection('public').doc('data').collection('stronix_leads');

describe('banco da Gestão com a cara do Admin SDK', () => {
  it('caminho encadeado e caminho em texto dão o mesmo documento', () => {
    const { db } = montar();
    expect(leads(db).doc('L1').path).toBe('artifacts/h1/public/data/stronix_leads/L1');
    expect(db.doc('artifacts/h1/public/data/stronix_leads/L1').parent.path).toBe('artifacts/h1/public/data/stronix_leads');
    expect(db.collection('tenants').doc().id).toMatch(/^[A-Za-z0-9]{20}$/);
  });

  it('set, update com FieldValue, get com exists como propriedade e Timestamp na volta', async () => {
    const { falso, db } = montar();
    const ref = leads(db).doc('L1');
    await ref.set({ name: 'Ana', criado: Timestamp.fromMillis(1_700_000_000_000), em: FieldValue.serverTimestamp() });
    await ref.update({ interactionsCount: FieldValue.increment(2), 'a.b': 1, velho: FieldValue.delete() });
    expect(falso.chamadas.at(-1).p[0].campos).toEqual([
      { c: ['interactionsCount'], v: { __op: 'somar', n: 2 } }, { c: ['a', 'b'], v: 1 }, { c: ['velho'], v: { __op: 'apagar' } }]);
    const s = await ref.get();
    expect(s.exists).toBe(true);
    expect(s.data()).toMatchObject({ name: 'Ana', interactionsCount: 2, a: { b: 1 } });
    expect(s.data().criado.toMillis()).toBe(1_700_000_000_000);
    expect(s.updateTime).toBeInstanceOf(Timestamp);
    expect((await leads(db).doc('nada').get()).exists).toBe(false);
  });

  it('consulta com where, orderBy, limit, count e select', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { zapMatchKey: 'k1', n: 1 });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { zapMatchKey: 'k2', n: 2 });
    const q = leads(db).where('zapMatchKey', 'in', ['k1', 'k2']).orderBy('n', 'desc').limit(1).select('zapMatchKey');
    const snap = await q.get();
    expect(snap.docs.map((d) => d.id)).toEqual(['L2']);
    expect(snap.docs[0].ref.path).toBe('artifacts/h1/public/data/stronix_leads/L2');
    expect((await leads(db).where('n', '>=', 1).count().get()).data().count).toBe(2);
  });

  it('academia só para olhar (antes da virada) recusa a gravação com PERMISSION_DENIED', async () => {
    const falso = bancoFalso();
    const db = bancoDaGestao({ ...falso, rpc: async () => { throw new Error('so-leitura'); } });
    await expect(leads(db).doc('L1').set({ a: 1 })).rejects.toMatchObject({ code: CODIGO.PERMISSION_DENIED });
  });

  it('create recusa documento que existe com ALREADY_EXISTS', async () => {
    const { db } = montar();
    await leads(db).doc('L1').create({ a: 1 });
    await expect(leads(db).doc('L1').create({ a: 2 })).rejects.toMatchObject({ code: CODIGO.ALREADY_EXISTS });
    await expect(leads(db).doc('L9').update({ a: 1 })).rejects.toMatchObject({ code: CODIGO.NOT_FOUND });
  });

  it('update com lastUpdateTime falha com FAILED_PRECONDITION quando o documento mudou', async () => {
    const { falso, db } = montar();
    const ref = leads(db).doc('L1');
    await ref.set({ a: 1 });
    const lido = await ref.get();
    await ref.update({ a: 2 }, { lastUpdateTime: lido.updateTime });
    falso.porFora(ref.path, { a: 3 });
    await expect(ref.update({ a: 4 }, { lastUpdateTime: lido.updateTime })).rejects.toMatchObject({ code: CODIGO.FAILED_PRECONDITION });
  });

  it('batch grava tudo num lote só', async () => {
    const { falso, db } = montar();
    const b = db.batch();
    b.set(leads(db).doc('L1'), { a: 1 });
    b.create(leads(db).doc('L2'), { a: 2 });
    b.delete(leads(db).doc('L3'));
    await b.commit();
    expect(falso.chamadas.filter((c) => c.nome === 'lote')).toHaveLength(1);
  });

  it('transação: lê documento e consulta, grava com a condição e tenta de novo quando muda', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1, k: 'x' });
    const ref = leads(db).doc('L1');
    let vezes = 0;
    const r = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      const q = await tx.get(leads(db).where('k', '==', 'x'));
      vezes += 1;
      if (vezes === 1) falso.porFora(ref.path, { n: 10, k: 'x' });
      tx.update(ref, { n: s.data().n + q.size });
      return s.data().n;
    });
    expect(vezes).toBe(2);
    expect(r).toBe(10);
    expect((await ref.get()).data().n).toBe(11);
  });

  it('transação que nunca consegue desiste com ABORTED; erro da função sobe na hora', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    const ref = leads(db).doc('L1');
    await expect(db.runTransaction(async (tx) => {
      await tx.get(ref);
      falso.porFora(ref.path, { n: Math.random() });
      tx.set(ref, { n: 0 });
    })).rejects.toMatchObject({ code: CODIGO.ABORTED });
    const fn = vi.fn(async () => { throw new Error('minha'); });
    await expect(db.runTransaction(fn)).rejects.toThrow('minha');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('getAll lê vários documentos', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    const [a, b] = await db.getAll(leads(db).doc('L1'), leads(db).doc('L2'));
    expect([a.exists, b.exists]).toEqual([true, false]);
  });
});

describe('transporte REST', () => {
  it('coleções só do servidor: convite na academia e limite no topo, como o api/ grava', async () => {
    const { falso, db } = montar();
    const convites = db.collection('tenants').doc('h1').collection('invites');
    await convites.doc('C1').set({ token: 'tok1', status: 'pending' });
    const q = await convites.where('token', '==', 'tok1').limit(1).get();
    expect(q.docs.map((d) => d.ref.path)).toEqual(['tenants/h1/invites/C1']);
    const ref = db.collection('_ratelimit').doc('ip:1');
    expect(ref.path).toBe('_ratelimit/ip:1');
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) tx.update(ref, { count: snap.data().count + 1 });
      else tx.set(ref, { count: 1, windowStartMs: 1, expiresAt: new Date(0) });
    });
    expect(falso.chamadas.at(-1).p.map((o) => [o.tipo, o.caminho])).toEqual([['set', '_ratelimit/ip:1']]);
    expect((await ref.get()).data()).toMatchObject({ count: 1, windowStartMs: 1 });
  });

  it('chama a função do schema acoes com a chave do servidor e devolve o erro do banco', async () => {
    const fetch = vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ message: 'caminho-desconhecido' }) }));
    const db = bancoDaGestao(transporteRest({ url: 'https://x.supabase.co/', chave: 'srv', fetch }));
    await expect(db.collection('tickets').get()).rejects.toMatchObject({ code: CODIGO.INVALID_ARGUMENT });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/rest/v1/rpc/ler');
    expect(init.headers).toMatchObject({ apikey: 'srv', authorization: 'Bearer srv', 'content-profile': 'acoes' });
    expect(JSON.parse(init.body)).toEqual({ p: { caminho: 'tickets' } });
  });
  it('sem a chave, recusa montar', () => {
    expect(() => transporteRest({ url: '', chave: '' })).toThrow();
  });
});
