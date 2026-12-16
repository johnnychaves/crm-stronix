// A marca do Supabase nos logins de uma academia da Gestão (etapa 4 da divisão,
// passo 4). Quem já tinha login antes do passo 4 não tem o claim
// `role: 'authenticated'`, e sem ele o Supabase trata a pessoa como anônima.
// Os logins novos já nascem com a marca (admin-users, invite-accept e
// provision-tenant, pelo src/lib/loginSupabase.js).
//
// A lista sai do cadastro DAQUELA academia (stronix_users), nunca do projeto
// inteiro, como no backfill-tenant-claims.js. Conta com o claim de outra
// academia é pulada. Academia que não é da Gestão perde a marca.
// Preserva os outros claims (tenantId, superAdmin).
//
// Uso (mesmas credenciais Admin das funções api/):
//   FIREBASE_ADMIN_PROJECT_ID=... \
//   FIREBASE_ADMIN_CLIENT_EMAIL=... \
//   FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n" \
//   node scripts/marca-supabase-gestao.js <tenantId> [--so=<e-mail>] [--apply]
//
// Com --so, só o login desse e-mail (que precisa estar no cadastro da academia).
// Serve para o ensaio antes da virada: o Johnny olha a STRONIX no endereço de
// ensaio com o login dele, sem marcar o resto da equipe (14/12/2026).
//
// Sem --apply é simulação: mostra o que faria e não escreve nada. Só rodar com
// --apply com o OK do Johnny.

import process from 'node:process';
import admin from 'firebase-admin';
import { claimsDaAcademia, mudancaDaMarca } from '../src/lib/loginSupabase.js';
import { ehGestao } from '../src/lib/produto.js';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const TENANT_ID = args.find((a) => !a.startsWith('--')) || '';
const SO_EMAIL = (args.find((a) => a.startsWith('--so=')) || '').slice('--so='.length).trim().toLowerCase();

if (!TENANT_ID) {
  console.error('Uso: node scripts/marca-supabase-gestao.js <tenantId> [--so=<e-mail>] [--apply]');
  process.exit(1);
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error('Faltam env vars: FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
  process.exit(1);
}

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
}

const auth = admin.auth();
const db = admin.firestore();

async function run() {
  const tenantSnap = await db.collection('tenants').doc(TENANT_ID).get();
  if (!tenantSnap.exists) {
    console.error(`A academia "${TENANT_ID}" não existe.`);
    process.exit(1);
  }
  const tenant = tenantSnap.data();
  const gestao = ehGestao(tenant);
  console.log(`Marca do Supabase em "${TENANT_ID}" (${gestao ? 'Gestão: põe' : 'Stronilead: tira'}) — modo=${APPLY ? 'APLICAR' : 'SIMULAÇÃO'}\n`);

  const docs = (await db.collection('artifacts').doc(TENANT_ID)
    .collection('public').doc('data').collection('stronix_users').get()).docs;

  let soUid = null;
  if (SO_EMAIL) {
    try {
      soUid = (await auth.getUserByEmail(SO_EMAIL)).uid;
    } catch (err) {
      if (err?.code === 'auth/user-not-found') { console.error('Esse e-mail não tem login.'); process.exit(1); }
      throw err;
    }
    console.log(`Só o login ${soUid}.\n`);
  }

  const conta = { lidos: 0, postas: 0, tiradas: 0, pulados: 0 };
  const vistos = new Set();
  for (const docSnap of docs) {
    const data = docSnap.data() || {};
    const uid = data.authUid || docSnap.id;
    if (vistos.has(uid)) continue;
    if (soUid && uid !== soUid) continue;
    vistos.add(uid);
    conta.lidos++;
    // Sem nome nem e-mail no log: só o uid.
    let user;
    try {
      user = await auth.getUser(uid);
    } catch (err) {
      if (err?.code === 'auth/user-not-found') { conta.pulados++; continue; }
      throw err;
    }
    const atuais = user.customClaims || {};
    if (atuais.tenantId !== TENANT_ID) {
      console.log(`  pulado: ${uid} tem o claim de "${atuais.tenantId ?? 'nenhuma academia'}"`);
      conta.pulados++;
      continue;
    }
    const novos = claimsDaAcademia(TENANT_ID, tenant, atuais);
    const mudanca = mudancaDaMarca(atuais, novos);
    if (mudanca === 'nada') continue;
    if (APPLY) await auth.setCustomUserClaims(uid, novos);
    if (mudanca === 'por') conta.postas++; else conta.tiradas++;
    console.log(`  ${uid}: marca ${mudanca === 'por' ? 'posta' : 'tirada'}${APPLY ? '' : ' (simulação)'}`);
  }

  if (soUid && !vistos.has(soUid)) console.log('Esse login não está no cadastro da academia: nada mudou.');
  console.log(`\nConcluído. Logins lidos: ${conta.lidos} | marcas postas: ${conta.postas} | tiradas: ${conta.tiradas} | pulados: ${conta.pulados}.`);
  if (!APPLY) console.log('Simulação: nada foi escrito. Repita com --apply para valer.');
  else console.log('Quem está logado recebe a marca quando o token renovar (até 1 hora); o app da Gestão renova na hora quando ela falta.');
}

run().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
