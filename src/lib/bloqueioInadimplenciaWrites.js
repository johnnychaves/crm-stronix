// Liberar por alguns dias e bloquear de novo (bloqueioInadimplencia.js). Uma
// transação que relê o lead, com a linha na linha do tempo e no Registro geral
// (é por ele que o STRONIX Catraca fica sabendo e troca o aviso da recepção).
// Como o Financeiro, não conta como contato: não mexe em lastInteractionAt nem
// em interactionsCount.
import { collection, deleteField, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, INTERACTIONS_PATH, LEADS_PATH } from './firebase.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from './leads.js';
import { hojeEmBrasilia } from './financeiro/titulos.js';
import { dataTexto, montarRegistro } from './registro.js';
import { gravarRegistro } from './registroWrites.js';
import { LINHA_DO_REBLOQUEAR, liberacaoDe, linhaDaLiberacao, problemaDoLiberar } from './bloqueioInadimplencia.js';

const recusa = (code, texto) => Object.assign(new Error(texto), { code });

async function gravar({ db, lead, appUser, montar }) {
  const base = ['artifacts', appId, 'public', 'data'];
  const ref = doc(db, ...base, LEADS_PATH, lead.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw recusa('sumiu', 'Esse cliente não existe mais.');
    const atual = { id: lead.id, ...snap.data() };
    const { bloqueioLiberado, text, registro } = montar(atual);
    tx.update(ref, { bloqueioLiberado });
    tx.set(doc(collection(db, ...base, INTERACTIONS_PATH)), {
      leadId: lead.id,
      consultantName: appUser?.name || null,
      ...getInteractionSecurityFields(atual, appUser),
      actorId: appUser?.id || null,
      actorAuthUid: appUser?.authUid || null,
      text,
      type: FINANCEIRO_TYPE,
      createdAt: serverTimestamp(),
    });
    gravarRegistro(tx, db, appUser, montarRegistro({ leadId: lead.id, leadNome: atual.name ?? null, appUser, ...registro }));
  });
}

export async function liberarBloqueio({ db, lead, appUser, ate, motivo, hoje = hojeEmBrasilia() }) {
  const problema = problemaDoLiberar({ ate, motivo, hoje });
  if (problema) throw recusa('invalido', problema);
  await gravar({
    db,
    lead,
    appUser,
    montar: () => ({
      bloqueioLiberado: { ate, em: serverTimestamp(), motivo: motivo.trim(), porId: appUser?.id || null, porNome: appUser?.name || null },
      text: linhaDaLiberacao({ ate, motivo }),
      registro: { tipo: 'bloqueio_liberado', linhas: [{ rotulo: 'Liberado até', valor: dataTexto(ate) }], motivo: motivo.trim() },
    }),
  });
}

export async function bloquearDeNovo({ db, lead, appUser }) {
  await gravar({
    db,
    lead,
    appUser,
    montar: (atual) => {
      if (!liberacaoDe(atual)) throw recusa('ja-bloqueado', 'A liberação desse cliente já tinha saído.');
      return { bloqueioLiberado: deleteField(), text: LINHA_DO_REBLOQUEAR, registro: { tipo: 'bloqueio_voltou' } };
    },
  });
}
