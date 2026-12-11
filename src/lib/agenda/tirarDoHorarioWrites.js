// Tirar alguém de um horário de aula experimental ou de visita pela Agenda
// diária (Johnny, 10/12/2026: "Não consigo remover a pessoa pela agenda
// diária"). É o Cancelou da Meta (DailyGoalView, handleOutcome) sem a marca do
// dia, para qualquer dia: o registro de stronix_aulas fecha como cancelado (a
// vaga em stronix_exp_vagas se libera sozinha, porque a regra deixa regravar a
// vaga de registro cancelado), o lead perde o agendamento quando ele é este
// (consumedFields) e, com o Stronix 2.0, a aula de freepass devolve a vaga e o
// lead passa para o compromisso pendente mais cedo (a conta do
// writeSlotAfterCancel). Tudo num lote, com a anotação na linha do tempo.
import { doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { appId, AULAS_PATH, FREEPASS_PATH, LEADS_PATH } from '../firebase.js';
import { AULA_STATUS, isAulaRecord } from '../aulas.js';
import { consumedFields } from '../outcomeCorrection.js';
import { slotPatchFor } from '../slotPatch.js';
import { logInteractions } from '../interactions.js';
import { freepassAfterAulas } from '../freepassAgendaWrites.js';
import { readLeadFreepasses } from '../freepassMetaWrites.js';
import { readLeadAulas } from '../freepassAgendaWrites.js';
import { activeFreepassesOf, freepassSummaryPatch, leadPointsTo, leadSlotFor } from '../visitante.js';

const ref = (db, path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);
const dataDe = (v) => (v instanceof Date ? v : v && typeof v.toDate === 'function' ? v.toDate() : v ? new Date(v) : null);
const dd = (n) => String(n).padStart(2, '0');

export const REGISTRO_MUDOU = 'REGISTRO_MUDOU';

// A frase da linha do tempo: "🚫 Aula experimental de 11/12 às 16:00 cancelada pela Agenda."
export function textoDoCancelamento(registro) {
  const at = dataDe(registro?.scheduledFor);
  const quando = at && !Number.isNaN(at.getTime()) ? ` de ${dd(at.getDate())}/${dd(at.getMonth() + 1)} às ${dd(at.getHours())}:${dd(at.getMinutes())}` : '';
  return isAulaRecord(registro)
    ? `🚫 Aula experimental${quando} cancelada pela Agenda.`
    : `🚫 Visita${quando} cancelada pela Agenda.`;
}

// O plano, puro: o que muda no lead e no freepass. `records` e `freepasses` são
// os do lead, lidos na hora. Recusa (null) o registro que já não está agendado.
export function planoParaTirar({ lead, registroId, records, freepasses, freepassOn, now = new Date() }) {
  const atual = (records || []).find((r) => r.id === registroId);
  if (!atual || atual.status !== AULA_STATUS.AGENDADA) return null;
  const depois = records.map((r) => (r.id === atual.id ? { ...r, status: AULA_STATUS.CANCELLED } : r));
  const aponta = leadPointsTo(lead, atual);
  const leadAfter = aponta ? { ...lead, ...consumedFields('cancelled', lead, now) } : lead;
  const freepass = freepassOn && atual.freepassId ? (freepasses || []).find((fp) => fp.id === atual.freepassId) : null;
  const after = freepass ? freepassAfterAulas({ freepass, records: depois }) : null;
  const todos = after ? freepasses.map((fp) => (fp.id === freepass.id ? after.freepass : fp)) : (freepasses || []);
  // O compromisso cancelado nunca volta, mesmo pelo horário.
  const slot = aponta && freepassOn
    ? leadSlotFor({ lead: leadAfter, records: depois.filter((r) => r.id !== atual.id && !leadPointsTo(lead, r)), freepasses: todos, now })
    : null;
  return {
    registro: atual,
    aponta,
    leadPatch: {
      ...(aponta ? consumedFields('cancelled', lead, now) : {}),
      ...(after ? freepassSummaryPatch(activeFreepassesOf(lead, todos, now), now) : {}),
      ...(slot ? slotPatchFor({ lead: leadAfter, record: slot, now }) : {}),
    },
    freepass: after ? { id: freepass.id, patch: after.patch } : null,
    slot,
  };
}

// Relê o lead, os registros e os freepass dele, e grava tudo num lote.
// Devolve { slot } (o compromisso para onde o lead foi, ou null).
// Os freepass só se leem com o Stronix 2.0: sem o módulo a regra de
// stronix_freepass recusa a leitura, e o Cancelar da Agenda caía inteiro.
export async function tirarDoHorario({ db, appUser, registro, freepassOn, now = new Date() }) {
  const snap = await getDoc(ref(db, LEADS_PATH, registro.leadId));
  if (!snap.exists()) { const e = new Error('lead sumiu'); e.code = REGISTRO_MUDOU; throw e; }
  const lead = { id: snap.id, ...snap.data() };
  const [records, freepasses] = await Promise.all([
    readLeadAulas(db, lead.id),
    freepassOn ? readLeadFreepasses(db, lead.id) : Promise.resolve([]),
  ]);
  const plano = planoParaTirar({ lead, registroId: registro.id, records, freepasses, freepassOn, now });
  if (!plano) { const e = new Error('registro mudou'); e.code = REGISTRO_MUDOU; throw e; }
  await logInteractions(db, lead, appUser, [{ text: textoDoCancelamento(plano.registro), type: 'note' }], plano.leadPatch, (batch) => {
    batch.update(ref(db, AULAS_PATH, plano.registro.id), { status: AULA_STATUS.CANCELLED, outcomeAt: serverTimestamp() });
    if (plano.freepass) batch.update(ref(db, FREEPASS_PATH, plano.freepass.id), plano.freepass.patch);
  });
  return { slot: plano.slot };
}
