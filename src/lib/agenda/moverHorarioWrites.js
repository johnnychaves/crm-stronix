// Mudar o horário de uma aula experimental ou de uma visita arrastando na
// Agenda diária (Johnny, 18/12/2026: "pegar um horário criado e arrastar para
// mudar o horário mudando de 15 em 15min"; proposta aprovada:
// https://claude.ai/artifact/2orkZeXBbQzWRWJxvSj8fX).
//
// Muda só o dia e a hora do registro de stronix_aulas: modalidade, unidade,
// professores e freepass ficam. As vagas do horário novo seguem o encaixe
// (encaixe.js, opção A: uma vaga de cada horário que o registro cruza pela
// duração; o horário cheio que a pessoa aceitou fica sem vaga), e as do horário
// antigo se liberam sozinhas, porque a regra de stronix_exp_vagas deixa regravar
// a vaga de registro que mudou de instante. O lead acompanha quando o
// agendamento dele é este registro; com o Stronix 2.0, o freepass reconta e o
// lead aponta para o compromisso pendente mais cedo (leadSlotFor), como no
// Remarcar do cartão do freepass (writeFreepassAulaMove). Tudo num lote, com a
// anotação na linha do tempo. Sem regra nova.
import { doc, getDoc } from 'firebase/firestore';
import { appId, AULAS_PATH, FREEPASS_PATH, LEADS_PATH } from '../firebase.js';
import { AULA_STATUS, isAulaRecord } from '../aulas.js';
import { slotPatchFor } from '../slotPatch.js';
import { logInteractions } from '../interactions.js';
import { freepassAfterAulas, readLeadAulas } from '../freepassAgendaWrites.js';
import { readLeadFreepasses } from '../freepassMetaWrites.js';
import { activeFreepassesOf, freepassSummaryPatch, leadPointsTo, leadSlotFor } from '../visitante.js';
import { conferirVaga, gravarVagaNoLote } from './horariosExpWrites.js';
import { TIPOS_DE_HORARIO } from './horariosExp.js';
import { planoDoEncaixe, vagasDoEncaixe } from './encaixe.js';

const ref = (db, path, id) => doc(db, 'artifacts', appId, 'public', 'data', path, id);
const dataDe = (v) => (v instanceof Date ? v : v && typeof v.toDate === 'function' ? v.toDate() : v ? new Date(v) : null);
const dd = (n) => String(n).padStart(2, '0');
const quando = (d) => `${dd(d.getDate())}/${dd(d.getMonth() + 1)} às ${dd(d.getHours())}:${dd(d.getMinutes())}`;

// Por que não deu para mudar (o `code` do erro que moverNoHorario lança).
export const MOVER_RECUSA = Object.freeze({
  MUDOU: 'REGISTRO_MUDOU', // o registro sumiu ou já não está agendado
  COMECOU: 'JA_COMECOU', // a aula ou a visita já começou
  PASSADO: 'HORA_PASSADA', // o horário novo já passou
  DESFECHO: 'TEM_DESFECHO', // o lead já marcou Compareceu ou Não compareceu
  MESMO: 'MESMO_HORARIO', // soltou no mesmo lugar
  ENCHEU: 'HORARIO_ENCHEU', // um horário cruzado encheu depois da confirmação
});

// A frase da linha do tempo: "🔁 Aula experimental mudou de 16/12 às 17:30 para 16/12 às 16:00, pela Agenda."
export function textoDaMudanca(registro, at) {
  const de = dataDe(registro?.scheduledFor);
  const o = isAulaRecord(registro) ? 'Aula experimental' : 'Visita';
  return de && !Number.isNaN(de.getTime())
    ? `🔁 ${o} mudou de ${quando(de)} para ${quando(at)}, pela Agenda.`
    : `🔁 ${o} mudou para ${quando(at)}, pela Agenda.`;
}

// O plano, puro: o que muda no registro, no lead e no freepass. `records` e
// `freepasses` são os do lead, lidos na hora. Devolve { recusa } quando não dá.
export function planoParaMover({ lead, registroId, at, records, freepasses, freepassOn, now = new Date() }) {
  const atual = (records || []).find((r) => r.id === registroId);
  if (!atual || atual.status !== AULA_STATUS.AGENDADA) return { recusa: MOVER_RECUSA.MUDOU };
  const de = dataDe(atual.scheduledFor);
  if (!de || Number.isNaN(de.getTime()) || de.getTime() <= now.getTime()) return { recusa: MOVER_RECUSA.COMECOU };
  if (!(at instanceof Date) || Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) return { recusa: MOVER_RECUSA.PASSADO };
  if (at.getTime() === de.getTime()) return { recusa: MOVER_RECUSA.MESMO };
  const aponta = leadPointsTo(lead, atual);
  // O desfecho do lead é deste agendamento: já se resolveu e não se move.
  if (aponta && lead?.appointmentOutcome) return { recusa: MOVER_RECUSA.DESFECHO };

  const movido = { ...atual, scheduledFor: at };
  const depois = records.map((r) => (r.id === atual.id ? movido : r));
  const freepass = freepassOn && atual.freepassId ? (freepasses || []).find((fp) => fp.id === atual.freepassId) : null;
  const after = freepass ? freepassAfterAulas({ freepass, records: depois }) : null;
  const todos = after ? freepasses.map((fp) => (fp.id === freepass.id ? after.freepass : fp)) : (freepasses || []);

  // O patch que faz o lead apontar para um registro. O que o registro não
  // guarda (a quantidade de aulas, que no Stronilead é o passe livre, e a
  // observação do agendamento) fica como estava quando é o mesmo agendamento.
  const patchPara = (record) => {
    const p = slotPatchFor({ lead, record, now });
    if (record.id === atual.id && aponta) {
      if (isAulaRecord(record)) p.trialClassesPlanned = lead.trialClassesPlanned ?? null;
      if ('nextFollowUpNote' in p) p.nextFollowUpNote = lead.nextFollowUpNote ?? null;
    }
    return p;
  };
  let slot = null;
  if (freepassOn) {
    const leadAfter = aponta ? { ...lead, appointmentScheduledFor: at } : lead;
    slot = leadSlotFor({ lead: leadAfter, records: depois, freepasses: todos, now }) || (aponta ? movido : null);
    // O lead que já aponta para o mais cedo (e não é o que mudou) fica como está.
    if (slot && slot.id !== atual.id && leadPointsTo(lead, slot)) slot = null;
  } else if (aponta) {
    slot = movido;
  }
  return {
    registro: atual,
    movido,
    aponta,
    leadPatch: {
      ...(after ? freepassSummaryPatch(activeFreepassesOf(lead, todos, now), now) : {}),
      ...(slot ? patchPara(slot) : {}),
    },
    freepass: after ? { id: freepass.id, patch: after.patch } : null,
    slot,
  };
}

