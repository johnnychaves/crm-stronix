// O Firestore do Admin SDK na língua do banco da Gestão no Supabase (etapa 4,
// passo 3, parte 4 do plano da divisão: https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih).
//
// Com BANCO=supabase, o _firebaseAdmin.js entrega isto no lugar do admin.firestore(),
// e as funções da api/ não mudam. Fala com o acoes.ler, o acoes.agregar e o
// acoes.lote pela API do Supabase com a chave service_role: o servidor lê tudo e
// grava sem as regras de gravação (como o Admin SDK passa por cima do firestore.rules).
//
// Diferenças conhecidas para o Admin SDK:
//   - consulta dentro da transação só segura os documentos que voltaram (um
//     documento novo que passaria no filtro não faz a transação tentar de novo);
//   - select() devolve o documento inteiro;
//   - startAfter só com o último documento lido;
//   - coleções fora das tabelas da Gestão dão erro (código 3, caminho-desconhecido).
import { doBanco, paraOBanco, Sentinela, Timestamp, timestampDoTexto } from '../src/data/supabase/valores.js';

// Códigos gRPC, como os do Admin SDK.
export const CODIGO = Object.freeze({
  INVALID_ARGUMENT: 3, NOT_FOUND: 5, ALREADY_EXISTS: 6, PERMISSION_DENIED: 7, FAILED_PRECONDITION: 9,
  ABORTED: 10, UNIMPLEMENTED: 12, UNAVAILABLE: 14,
});
const POR_ERRO = {
  'sem-permissao': CODIGO.PERMISSION_DENIED,
  'outra-academia': CODIGO.PERMISSION_DENIED,
  'so-leitura': CODIGO.PERMISSION_DENIED,
  'nao-existe': CODIGO.NOT_FOUND,
  'ja-existe': CODIGO.ALREADY_EXISTS,
  mudou: CODIGO.FAILED_PRECONDITION,
  'valor-invalido': CODIGO.INVALID_ARGUMENT,
  'lote-invalido': CODIGO.INVALID_ARGUMENT,
  'caminho-desconhecido': CODIGO.INVALID_ARGUMENT,
  'consulta-invalida': CODIGO.INVALID_ARGUMENT,
};
function erro(code, message, details) {
  return Object.assign(new Error(message), { code, details: details ?? message });
}
function doBancoErro(e) {
  if (typeof e?.code === 'number') return e;
  const code = POR_ERRO[e?.message] ?? CODIGO.UNAVAILABLE;
  return erro(code, `${code} ${e?.message || 'banco indisponível'}`, e?.message);
}

const NOME = '__name__';
const partes = (caminho) => String(caminho).split('/').filter(Boolean);

// O transporte de verdade: a API REST do Supabase.
export function transporteRest({ url, chave, fetch: f = globalThis.fetch }) {
  if (!url || !chave) throw erro(CODIGO.UNAVAILABLE, 'Banco da Gestão sem SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY.');
  return {
    async rpc(nome, p) {
      const r = await f(`${url.replace(/\/$/, '')}/rest/v1/rpc/${nome}`, {
        method: 'POST',
        headers: {
          apikey: chave, authorization: `Bearer ${chave}`, 'content-type': 'application/json',
          'content-profile': 'acoes', accept: 'application/json',
        },
        body: JSON.stringify(nome === 'lote' ? { p_ops: p } : { p }),
      });
      const corpo = await r.json().catch(() => null);
      if (!r.ok) throw new Error(corpo?.message || `http ${r.status}`);
      return corpo;
    },
  };
}

// ---------------------------------------------------------------- valores

function paraGravar(v, onde) {
  try {
    return paraOBanco(v, onde);
  } catch (e) {
    throw erro(CODIGO.INVALID_ARGUMENT, e.message);
  }
}

export const FieldValue = Object.freeze({
  serverTimestamp: () => new Sentinela('agora'),
  delete: () => new Sentinela('apagar'),
  increment: (n) => new Sentinela('somar', { n }),
  arrayUnion: (...itens) => new Sentinela('incluir', { itens }),
  arrayRemove: (...itens) => new Sentinela('tirar', { itens }),
});
export { Timestamp };

