import { adminAuth, adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { passwordPolicyError, passwordRejection } from './_auth.js';
import { getSeatUsage, canAddSeat, papelDaVaga } from './_plans.js';
import { syncSubscriptionValue } from './_asaas.js';
import { professorLinkRefusal } from './_professorLink.js';
import { fichaDaAcademia, ligarFichaAoLogin, desfazerLogin, FICHA_DESLIGADA, FICHA_DESLIGADA_TEXTO } from './_equipe.js';
import { ROLES, roleOf } from '../src/lib/acesso.js';
import { normalizeModules } from '../src/lib/modules.js';
import { claimsDaAcademia } from '../src/lib/loginSupabase.js';
import { PROFESSOR_LINK_MESSAGES } from '../src/lib/teamRoles.js';
import { withSentry } from './_sentry.js';
import { lerPerfil, copiaPadraoDoPapel } from './_perfis.js';
import { PERFIL_MESSAGES, perfilCombina, copiaDoPerfil } from '../src/lib/perfis.js';

// Aceita um convite e cria a conta do usuário no tenant. PÚBLICO (o token UUID
// é o segredo). Vercel serverless function.
//
// POST body: { tenantId, token, password, name }
//   - O e-mail é tirado do convite (não do body) — evita troca de e-mail.
//   - Cria o usuário no Firebase Auth com o e-mail do convite + senha informada,
//     seta o claim { tenantId }, cria o doc em stronix_users e marca o convite
//     como aceito.

const USERS_PATH = 'stronix_users';

const usersCollection = (tenantId) =>
  adminDb.collection('artifacts').doc(tenantId).collection('public').doc('data').collection(USERS_PATH);
const invitesCollection = (tenantId) =>
  adminDb.collection('tenants').doc(tenantId).collection('invites');

export default withSentry(async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  // Endpoint público — limita tentativas por IP (defesa em profundidade contra
  // abuso/enumeração; o token UUID já é forte). Fail-open se a checagem falhar.
  const rl = await checkRateLimit(`invite-accept:${clientIp(req)}`, { limit: 15, windowMs: 10 * 60 * 1000 });
  if (!rl.ok) {
    return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
  }

  try {
    const { tenantId, token, password, name } = req.body || {};
    const slug = String(tenantId || '').trim().toLowerCase();
    const cleanToken = String(token || '').trim();

    if (!slug || !cleanToken) {
      return res.status(400).json({ error: 'Convite inválido.' });
    }
    const passwordProblem = passwordPolicyError(password);
    if (passwordProblem) {
      return res.status(400).json({ error: passwordProblem });
    }
    const normalizedName = String(name || '').trim();
    if (!normalizedName) {
      return res.status(400).json({ error: 'Informe seu nome.' });
    }

    // A organização precisa estar ATIVA — não aceitar convite em tenant
    // suspenso/arquivado (senão um convite pendente cria conta numa org parada).
    const tenantSnap = await adminDb.collection('tenants').doc(slug).get();
    if (!tenantSnap.exists) {
      return res.status(404).json({ error: 'Organização não encontrada.' });
    }
    const tData = tenantSnap.data() || {};
    if (tData.status === 'suspended' || tData.archived === true) {
      return res.status(403).json({ error: 'Esta organização está indisponível no momento. Contate o administrador.' });
    }

    // Localiza o convite pelo token dentro do tenant.
    const snap = await invitesCollection(slug).where('token', '==', cleanToken).limit(1).get();
    if (snap.empty) {
      return res.status(404).json({ error: 'Convite não encontrado.' });
    }
    const inviteDoc = snap.docs[0];
    const invite = inviteDoc.data();

    if (invite.status !== 'pending') {
      return res.status(409).json({ error: 'Este convite já foi utilizado ou cancelado.' });
    }
    const expMs = invite.expiresAt?.toMillis?.() ?? 0;
    if (expMs && expMs < Date.now()) {
      await inviteDoc.ref.set({ status: 'expired' }, { merge: true });
      return res.status(410).json({ error: 'Este convite expirou. Peça um novo ao administrador.' });
    }

    const email = String(invite.email || '').trim().toLowerCase();
    // O papel que o convite gravou: gestor, professor ou consultor. Convite
    // antigo ou com papel desconhecido entra como consultor, como antes.
    const role = roleOf(invite);
    if (!email) {
      return res.status(400).json({ error: 'Convite sem e-mail válido.' });
    }

    // Convite da ficha da equipe: só vale o último convite gerado para ela, e
    // só com a pessoa ainda na equipe. Ficha apagada (o "Excluir cadastro")
    // também cancela o convite, senão o link criaria a conta por 7 dias.
    const fichaId = typeof invite.fichaId === 'string' && invite.fichaId ? invite.fichaId : null;
    if (fichaId) {
      const ficha = await fichaDaAcademia(slug, fichaId);
      if (!ficha || ficha.status === 'desligado' || ficha.convite?.inviteId !== inviteDoc.id) {
        await inviteDoc.ref.set({ status: 'cancelled' }, { merge: true });
        return res.status(409).json({ error: 'Este convite já foi utilizado ou cancelado.' });
      }
    }

    // Convite de professor: nos 7 dias do convite, o módulo pode ter sido
    // desligado, o professor inativado ou ligado a outra pessoa. Confere de
    // novo, com a academia já lida, antes de criar a conta. Quem recebe o
    // aviso é o convidado, então a frase é uma só.
    if (role === ROLES.PROFESSOR) {
      const refused = await professorLinkRefusal({
        tenantId: slug, modules: normalizeModules(tData.modules), professorId: invite.professorId,
      });
      if (refused) return res.status(409).json({ error: PROFESSOR_LINK_MESSAGES.inviteStale });
    }

    // Ninguém entra na equipe sem perfil (decisão do Johnny, 02/12/2026). O
    // convite guarda só o perfilId, e a cópia é a do perfil de agora: perfil
    // que sumiu ou mudou de tipo derruba o convite. Sem perfil no convite,
    // vale o padrão do papel, salvo ou de fábrica. O gestor fica sem cópia.
    let acesso;
    if (typeof invite.perfilId === 'string' && invite.perfilId) {
      const escolhido = await lerPerfil(slug, invite.perfilId);
      if (!escolhido || !perfilCombina(escolhido, role)) return res.status(409).json({ error: PERFIL_MESSAGES.conviteVencido });
      acesso = copiaDoPerfil(escolhido);
    } else {
      acesso = await copiaPadraoDoPapel(slug, role);
    }

    // Vagas por PAPEL no momento do aceite (o time pode ter mudado desde o
    // convite). Consultor extra só passa se o admin aprovou o custo ao criar
    // o convite (extraApproved); senão, orienta a pedir um convite novo.
    const seats = await getSeatUsage(slug);
    const decision = canAddSeat(seats, papelDaVaga(role, acesso), { allowExtra: invite.extraApproved === true });
    if (!decision.ok) {
      const msg = decision.code === 'extra_confirm'
        ? 'As vagas do plano mudaram desde o convite. Peça um novo convite ao administrador.'
        : decision.error;
      return res.status(403).json({ error: msg });
    }

    // Cria a conta no Firebase Auth.
    let userRecord;
    try {
      userRecord = await adminAuth.createUser({ email, password, displayName: normalizedName });
    } catch (err) {
      if (err?.code === 'auth/email-already-exists') {
        return res.status(409).json({
          error: 'Já existe uma conta com esse e-mail. Faça login normalmente ou contate o administrador.'
        });
      }
      const rejected = passwordRejection(err, 'invite-accept');
      if (rejected) return res.status(rejected.status).json({ error: rejected.error });
      throw err;
    }

    // Claim de tenant + doc de usuário.
    // Na Gestão, com a marca do Supabase (src/lib/loginSupabase.js).
    await adminAuth.setCustomUserClaims(userRecord.uid, claimsDaAcademia(slug, seats));
    await usersCollection(slug).doc(userRecord.uid).set({
      name: normalizedName,
      email,
      authUid: userRecord.uid,
      role,
      ...(role === ROLES.PROFESSOR ? { professorId: invite.professorId } : {}),
      ...(acesso ? { acesso } : {}),
      tenantId: slug,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    // Convite da ficha da equipe: o login passa a ser o dela. A ficha que foi
    // desligada enquanto a conta nascia recusa, e a conta sai na hora.
    if (fichaId && (await ligarFichaAoLogin(slug, fichaId, userRecord.uid)) === FICHA_DESLIGADA) {
      await desfazerLogin(slug, userRecord.uid);
      await inviteDoc.ref.set({ status: 'cancelled' }, { merge: true });
      return res.status(409).json({ error: FICHA_DESLIGADA_TEXTO });
    }

    // Marca o convite como aceito.
    await inviteDoc.ref.set(
      { status: 'accepted', acceptedAt: admin.firestore.FieldValue.serverTimestamp(), acceptedUid: userRecord.uid },
      { merge: true }
    );

    // 1º gestor do tenant (cadastro por convite de ativação): vira o admin
    // PRINCIPAL — preenche primaryAdminUid/Email (usados por "Acessar como",
    // listagens e Asaas) e encerra a ativação pendente.
    if (role === ROLES.GESTOR && !tData.primaryAdminUid) {
      try {
        await adminDb.collection('tenants').doc(slug).update({
          primaryAdminUid: userRecord.uid,
          primaryAdminEmail: email,
          activationPending: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (e) { console.error('invite-accept primaryAdmin', e?.message || e); }
    }

    // Entrou como consultor EXTRA → ajusta a assinatura Asaas (best-effort).
    if (decision.isExtra) await syncSubscriptionValue(slug, { actorUid: invite.createdBy || null });

    return res.status(200).json({ ok: true, tenantId: slug, role, email });
  } catch (error) {
    console.error('invite-accept', error);
    return res.status(500).json({ error: 'Erro interno ao aceitar convite.' });
  }
});
