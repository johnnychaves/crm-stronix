import { admin } from './_firebaseAdmin.js';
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

// Liga o login recém-criado à ficha e tira o convite pendente. Usado no aceite
// do convite e no create do admin-users. Não derruba nenhum dos dois: a conta já existe, a lista junta o professor pelo professorId, e o
// gestor vê a pessoa sem acesso na ficha. O update (e não set com merge) não
// recria a ficha apagada no meio do caminho: ela falha com NOT_FOUND.
export async function ligarFichaAoLogin(tenantId, fichaId, userId) {
  try {
    await fichaRef(tenantId, fichaId).update({
      userId,
      convite: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return true;
  } catch (e) {
    console.error('equipe: ligar a ficha ao login', e?.code ?? e?.message);
    // Ficha apagada é caso previsto e não vai ao Sentry. O resto vai sem a
    // mensagem do Firestore, que traz o caminho do documento.
    if (e?.code !== NAO_EXISTE) {
      const limpo = new Error(`equipe: ligar a ficha ao login falhou (${e?.code ?? 'sem código'})`);
      limpo.stack = [`Error: ${limpo.message}`, ...String(e?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l))].join('\n');
      await captureError(limpo);
    }
    return false;
  }
}