// ---------------------------------------------------------------- snapshots

class DocumentSnapshot {
  constructor(ref, bruto) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = bruto != null;
    this._bruto = bruto ?? null;
    this._versao = bruto?.versao ?? null;
    this.updateTime = this._versao ? timestampDoTexto(this._versao) : undefined;
    this.readTime = Timestamp.now();
  }
  data() { return this._bruto ? doBanco(this._bruto.dados) : undefined; }
  get(campo) {
    if (!this._bruto) return undefined;
    const nome = String(campo);
    if (nome === NOME) return this.id;
    return nome.split('.').reduce((v, k) => (v == null ? undefined : v[k]), this.data());
  }
}

class QuerySnapshot {
  constructor(query, docs) {
    this.query = query;
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
    this.readTime = Timestamp.now();
  }
  forEach(fn, thisArg) { this.docs.forEach(fn, thisArg); }
}

// ---------------------------------------------------------------- referências e consultas

class Query {
  constructor(banco, segs, q = { filtros: [], ordem: [], limite: null, depois: null }) {
    this._banco = banco;
    this._segs = segs;
    this._q = q;
    this.firestore = banco;
  }
  _com(mudar) {
    const q = { ...this._q, filtros: [...this._q.filtros], ordem: [...this._q.ordem] };
    mudar(q);
    return new Query(this._banco, this._segs, q);
  }
  where(campo, op, valor) { return this._com((q) => q.filtros.push({ campo: String(campo), op, valor })); }
  orderBy(campo, dir = 'asc') { return this._com((q) => q.ordem.push({ campo: String(campo), dir })); }
  limit(n) { return this._com((q) => { q.limite = n; }); }
  startAfter(...valores) { return this._com((q) => { q.depois = valores; }); }
  select() { return this; }
  _pedido() {
    const q = this._q;
    const p = { caminho: this._segs.join('/') };
    if (q.filtros.length) {
      p.filtros = q.filtros.map((f) => ({
        campo: f.campo, op: f.op,
        valor: f.campo === NOME
          ? (Array.isArray(f.valor) ? f.valor.map((x) => x?.id ?? x) : (f.valor?.id ?? f.valor))
          : paraGravar(f.valor, f.campo),
      }));
    }
    if (q.ordem.length) p.ordem = q.ordem;
    if (q.limite != null) p.limite = q.limite;
    if (q.depois) {
      const [s] = q.depois;
      if (!(s instanceof DocumentSnapshot) || q.depois.length !== 1) {
        throw erro(CODIGO.UNIMPLEMENTED, 'startAfter no banco da Gestão só aceita o último documento lido.');
      }
      p.depois = { id: s.id, valores: q.ordem.map((o) => paraGravar(o.campo === NOME ? s.id : s.get(o.campo) ?? null, o.campo)) };
    }
    return p;
  }
  async _docs() {
    const r = await this._banco._rpc('ler', this._pedido());
    return (r?.docs ?? []).map((b) => new DocumentSnapshot(new DocumentReference(this._banco, [...this._segs, b.id]), b));
  }
  async get() { return new QuerySnapshot(this, await this._docs()); }
  count() {
    return {
      get: async () => {
        const { caminho, filtros } = this._pedido();
        const r = await this._banco._rpc('agregar', { caminho, ...(filtros ? { filtros } : {}), campos: { count: { op: 'count' } } });
        const n = Number(r?.count ?? 0);
        return { data: () => ({ count: n }) };
      },
    };
  }
}

class CollectionReference extends Query {
  constructor(banco, segs) {
    super(banco, segs);
    this.id = segs[segs.length - 1];
    this.path = segs.join('/');
  }
  get parent() { return this._segs.length > 1 ? new DocumentReference(this._banco, this._segs.slice(0, -1)) : null; }
  doc(id) { return new DocumentReference(this._banco, [...this._segs, ...(id == null ? [idNovo()] : partes(id))]); }
  async add(dados) {
    const ref = this.doc();
    await ref.create(dados);
    return ref;
  }
}

