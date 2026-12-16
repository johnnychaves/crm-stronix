// O "firebase/firestore" da STRONIX Gestão: a mesma API que o app usa hoje, falando
// com o banco da Gestão no Supabase (etapa 4, passo 3, parte 3 do plano da divisão:
// https://claude.ai/artifact/1LgyLPWsJGMCXkFoqRwRih).
//
// No build da Gestão o vite.config.js troca o import de 'firebase/firestore' por este
// arquivo, e nenhum dos arquivos do app muda. O Stronilead continua no Firestore.
//
// Leitura pelo acoes.ler e acoes.agregar (a RLS decide o que cada um vê); gravação
// pelo acoes.lote (as regras de gravação decidem). O onSnapshot lê, ouve o tempo
// real da tabela e lê de novo quando ela muda. A transação guarda a versão de cada
// documento lido e grava com a condição; se alguém mudou no meio, tenta de novo,
// como o Firestore.
//
// Diferenças conhecidas: não há cache no aparelho nem gravação fora do ar (o
// fromCache é sempre false e o getDocsFromCache falha); a tela só vê a própria
// gravação quando o banco responde; coleções fora da Gestão (tickets, flags) dão
// 'invalid-argument'; o startAfter só aceita o último documento lido.
import {
  CollectionReference, DocumentReference, DocumentSnapshot, Query, QueryDocumentSnapshot, QuerySnapshot,
  collection, doc, documentId, FieldPath, limit, orderBy, pedidoDe, query, startAfter, where,
} from './referencias.js';
import {
  arrayRemove, arrayUnion, deleteField, ErroDoBanco, erroDoBanco, increment, paraOBanco, Sentinela,
  serverTimestamp, Timestamp,
} from './valores.js';
import { tabelaDaColecao } from './caminhos.js';

export {
  arrayRemove, arrayUnion, collection, CollectionReference, deleteField, doc, documentId, DocumentReference,
  DocumentSnapshot, FieldPath, increment, limit, orderBy, Query, QueryDocumentSnapshot, QuerySnapshot, query,
  serverTimestamp, startAfter, Timestamp, where,
};
export const FirestoreError = ErroDoBanco;

// ---------------------------------------------------------------- o banco e o transporte

class Banco {
  constructor(app, transporte) {
    this.app = app;
    this.type = 'firestore';
    this._transporte = transporte;
    this._ouvintes = new Set();
  }
  get transporte() {
    if (!this._transporte) {
      const fabrica = Banco.fabrica;
      if (!fabrica) throw new ErroDoBanco('failed-precondition', 'O banco da Gestão não foi configurado.');
      this._transporte = fabrica(this.app);
    }
    return this._transporte;
  }
}
// Quem monta o transporte de verdade (transporteSupabase.js) se registra aqui.
Banco.fabrica = null;
export function definirTransporte(fabrica) { Banco.fabrica = fabrica; }

let padrao = null;
export function initializeFirestore(app) {
  padrao = new Banco(app);
  return padrao;
}
export function getFirestore(app) { return padrao ?? initializeFirestore(app); }
// Banco com um transporte dado (testes).
export function bancoCom(transporte) { return new Banco(null, transporte); }

// O cache do aparelho não existe aqui: as opções só são aceitas.
export const persistentLocalCache = (o = {}) => ({ kind: 'persistent', ...o });
export const persistentMultipleTabManager = () => ({ kind: 'multiTab' });
export const persistentSingleTabManager = () => ({ kind: 'singleTab' });
export const memoryLocalCache = () => ({ kind: 'memory' });

async function rpc(banco, nome, params) {
  try {
    return await banco.transporte.rpc(nome, params);
  } catch (e) {
    throw erroDoBanco(e);
  }
}

// ---------------------------------------------------------------- leitura

const docRef = (banco, caminho) => doc(banco, caminho);

async function lerDocs(alvo) {
  const r = await rpc(alvo.firestore, 'ler', pedidoDe(alvo));
  return r?.docs ?? [];
}

export async function getDoc(ref) {
  const [bruto] = await lerDocs(ref);
  return new DocumentSnapshot(ref, bruto ?? null);
}
export const getDocFromServer = getDoc;
export async function getDocFromCache() {
  throw new ErroDoBanco('unavailable', 'O banco da Gestão não guarda cache no aparelho.');
}

function snapshotDaConsulta(alvo, brutos, anteriores) {
  const col = alvo instanceof Query ? alvo._col : alvo;
  const docs = brutos.map((b) => new QueryDocumentSnapshot(doc(col, b.id), b));
  return new QuerySnapshot(alvo, docs, anteriores);
}
export async function getDocs(alvo) {
  return snapshotDaConsulta(alvo, await lerDocs(alvo));
}
export const getDocsFromServer = getDocs;
export async function getDocsFromCache() {
  throw new ErroDoBanco('unavailable', 'O banco da Gestão não guarda cache no aparelho.');
}

