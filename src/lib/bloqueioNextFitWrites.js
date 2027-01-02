// O Liberar do bloqueio que veio da Next Fit: apaga a marca do lead e deixa uma
// linha na linha do tempo. Uma transação que relê o lead, para duas pessoas não
// liberarem o mesmo cliente duas vezes. Como no Financeiro, não conta como
// contato: não mexe em lastInteractionAt nem em interactionsCount.
import { collection, deleteField, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, INTERACTIONS_PATH, LEADS_PATH } from './firebase.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from './leads.js';
import { bloqueioNextFitDe, TEXTO_DO_LIBERAR } from './bloqueioNextFit.js';

export const JA_LIBERADO = 'Esse cliente já foi liberado.';

export async function liberarBloqueioNextFit({ db, lead, appUser }) {
  const base = ['artifacts', appId, 'public', 'data'];
  const ref = doc(db, ...base, LEADS_PATH, lead.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? { id: lead.id, ...snap.data() } : null;
    if (!bloqueioNextFitDe(atual)) throw Object.assign(new Error(JA_LIBERADO), { code: 'ja-liberado' });
    tx.update(ref, { bloqueioNextFit: deleteField() });
    tx.set(doc(collection(db, ...base, INTERACTIONS_PATH)), {
      leadId: lead.id,
      consultantName: appUser?.name || null,
      ...getInteractionSecurityFields(atual, appUser),
      actorId: appUser?.id || null,
      actorAuthUid: appUser?.authUid || null,
      text: TEXTO_DO_LIBERAR,
      type: FINANCEIRO_TYPE,
      createdAt: serverTimestamp(),
    });
  });
}
