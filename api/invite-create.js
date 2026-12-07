import { randomUUID } from 'node:crypto';
import { adminDb, admin, verifyRequest } from './_firebaseAdmin.js';
import { getSeatUsage, canAddSeat, papelDaVaga } from './_plans.js';
import { professorLinkRefusal } from './_professorLink.js';
import { ACTIONS, PERFIS_FABRICA, ROLES } from '../src/lib/acesso.js';
import { isDocId, professorIdProblem } from '../src/lib/teamRoles.js';
import { FICHA_FORA, fichaDaAcademia, fichaRecusa, fichaRef, NAO_EXISTE } from './_equipe.js';
import { withSentry } from './_sentry.js';
import { EQUIPE_MSG, lerPerfil, podeNoServidor } from './_perfis.js';
import { PERFIL_GESTOR, PERFIL_MESSAGES, perfilCombina, copiaDoPerfil } from '../src/lib/perfis.js';
import { hasModule, MODULES } from '../src/lib/modules.js';

// Cria um convite para adicionar um usuário (gestor, consultor ou professor)
// ao tenant. ADMIN do tenant only. Vercel serverless function.
//
// POST body: { email, role, professorId?, allowExtra?, fichaId?, perfilId? }
//   role: 'admin' | 'consultant' | 'professor' (outro valor vira consultor)
//   professorId: obrigatório no professor, id em stronix_professores
//   fichaId: a ficha da equipe (stronix_equipe) que o aceite liga ao login
// Retorna { inviteId, token, tenantId, expiresAt } — o app monta o link
// /?invite=<token>&t=<tenantId> e o admin envia ao convidado.
//
// Professor só com o módulo Professor e faltosos ligado e com um professor
// ativo do cadastro, sem outro login (api/_professorLink.js). O convite guarda
// o professorId, e o aceite confere tudo de novo.

const INVITE_ROLES = [ROLES.GESTOR, ROLES.CONSULTOR, ROLES.PROFESSOR];
const INVITE_TTL_DAYS = 7;

const invitesCollection = (tenantId) =>
  adminDb.collection('tenants').doc(tenantId).collection('invites');

