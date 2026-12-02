// Leituras dos perfis de acesso no servidor (spec 2026-12-01). As contas
// moram em src/lib/perfis.js; aqui só o que lê o Firestore.
import { adminDb, adminAuth } from './_firebaseAdmin.js';
import { dataCollection, usersCollection, resolveTargetVerdict, TARGET_OK, isTenantAdmin } from './_auth.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { PERFIS_PATH, PERFIL_MESSAGES, perfilDe, perfilPadraoDoPapel, copiaDoPerfil, listaDePerfis } from '../src/lib/perfis.js';

export const perfisCol = (tenantId) => dataCollection(tenantId, PERFIS_PATH);

// As recusas de quem cuida da equipe sem ser gestor (perfis de acesso, PR 4c).
export const EQUIPE_MSG = Object.freeze({
  soGestor: 'Essa pessoa só o gestor muda.',
  soConsultor: 'Com a permissão da equipe, o acesso novo entra no perfil Consultor.',
  semVaga: 'Fale com o gestor: o plano não tem vaga livre.',
});

// Quem chama pode a permissão: o gestor sempre; os outros só pela cópia do
// perfil gravada pelo servidor (acesso.permissoes). Sem cópia, não: o que era
// só do gestor continua só dele. O cadastro é achado como no isTenantAdmin.
export async function podeNoServidor(tenantId, uid, permissao) {
  if (!tenantId || !uid) return { pode: false, gestor: false, membro: null };
  const col = usersCollection(tenantId);
  const direto = await col.doc(uid).get();
  const snap = direto.exists ? direto : (await col.where('authUid', '==', uid).limit(1).get()).docs[0];
  const membro = snap?.exists ? { ...snap.data(), id: snap.id } : null;
  if (!membro) return { pode: false, gestor: false, membro: null };
  const gestor = membro.role === 'admin';
  const pode = gestor || (Array.isArray(membro.acesso?.permissoes) && membro.acesso.permissoes.includes(permissao));
  return { pode, gestor, membro };
}

// Quem não é gestor nunca mexe num gestor nem em si mesmo. null quando pode.
export function recusaDoAlvo(quem, alvo, authUid) {
  if (quem.gestor || !alvo) return null;
  const proprio = alvo.id === quem.membro?.id || (alvo.authUid && alvo.authUid === authUid);
  if (alvo.role === 'admin' || alvo.funcao === 'gestor' || proprio) return { status: 403, error: EQUIPE_MSG.soGestor };
  return null;
}

// O perfil salvo ou, se ainda não foi salvo, o de fábrica. null quando não existe.
export async function lerPerfil(tenantId, perfilId) {
  const snap = await perfisCol(tenantId).doc(perfilId).get();
  return perfilDe(perfilId, snap.exists ? snap.data() : null);
}

// Os perfis salvos mais os de fábrica que ainda não foram salvos, na ordem da tela.
export async function perfisDaAcademia(tenantId) {
  const snap = await perfisCol(tenantId).get();
  return listaDePerfis(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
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
