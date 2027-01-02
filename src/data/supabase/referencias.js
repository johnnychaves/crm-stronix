// Referências, consultas e snapshots com a cara das do SDK do Firestore.
import { doBanco, ErroDoBanco, paraOBanco } from './valores.js';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function idNovo() {
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) id += ID_CHARS[b % ID_CHARS.length];
  return id;
}

const NOME = '__name__';
export class FieldPath {
  constructor(...partes) { this.partes = partes; }
  toString() { return this.partes.join('.'); }
  isEqual(o) { return o instanceof FieldPath && o.toString() === this.toString(); }
}
export const documentId = () => new FieldPath(NOME);
const nomeDoCampo = (f) => (f instanceof FieldPath ? f.toString() : String(f));

function partesDe(segmentos) {
  const out = [];
  for (const s of segmentos) {
    if (typeof s !== 'string' || !s) throw new ErroDoBanco('invalid-argument', 'Caminho com segmento vazio.');
    out.push(...s.split('/').filter(Boolean));
  }
  return out;
}

export class CollectionReference {
  constructor(firestore, segs) {
    this.firestore = firestore;
    this._segs = segs;
    this.type = 'collection';
    this.id = segs[segs.length - 1];
    this.path = segs.join('/');
    this._q = { filtros: [], ordem: [], limite: null, depois: null };
  }
  get parent() { return this._segs.length > 1 ? new DocumentReference(this.firestore, this._segs.slice(0, -1)) : null; }
  withConverter() { throw new ErroDoBanco('unimplemented', 'withConverter não existe no banco da Gestão.'); }
}

export class DocumentReference {
  constructor(firestore, segs) {
    this.firestore = firestore;
    this._segs = segs;
    this.type = 'document';
    this.id = segs[segs.length - 1];
    this.path = segs.join('/');
  }
  get parent() { return new CollectionReference(this.firestore, this._segs.slice(0, -1)); }
}

export class Query {
  constructor(col, q) {
    this.firestore = col.firestore;
    this._col = col;
    this._q = q;
    this.type = 'query';
  }
}

const bancoDe = (x) => (x?.firestore ?? x);

export function collection(pai, ...segmentos) {
  const base = pai instanceof DocumentReference ? pai._segs : [];
  const segs = [...base, ...partesDe(segmentos)];
  if (segs.length % 2 !== 1) throw new ErroDoBanco('invalid-argument', 'Caminho de coleção com número par de partes.');
  return new CollectionReference(bancoDe(pai), segs);
}

export function doc(pai, ...segmentos) {
  let base = [];
  if (pai instanceof CollectionReference) {
    base = pai._segs;
    if (segmentos.length === 0) segmentos = [idNovo()];
  }
  const segs = [...base, ...partesDe(segmentos)];
  if (segs.length % 2 !== 0) throw new ErroDoBanco('invalid-argument', 'Caminho de documento com número ímpar de partes.');
  return new DocumentReference(bancoDe(pai), segs);
}

export const where = (campo, op, valor) => ({ tipo: 'where', campo: nomeDoCampo(campo), op, valor });
export const orderBy = (campo, dir = 'asc') => ({ tipo: 'orderBy', campo: nomeDoCampo(campo), dir });
export const limit = (n) => ({ tipo: 'limit', n });
export const startAfter = (...valores) => ({ tipo: 'startAfter', valores });

export function query(base, ...restricoes) {
  const col = base instanceof Query ? base._col : base;
  const q = { ...base._q, filtros: [...base._q.filtros], ordem: [...base._q.ordem] };
  for (const r of restricoes.flat()) {
    if (!r) continue;
    if (r.tipo === 'where') q.filtros.push(r);
    else if (r.tipo === 'orderBy') q.ordem.push(r);
    else if (r.tipo === 'limit') q.limite = r.n;
    else if (r.tipo === 'startAfter') q.depois = r.valores;
    else throw new ErroDoBanco('unimplemented', 'Restrição de consulta que o banco da Gestão não tem.');
  }
  return new Query(col, q);
}

const valorDoFiltro = (f) => {
  if (f.campo !== NOME) return paraOBanco(f.valor, f.campo, { sentinelas: false });
  const id = (x) => (x instanceof DocumentReference ? x.id : x);
  return Array.isArray(f.valor) ? f.valor.map(id) : id(f.valor);
};

// O pedido do acoes.ler (e do acoes.agregar) para uma referência ou consulta.
export function pedidoDe(alvo) {
  if (alvo instanceof DocumentReference) return { caminho: alvo.path };
  const col = alvo instanceof Query ? alvo._col : alvo;
  const q = alvo._q;
  const p = { caminho: col.path };
  if (q.filtros.length) p.filtros = q.filtros.map((f) => ({ campo: f.campo, op: f.op, valor: valorDoFiltro(f) }));
  if (q.ordem.length) p.ordem = q.ordem.map((o) => ({ campo: o.campo, dir: o.dir }));
  if (q.limite != null) p.limite = q.limite;
  if (q.depois) {
    const [primeiro] = q.depois;
    if (!(primeiro instanceof DocumentSnapshot) || q.depois.length !== 1) {
      throw new ErroDoBanco('unimplemented', 'startAfter no banco da Gestão só aceita o último documento lido.');
    }
    p.depois = {
      id: primeiro.id,
      valores: q.ordem.map((o) => paraOBanco(o.campo === NOME ? primeiro.id : primeiro.get(o.campo) ?? null, o.campo, { sentinelas: false })),
    };
  }
  return p;
}

const META = Object.freeze({ fromCache: false, hasPendingWrites: false, isEqual: () => true });

export class DocumentSnapshot {
  constructor(ref, bruto) {
    this.ref = ref;
    this.id = ref.id;
    this.metadata = META;
    this._bruto = bruto;
    this._dados = bruto ? doBanco(bruto.dados) : undefined;
    this._versao = bruto?.versao ?? null;
  }
  exists() { return this._bruto != null; }
  // Uma cópia nova a cada chamada (quem mexe no objeto não mexe no snapshot).
  data() { return this._bruto ? doBanco(this._bruto.dados) : undefined; }
  get(campo) {
    if (this._dados === undefined) return undefined;
    const nome = nomeDoCampo(campo);
    if (nome === NOME) return this.id;
    return nome.split('.').reduce((v, k) => (v == null ? undefined : v[k]), this._dados);
  }
}
export class QueryDocumentSnapshot extends DocumentSnapshot {}

export class QuerySnapshot {
  constructor(alvo, docs, anteriores = null) {
    this.query = alvo;
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
    this.metadata = META;
    this._anteriores = anteriores;
  }
  forEach(fn, thisArg) { this.docs.forEach(fn, thisArg); }
  // Só o necessário: o que entrou, mudou ou saiu desde a última entrega.
  docChanges() {
    const antes = new Map((this._anteriores ?? []).map((d, i) => [d.id, { d, i }]));
    const out = [];
    this.docs.forEach((d, i) => {
      const a = antes.get(d.id);
      if (!a) out.push({ type: 'added', doc: d, oldIndex: -1, newIndex: i });
      else if (a.d._versao !== d._versao) out.push({ type: 'modified', doc: d, oldIndex: a.i, newIndex: i });
      antes.delete(d.id);
    });
    for (const { d, i } of antes.values()) out.push({ type: 'removed', doc: d, oldIndex: i, newIndex: -1 });
    return out;
  }
}