export default withSentry(async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  try {
    const auth = await verifyRequest(req);
    if (!auth || !auth.tenantId) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    const quem = await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.CFG_EQUIPE);
    if (!quem.pode) {
      return res.status(403).json({ error: 'Apenas o master pode convidar usuários.' });
    }

    const { email, role, allowExtra, professorId, fichaId, perfilId } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedRole = INVITE_ROLES.includes(role) ? role : ROLES.CONSULTOR;
    const asProfessor = normalizedRole === ROLES.PROFESSOR;
    // O perfil de acesso (spec 2026-12-01). O gestor não tem: o perfil dele é
    // fixo. O convite guarda só o id, e a cópia é feita no aceite.
    const comPerfil = perfilId !== undefined && perfilId !== null && perfilId !== '';
    if (comPerfil && (!isDocId(perfilId) || perfilId === PERFIL_GESTOR || normalizedRole === ROLES.GESTOR)) {
      return res.status(400).json({ error: PERFIL_MESSAGES.invalido });
    }

    if (!normalizedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'E-mail inválido.' });
    }
    // Quem cuida da equipe sem ser gestor só convida no perfil Consultor e
    // não aprova vaga extra paga (perfis de acesso, PR 4c).
    if (!quem.gestor) {
      if (normalizedRole !== ROLES.CONSULTOR || (comPerfil && perfilId !== PERFIS_FABRICA.consultor.id)) {
        return res.status(403).json({ error: EQUIPE_MSG.soConsultor });
      }
      if (allowExtra === true) return res.status(403).json({ error: EQUIPE_MSG.semVaga });
    }

    // Convite do "Cadastrar pessoa" ou do "Dar acesso": a ficha precisa ser
    // desta academia, estar ativa, ser da função do papel e não ter login. Sem
    // fichaId, o convite é o de antes.
    const comFicha = fichaId !== undefined && fichaId !== null && fichaId !== '';
    if (comFicha && !isDocId(fichaId)) return res.status(400).json({ error: 'Ficha inválida.' });
    if (comFicha) {
      const recusa = await fichaRecusa(auth.tenantId, await fichaDaAcademia(auth.tenantId, fichaId), { role: normalizedRole, professorId });
      if (recusa) return res.status(recusa.status).json({ error: recusa.error });
    }
    if (asProfessor) {
      const bad = professorIdProblem(professorId);
      if (bad) return res.status(bad.status).json({ error: bad.error });
    }

    // Vagas por PAPEL do convite: gestor além do incluso → upgrade; consultor
    // além do incluso pode entrar como EXTRA pago, com confirmação do admin
    // AQUI (quem aprova o custo é quem convida, não o convidado). A aprovação
    // fica gravada no convite (extraApproved) e o aceite revalida. Professor
    // não ocupa vaga, mas precisa do módulo e do professor do cadastro,
    // conferidos com a academia que o getSeatUsage já leu.
    const seats = await getSeatUsage(auth.tenantId);
    // Quem entra num perfil que não atende leads não ocupa vaga (PR 3). Sem
    // perfil, vale o padrão do papel, e o do consultor atende.
    let copiaDoEscolhido = null;
    if (comPerfil) {
      if (!hasModule(seats.modules, MODULES.FALTOSOS)) return res.status(403).json({ error: PERFIL_MESSAGES.moduloDesligado });
      const escolhido = await lerPerfil(auth.tenantId, perfilId);
      if (!escolhido) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
      if (!perfilCombina(escolhido, normalizedRole)) return res.status(400).json({ error: PERFIL_MESSAGES.naoCombina });
      copiaDoEscolhido = copiaDoPerfil(escolhido);
    }
    if (asProfessor) {
      const refused = await professorLinkRefusal({ tenantId: auth.tenantId, modules: seats.modules, professorId });
      if (refused) return res.status(refused.status).json({ error: refused.error });
    }
    const decision = canAddSeat(seats, papelDaVaga(normalizedRole, copiaDoEscolhido), { allowExtra: allowExtra === true });
    if (!decision.ok) {
      if (decision.code === 'extra_confirm' && !quem.gestor) return res.status(403).json({ error: EQUIPE_MSG.semVaga });
      if (decision.code === 'extra_confirm') {
        return res.status(409).json({
          error: decision.error,
          requiresExtraConfirmation: true,
          extraUserPrice: decision.extraUserPrice,
        });
      }
      return res.status(403).json({ error: decision.error });
    }

    const token = randomUUID();
    const expiresAt = admin.firestore.Timestamp.fromMillis(
      Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000
    );

    // Convite e ficha num lote só. O update falha com NOT_FOUND se a ficha foi
    // apagada depois da leitura, e aí o lote inteiro cai: nenhum convite fica
    // sem ficha. O inviteId na ficha diz qual convite vale, e o aceite cancela
    // o link antigo quando o gestor gera outro.
    const ref = invitesCollection(auth.tenantId).doc();
    const lote = adminDb.batch();
    lote.set(ref, {
      email: normalizedEmail,
      role: normalizedRole,
      ...(asProfessor ? { professorId } : {}),
      ...(comFicha ? { fichaId } : {}),
      ...(comPerfil ? { perfilId } : {}),
      token,
      status: 'pending',
      expiresAt,
      extraApproved: decision.isExtra === true, // admin aceitou o custo do consultor extra
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      createdBy: auth.uid
    });
    if (comFicha) {
      lote.update(fichaRef(auth.tenantId, fichaId), {
        convite: { email: normalizedEmail, papel: normalizedRole, expiraEm: new Date(expiresAt.toMillis()).toISOString(), inviteId: ref.id },
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    try {
      await lote.commit();
    } catch (err) {
      if (comFicha && err?.code === NAO_EXISTE) {
        return res.status(422).json({ error: FICHA_FORA });
      }
      throw err;
    }

    return res.status(200).json({
      ok: true,
      inviteId: ref.id,
      token,
      tenantId: auth.tenantId,
      email: normalizedEmail,
      role: normalizedRole,
      ...(asProfessor ? { professorId } : {}),
      expiresAt: expiresAt.toMillis()
    });
  } catch (error) {
    console.error('invite-create', error);
    return res.status(500).json({ error: 'Erro interno ao criar convite.' });
  }
});
