// Valor do Firestore (formato da API REST) para o JSON guardado no espelho.
// Tem de sair igual ao que a carga inicial gravou, senão a conferência acusa
// diferença: data em ISO com 9 casas, referência como caminho relativo,
// ponto geográfico como { latitude, longitude }, bytes em base64.

const PREFIXO_REF = /^projects\/[^/]+\/databases\/[^/]+\/documents\//;

export function texto(s) {
  let t = s.includes('\u0000') ? s.replaceAll('\u0000', '') : s;
  if (typeof t.isWellFormed === 'function' && !t.isWellFormed()) t = t.toWellFormed();
  return t;
}

// "2026-12-03T22:55:44.123456Z" -> "2026-12-03T22:55:44.123456000Z"
export function isoNove(ts) {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(ts);
  if (!m) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().replace(/\.(\d{3})Z$/, '.$1000000Z');
  }
  return `${m[1]}.${(m[2] || '').padEnd(9, '0')}Z`;
}

export function valor(v) {
  if (v == null || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) {
    const n = Number(v.doubleValue);
    return Number.isFinite(n) ? n : null;
  }
  if ('timestampValue' in v) return isoNove(v.timestampValue);
  if ('stringValue' in v) return texto(v.stringValue);
  if ('bytesValue' in v) return v.bytesValue;
  if ('referenceValue' in v) return texto(v.referenceValue.replace(PREFIXO_REF, ''));
  if ('geoPointValue' in v) {
    const g = v.geoPointValue || {};
    return { latitude: g.latitude ?? 0, longitude: g.longitude ?? 0 };
  }
  if ('arrayValue' in v) return (v.arrayValue?.values || []).map(valor);
  if ('mapValue' in v) return campos(v.mapValue?.fields);
  return null;
}

export function campos(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[texto(k)] = valor(v);
  return out;
}

// JSON com as chaves em ordem, para comparar documentos sem ligar para a ordem.
export function canonico(v) {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}
