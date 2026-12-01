import { describe, it, expect } from 'vitest';
import { criarBanco } from './_catracaBanco.js';

// O banco falso da rota da catraca precisa se comportar como o firebase-admin
// no que os testes da rota confiam.
describe('banco falso da catraca', () => {
  it("where('==') não casa documento sem o campo, nem com null, como o Firestore", async () => {
    const b = criarBanco();
    b.semear('col/com-null', { x: null });
    b.semear('col/sem-campo', { y: 1 });
    const comNull = await b.adminDb.collection('col').where('x', '==', null).get();
    expect(comNull.docs.map((d) => d.id)).toEqual(['com-null']);
  });

  it('o update da transação funde os campos, recusa documento inexistente e conta as gravações por caminho', async () => {
    const b = criarBanco();
    b.semear('col/a', { nome: 'Ana', x: 1 });
    await b.adminDb.runTransaction(async (tx) => { tx.update(b.adminDb.collection('col').doc('a'), { x: 2 }); });
    expect(b.ler('col/a')).toEqual({ nome: 'Ana', x: 2 });
    expect(b.gravacoesEm('col/a')).toBe(1);
    expect(b.gravacoesEm('col/b')).toBe(0);
    await expect(b.adminDb.runTransaction(async (tx) => { tx.update(b.adminDb.collection('col').doc('b'), { x: 1 }); }))
      .rejects.toThrow(/NOT_FOUND/);
  });
});

describe('FieldValue.delete() no banco falso', () => {
  it('apaga o campo no set com merge e no update, mesmo dentro de um mapa', async () => {
    const b = criarBanco();
    const apagar = b.admin.firestore.FieldValue.delete;
    b.semear('col/a', { nome: 'Ana', fica: 1, m: { x: 1, y: 2 } });
    await b.adminDb.collection('col').doc('a').set({ nome: apagar(), m: { x: apagar() } }, { merge: true });
    expect(b.ler('col/a')).toEqual({ fica: 1, m: { y: 2 } });
    await b.adminDb.collection('col').doc('a').update({ fica: apagar() });
    expect(b.ler('col/a')).toEqual({ m: { y: 2 } });
  });

  it('no set sem merge é recusado, como no firebase-admin', async () => {
    const b = criarBanco();
    const apagar = b.admin.firestore.FieldValue.delete;
    await expect(b.adminDb.collection('col').doc('a').set({ nome: apagar() })).rejects.toThrow(/delete/);
  });
});
