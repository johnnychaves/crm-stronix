// O ensaio da Gestão no Supabase antes da virada (etapa 4 da divisão).
// A academia de ensaio (supabase/gestao/ensaio.js) só existe no Supabase, com
// dados inventados; o login é uma conta do Firebase criada só para o ensaio.
//
//   node scripts/ensaio-gestao.js marcar <email> [--apply]
//     Põe na conta do ensaio (criada antes no console do Firebase) os claims
//     tenantId 'ensaio-gestao' e role 'authenticated'. Recusa conta que já é de
//     uma academia ou do super-admin. Sem --apply só mostra. Precisa das mesmas
//     credenciais Admin das funções api/ (FIREBASE_ADMIN_*). Só com o OK do Johnny.
//   node scripts/ensaio-gestao.js sql <uid> <email>
//     Imprime o SQL que cria a academia de ensaio (aplicar no stronix-2-0 com o OK).
//   node scripts/ensaio-gestao.js desfazer
//     Imprime o SQL que apaga tudo da academia de ensaio.

import process from 'node:process';
import { ACADEMIA_DE_ENSAIO, sqlDoEnsaio, sqlParaDesfazer } from '../supabase/gestao/ensaio.js';
import { PAPEL_NO_SUPABASE } from '../src/lib/loginSupabase.js';

const [acao, ...resto] = process.argv.slice(2);
const APPLY = resto.includes('--apply');
const args = resto.filter((a) => !a.startsWith('--'));

async function marcar(email) {
  const { default: admin } = await import('firebase-admin');
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Faltam FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
  }
  if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
  const user = await admin.auth().getUserByEmail(email);
  const claims = user.customClaims || {};
  if (claims.superAdmin) throw new Error('Essa conta é do super-admin. Use uma conta só para o ensaio.');
  if (claims.tenantId && claims.tenantId !== ACADEMIA_DE_ENSAIO) {
    throw new Error('Essa conta já é de uma academia. Use uma conta só para o ensaio.');
  }
  const novos = { ...claims, tenantId: ACADEMIA_DE_ENSAIO, role: PAPEL_NO_SUPABASE };
  console.log(`uid=${user.uid} modo=${APPLY ? 'APLICAR' : 'SIMULAÇÃO'}`);
  if (APPLY) {
    await admin.auth().setCustomUserClaims(user.uid, novos);
    console.log('Claims gravados. Entre de novo no app para o token novo valer.');
  }
}

try {
  if (acao === 'marcar' && args[0]) await marcar(args[0]);
  else if (acao === 'sql' && args[0] && args[1]) console.log(sqlDoEnsaio({ uid: args[0], email: args[1] }));
  else if (acao === 'desfazer') console.log(sqlParaDesfazer());
  else {
    console.error('Uso: node scripts/ensaio-gestao.js marcar <email> [--apply] | sql <uid> <email> | desfazer');
    process.exit(1);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