class DocumentReference {
  constructor(banco, segs) {
    if (segs.length % 2 !== 0) throw erro(CODIGO.INVALID_ARGUMENT, 'Caminho de documento com número ímpar de partes.');
    this._banco = banco;
    this._segs = segs;
    this.id = segs[segs.length - 1];
    this.path = segs.join('/');
    this.type = 'document';
    this.firestore = banco;
  }
  get parent() { return new CollectionReference(this._banco, this._segs.slice(0, -1)); }
  collection(c) { return new CollectionReference(this._banco, [...this._segs, ...partes(c)]); }
  async get() {
    const r = await this._banco._rpc('ler', { caminho: this.path });
    return new DocumentSnapshot(this, r?.docs?.[0] ?? null);
  }
  async set(dados, opcoes) { await this._banco._lote([opSet(this, dados, opcoes)]); }
  async create(dados) { await this._banco._lote([opCreate(this, dados)]); }
  async update(...args) { await this._banco._lote([opUpdate(this, args)]); }
  async delete(precondicao) { await this._banco._lote([opDelete(this, precondicao)]); }
}

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function idNovo() {
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) id += ID_CHARS[b % ID_CHARS.length];
  return id;
}

// ---------------------------------------------------------------- operações

const ehPrecondicao = (x) => x && typeof x === 'object' && !(x instanceof Sentinela)
  && (Object.keys(x).length === 0 || 'lastUpdateTime' in x || 'exists' in x) && Object.keys(x).every((k) => k === 'lastUpdateTime' || k === 'exists');

function quandoDa(precondicao) {
  if (!precondicao) return null;
  const q = {};
  if ('exists' in precondicao) q.existe = !!precondicao.exists;
  if (precondicao.lastUpdateTime) { q.existe = true; q.versao = precondicao.lastUpdateTime.toIso9?.() ?? paraGravar(precondicao.lastUpdateTime); }
  return Object.keys(q).length ? q : null;
}

function opSet(ref, dados, opcoes) {
  if (opcoes?.mergeFields) throw erro(CODIGO.UNIMPLEMENTED, 'mergeFields não existe no banco da Gestão.');
  return { tipo: 'set', caminho: ref.path, dados: paraGravar(dados, 'documento'), ...(opcoes?.merge ? { merge: true } : {}) };
}
const opCreate = (ref, dados) => ({ tipo: 'create', caminho: ref.path, dados: paraGravar(dados, 'documento') });
function opUpdate(ref, args) {
  let precondicao = null;
  const pares = [];
  if (args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    if (args.length > 2) throw erro(CODIGO.INVALID_ARGUMENT, 'update com argumentos demais.');
    if (args[1]) precondicao = args[1];
    for (const [k, v] of Object.entries(args[0])) pares.push([k.split('.'), v]);
  } else {
    const lista = [...args];
    if (lista.length % 2 === 1 && ehPrecondicao(lista[lista.length - 1])) precondicao = lista.pop();
    if (lista.length % 2 !== 0) throw erro(CODIGO.INVALID_ARGUMENT, 'update com campo sem valor.');
    for (let i = 0; i < lista.length; i += 2) {
      const c = lista[i];
      pares.push([Array.isArray(c?.segments) ? c.segments : String(c).split('.'), lista[i + 1]]);
    }
  }
  const op = { tipo: 'update', caminho: ref.path, campos: pares.map(([c, v]) => ({ c, v: paraGravar(v, c.join('.')) })) };
  const q = quandoDa(precondicao);
  return q ? { ...op, quando: q } : op;
}
function opDelete(ref, precondicao) {
  const q = quandoDa(precondicao);
  return { tipo: 'delete', caminho: ref.path, ...(q ? { quando: q } : {}) };
}

class WriteBatch {
  constructor(banco) { this._banco = banco; this._ops = []; }
  set(ref, dados, opcoes) { this._ops.push(opSet(ref, dados, opcoes)); return this; }
  create(ref, dados) { this._ops.push(opCreate(ref, dados)); return this; }
  update(ref, ...args) { this._ops.push(opUpdate(ref, args)); return this; }
  delete(ref, precondicao) { this._ops.push(opDelete(ref, precondicao)); return this; }
  async commit() { await this._banco._lote(this._ops); return []; }
}

