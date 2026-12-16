// O tradutor do Firestore para o banco da Gestão (src/data/supabase/firestore.js),
// contra um banco falso em memória.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  addDoc, arrayRemove, arrayUnion, bancoCom, collection, deleteDoc, deleteField, doc, documentId, FieldPath,
  getAggregateFromServer, getCountFromServer, getDoc, getDocs, getDocsFromCache, increment, limit, onSnapshot,
  orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, sum, Timestamp, updateDoc, where, writeBatch,
} from '../firestore.js';
import { doBanco, erroDoBanco, paraOBanco, timestampDoTexto } from '../valores.js';
import { tabelaDaColecao } from '../caminhos.js';
import { bancoFalso } from './bancoFalso.js';

const base = (db, c) => collection(db, 'artifacts', 'h1', 'public', 'data', c);
const montar = () => {
  const falso = bancoFalso();
  return { falso, db: bancoCom(falso) };
};

afterEach(() => vi.useRealTimers());

describe('valores', () => {
  it('a academia só para olhar (antes da virada) recusa como permission-denied', () => {
    expect(erroDoBanco(new Error('so-leitura'))).toMatchObject({ code: 'permission-denied' });
  });
  it('Timestamp vai como ISO de 9 casas e volta Timestamp', () => {
    const t = new Timestamp(1765627200, 123456000);
    expect(paraOBanco({ a: t })).toEqual({ a: '2025-12-13T12:00:00.123456000Z' });
    const volta = doBanco({ a: '2025-12-13T12:00:00.123456000Z', b: '2025-12-13T12:00:00.123Z' });
    expect(volta.a).toBeInstanceOf(Timestamp);
    expect(volta.a.isEqual(t)).toBe(true);
    expect(volta.b).toBe('2025-12-13T12:00:00.123Z');
  });
  it('Date vira Timestamp e o valueOf ordena como o instante', () => {
    const d = new Date('2026-01-02T03:04:05.678Z');
    expect(paraOBanco(d)).toBe('2026-01-02T03:04:05.678000000Z');
    expect(timestampDoTexto(paraOBanco(d)).toMillis()).toBe(d.getTime());
    expect(Timestamp.fromMillis(1000) < Timestamp.fromMillis(2000)).toBe(true);
  });
  it('sentinelas viram as operações do lote', () => {
    expect(paraOBanco({ a: serverTimestamp(), b: increment(2), c: arrayUnion('x'), d: arrayRemove('y'), e: deleteField() }))
      .toEqual({ a: { __op: 'agora' }, b: { __op: 'somar', n: 2 }, c: { __op: 'incluir', itens: ['x'] },
        d: { __op: 'tirar', itens: ['y'] }, e: { __op: 'apagar' } });
  });
  it('undefined e sentinela dentro de lista são recusados, como no Firestore', () => {
    expect(() => paraOBanco({ a: undefined })).toThrow(/undefined/);
    expect(() => paraOBanco({ a: [serverTimestamp()] })).toThrow();
  });
  it('a coleção vira a tabela', () => {
    expect(tabelaDaColecao(['artifacts', 'h1', 'public', 'data', 'stronix_leads'])).toEqual({ tabela: 'leads', academia: 'h1' });
    expect(tabelaDaColecao(['tenants'])).toEqual({ tabela: 'academias', academia: null });
    expect(tabelaDaColecao(['artifacts', 'h1', 'public', 'data', 'stronix_comissao_fechamentos', '2026-11', 'pessoas']))
      .toEqual({ tabela: 'comissao_fechamento_pessoas', academia: 'h1' });
    expect(tabelaDaColecao(['tickets'])).toBeNull();
  });
});