export const count = () => ({ op: 'count' });
export const sum = (campo) => ({ op: 'sum', campo: campo instanceof FieldPath ? campo.toString() : campo });
export const average = () => { throw new ErroDoBanco('unimplemented', 'average não existe no banco da Gestão.'); };

export async function getAggregateFromServer(alvo, campos) {
  const { caminho, filtros } = pedidoDe(alvo);
  const r = await rpc(alvo.firestore, 'agregar', { caminho, ...(filtros ? { filtros } : {}), campos });
  const dados = {};
  for (const k of Object.keys(campos)) dados[k] = Number(r?.[k] ?? 0);
  return { data: () => ({ ...dados }) };
}
export const getAggregate = getAggregateFromServer;
export const getCountFromServer = (alvo) => getAggregateFromServer(alvo, { count: count() });

// ---------------------------------------------------------------- gravação

// Campos de um update: o mapa com chaves "a.b" ou a lista (campo, valor, campo, valor...).
function camposDoUpdate(args) {
  const pares = [];
  if (args.length === 1 && args[0] && typeof args[0] === 'object' && !(args[0] instanceof FieldPath)) {
    for (const [k, v] of Object.entries(args[0])) pares.push([k.split('.'), v]);
  } else {
    if (args.length % 2 !== 0) throw new ErroDoBanco('invalid-argument', 'updateDoc com campo sem valor.');
    for (let i = 0; i < args.length; i += 2) {
      const c = args[i];
      pares.push([c instanceof FieldPath ? c.partes : String(c).split('.'), args[i + 1]]);
    }
  }
  return pares.map(([c, v]) => ({ c, v: paraOBanco(v, c.join('.')) }));
}

const opSet = (ref, dados, opcoes) => {
  if (opcoes?.mergeFields) throw new ErroDoBanco('unimplemented', 'mergeFields não existe no banco da Gestão.');
  return { tipo: 'set', caminho: ref.path, dados: paraOBanco(dados), ...(opcoes?.merge ? { merge: true } : {}) };
};
const opUpdate = (ref, args) => ({ tipo: 'update', caminho: ref.path, campos: camposDoUpdate(args) });
const opDelete = (ref) => ({ tipo: 'delete', caminho: ref.path });

async function gravar(banco, ops) {
  if (!ops.length) return null;
  const r = await rpc(banco, 'lote', ops);
  avisarGravacao(banco, ops);
  return r;
}

export async function setDoc(ref, dados, opcoes) { await gravar(ref.firestore, [opSet(ref, dados, opcoes)]); }
export async function updateDoc(ref, ...args) { await gravar(ref.firestore, [opUpdate(ref, args)]); }
export async function deleteDoc(ref) { await gravar(ref.firestore, [opDelete(ref)]); }
export async function addDoc(col, dados) {
  const ref = doc(col);
  await gravar(col.firestore, [{ ...opSet(ref, dados), tipo: 'create' }]);
  return ref;
}

class WriteBatch {
  constructor(banco) { this._banco = banco; this._ops = []; this._feito = false; }
  _livre() { if (this._feito) throw new ErroDoBanco('failed-precondition', 'Lote já gravado.'); }
  set(ref, dados, opcoes) { this._livre(); this._ops.push(opSet(ref, dados, opcoes)); return this; }
  update(ref, ...args) { this._livre(); this._ops.push(opUpdate(ref, args)); return this; }
  delete(ref) { this._livre(); this._ops.push(opDelete(ref)); return this; }
  async commit() { this._livre(); this._feito = true; await gravar(this._banco, this._ops); }
}
export const writeBatch = (banco) => new WriteBatch(banco);

// A transação: lê com a versão e grava tudo de uma vez com a condição de que nada
// do que foi lido mudou. Se mudou ('mudou' do banco), roda a função de novo, até
// 5 vezes, como o Firestore.
class Transaction {
  constructor(banco) { this._banco = banco; this._lidos = new Map(); this._ops = []; }
  async get(ref) {
    if (!(ref instanceof DocumentReference)) throw new ErroDoBanco('invalid-argument', 'A transação só lê documentos.');
    if (this._ops.length) throw new ErroDoBanco('invalid-argument', 'A transação lê tudo antes de gravar.');
    const snap = await getDoc(ref);
    if (!this._lidos.has(ref.path)) this._lidos.set(ref.path, { existe: snap.exists(), versao: snap._versao });
    return snap;
  }
  set(ref, dados, opcoes) { this._ops.push(opSet(ref, dados, opcoes)); return this; }
  update(ref, ...args) { this._ops.push(opUpdate(ref, args)); return this; }
  delete(ref) { this._ops.push(opDelete(ref)); return this; }
  _lote() {
    const quando = (caminho) => {
      const l = this._lidos.get(caminho);
      return l ? { existe: l.existe, ...(l.existe ? { versao: l.versao } : {}) } : null;
    };
    const comCondicao = new Set();
    const ops = this._ops.map((op) => {
      const q = comCondicao.has(op.caminho) ? null : quando(op.caminho);
      if (!q) return op;
      comCondicao.add(op.caminho);
      return { ...op, quando: q };
    });
    for (const caminho of this._lidos.keys()) {
      if (!comCondicao.has(caminho)) ops.unshift({ tipo: 'conferir', caminho, quando: quando(caminho) });
    }
    return ops;
  }
}

