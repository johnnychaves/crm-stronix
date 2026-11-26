import { admin } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';

// A ficha da equipe (stronix_equipe) pelo Admin SDK. Spec
// docs/superpowers/specs/2026-11-26-cadastro-da-equipe-design.md. Arquivo com
// prefixo `_`: utilitário, não conta no limite de funções da Vercel.
export const EQUIPE_PATH = 'stronix_equipe';
export const fichaRef = (tenantId, fichaId) => dataCollection(tenantId, EQUIPE_PATH).doc(fichaId);

// A ficha, quando existe nesta academia, ou null.
export async function fichaDaAcademia(tenantId, fichaId) {
  const snap = await fichaRef(tenantId, fichaId).get();
  return snap.exists ? { id: fichaId, ...(snap.data() || {}) } : null;
}

// Liga o login recém-criado à ficha e tira o convite pendente. Não derruba o
// aceite: a conta já existe, a lista junta o professor pelo professorId, e o
// gestor vê a pessoa sem acesso na ficha. Ficha apagada no meio do caminho não
// é recriada.
export async function ligarFichaAoLogin(tenantId, fichaId, userId) {
  try {
    if (!(await fichaDaAcademia(tenantId, fichaId))) return false;
    await fichaRef(tenantId, fichaId).set({
      userId,
      convite: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    return true;
  } catch (e) {
    console.error('equipe: ligar a ficha ao login', e?.message || e);
    return false;
  }
}