class Transaction {
  constructor(banco) { this._banco = banco; this._lidos = new Map(); this._ops = []; }
  _guardar(snap) {
    if (!this._lidos.has(snap.ref.path)) this._lidos.set(snap.ref.path, { existe: snap.exists, versao: snap._versao });
    return snap;
  }
  async get(alvo) {
    if (this._ops.length) throw erro(CODIGO.INVALID_ARGUMENT, 'A transação lê tudo antes de gravar.');
    if (alvo instanceof DocumentReference) return this._guardar(await alvo.get());
    const snap = await alvo.get();
    snap.docs.forEach((d) => this._guardar(d));
    return snap;
  }
  async getAll(...refs) {
    const lista = refs.filter((r) => r instanceof DocumentReference);
    return Promise.all(lista.map((r) => this.get(r)));
  }
  set(ref, dados, opcoes) { this._ops.push(opSet(ref, dados, opcoes)); return this; }
  create(ref, dados) { this._ops.push(opCreate(ref, dados)); return this; }
  update(ref, ...args) { this._ops.push(opUpdate(ref, args)); return this; }
  delete(ref, precondicao) { this._ops.push(opDelete(ref, precondicao)); return this; }
  _lote() {
    const condicao = (c) => {
      const l = this._lidos.get(c);
      return l ? { existe: l.existe, ...(l.existe ? { versao: l.versao } : {}) } : null;
    };
    const comCondicao = new Set();
    const ops = this._ops.map((op) => {
      if (op.quando || comCondicao.has(op.caminho)) return op;
      const q = condicao(op.caminho);
      if (!q) return op;
      comCondicao.add(op.caminho);
      return { ...op, quando: q };
    });
    for (const c of this._lidos.keys()) if (!comCondicao.has(c)) ops.unshift({ tipo: 'conferir', caminho: c, quando: condicao(c) });
    return ops;
  }
}

// ---------------------------------------------------------------- o banco

class Banco {
  constructor(transporte) { this._transporte = transporte; }
  async _rpc(nome, p) {
    try {
      return await this._transporte.rpc(nome, p);
    } catch (e) {
      throw doBancoErro(e);
    }
  }
  // O 'mudou' de um update com lastUpdateTime é FAILED_PRECONDITION, como no Admin
  // SDK; dentro da transação, o runTransaction tenta de novo.
  async _lote(ops) {
    if (!ops.length) return null;
    return this._rpc('lote', ops);
  }
  collection(c) {
    const segs = partes(c);
    if (segs.length % 2 !== 1) throw erro(CODIGO.INVALID_ARGUMENT, 'Caminho de coleção com número par de partes.');
    return new CollectionReference(this, segs);
  }
  doc(c) { return new DocumentReference(this, partes(c)); }
  batch() { return new WriteBatch(this); }
  async getAll(...refs) {
    return Promise.all(refs.filter((r) => r instanceof DocumentReference).map((r) => r.get()));
  }
  collectionGroup() { throw erro(CODIGO.UNIMPLEMENTED, 'collectionGroup não existe no banco da Gestão.'); }
  async runTransaction(fn, opcoes = {}) {
    const max = Math.max(1, opcoes.maxAttempts ?? 5);
    let ultimo = null;
    for (let i = 0; i < max; i += 1) {
      const t = new Transaction(this);
      const resultado = await fn(t);
      const ops = t._lote();
      try {
        if (ops.length) await this._rpc('lote', ops);
        return resultado;
      } catch (e) {
        if (e.details !== 'mudou' || !t._lidos.size) throw e;
        ultimo = e;
      }
    }
    throw erro(CODIGO.ABORTED, '10 ABORTED: a transação desistiu, o documento mudou em todas as tentativas.', ultimo?.details);
  }
}

export function bancoDaGestao(transporte) { return new Banco(transporte); }
export function bancoDaGestaoDoAmbiente(env = process.env) {
  return new Banco(transporteRest({ url: env.SUPABASE_URL, chave: env.SUPABASE_SERVICE_ROLE_KEY }));
}
