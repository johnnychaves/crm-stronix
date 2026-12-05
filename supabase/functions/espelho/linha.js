// Documento do Firestore (REST) → linha de espelho.documentos, igual à carga inicial.

import { colunasDoCaminho, motivoDeExclusao } from './caminhos.js';
import { campos, isoNove, valor } from './valores.js';

const META_CRIADO = /^_{1,2}(create|created|criado)_?(time|at|em)?_{0,2}$/i;
const META_ATUALIZADO = /^_{1,2}(update|updated|atualizado)_?(time|at|em)?_{0,2}$/i;

function dataMeta(v) {
  const n = valor(v);
  return typeof n === 'string' && !Number.isNaN(Date.parse(n)) ? n : null;
}

export function linhaDoDoc(doc) {
  if (motivoDeExclusao(doc.seg)) return null;
  const resto = {};
  let criado = null;
  let atualizado = null;
  for (const [k, v] of Object.entries(doc.fields || {})) {
    if (META_CRIADO.test(k)) criado = dataMeta(v);
    else if (META_ATUALIZADO.test(k)) atualizado = dataMeta(v);
    else resto[k] = v;
  }
  return {
    ...colunasDoCaminho(doc.seg),
    dados: campos(resto),
    criado_em: criado ?? (doc.createTime ? isoNove(doc.createTime) : null),
    atualizado_em: atualizado ?? (doc.updateTime ? isoNove(doc.updateTime) : null),
  };
}
