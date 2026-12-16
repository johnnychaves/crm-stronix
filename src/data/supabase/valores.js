// Os valores do Firestore na língua do banco da Gestão (etapa 4, passo 3, parte 3
// do plano da divisão). Na ida, o que o app grava vira o JSON que o acoes.lote
// entende; na volta, o documento do banco vira o que o app lê hoje.
//
// O instante viaja como texto ISO com 9 casas ("2026-12-03T22:55:44.123456000Z"),
// como o espelho já grava. É essa a marca de um Timestamp: o texto que o app
// grava à mão sai do toISOString, com 3 casas, e continua texto.

const ISO9 = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.(\d{9})Z$/;

export class Timestamp {
  constructor(seconds, nanoseconds) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  static now() { return Timestamp.fromMillis(Date.now()); }
  static fromDate(d) { return Timestamp.fromMillis(d.getTime()); }
  static fromMillis(ms) {
    const seconds = Math.floor(ms / 1000);
    return new Timestamp(seconds, Math.round((ms - seconds * 1000) * 1e6));
  }
  toMillis() { return this.seconds * 1000 + this.nanoseconds / 1e6; }
  toDate() { return new Date(this.toMillis()); }
  isEqual(o) { return o instanceof Timestamp && o.seconds === this.seconds && o.nanoseconds === this.nanoseconds; }
  // Como no SDK: texto que ordena igual ao instante (para <, > e sort).
  valueOf() {
    const s = String(this.seconds + 1e11).padStart(12, '0');
    return `${s}.${String(this.nanoseconds).padStart(9, '0')}`;
  }
  toJSON() { return { seconds: this.seconds, nanoseconds: this.nanoseconds }; }
  toString() { return `Timestamp(seconds=${this.seconds}, nanoseconds=${this.nanoseconds})`; }
  toIso9() {
    const base = new Date(this.seconds * 1000).toISOString().slice(0, 19);
    return `${base}.${String(this.nanoseconds).padStart(9, '0')}Z`;
  }
}

export function timestampDoTexto(s) {
  const m = typeof s === 'string' ? ISO9.exec(s) : null;
  if (!m) return null;
  const ms = Date.parse(`${m[1]}Z`);
  if (Number.isNaN(ms)) return null;
  return new Timestamp(ms / 1000, Number(m[2]));
}

// serverTimestamp(), increment(), arrayUnion(), arrayRemove() e deleteField().
export class Sentinela {
  constructor(op, extra) { this.op = op; this.extra = extra; }
  isEqual(o) { return o instanceof Sentinela && o.op === this.op && JSON.stringify(o.extra) === JSON.stringify(this.extra); }
}
export const serverTimestamp = () => new Sentinela('agora');
export const increment = (n) => new Sentinela('somar', { n });
export const arrayUnion = (...itens) => new Sentinela('incluir', { itens });
export const arrayRemove = (...itens) => new Sentinela('tirar', { itens });
export const deleteField = () => new Sentinela('apagar');

export class ErroDoBanco extends Error {
  constructor(code, message, causa) {
    super(message);
    this.name = 'FirebaseError';
    this.code = code;
    this.causa = causa;
  }
}

const invalido = (onde) => new ErroDoBanco('invalid-argument', `Valor que o banco não guarda em ${onde}.`);

// Valor do app para o JSON do banco. Como o Firestore sem ignoreUndefinedProperties,
// undefined é recusado.
export function paraOBanco(v, onde = 'documento', { sentinelas = true } = {}) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw invalido(onde);
    return v;
  }
  if (v === undefined) throw new ErroDoBanco('invalid-argument', `Valor undefined em ${onde}.`);
  if (v instanceof Timestamp) return v.toIso9();
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) throw invalido(onde);
    return Timestamp.fromDate(v).toIso9();
  }
  if (v instanceof Sentinela) {
    if (!sentinelas) throw invalido(onde);
    if (v.op === 'somar') return { __op: 'somar', n: paraOBanco(v.extra.n, onde, { sentinelas: false }) };
    if (v.op === 'incluir' || v.op === 'tirar') {
      return { __op: v.op, itens: v.extra.itens.map((x) => paraOBanco(x, onde, { sentinelas: false })) };
    }
    return { __op: v.op };
  }
  if (v && typeof v === 'object' && typeof v.path === 'string' && v.type === 'document') return v.path;
  if (Array.isArray(v)) return v.map((x) => paraOBanco(x, onde, { sentinelas: false }));
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw invalido(onde);
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = paraOBanco(x, `${onde}.${k}`, { sentinelas });
    return out;
  }
  throw invalido(onde);
}

// Documento do banco para o app: texto ISO de 9 casas vira Timestamp.
export function doBanco(v) {
  if (typeof v === 'string') return timestampDoTexto(v) ?? v;
  if (Array.isArray(v)) return v.map(doBanco);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = doBanco(x);
    return out;
  }
  return v;
}

// O erro do banco (message da exceção) no código do Firestore que o app confere.
const CODIGOS = {
  'sem-permissao': ['permission-denied', 'Missing or insufficient permissions.'],
  'nao-existe': ['not-found', 'No document to update.'],
  'ja-existe': ['already-exists', 'Document already exists.'],
  mudou: ['aborted', 'O documento mudou durante a transação.'],
  'valor-invalido': ['invalid-argument', 'Valor que a coluna não aceita.'],
  'lote-invalido': ['invalid-argument', 'Gravação que o banco não entende.'],
  'caminho-desconhecido': ['invalid-argument', 'Coleção que não existe no banco da Gestão.'],
  'consulta-invalida': ['invalid-argument', 'Consulta que o banco não entende.'],
  'outra-academia': ['permission-denied', 'Missing or insufficient permissions.'],
  // Até a virada, a academia que o espelho copia do Firestore só se lê aqui.
  'so-leitura': ['permission-denied', 'Esta academia ainda grava no Firebase. No banco novo ela é só para olhar.'],
};
export function erroDoBanco(e) {
  if (e instanceof ErroDoBanco) return e;
  const msg = String(e?.message || '');
  const c = CODIGOS[msg];
  if (c) return new ErroDoBanco(c[0], c[1], e);
  if (e?.status === 401 || /jwt/i.test(msg)) return new ErroDoBanco('unauthenticated', 'Sessão sem token válido.', e);
  return new ErroDoBanco('unavailable', 'Não deu para falar com o banco.', e);
}