describe('leitura', () => {
  it('consulta vira o pedido do acoes.ler e os documentos voltam no formato do app', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { name: 'Ana', status: 'Novo', createdAt: '2026-12-01T10:00:00.000000000Z' });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { name: 'Beto', status: 'Perda' });
    const q = query(base(db, 'stronix_leads'), where('status', 'in', ['Novo']), where('createdAt', '>=', new Date('2026-11-01T00:00:00Z')),
      orderBy('createdAt', 'desc'), limit(10));
    const snap = await getDocs(q);
    expect(falso.chamadas.at(-1)).toEqual({ nome: 'ler', p: {
      caminho: 'artifacts/h1/public/data/stronix_leads',
      filtros: [{ campo: 'status', op: 'in', valor: ['Novo'] },
        { campo: 'createdAt', op: '>=', valor: '2026-11-01T00:00:00.000000000Z' }],
      ordem: [{ campo: 'createdAt', dir: 'desc' }], limite: 10 } });
    expect(snap.size).toBe(1);
    expect(snap.docs[0].id).toBe('L1');
    expect(snap.docs[0].data().createdAt).toBeInstanceOf(Timestamp);
    expect(snap.docs[0].ref.path).toBe('artifacts/h1/public/data/stronix_leads/L1');
    expect(snap.metadata.fromCache).toBe(false);
  });
  it('getDoc de documento que existe e que não existe', async () => {
    const { falso, db } = montar();
    falso.porFora('tenants/h1', { nome: 'H1' });
    const s = await getDoc(doc(db, 'tenants', 'h1'));
    expect(s.exists()).toBe(true);
    expect(s.get('nome')).toBe('H1');
    const n = await getDoc(doc(db, 'tenants', 'h2'));
    expect(n.exists()).toBe(false);
    expect(n.data()).toBeUndefined();
  });
  it('documentId in leva os ids', async () => {
    const { falso, db } = montar();
    await getDocs(query(base(db, 'stronix_leads'), where(documentId(), 'in', ['A', doc(base(db, 'stronix_leads'), 'B')])));
    expect(falso.chamadas.at(-1).p.filtros).toEqual([{ campo: '__name__', op: 'in', valor: ['A', 'B'] }]);
  });
  it('startAfter com o último documento lido leva os valores da ordem e o id', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { n: 2 });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L3', { n: 3 });
    const q = query(base(db, 'stronix_leads'), orderBy('n'), limit(2));
    const p1 = await getDocs(q);
    const p2 = await getDocs(query(q, startAfter(p1.docs.at(-1))));
    expect(falso.chamadas.at(-1).p.depois).toEqual({ id: 'L2', valores: [2] });
    expect(p2.docs.map((d) => d.id)).toEqual(['L3']);
  });
  it('contagem e soma pelo acoes.agregar', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_titulos/T1', { status: 'aberto', valorCentavos: 100 });
    falso.porFora('artifacts/h1/public/data/stronix_titulos/T2', { status: 'aberto', valorCentavos: 50 });
    const q = query(base(db, 'stronix_titulos'), where('status', '==', 'aberto'));
    expect((await getCountFromServer(q)).data().count).toBe(2);
    const r = await getAggregateFromServer(q, { total: sum('valorCentavos') });
    expect(r.data()).toEqual({ total: 150 });
    expect(falso.chamadas.at(-1).p).toEqual({ caminho: 'artifacts/h1/public/data/stronix_titulos',
      filtros: [{ campo: 'status', op: '==', valor: 'aberto' }], campos: { total: { op: 'sum', campo: 'valorCentavos' } } });
  });
  it('cache do aparelho não existe: getDocsFromCache falha (quem chama vai ao servidor)', async () => {
    const { db } = montar();
    await expect(getDocsFromCache(base(db, 'stronix_leads'))).rejects.toMatchObject({ code: 'unavailable' });
  });
  it('erro do banco vira o código do Firestore', async () => {
    const falso = bancoFalso({ recusar: () => true });
    const db = bancoCom(falso);
    await expect(getDocs(base(db, 'stronix_leads'))).rejects.toMatchObject({ code: 'permission-denied' });
  });
});

