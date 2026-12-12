import { adminAuth, adminDb, admin, verifyRequest } from './_firebaseAdmin.js';
import { logAudit } from './_audit.js';
import { loadPlans, getSeatUsage } from './_plans.js';
import { sanitizeProfile } from './_profile.js';
import { writeTenantPrivate } from './_tenantPrivate.js';
import { withSentry } from './_sentry.js';
import { KNOWN_MODULES, normalizeModules } from '../src/lib/modules.js';
import { normalizeAccent } from '../src/lib/accentColor.js';
import { semCobranca } from '../src/lib/produto.js';
import { humanInteractionCount, zapSignalCount } from './_interactionStats.js';

// Atualiza status / plano / cobrança / perfil de uma organização — SUPERADMIN only.
//
// POST body (todos opcionais exceto tenantId):
//   - status: 'active' | 'suspended'   (ao suspender, revoga refresh tokens)
//   - plan:   slug de um plano EXISTENTE (validado contra a coleção plans/)
//   - trialDays: number  (>0 reinicia trial a partir de agora; 0/null encerra)
//   - archived, internal, internalNotes, monthlyPrice  (já existiam)
//   - modules: string[]  (módulos da academia, só os de src/lib/modules.js;
//     a lista inteira substitui a anterior)
//   - displayName, settings { city, state, logoUrl }
//   - profile { cnpjCpf, legalName, cep, street, number, complement, neighborhood,
//               responsibleName, email, phone }  (Perfil da academia)
//   - responsiblePhone: string  (WhatsApp do responsável)
//   - paymentStatus: 'paid' | 'pending' | 'overdue' | null   (cobrança manual)
//   - lastPaymentAt, nextBillingAt: millis (number) | null
//   NUNCA altera tenantId (imutável).
//
// Vercel serverless function (não Express) — consistente com os demais api/.

const USERS_PATH = 'stronix_users';
const STATUSES = ['active', 'suspended'];
const PAYMENT_STATUSES = ['paid', 'pending', 'overdue'];

const usersCollection = (tenantId) =>
  adminDb.collection('artifacts').doc(tenantId).collection('public').doc('data').collection(USERS_PATH);

const dataCol = (tenantId, name) =>
  adminDb.collection('artifacts').doc(tenantId).collection('public').doc('data').collection(name);

// Revoga os refresh tokens de todos os usuários do tenant. Coleta uids tanto do
// id do doc quanto do campo authUid (legado). Best-effort por usuário.
async function revokeAllTenantTokens(tenantId) {
  const snap = await usersCollection(tenantId).get();
  const uids = new Set();
  snap.forEach((d) => {
    if (d.id) uids.add(d.id);
    const authUid = d.data()?.authUid;
    if (authUid) uids.add(authUid);
  });
  let revoked = 0;
  for (const uid of uids) {
    try {
      await adminAuth.revokeRefreshTokens(uid);
      revoked += 1;
    } catch (err) {
      console.error(`tenant-status: falha ao revogar tokens de ${uid}`, err?.message || err);
    }
  }
  return revoked;
}

// millis (number) | null | '' → Timestamp | null. Retorna undefined p/ valor
// inválido (sinaliza "não mexer no campo").
function toTimestampOrNull(v) {
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return admin.firestore.Timestamp.fromMillis(n);
}

