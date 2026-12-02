// Leituras dos perfis de acesso no servidor (spec 2026-12-01). As contas
// moram em src/lib/perfis.js; aqui só o que lê o Firestore.
import { adminDb, adminAuth } from './_firebaseAdmin.js';
import { dataCollection, usersCollection, resolveTargetVerdict, TARGET_OK, isTenantAdmin } from './_auth.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { PERFIS_PATH, PERFIL_MESSAGES, perfilDe, perfilPadraoDoPapel, copiaDoPerfil } from '../src/lib/perfis.js';

export const perfisCol = (tenantId) => dataCollection(tenantId, PERFIS_PATH);

// O perfil salvo ou, se ainda não foi salvo, o de fábrica. null quando não existe.
export async function lerPerfil(tenantId, perfilId) {
  const snap = await perfisCol(tenantId).doc(perfilId).get();
  return perfilDe(perfilId, snap.exists ? snap.data() : null);
}

// Os perfis salvos mais os de fábrica que ainda não foram salvos.
export async function perfisDaAcademia(tenantId) {
  const snap = await perfisCol(tenantId).get();
  const salvos = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const ids = new Set([...salvos.keys(), 'consultor', 'professor']);
  return [...ids].map((id) => perfilDe(id, salvos.get(id) ?? null)).filter(Boolean);
}

// A equipe inteira da academia, com a ref de cada cadastro.
export async function equipeDaAcademia(tenantId) {
  const snap = await usersCollection(tenantId).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id, ref: d.ref }));
}

// A cópia de quem entra no papel sem perfil escolhido: a do perfil padrão,
// salvo pela academia ou de fábrica. Ninguém entra sem perfil (decisão 4). Só
// o gestor fica sem cópia (null): o perfil dele é fixo.
export async function copiaPadraoDoPapel(tenantId, role) {
  const id = perfilPadraoDoPapel(role);
  return id ? copiaDoPerfil(await lerPerfil(tenantId, id)) : null;
}

// Gestor da academia com o Stronix 2.0, ou a recusa pronta.
export async function recusaDosPerfis(auth) {
  if (!(await isTenantAdmin(auth.tenantId, auth.uid))) return { status: 403, error: PERFIL_MESSAGES.soGestor };
  const t = await adminDb.collection('tenants').doc(auth.tenantId).get();
  if (!hasModule(t.exists ? t.data() : null, MODULES.FALTOSOS)) return { status: 403, error: PERFIL_MESSAGES.moduloDesligado };
  return null;
}

// Encerra as sessões, uma conta por vez, só das contas desta academia. A falha
// de uma não para as outras. Devolve quantas foram encerradas.
export async function encerrarSessoes(tenantId, authUids) {
  let feitas = 0;
  for (const uid of new Set(authUids)) {
    try {
      if ((await resolveTargetVerdict(uid, tenantId)) !== TARGET_OK) continue;
      await adminAuth.revokeRefreshTokens(uid);
      feitas += 1;
    } catch (err) {
      console.error('perfis: a sessão não foi encerrada.', { academia: tenantId, conta: uid, codigo: err?.code || null });
    }
  }
  return feitas;
}