describe('gravação', () => {
  it('setDoc, merge, updateDoc com campo dentro de mapa e FieldPath, deleteDoc', async () => {
    const { falso, db } = montar();
    const ref = doc(base(db, 'stronix_leads'), 'L1');
    await setDoc(ref, { name: 'Ana', a: { b: 1 }, quando: serverTimestamp() });
    await setDoc(ref, { tags: ['x'] }, { merge: true });
    await updateDoc(ref, { 'a.c': 2, interactionsCount: increment(1) });
    await updateDoc(ref, new FieldPath('trilhas', 'pro.fessor'), { n: 1 });
    expect(falso.chamadas.at(-1).p).toEqual([{ tipo: 'update', caminho: ref.path,
      campos: [{ c: ['trilhas', 'pro.fessor'], v: { n: 1 } }] }]);
    const s = await getDoc(ref);
    expect(s.data()).toMatchObject({ name: 'Ana', a: { b: 1, c: 2 }, tags: ['x'], interactionsCount: 1, trilhas: { 'pro.fessor': { n: 1 } } });
    expect(s.data().quando).toBeInstanceOf(Timestamp);
    await deleteDoc(ref);
    expect((await getDoc(ref)).exists()).toBe(false);
  });
  it('addDoc cria com id novo e não sobrescreve', async () => {
    const { falso, db } = montar();
    const ref = await addDoc(base(db, 'stronix_interactions'), { type: 'note' });
    expect(ref.id).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(falso.chamadas.at(-1).p[0].tipo).toBe('create');
  });
  it('writeBatch grava tudo num lote só', async () => {
    const { falso, db } = montar();
    const b = writeBatch(db);
    b.set(doc(base(db, 'stronix_leads'), 'L1'), { a: 1 });
    b.update(doc(base(db, 'stronix_leads'), 'L1'), { b: 2 });
    b.delete(doc(base(db, 'stronix_leads'), 'L9'));
    await b.commit();
    expect(falso.chamadas.filter((c) => c.nome === 'lote')).toHaveLength(1);
    expect(falso.chamadas.at(-1).p.map((o) => o.tipo)).toEqual(['set', 'update', 'delete']);
    expect(() => b.set(doc(base(db, 'stronix_leads'), 'L2'), {})).toThrow();
  });
});

describe('transação', () => {
  it('grava com a versão do que leu e confere o que só leu', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { n: 5 });
    const r1 = doc(base(db, 'stronix_leads'), 'L1');
    const r2 = doc(base(db, 'stronix_leads'), 'L2');
    const r3 = doc(base(db, 'stronix_leads'), 'L3');
    const v = await runTransaction(db, async (t) => {
      const a = await t.get(r1);
      await t.get(r2);
      const c = await t.get(r3);
      t.update(r1, { n: a.data().n + 1 });
      if (!c.exists()) t.set(r3, { n: 0 });
      return 'feito';
    });
    expect(v).toBe('feito');
    const lote = falso.chamadas.at(-1).p;
    expect(lote.map((o) => [o.tipo, o.caminho.split('/').pop(), o.quando?.existe])).toEqual([
      ['conferir', 'L2', true], ['update', 'L1', true], ['set', 'L3', false]]);
    expect(lote[1].quando.versao).toMatch(/Z$/);
    expect((await getDoc(r1)).data().n).toBe(2);
  });
  it('se alguém mudou no meio, roda a função de novo com o valor novo', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    const ref = doc(base(db, 'stronix_leads'), 'L1');
    let vezes = 0;
    await runTransaction(db, async (t) => {
      const s = await t.get(ref);
      vezes += 1;
      if (vezes === 1) falso.porFora(ref.path, { n: 10 });
      t.update(ref, { n: s.data().n + 1 });
    });
    expect(vezes).toBe(2);
    expect((await getDoc(ref)).data().n).toBe(11);
  });
  it('desiste depois de 5 tentativas com aborted', async () => {
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    const ref = doc(base(db, 'stronix_leads'), 'L1');
    await expect(runTransaction(db, async (t) => {
      await t.get(ref);
      falso.porFora(ref.path, { n: Math.random() });
      t.update(ref, { n: 0 });
    })).rejects.toMatchObject({ code: 'aborted' });
  });
  it('erro da função sobe sem tentar de novo, e ler depois de gravar é recusado', async () => {
    const { db } = montar();
    const ref = doc(base(db, 'stronix_leads'), 'L1');
    await expect(runTransaction(db, async () => { throw new Error('minha'); })).rejects.toThrow('minha');
    await expect(runTransaction(db, async (t) => { t.set(ref, {}); await t.get(ref); })).rejects.toMatchObject({ code: 'invalid-argument' });
  });
});

