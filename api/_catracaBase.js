// O que as ações da catraca dividem: a autenticação pela chave do programa e
// pelo gestor, as coleções da academia, os limites por hora e o formato da
// resposta. Os handlers moram em _catraca.js (e, no PR de fotos, em
// _catracaFotos.js).
import { admin, adminDb, verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { ACTIONS } from '../src/lib/acesso.js';
import { refusal, tenantBlocked, ZAP_LEAD_MESSAGES } from './_zapLead.js';
import { verifyCatracaKey } from './_catracaKey.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { MODULES, hasModule } from '../src/lib/modules.js';

// Mesmo formato de identificador de api/zap.js e api/tenant-resolve.js: "a/b"
// viraria caminho aninhado e lançaria erro antes da autenticação.
export const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const PATHS = Object.freeze({
  LEADS: 'stronix_leads',
  PRESENCAS: 'stronix_presencas',
  FALTOSOS: 'stronix_faltosos',
  INTERACOES: 'stronix_interactions',
  VINCULOS: 'stronix_catraca_vinculos',
});

const HORA = 60 * 60 * 1000;
// Por hora e por academia. A carga inicial do programa (histórico de logs e
// fotos) cabe folgada: 500 passagens por pedido e 10 fotos por pedido.
export const LIMITES = Object.freeze({
  status: { limit: 60, windowMs: HORA },
  vinculos: { limit: 12, windowMs: HORA },
  rotulos: { limit: 60, windowMs: HORA },
  presencas: { limit: 600, windowMs: HORA },
  fotos: { limit: 300, windowMs: HORA },
});

export const colecaoDaAcademia = (tenantId, nome) => adminDb.collection('artifacts').doc(tenantId)
  .collection('public').doc('data').collection(nome);
export const tenantRef = (tenantId) => adminDb.collection('tenants').doc(tenantId);
export const responder = (res, { status, body }) => res.status(status).json(body);

const credencialInvalida = () => refusal(401, 'credencial_invalida', 'Credencial inválida.');

// Autentica o programa da catraca: identificador no formato da casa, chave da
// academia, academia ativa e Stronix 2.0 ligado. Devolve { tenantId, tenant,
// catraca, chave } ou { refusal }. Academia inexistente responde igual a chave
// errada. A chave em claro volta porque é o segredo do embaralhamento do vínculo.
export async function abrirPelaChave(req) {
  const chave = req.headers?.['x-catraca-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: refusal(401, 'credencial_ausente', 'Credencial ausente.') };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) return { refusal: credencialInvalida() };
  const snap = await tenantRef(tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  const catraca = tenant?.integrations?.catraca;
  if (!catraca?.keyHash || catraca.revokedAt || !verifyCatracaKey(chave, catraca.keyHash)) return { refusal: credencialInvalida() };
  // O firebase-admin passa por cima das regras do Firestore, então a conta do
  // tenantActive é refeita aqui.
  if (tenantBlocked(tenant, new Date())) return { refusal: refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked) };
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'modulo_desligado', MSG.moduloDesligado) };
  return { tenantId, tenant, catraca, chave };
}

// Autentica quem está logado no CRM (ID token) e cuida das conexões: o gestor
// ou quem tem cfg.conexoes no perfil (perfis de acesso, PR 4c), com o Stronix
// 2.0 ligado. Devolve { auth, tenantId, tenant } ou { refusal }.
export async function abrirComoGestor(req) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: { status: 401, body: { error: 'Não autenticado.' } } };
  if (!(await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.CFG_CONEXOES)).pode) {
    return { refusal: { status: 403, body: { error: 'Só o admin da academia pode alterar a integração.' } } };
  }
  const snap = await tenantRef(auth.tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'modulo_desligado', MSG.moduloDesligado) };
  return { auth, tenantId: auth.tenantId, tenant };
}

// Um ISO com fuso, sem data no futuro além de 10 minutos, ou null.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
export function dataIso(valor, agora = new Date()) {
  if (typeof valor !== 'string' || !ISO.test(valor)) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) || d.getTime() > agora.getTime() + 10 * 60000 ? null : d;
}

// As contagens do dia, na tela de Conexões. Ficam em
// integrations.catraca.contagens.<AAAA-MM-DD>, somadas com FieldValue.increment.
// Cada dia ocupa umas dezenas de bytes, e o documento da academia aguenta anos.
export async function somarContagens(tenantId, porDia) {
  const dias = Object.keys(porDia);
  if (dias.length === 0) return;
  const somar = admin.firestore.FieldValue.increment;
  const contagens = Object.fromEntries(dias.map((d) => [d, Object.fromEntries(Object.entries(porDia[d]).map(([campo, n]) => [campo, somar(n)]))]));
  await tenantRef(tenantId).set({ integrations: { catraca: { contagens } } }, { merge: true });
}
