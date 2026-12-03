// src/lib/agenda/regra.js
// A regra de agenda por modalidade, no plano (`agenda`) e no contrato vendido
// (`agendaRegra`, a cópia). Puro: só importa planos.js, que não importa nada.
import { planModalityIds } from '../planos.js';

export const AULAS_SEMANA_MAX = 14;
export const REPOSICOES_MAX = 99;
export const PERIODOS_REPOSICAO = Object.freeze({ SEMANA: 'semana', MES: 'mes', CONTRATO: 'contrato' });

const PERIODOS = Object.values(PERIODOS_REPOSICAO);
const vazio = (v) => v === null || v === undefined || String(v).trim() === '';
// Só número inteiro ou texto de dígitos (o que a gaveta guarda). Lixo do banco
// (true, [2], '0x2', '1e1') não vira número.
const inteiroEntre = (v, min, max) => {
  let n = null;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\s*\d+\s*$/.test(v)) n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
const ehObjeto = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// A regra de uma modalidade, normalizada, ou null quando ela não tem agenda.
export function regraDaModalidade(bruta) {
  const aulasSemana = inteiroEntre(bruta?.aulasSemana, 1, AULAS_SEMANA_MAX);
  if (aulasSemana == null) return null;
  const r = bruta.reposicoes;
  return {
    aulasSemana,
    noApp: bruta.noApp !== false,
    reposicoes: {
      quantidade: inteiroEntre(r?.quantidade, 0, REPOSICOES_MAX) ?? 0,
      periodo: PERIODOS.includes(r?.periodo) ? r.periodo : PERIODOS_REPOSICAO.MES,
    },
  };
}

// O mapa das modalidades COM agenda. A chave de modalidade que saiu do plano
// fica no documento e é ignorada aqui.
export function regraDeAgenda(plano, modalityIds = planModalityIds(plano)) {
  const agenda = ehObjeto(plano?.agenda) ? plano.agenda : {};
  const mapa = {};
  modalityIds.forEach((id) => {
    const regra = regraDaModalidade(agenda[id]);
    if (regra) mapa[id] = regra;
  });
  return mapa;
}

// O contrato vendido vale pela cópia, mesmo vazia; sem a chave, pelo plano de hoje.
export function agendaDoContrato(contrato, plano) {
  const copia = contrato?.agendaRegra;
  if (!ehObjeto(copia)) return regraDeAgenda(plano);
  const mapa = {};
  Object.keys(copia).forEach((id) => {
    const regra = regraDaModalidade(copia[id]);
    if (regra) mapa[id] = regra;
  });
  return mapa;
}

// O que a gaveta mostra: uma entrada por modalidade, com texto. O número em
// branco mantém o resto que estava gravado.
export function rascunhoDaAgenda(plano, modalityIds = planModalityIds(plano)) {
  const agenda = ehObjeto(plano?.agenda) ? plano.agenda : {};
  const rascunho = {};
  modalityIds.forEach((id) => {
    const b = ehObjeto(agenda[id]) ? agenda[id] : {};
    const regra = regraDaModalidade(b);
    rascunho[id] = {
      aulasSemana: regra ? String(regra.aulasSemana) : '',
      noApp: b.noApp !== false,
      reposicoes: String(inteiroEntre(b.reposicoes?.quantidade, 0, REPOSICOES_MAX) ?? 0),
      periodo: PERIODOS.includes(b.reposicoes?.periodo) ? b.reposicoes.periodo : PERIODOS_REPOSICAO.MES,
    };
  });
  return rascunho;
}

// O primeiro problema, na ordem das modalidades, ou null.
export function problemaDaAgenda(agenda, modalityIds) {
  for (const modalidadeId of modalityIds || []) {
    const e = agenda?.[modalidadeId];
    if (!e || vazio(e.aulasSemana)) continue;
    if (inteiroEntre(e.aulasSemana, 1, AULAS_SEMANA_MAX) == null) {
      return { field: 'agenda', campo: 'aulasSemana', modalidadeId, message: `As aulas por semana vão de 1 a ${AULAS_SEMANA_MAX}. Em branco é livre, sem agenda.` };
    }
    if (!vazio(e.reposicoes) && inteiroEntre(e.reposicoes, 0, REPOSICOES_MAX) == null) {
      return { field: 'agenda', campo: 'reposicoes', modalidadeId, message: `As reposições vão de 0 a ${REPOSICOES_MAX}.` };
    }
  }
  return null;
}

// O que vai para o plano: uma entrada por modalidade, null onde ficou em
// branco. O merge do setDoc só apaga o número antigo se a entrada for explícita.
export function agendaDoRascunho(agenda, modalityIds) {
  const saida = {};
  (modalityIds || []).forEach((id) => {
    const e = agenda?.[id] || {};
    saida[id] = {
      aulasSemana: inteiroEntre(e.aulasSemana, 1, AULAS_SEMANA_MAX),
      noApp: e.noApp !== false,
      reposicoes: {
        quantidade: inteiroEntre(e.reposicoes, 0, REPOSICOES_MAX) ?? 0,
        periodo: PERIODOS.includes(e.periodo) ? e.periodo : PERIODOS_REPOSICAO.MES,
      },
    };
  });
  return saida;
}

// "2 aulas por semana, 2 reposições por mês".
export function agendaTexto(regra) {
  if (!regra) return 'Livre, sem agenda';
  const { aulasSemana, reposicoes: { quantidade, periodo } } = regra;
  const aulas = `${aulasSemana} ${aulasSemana === 1 ? 'aula' : 'aulas'} por semana`;
  if (!quantidade) return `${aulas}, sem reposição`;
  const rep = `${quantidade} ${quantidade === 1 ? 'reposição' : 'reposições'}`;
  const quando = { semana: 'por semana', mes: 'por mês', contrato: 'no contrato' }[periodo];
  return `${aulas}, ${rep} ${quando}`;
}
