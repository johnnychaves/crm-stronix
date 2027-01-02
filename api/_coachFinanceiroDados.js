// A camada de dados do financeiro do aluno pelo app do STRONIX Coach. Como o
// _coachDados.js, é o único arquivo dessas ações que conhece o Firestore: o
// _coachFinanceiro.js (rotas) e o _coachFinanceiroRegras.js (a montagem) só
// recebem objetos simples. Na migração para o Supabase, troca-se este arquivo.
// Só lê.
import { colecaoDaAcademia } from './_catracaBase.js';

const COL = Object.freeze({
  LEADS: 'stronix_leads',
  CONTRATOS: 'stronix_contratos',
  PLANOS: 'stronix_planos',
  MODALIDADES: 'stronix_modalities',
  TITULOS: 'stronix_titulos',
  COMPROVANTES: 'stronix_comprovantes',
  CONFIG: 'stronix_config',
  ASSINATURAS: 'stronix_assinaturas',
});
const CONFIG_FINANCEIRO_ID = 'financeiro';

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const col = (tenantId, nome) => colecaoDaAcademia(tenantId, nome);
const porId = (lista) => new Map(lista.map((x) => [x.id, x]));

// Tudo o que a página Financeiro precisa de um aluno, ou { lead: null } quando
// ele não existe mais.
export async function lerFinanceiroDoAluno(tenantId, leadId) {
  const leadSnap = await col(tenantId, COL.LEADS).doc(leadId).get();
  if (!leadSnap.exists) return { lead: null };
  const [contratos, titulos, comprovantes, planos, modalidades, configSnap] = await Promise.all([
    col(tenantId, COL.CONTRATOS).where('leadId', '==', leadId).get().then(docs),
    col(tenantId, COL.TITULOS).where('leadId', '==', leadId).get().then(docs),
    col(tenantId, COL.COMPROVANTES).where('leadId', '==', leadId).get().then(docs),
    col(tenantId, COL.PLANOS).get().then(docs),
    col(tenantId, COL.MODALIDADES).get().then(docs),
    col(tenantId, COL.CONFIG).doc(CONFIG_FINANCEIRO_ID).get(),
  ]);
  return {
    lead: { id: leadSnap.id, ...leadSnap.data() },
    contratos,
    titulos,
    comprovantes,
    planos: porId(planos),
    modalidades: porId(modalidades),
    config: configSnap.exists ? configSnap.data() : null,
  };
}

// O contrato e a assinatura que ele diz estar valendo (assinadoId), para o app
// mostrar o texto assinado. null no que não existe.
export async function lerContratoAssinado(tenantId, contratoId) {
  const contratoSnap = await col(tenantId, COL.CONTRATOS).doc(contratoId).get();
  if (!contratoSnap.exists) return { contrato: null, assinatura: null };
  const contrato = { id: contratoSnap.id, ...contratoSnap.data() };
  const assinadoId = contrato.assinatura?.assinadoId;
  if (typeof assinadoId !== 'string' || !assinadoId || assinadoId.includes('/')) return { contrato, assinatura: null };
  const snap = await col(tenantId, COL.ASSINATURAS).doc(assinadoId).get();
  return { contrato, assinatura: snap.exists ? { id: snap.id, ...snap.data() } : null };
}