export default withSentry(async function handler(req, res) {
  const auth = await verifyRequest(req);
  if (!auth) return res.status(401).json({ error: 'Não autenticado.' });
  if (!auth.superAdmin) {
    return res.status(403).json({ error: 'Apenas o super-admin pode acessar organizações.' });
  }

  // GET ?tenantId=... → estatísticas de uso da organização. (Antes era o endpoint
  // /api/tenant-stats; fundido aqui para caber no limite de 12 funções do Hobby.)
  if (req.method === 'GET') {
    const tid = String(req.query?.tenantId || '').trim().toLowerCase();
    if (!tid) return res.status(400).json({ error: 'Campo obrigatório: tenantId.' });
    try {
      const [seats, leadCountSnap, interactionCountSnap, signalCount] = await Promise.all([
        getSeatUsage(tid),
        dataCol(tid, 'stronix_leads').count().get(),
        dataCol(tid, 'stronix_interactions').count().get(),
        // A linha de sinal da conversa pelo Stronizap não é interação registrada.
        zapSignalCount(dataCol(tid, 'stronix_interactions')),
      ]);
      return res.status(200).json({
        tenantId: tid, plan: seats.plan,
        maxUsers: seats.maxUsers === Infinity ? null : seats.maxUsers,
        userCount: seats.currentUsers,
        // vagas por papel (modelo gestor + consultores)
        managers: seats.managers,
        consultants: seats.consultants,
        // Professor fica fora das vagas do plano (getSeatUsage, em api/_plans.js).
        professors: seats.professors || 0,
        modules: normalizeModules(seats.modules),
        maxManagers: Number.isFinite(seats.maxManagers) ? seats.maxManagers : null,
        maxConsultants: Number.isFinite(seats.maxConsultants) ? seats.maxConsultants : null,
        extraConsultants: seats.extraConsultants,
        extraUserPrice: seats.extraUserPrice,
        leadCount: leadCountSnap.data().count || 0,
        interactionCount: humanInteractionCount(interactionCountSnap.data().count, signalCount),
      });
    } catch (err) {
      console.error('tenant-status GET stats:', err?.message || err);
      return res.status(500).json({ error: 'Erro ao obter estatísticas da organização.' });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' });
  }

  try {
    const {
      tenantId, status, plan, trialDays, archived, internal, internalNotes, monthlyPrice,
      displayName, settings, paymentStatus, lastPaymentAt, nextBillingAt,
      profile, responsiblePhone, modules,
    } = req.body || {};
    const slug = String(tenantId || '').trim().toLowerCase();
    if (!slug) return res.status(400).json({ error: 'Campo obrigatório: tenantId.' });

    const ref = adminDb.collection('tenants').doc(slug);
    const existing = await ref.get();
    if (!existing.exists) {
      return res.status(404).json({ error: `Organização "${slug}" não encontrada.` });
    }

    const update = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    let statusChanged = false;

    // A STRONIX Gestão (com o módulo agora ou depois deste pedido) não ganha
    // dias de teste: não tem cobrança por enquanto (semCobranca).
    const antes = existing.data() || {};
    const modulosDepois = Array.isArray(modules) ? normalizeModules(modules) : antes.modules;
    if (semCobranca(modulosDepois) && trialDays !== undefined && Number(trialDays) > 0) {
      return res.status(409).json({ error: 'A STRONIX Gestão não tem teste grátis nem cobrança por enquanto.' });
    }

    if (status !== undefined) {
      if (!STATUSES.includes(status)) {
        return res.status(400).json({ error: "status deve ser 'active' ou 'suspended'." });
      }
      update.status = status;
      statusChanged = true;
    }
    if (plan !== undefined) {
      // Plano validado contra a coleção DINÂMICA plans/ (fallback p/ os 3 hard-coded).
      const plans = await loadPlans();
      if (!plans.has(String(plan))) {
        return res.status(400).json({ error: `Plano "${plan}" não existe.` });
      }
      update.plan = String(plan);
    }
    if (trialDays !== undefined) {
      const days = Number(trialDays);
      const useTrial = Number.isFinite(days) && days > 0;
      update.trialEndsAt = useTrial
        ? admin.firestore.Timestamp.fromMillis(Date.now() + days * 24 * 60 * 60 * 1000)
        : null;
      // "0 = encerra" de verdade: se a academia estava em 'trial', sai do trial
      // → 'active' (senão zerava só a data e o status/badge continuava 'trial').
      // Não sobrepõe um status definido explicitamente na mesma requisição.
      if (!useTrial && status === undefined && existing.data()?.status === 'trial') {
        update.status = 'active';
        statusChanged = true;
      }
    }
    // Desativar/arquivar (soft-delete): arquivar bloqueia o acesso (status
    // 'suspended' é negado pelas rules) e sai da lista de ativas; restaurar reativa.
    if (archived !== undefined) {
      update.archived = archived === true;
      if (update.archived) { update.status = 'suspended'; statusChanged = true; }
      else if (status === undefined) { update.status = 'active'; statusChanged = true; }
    }
    // Conta interna/teste: fica fora dos KPIs de negócio. Não muda acesso/status.
    if (internal !== undefined) {
      update.internal = internal === true;
    }
    // Módulos da academia (src/lib/modules.js). A lista inteira substitui a
    // anterior, porque o set com merge troca listas inteiras: ligar é mandar a
    // lista com o módulo, desligar é mandar sem ele. Só passa módulo conhecido,
    // escrito exatamente como em MODULES. O app lê no login (App.jsx) e as
    // regras leem pela hasModule. Não mexe no status, então ninguém é deslogado.
    if (modules !== undefined) {
      if (!Array.isArray(modules) || modules.some((m) => !KNOWN_MODULES.includes(m))) {
        return res.status(400).json({ error: `Módulo inválido. Os módulos que existem são: ${KNOWN_MODULES.join(', ')}.` });
      }
      update.modules = normalizeModules(modules);
    }
    // A STRONIX Gestão não tem cobrança por enquanto (semCobranca, em
    // src/lib/produto.js): não ganha teste grátis e, quando a academia vira
    // Gestão, o teste que ela tinha acaba (senão o fim do teste a bloquearia).
    // A assinatura do Asaas, se houver, não é cancelada daqui: o console avisa.
    if (update.modules && semCobranca(update.modules) && !semCobranca(antes.modules)) {
      if (antes.trialEndsAt) update.trialEndsAt = null;
      if (antes.status === 'trial' && update.status === undefined) {
        update.status = 'active';
        statusChanged = true;
      }
    }
    // Notas internas (CRM do dono sobre o cliente) — só o super-admin lê/escreve.
    if (internalNotes !== undefined) {
      update.internalNotes = String(internalNotes || '').slice(0, 2000);
    }
    // Preço mensal por cliente (override do preço do plano; vazio/null = usa o plano).
    if (monthlyPrice !== undefined) {
      if (monthlyPrice === null || monthlyPrice === '') {
        update.monthlyPrice = null;
      } else {
        const p = Number(monthlyPrice);
        if (!Number.isFinite(p) || p < 0) {
          return res.status(400).json({ error: 'monthlyPrice deve ser um número ≥ 0 (ou vazio para usar o preço do plano).' });
        }
        update.monthlyPrice = p;
      }
    }
    // Nome de exibição (não pode ficar vazio se enviado).
    if (displayName !== undefined) {
      const name = String(displayName || '').trim();
      if (!name) return res.status(400).json({ error: 'displayName não pode ficar vazio.' });
      update.displayName = name.slice(0, 120);
    }
    // settings.{city,state,logoUrl,logoFundoEscuroUrl} — merge parcial (set merge:true preserva as
    // outras chaves de settings).
    if (settings && typeof settings === 'object') {
      const s = {};
      if (settings.city !== undefined) s.city = String(settings.city || '').slice(0, 120);
      if (settings.state !== undefined) s.state = String(settings.state || '').slice(0, 60);
      if (settings.logoUrl !== undefined) s.logoUrl = String(settings.logoUrl || '').slice(0, 500);
      if (settings.logoFundoEscuroUrl !== undefined) s.logoFundoEscuroUrl = String(settings.logoFundoEscuroUrl || '').trim().slice(0, 500);
      // Cor de destaque do link de indicação: '#RRGGBB', ou vazio para voltar ao padrão.
      if (settings.accentColor !== undefined) {
        const raw = String(settings.accentColor || '').trim();
        const accent = raw ? normalizeAccent(raw) : '';
        if (accent === null) return res.status(400).json({ error: 'Use uma cor no formato #RRGGBB, como #EA5636.' });
        s.accentColor = accent;
      }
      if (Object.keys(s).length) update.settings = s;
    }
    // Perfil da academia (campos de texto; logo adiada) e WhatsApp do
    // responsável vão para o SUBDOCUMENTO privado (api/_tenantPrivate.js), não
    // para o doc raiz: a raiz é lida por todo membro da academia no login, e
    // CPF/CNPJ do dono não têm por que passar na frente de consultor. Cidade/UF
    // seguem em settings (acima), que é dado público da academia.
    const privatePatch = {};
    const profilePatch = sanitizeProfile(profile);
    if (profilePatch) privatePatch.profile = profilePatch;
    if (responsiblePhone !== undefined) privatePatch.responsiblePhone = responsiblePhone;
    // Cobrança manual (ainda sem gateway de pagamento).
    if (paymentStatus !== undefined) {
      if (paymentStatus === null || paymentStatus === '') {
        update.paymentStatus = null;
        update.paymentOverdueSince = admin.firestore.FieldValue.delete();
      } else if (!PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ error: "paymentStatus deve ser 'paid', 'pending', 'overdue' ou vazio." });
      } else {
        update.paymentStatus = paymentStatus;
        // mantém a data de início da inadimplência em sincronia com a automação de acesso
        update.paymentOverdueSince = paymentStatus === 'overdue'
          ? admin.firestore.FieldValue.serverTimestamp()
          : admin.firestore.FieldValue.delete();
      }
    }
    if (lastPaymentAt !== undefined) {
      const ts = toTimestampOrNull(lastPaymentAt);
      if (ts !== undefined) update.lastPaymentAt = ts;
    }
    if (nextBillingAt !== undefined) {
      const ts = toTimestampOrNull(nextBillingAt);
      if (ts !== undefined) update.nextBillingAt = ts;
    }

    // Marca quando o status mudou — base do "churn nos últimos 30 dias" no
    // painel financeiro (tenants existentes sem este campo não contam: métrica
    // forward-looking).
    if (statusChanged) {
      update.statusChangedAt = admin.firestore.FieldValue.serverTimestamp();
    }

    if (Object.keys(update).length === 1 && !Object.keys(privatePatch).length) {
      return res.status(400).json({ error: 'Nada para atualizar.' });
    }

    await ref.set(update, { merge: true });
    const privateChanged = await writeTenantPrivate(slug, privatePatch);

    await logAudit({
      action: 'tenant.update', tenantId: slug, actorUid: auth.uid,
      details: {
        changed: [...Object.keys(update).filter((k) => k !== 'updatedAt'), ...privateChanged],
        // O "changed" só diz que a lista mudou. Antes e depois dizem o que foi
        // ligado ou desligado.
        ...(update.modules ? { modules: update.modules, modulesBefore: normalizeModules(existing.data()?.modules) } : {}),
      },
    });

    // Ao suspender, derruba as sessões ativas imediatamente.
    let revoked = 0;
    if (update.status === 'suspended') {
      revoked = await revokeAllTenantTokens(slug);
    }

    return res.status(200).json({ ok: true, tenantId: slug, status: update.status, revokedSessions: revoked });
  } catch (error) {
    console.error('tenant-status', error);
    return res.status(500).json({ error: 'Erro interno ao atualizar organização.' });
  }
});
