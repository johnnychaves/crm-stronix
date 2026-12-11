// Cliente do gateway Asaas (cobrança recorrente). Todas as chamadas saem do
// backend (a API key NUNCA vai pro browser). Degradação graciosa: se as env
// vars não estiverem setadas, isAsaasConfigured()=false e os endpoints
// respondem "não configurado" — produção não quebra antes das chaves entrarem.
//
// Docs: https://docs.asaas.com  — auth via header `access_token`, User-Agent
// obrigatório. Sandbox: https://api-sandbox.asaas.com/v3 · Prod: https://api.asaas.com/v3

import { adminDb, admin } from './_firebaseAdmin.js';
import { getSeatUsage, loadPlans } from './_plans.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { comStronizap, linhaDoStronizap, stronizapNoBoleto } from '../src/lib/stronizapNoBoleto.js';

const BASE_URL = (process.env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3').replace(/\/+$/, '');
const API_KEY = process.env.ASAAS_API_KEY || '';
const USER_AGENT = process.env.ASAAS_USER_AGENT || 'stronilead-crm';

export function isAsaasConfigured() {
  return !!API_KEY;
}

export function asaasEnv() {
  // sandbox keys têm prefixo $aact_hmlg_ ; prod $aact_prod_
  return API_KEY.includes('_hmlg_') ? 'sandbox' : (API_KEY ? 'prod' : 'unset');
}

// Chamada genérica. Lança Error com a mensagem do Asaas em erro de negócio.
async function asaasFetch(path, { method = 'GET', body } = {}) {
  if (!API_KEY) throw new Error('ASAAS_API_KEY ausente');
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      access_token: API_KEY,
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* corpo vazio */ }
  if (!res.ok) {
    const msg = data?.errors?.[0]?.description || data?.message || `Asaas HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.asaas = data;
    throw err;
  }
  return data;
}

const onlyDigits = (s) => String(s || '').replace(/\D/g, '');

// Acha o cliente pelo externalReference (= tenantId) ou cria um novo.
// Asaas permite duplicados, então deduplicamos por externalReference.
export async function findOrCreateCustomer({ tenantId, name, cpfCnpj, email, mobilePhone }) {
  const found = await asaasFetch(`/customers?externalReference=${encodeURIComponent(tenantId)}&limit=1`);
  if (found?.data?.length) return found.data[0];
  return asaasFetch('/customers', {
    method: 'POST',
    body: {
      name: name || tenantId,
      cpfCnpj: onlyDigits(cpfCnpj),
      email: email || undefined,
      mobilePhone: onlyDigits(mobilePhone) || undefined,
      externalReference: tenantId,
    },
  });
}

// Cria assinatura recorrente. billingType UNDEFINED = cliente escolhe
// Pix/boleto/cartão na fatura hospedada (baixo PCI). cycle: MONTHLY | YEARLY.
export async function createSubscription({ customerId, value, cycle, nextDueDate, description, tenantId }) {
  return asaasFetch('/subscriptions', {
    method: 'POST',
    body: {
      customer: customerId,
      billingType: 'UNDEFINED',
      value,
      nextDueDate, // 'YYYY-MM-DD'
      cycle: cycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
      description: description || undefined,
      externalReference: tenantId,
    },
  });
}

// Atualiza valor/ciclo. updatePendingPayments:true reescreve também as cobranças
// PENDENTES já geradas (senão o cliente paga o valor antigo no ciclo atual).
export async function updateSubscription(id, { value, cycle }) {
  return asaasFetch(`/subscriptions/${id}`, {
    method: 'PUT',
    body: {
      ...(value != null ? { value } : {}),
      ...(cycle ? { cycle: cycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY' } : {}),
      updatePendingPayments: true,
    },
  });
}

// Cancela a assinatura (remove também cobranças pendentes/atrasadas; pagas ficam).
export async function cancelSubscription(id) {
  return asaasFetch(`/subscriptions/${id}`, { method: 'DELETE' });
}

// Cobranças (payments) de uma assinatura, mais recentes primeiro.
export async function listSubscriptionPayments(subscriptionId) {
  return asaasFetch(`/payments?subscription=${encodeURIComponent(subscriptionId)}&limit=20`);
}

// Todas as cobranças do cliente (uma academia é um cliente), de qualquer
// assinatura, inclusive uma antiga trocada no Mudar de plano.
// shortcut: só a primeira página de 100, que cobre anos de mensalidade; paginar se passar disso.
export async function listCustomerPayments(customerId) {
  return asaasFetch(`/payments?customer=${encodeURIComponent(customerId)}&limit=100`);
}

// SANDBOX: simula o pagamento de uma cobrança (dispara o webhook real).
export async function receiveInCash(paymentId, { value, paymentDate } = {}) {
  return asaasFetch(`/payments/${paymentId}/receiveInCash`, {
    method: 'POST',
    body: { value, paymentDate: paymentDate || new Date().toISOString().slice(0, 10), notifyCustomer: false },
  });
}

// Recalcula o valor da assinatura do tenant a partir do estado ATUAL
// (plano + consultores extras) e atualiza no Asaas. Best-effort: NUNCA lança —
// criar/excluir consultor não pode falhar porque a cobrança engasgou.
// Chamar só quando a operação cruza a fronteira do extra (preço muda).
// Vale a partir da próxima fatura (updatePendingPayments reescreve pendentes).
export async function syncSubscriptionValue(tenantId, { actorUid } = {}) {
  try {
    if (!isAsaasConfigured()) return null;
    const snap = await adminDb.collection('tenants').doc(tenantId).get();
    if (!snap.exists) return null;
    const tenant = snap.data() || {};
    if (!tenant.asaasSubscriptionId) return null;
    const hoje = hojeEmBrasilia();
    const noBoleto = stronizapNoBoleto(tenant);
    const linha = linhaDoStronizap(tenant, hoje);
    // Preço negociado (> 0) é valor FINAL fechado à mão — não mexe na assinatura,
    // a não ser pela linha do Stronizap da Loja, que soma por cima dele.
    // monthlyPrice 0/ausente = sem negociação → segue o valor do catálogo.
    const negociado = Number(tenant.monthlyPrice) > 0;
    if (negociado && (!noBoleto || tenant.billingCycle === 'annual')) return null;

    const [seats, plansMap] = await Promise.all([getSeatUsage(tenantId), loadPlans()]);
    const planDoc = plansMap.get(tenant.plan);
    if (!planDoc && !negociado) return null;

    const extraMonthly = (seats.extraConsultants || 0) * (Number(planDoc?.extraUserPrice) || 0);
    let value;
    if (negociado) {
      value = comStronizap(Number(tenant.monthlyPrice), tenant, hoje);
    } else if (tenant.billingCycle === 'annual') {
      const base = Number(planDoc.priceAnnual);
      if (!Number.isFinite(base) || base <= 0) return null;
      value = base + extraMonthly * 12;
    } else {
      const base = Number(planDoc.priceMonthly);
      if (!Number.isFinite(base) || base <= 0) return null;
      value = comStronizap(base + extraMonthly, tenant, hoje);
    }

    await updateSubscription(tenant.asaasSubscriptionId, { value });
    // A linha que a assinatura já leva: a conta diária só mexe quando ela muda.
    if (noBoleto) await snap.ref.update({ 'stronizap.linhaCobrada': linha });
    try {
      await adminDb.collection('superadmin_audit').add({
        action: 'asaas.subscription.sync', tenantId, actorUid: actorUid || null,
        details: { value, extraConsultants: seats.extraConsultants || 0, cycle: tenant.billingCycle || 'monthly', ...(noBoleto ? { stronizapCentavos: linha } : {}) },
        at: admin.firestore.FieldValue.serverTimestamp(),
      });
    } catch (e) { console.error('sync audit', e?.message || e); }
    return { value, extraConsultants: seats.extraConsultants || 0, stronizapCentavos: linha };
  } catch (e) {
    console.error('syncSubscriptionValue', tenantId, e?.message || e);
    return { error: e?.message || 'sync falhou' };
  }
}
