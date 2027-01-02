// Grava um campo do Contexto comercial da ficha. O patch vem de
// buildContextPatch (só o campo). A troca de consultor passa pelo mesmo caminho
// do cadastro completo: nota na linha do tempo e patch do lead no MESMO batch
// (logInteraction), com o carimbo que o sino de quem recebeu lê depois.
// As etiquetas, com o valor da abertura (`from`), gravam só a diferença
// (tagsDiff): a lista inteira apagaria a etiqueta que outra aba gravou com o
// editor aberto. As regras do Firestore não olham as etiquetas, e o professor
// nunca chega aqui (a ficha pede CADASTRO_EDITAR).
import { arrayRemove, arrayUnion, doc, getDoc, updateDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { appId, LEADS_PATH } from './firebase.js';
import { logInteractions } from './interactions.js';
import { comprovantesParaTrocarDono, parcelasParaTrocarDono } from './financeiro/titulosWrites.js';
import { hasModule, MODULES } from './modules.js';
import { buildContextPatch, tagsDiff } from './contextPatch.js';
import { ownerChangeFor, ownerChangeNote } from './clientRegistration.js';
import { registroDoConsultor } from './registro.js';
import { gravarRegistro } from './registroWrites.js';

export async function saveContextField({ db, lead: aberto, appUser, field, value, from, usersList = [], professores = [] }) {
  const ref = doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, aberto.id);
  // O histórico de professor e o "de A para B" da troca de dono saem do lead
  // relido: com o da abertura, uma troca feita em outra aba sumia do histórico
  // e a nota dizia o dono errado (review de 02/12/2026).
  // shortcut: leitura logo antes de gravar, não transação; sobra uma janela de
  // milissegundos. Se aparecer, trocar por runTransaction.
  const lido = field === 'professorId' || field === 'consultantId' ? await getDoc(ref) : null;
  const lead = lido?.exists() ? { ...aberto, ...lido.data(), id: aberto.id } : aberto;
  const patch = buildContextPatch(field, value, { usersList, professores, lead });
  if (!patch) return { ok: false, change: null };

  if (field === 'tags' && Array.isArray(from)) {
    const { added, removed } = tagsDiff(from, patch.tags);
    if (!added.length && !removed.length) return { ok: true, change: null };
    const batch = writeBatch(db);
    if (removed.length) batch.update(ref, { tags: arrayRemove(...removed) });
    if (added.length) batch.update(ref, { tags: arrayUnion(...added) });
    await batch.commit();
    return { ok: true, change: null };
  }

  if (field === 'consultantId') {
    const change = ownerChangeFor(lead, patch);
    // Escolher quem já é o responsável não muda nada: nem nota, nem carimbo.
    if (!change) return { ok: true, change: null };
    // As parcelas do lead acompanham o dono (perfis de acesso, PR 5), no mesmo
    // lote: a regra confere o dono novo pelo getAfter do lead.
    const financeiroOn = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
    const parcelas = financeiroOn ? await parcelasParaTrocarDono(db, lead.id, patch.consultantAuthUid ?? null) : [];
    const comprovantes = financeiroOn ? await comprovantesParaTrocarDono(db, lead.id, patch.consultantAuthUid ?? null) : [];
    await logInteractions(
      db, lead, appUser,
      [{ text: ownerChangeNote(change), type: 'status_change' }],
      {
        ...patch,
        consultantChangedAt: serverTimestamp(),
        consultantChangedByName: appUser?.name || null,
        consultantChangedByAuthUid: appUser?.authUid || null,
        // Sem isto a troca pela ficha herdaria o lote da última transferência, e
        // o sino a contaria dentro dele.
        consultantChangedLote: null,
      },
      (batch) => {
        for (const ref of [...parcelas, ...comprovantes]) batch.update(ref, { donoAuthUid: patch.consultantAuthUid ?? null });
        // Registro geral (Stronix 2.0): a troca, com o de antes e o de depois.
        gravarRegistro(batch, db, appUser, registroDoConsultor({
          lead, appUser, deNome: lead.consultantName, paraNome: change.toName, parcelas: parcelas.length,
        }));
      },
    );
    return { ok: true, change };
  }

  await updateDoc(ref, patch);
  return { ok: true, change: null };
}
