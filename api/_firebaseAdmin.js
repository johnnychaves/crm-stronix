import admin from 'firebase-admin';
import { bancoDaGestaoDoAmbiente, FieldValue, Timestamp } from './_bancoGestao.js';

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!projectId) throw new Error('FIREBASE_ADMIN_PROJECT_ID ausente');
if (!clientEmail) throw new Error('FIREBASE_ADMIN_CLIENT_EMAIL ausente');
if (!privateKey) throw new Error('FIREBASE_ADMIN_PRIVATE_KEY ausente');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey
    }),
    // Só as fotos da catraca usam o Storage pelo servidor (api/_catracaFotos.js).
    // Sem a variável, o Storage fica sem bucket padrão e a ação responde 503.
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined
  });
}

// Com BANCO=supabase (o deploy da STRONIX Gestão no Supabase, etapa 4 do plano da
// divisão), os dados vêm do banco da Gestão pela mesma API do Firestore do Admin
// (_bancoGestao.js), e admin.firestore.FieldValue e Timestamp são os dele. O login
// continua no Firebase. Sem a variável, nada muda.
const naGestao = process.env.BANCO === 'supabase';
export const adminDb = naGestao ? bancoDaGestaoDoAmbiente() : admin.firestore();
export const adminAuth = admin.auth();
// O bucket padrão do Storage. Chamado na hora do uso, para as funções que não
// mexem com foto nunca carregarem o cliente do Storage.
export const adminBucket = () => admin.storage().bucket();
const firestoreDaGestao = Object.assign(() => adminDb, { FieldValue, Timestamp });
const adminDoAmbiente = naGestao
  ? new Proxy(admin, { get: (alvo, chave) => (chave === 'firestore' ? firestoreDaGestao : Reflect.get(alvo, chave)) })
  : admin;
export { adminDoAmbiente as admin };

// Verifica o Firebase ID token do header Authorization: Bearer <token>.
// Retorna { uid, tenantId, superAdmin } do token verificado, ou null se
// ausente/inválido. Substitui o padrão antigo de confiar no requesterAuthUid
// vindo do body (que não era verificado).
export async function verifyRequest(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  try {
    // checkRevoked=true: rejeita tokens já revogados (ex.: ao suspender um tenant
    // chamamos revokeRefreshTokens) sem depender da expiração natural de ~1h.
    const decoded = await adminAuth.verifyIdToken(match[1], true);
    return {
      uid: decoded.uid,
      tenantId: decoded.tenantId || null,
      superAdmin: decoded.superAdmin === true,
      impersonatedBy: decoded.impersonatedBy || null
    };
  } catch (err) {
    console.error('verifyRequest: token inválido/revogado', err?.message || err);
    return null;
  }
}