const recusa = (code) => { const e = new Error(code); e.code = code; return e; };

// Relê o lead, os registros e os freepass dele, confere as vagas do horário
// novo e grava tudo num lote. `aceitos` são os ids dos horários cheios que a
// pessoa aceitou na confirmação ("Mudar assim mesmo"). `config` traz os
// horários e os catálogos da tela (horariosExperimental, horariosVisita,
// modalities, units). Os freepass só se leem com o Stronix 2.0 (sem o módulo a
// regra recusa a leitura).
export async function moverNoHorario({ db, appUser, registro, at, aceitos = [], freepassOn, config, now = new Date() }) {
  const snap = await getDoc(ref(db, LEADS_PATH, registro.leadId));
  if (!snap.exists()) throw recusa(MOVER_RECUSA.MUDOU);
  const lead = { id: snap.id, ...snap.data() };
  const [records, freepasses] = await Promise.all([
    readLeadAulas(db, lead.id),
    freepassOn ? readLeadFreepasses(db, lead.id) : Promise.resolve([]),
  ]);
  const plano = planoParaMover({ lead, registroId: registro.id, at, records, freepasses, freepassOn, now });
  if (plano.recusa) throw recusa(plano.recusa);

  const { horariosExperimental, horariosVisita, modalities, units } = config || {};
  const isAula = isAulaRecord(plano.registro);
  const tipo = isAula ? TIPOS_DE_HORARIO.AULA : TIPOS_DE_HORARIO.VISITA;
  const encaixe = planoDoEncaixe({
    horarios: isAula ? horariosExperimental : horariosVisita, tipo, at,
    modalidade: isAula ? plano.registro.modality : null, unidade: isAula ? null : plano.registro.unit,
    modalities, units,
  });
  const conferencias = await Promise.all((encaixe?.cruzados || []).map(async (c) => ({
    horario: c.horario, inicio: c.inicio,
    conferida: await conferirVaga({ db, horario: c.horario, inicio: c.inicio, inicioDoRegistro: at, aulaId: plano.registro.id, tipo, modalities, units }),
  })));
  const { vagas, encheu } = vagasDoEncaixe(conferencias, aceitos);
  if (encheu.length) { const e = recusa(MOVER_RECUSA.ENCHEU); e.horario = encheu[0]; throw e; }

  await logInteractions(db, lead, appUser, [{ text: textoDaMudanca(plano.registro, at), type: 'note' }], plano.leadPatch, (batch) => {
    batch.update(ref(db, AULAS_PATH, plano.registro.id), { scheduledFor: at });
    if (plano.freepass) batch.update(ref(db, FREEPASS_PATH, plano.freepass.id), plano.freepass.patch);
    for (const v of vagas) gravarVagaNoLote(batch, { db, horario: v.horario, inicio: at, n: v.n, aulaId: plano.registro.id, appUser });
  });
  return { slot: plano.slot, lead };
}

// O aviso de cada recusa, para a tela.
export function avisoDaMudanca(e) {
  switch (e?.code) {
    case MOVER_RECUSA.MUDOU: return 'Esse agendamento mudou enquanto você arrastava. Confira a Agenda.';
    case MOVER_RECUSA.COMECOU: return 'Esse horário já começou e não muda mais.';
    case MOVER_RECUSA.PASSADO: return 'Esse horário já passou. Escolha outro.';
    case MOVER_RECUSA.DESFECHO: return 'Esse agendamento já tem desfecho e não muda mais.';
    case MOVER_RECUSA.MESMO: return 'O horário continua o mesmo.';
    case MOVER_RECUSA.ENCHEU: return 'Um horário que a mudança cruza encheu enquanto você confirmava. Confira a Agenda.';
    case 'permission-denied': return 'Um horário que a mudança cruza acabou de ser ocupado. Confira a Agenda.';
    default: return 'Não foi possível mudar o horário.';
  }
}