describe('onSnapshot', () => {
  it('entrega a primeira leitura, lê de novo quando a tabela muda e para no unsubscribe', async () => {
    vi.useFakeTimers();
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    const vistos = [];
    const parar = onSnapshot(query(base(db, 'stronix_leads'), orderBy('n')), (s) => vistos.push(s.docs.map((d) => d.data().n)));
    await vi.runAllTimersAsync();
    expect(vistos).toEqual([[1]]);
    expect([...falso.assinaturas][0]).toMatchObject({ tabela: 'leads', academia: 'h1' });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { n: 2 });
    await vi.runAllTimersAsync();
    expect(vistos).toEqual([[1], [1, 2]]);
    // Aviso sem mudança de verdade não entrega de novo.
    [...falso.assinaturas][0].cb.mudou();
    await vi.runAllTimersAsync();
    expect(vistos).toHaveLength(2);
    parar();
    expect(falso.assinaturas.size).toBe(0);
  });
  it('a própria gravação aparece na hora, sem esperar o tempo real', async () => {
    vi.useFakeTimers();
    const falso = bancoFalso();
    falso.assinar = () => () => {}; // tempo real mudo
    const db = bancoCom(falso);
    const ref = doc(base(db, 'stronix_leads'), 'L1');
    const vistos = [];
    onSnapshot(ref, (s) => vistos.push(s.exists() ? s.data().n : null));
    await vi.runAllTimersAsync();
    await setDoc(ref, { n: 7 });
    await vi.runAllTimersAsync();
    expect(vistos).toEqual([null, 7]);
  });
  it('aceita observador e, no erro, chama o error e para', async () => {
    vi.useFakeTimers();
    const falso = bancoFalso({ recusar: (nome) => nome === 'ler' });
    const db = bancoCom(falso);
    const error = vi.fn();
    onSnapshot(base(db, 'stronix_leads'), { next: vi.fn(), error });
    await vi.runAllTimersAsync();
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ code: 'permission-denied' }));
    expect(falso.assinaturas.size).toBe(0);
  });
  it('docChanges diz o que entrou, mudou e saiu', async () => {
    vi.useFakeTimers();
    const { falso, db } = montar();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 1 });
    falso.porFora('artifacts/h1/public/data/stronix_leads/L2', { n: 2 });
    const mudancas = [];
    onSnapshot(base(db, 'stronix_leads'), (s) => mudancas.push(s.docChanges().map((c) => `${c.type}:${c.doc.id}`)));
    await vi.runAllTimersAsync();
    falso.porFora('artifacts/h1/public/data/stronix_leads/L1', { n: 9 });
    falso.docs.delete('artifacts/h1/public/data/stronix_leads/L2');
    falso.porFora('artifacts/h1/public/data/stronix_leads/L3', { n: 3 });
    await vi.runAllTimersAsync();
    expect(mudancas).toEqual([['added:L1', 'added:L2'], ['modified:L1', 'added:L3', 'removed:L2']]);
  });
});
