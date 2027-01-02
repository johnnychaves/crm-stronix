// A camada de dados do STRONIX Fit no Financeiro. Como o _coachDados.js, é o único
// arquivo destas ações que conhece o Firestore. Na migração para o Supabase,
// troca-se este arquivo.
import { admin, adminDb } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { idDoTituloFit, montarTituloFit } from '../src/lib/financeiro/fit.js';

// Um pagamento, numa transação que relê o título e o cadastro do aluno. O id é
// fixo, então o mesmo pagamento de novo (o Coach repete enquanto não ouve a
// resposta) só regrava o mesmo título.
export function gravarPagamentoFit(tenantId, pago) {
  const titulo = colecaoDaAcademia(tenantId, 'stronix_titulos').doc(idDoTituloFit(pago.pagamento));
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(titulo);
    const atual = snap.exists ? snap.data() : null;
    const leadId = pago.leadId ?? atual?.leadId ?? null;
    const leadSnap = leadId ? await tx.get(colecaoDaAcademia(tenantId, 'stronix_leads').doc(leadId)) : null;
    const lead = leadSnap?.exists ? leadSnap.data() : null;
    tx.set(titulo, montarTituloFit({ tenantId, pago, atual, lead, carimbo: admin.firestore.FieldValue.serverTimestamp() }));
  });
}