const TENTATIVAS = 5;
export async function runTransaction(banco, fn, opcoes = {}) {
  const max = Math.max(1, opcoes.maxAttempts ?? TENTATIVAS);
  let ultimo = null;
  for (let i = 0; i < max; i += 1) {
    const t = new Transaction(banco);
    const resultado = await fn(t);
    const ops = t._lote();
    // Só leitura: nada a gravar, mas o que foi lido ainda precisa valer.
    try {
      if (t._ops.length) await gravar(banco, ops);
      else if (ops.length) await rpc(banco, 'lote', ops);
      return resultado;
    } catch (e) {
      const erro = erroDoBanco(e);
      if (erro.code !== 'aborted' || !t._lidos.size) throw erro;
      ultimo = erro;
    }
  }
  throw new ErroDoBanco('aborted', 'A transação desistiu: o documento mudou em todas as tentativas.', ultimo);
}

// ---------------------------------------------------------------- tempo real

const ESPERA_MS = 120;

function tabelaDe(alvo) {
  const segs = alvo instanceof DocumentReference ? alvo._segs.slice(0, -1)
    : (alvo instanceof Query ? alvo._col : alvo)._segs;
  return tabelaDaColecao(segs);
}

// Gravação daqui: quem ouve a mesma tabela lê de novo na hora, sem esperar o tempo real.
function avisarGravacao(banco, ops) {
  const tabelas = new Set();
  for (const op of ops) {
    const t = tabelaDaColecao(op.caminho.split('/').slice(0, -1));
    if (t) tabelas.add(t.tabela);
  }
  for (const o of banco._ouvintes) if (tabelas.has(o.tabela)) o.mudou();
}

const assinaturaDe = (brutos) => JSON.stringify(brutos.map((b) => [b.id, b.versao]));

export function onSnapshot(alvo, ...args) {
  if (args[0] && typeof args[0] === 'object' && !('next' in args[0]) && !('error' in args[0])) args.shift(); // opções
  const obs = typeof args[0] === 'function' ? { next: args[0], error: args[1] } : (args[0] ?? {});
  const banco = alvo.firestore;
  const ehDoc = alvo instanceof DocumentReference;
  const t = tabelaDe(alvo);
  let vivo = true;
  let lendo = false;
  let deNovo = false;
  let timer = null;
  let ultima = null;
  let anteriores = null;
  let parar = null;

  const ouvinte = { tabela: t?.tabela, mudou: () => agendar(0) };

  function encerrar() {
    vivo = false;
    clearTimeout(timer);
    banco._ouvintes.delete(ouvinte);
    try { parar?.(); } catch { /* noop */ }
  }

  async function ler() {
    if (!vivo) return;
    if (lendo) { deNovo = true; return; }
    lendo = true;
    try {
      const brutos = await lerDocs(alvo);
      if (!vivo) return;
      const assinatura = assinaturaDe(brutos);
      if (assinatura !== ultima) {
        ultima = assinatura;
        if (ehDoc) obs.next?.(new DocumentSnapshot(alvo, brutos[0] ?? null));
        else {
          const snap = snapshotDaConsulta(alvo, brutos, anteriores);
          anteriores = snap.docs;
          obs.next?.(snap);
        }
      }
    } catch (e) {
      if (!vivo) return;
      encerrar();
      if (obs.error) obs.error(erroDoBanco(e));
      else console.error('onSnapshot', e);
      return;
    } finally {
      lendo = false;
    }
    if (deNovo) { deNovo = false; agendar(0); }
  }

  function agendar(ms = ESPERA_MS) {
    if (!vivo) return;
    clearTimeout(timer);
    timer = setTimeout(ler, ms);
  }

  if (t) {
    banco._ouvintes.add(ouvinte);
    try {
      parar = banco.transporte.assinar?.(t, { mudou: () => agendar(), voltou: () => agendar(0) }) ?? null;
    } catch (e) {
      queueMicrotask(() => { if (vivo) { encerrar(); obs.error?.(erroDoBanco(e)); } });
      return encerrar;
    }
  }
  ler();
  return encerrar;
}

// O SDK tem estas; o app não usa, mas um import não pode quebrar o build.
export const refEqual = (a, b) => a?.path === b?.path && a?.type === b?.type;
export const queryEqual = (a, b) => JSON.stringify(pedidoDe(a)) === JSON.stringify(pedidoDe(b));
export const terminate = async () => {};
export const enableNetwork = async () => {};
export const disableNetwork = async () => {};
export const waitForPendingWrites = async () => {};
export const clearIndexedDbPersistence = async () => {};
export const connectFirestoreEmulator = () => {};
export { Sentinela as FieldValue, docRef as _docRef };
