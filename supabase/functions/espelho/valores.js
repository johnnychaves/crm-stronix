// Converte um documento da API REST do Firestore na linha de espelho.documentos,
// no mesmo formato da carga inicial: datas em ISO com 9 casas de nanossegundo,
// referência como caminho relativo, geoponto como { latitude, longitude },
// bytes em base64. Puro, sem import de pacote.

import { colunasDoCaminho, motivoDeExclusao } from './regras.js';

const RAIZ = /^projects\/[^/]+\/databases\/[^/]+\/documents\/?/;

// O Postgres recusa \u0000 em jsonb; a carga inicial tirava do mesmo jeito.
function texto(s) {
  let t = s.includes('\u0000') ? s.split('\u0000').join('') : s;
  if (typeof t.isWellFormed === 'function' && !t.isWellFormed()) t = t.toWellFormed();
  return t;
}

// "2026-12-03T10:00:00.12Z" → "2026-12-03T10:00:00.120000000Z"
export function isoNove(ts) {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(ts || '');
  if (!m) return ts ?? null;
  if (m[3] !== 'Z') return isoNove(new Date(ts).toISOString());
  return `${m[1]}.${(m[2] || '').padEnd(9, '0')}Z`;
}

export function caminhoRelativo(nome) {
  return nome.replace(RAIZ, '');
}

export function valor(v) {
  if (v == null) return null;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return texto(v.stringValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) {
    const n = Number(v.integerValue);
    return Number.isSafeInteger(n) ? n : v.integerValue;
  }
  if ('doubleValue' in v) {
    const n = Number(v.doubleValue); // NaN e Infinity viram texto, como o JSON da exportação
    return Number.isFinite(n) ? n : String(v.doubleValue);
  }
  if ('timestampValue' in v) return isoNove(v.timestampValue);
  if ('referenceValue' in v) return texto(caminhoRelativo(v.referenceValue));
  if ('geoPointValue' in v) {
    return { latitude: v.geoPointValue.latitude ?? 0, longitude: v.geoPointValue.longitude ?? 0 };
  }
  if ('bytesValue' in v) return v.bytesValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor);
  if ('mapValue' in v) return campos(v.mapValue.fields);
  return null;
}

export function campos(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[texto(k)] = valor(v);
  return out;
}

// Devolve { linha } ou { excluido } ou { erro }.
export function linhaDoDocumento(doc) {
  const seg = caminhoRelativo(doc?.name || '').split('/').filter(Boolean);
  if (seg.length < 2 || seg.length % 2 === 1) return { erro: 'caminho' };
  const motivo = motivoDeExclusao(seg);
  if (motivo) return { excluido: motivo };
  return {
    linha: {
      ...colunasDoCaminho(seg),
      dados: campos(doc.fields),
      criado_em: doc.createTime ? isoNove(doc.createTime) : null,
      atualizado_em: doc.updateTime ? isoNove(doc.updateTime) : null,
    },
  };
}
