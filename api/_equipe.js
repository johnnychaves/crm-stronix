import { admin, adminAuth, adminDb } from './_firebaseAdmin.js';
import { dataCollection, usersCollection } from './_auth.js';
import { captureError } from './_sentry.js';
import { ROLES } from '../src/lib/acesso.js';
import { isDocId } from '../src/lib/teamRoles.js';
import { FUNCAO_DO_PAPEL } from '../src/lib/equipe/equipe.js';

// A ficha da equipe (stronix_equipe) pelo Admin SDK. Spec
// docs/superpowers/specs/2026-11-26-cadastro-da-equipe-design.md. Arquivo com
// prefixo `_`: utilitário, não conta no limite de funções da Vercel.
export const EQUIPE_PATH = 'stronix_equipe';
export const fichaRef = (tenantId, fichaId) => dataCollection(tenantId, EQUIPE_PATH).doc(fichaId);
// Código gRPC do Firestore para o update num documento que não existe.
export const NAO_EXISTE = 5;

// A ficha, quando existe nesta academia, ou null.
export async function fichaDaAcademia(tenantId, fichaId) {
  const snap = await fichaRef(tenantId, fichaId).get();
  return snap.exists ? { id: fichaId, ...(snap.data() || {}) } : null;
}

export const FICHA_FORA = 'Essa pessoa não está mais na equipe. Atualize a tela.';

// Por que a ficha não pode receber acesso com esse papel, { status, error }, ou
// null. Conferido no create do admin-users e no invite-create logo depois de
// ler a ficha, antes de criar conta ou convite. O gestor grava a ficha pelo
// navegador, então o userId é conferido no formato antes de virar caminho.
export async function fichaRecusa(tenantId, ficha, { role, professorId }) {
  if (!ficha || ficha.status === 'desligado') return { status: 422, error: FICHA_FORA };
  if (ficha.funcao && ficha.funcao !== FUNCAO_DO_PAPEL[role]) return { status: 422, error: 'Essa ficha é de outra função.' };
  if (role === ROLES.PROFESSOR && ficha.professorId && ficha.professorId !== professorId) {
    return { status: 422, error: 'Essa ficha é de outro professor.' };
  }
  // O "Tirar acesso" apaga o cadastro de login: só o que ainda existe barra.
  if (isDocId(ficha.userId) && (await usersCollection(tenantId).doc(ficha.userId).get()).exists) {
    return { status: 409, error: 'Essa pessoa já tem acesso. Para uma senha nova, use Trocar senha na ficha.' };
  }
  return null;
}

// O erro sem a mensagem do Firestore, que traz o caminho do documento, só com
// o código, para o Sentry. A pilha fica.
export function erroLimpo(rotulo, e) {
  const limpo = new Error(`${rotulo} falhou (${e?.code ?? 'sem código'})`);
  limpo.stack = [`Error: ${limpo.message}`, ...String(e?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l))].join('\n');
  return limpo;
}

export const FICHA_DESLIGADA = 'desligada';
export const FICHA_DESLIGADA_TEXTO = 'Esta pessoa foi desligada da equipe.';

// Liga o login recém-criado à ficha e tira o convite pendente. Usado no aceite
// do convite e no create do admin-users. Devolve true, false ou
// FICHA_DESLIGADA. É transação para não cruzar com o desligar: a ficha que
// virou desligada entre a conferência e a gravação é recusada (FICHA_DESLIGADA),
// e quem chamou apaga o login que acabou de criar (desfazerLogin). Fora isso
// não derruba nenhum dos dois: a conta já existe, a lista junta o professor
// pelo professorId, e o gestor vê a pessoa sem acesso na ficha. A ficha
// apagada no meio do caminho não volta a existir (update, e não set).
export async function ligarFichaAoLogin(tenantId, fichaId, userId) {
  const ref = fichaRef(tenantId, fichaId);
  try {
    return await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw Object.assign(new Error('ficha apagada'), { code: NAO_EXISTE });
      if (snap.data()?.status === 'desligado') return FICHA_DESLIGADA;
      tx.update(ref, {
        userId,
        convite: admin.firestore.FieldValue.delete(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    });
  } catch (e) {
    console.error('equipe: ligar a ficha ao login', e?.code ?? e?.message);
    // Ficha apagada é caso previsto e não vai ao Sentry.
    if (e?.code !== NAO_EXISTE) await captureError(erroLimpo('equipe: ligar a ficha ao login', e));
    return false;
  }
}

// Apaga a conta e o cadastro de login que acabaram de nascer para uma ficha
// desligada, como o fim do excluirAcesso do admin-users. A conta recém-criada
// não tem tarefa, rotina nem vaga paga para devolver. A falha não derruba o
// 409 de quem chamou (o aceite e o create): vai ao Sentry só com o código,
// porque o login que sobrou precisa ser apagado à mão.
export async function desfazerLogin(tenantId, uid) {
  try {
    try {
      await adminAuth.deleteUser(uid);
    } catch (err) {
      if (err?.code !== 'auth/user-not-found') throw err;
    }
    await usersCollection(tenantId).doc(uid).delete();
  } catch (e) {
    console.error('equipe: desfazer o login', e?.code ?? null);
    await captureError(erroLimpo('equipe: desfazer o login', e));
  }
}
