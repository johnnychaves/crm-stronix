// Grava o donoAuthUid nos comprovantes (stronix_comprovantes) salvos antes do
// "Só os dele" chegar aos comprovantes (review do financeiro, 05/12/2026).
//
// CONTEXTO: quem tem "Só os dele" no Financeiro lê só os comprovantes com o
// donoAuthUid dele, como as parcelas. O campo nasce com o comprovante e
// acompanha a troca de dono do lead, mas os comprovantes de antes não o têm, e
// somem para quem tem "Só os dele" até este script rodar. Rode depois do
// backfill-titulos-dono.js.
//
// A decisão é a mesma das parcelas (donoDaParcela, em
// src/lib/financeiro/donoDasParcelas.js, com teste): o comprovante sem o campo
// ganha o dono de hoje do lead (null quando o lead sumiu ou não tem dono com
// login), e quem já tem o campo não entra. Rodar de novo é seguro.
//
// Cada documento é gravado com a precondição da hora da última gravação que a
// leitura viu (lastUpdateTime). O que mudou depois da leitura derruba o lote
// inteiro, e o script para e diz o que fazer.
//
// Uso (mesmas credenciais Admin das funções api/):
//   node --env-file=<.env.local> scripts/backfill-comprovantes-dono.js <tenantId> [<tenantId> ...] [--apply]
//
//   - Sem --apply: DRY-RUN, só conta o que mudaria e não grava nada. (padrão)
//   - --apply:     grava. Só com o ok do Johnny, depois do DRY-RUN.
//   - tenantId:    um ou mais, obrigatório.
//
// Lê os comprovantes e os leads de cada academia (só o dono). Grava em lotes de
// 400. A saída mostra ids, nunca nome.

import process from 'node:process';
import admin from 'firebase-admin';
import { donoDaParcela } from '../src/lib/financeiro/donoDasParcelas.js';

const USO = 'Uso: node scripts/backfill-comprovantes-dono.js <tenantId> [<tenantId> ...] [--apply]';
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const APPLY = flags.includes('--apply');
const TENANTS = [...new Set(args.filter((a) => !a.startsWith('--')))];
const BATCH_SIZE = 400;

const desconhecidas = flags.filter((f) => f !== '--apply');
if (desconhecidas.length) {
  console.error(`Opção desconhecida: ${desconhecidas.join(', ')}`);
  console.error(USO);
  process.exit(1);
}
if (TENANTS.length === 0) {
  console.error(USO);
  console.error('O tenant é obrigatório. Não existe padrão: errar o alvo aqui varre a academia errada.');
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
const db = admin.firestore();
const col = (tenantId, path) => db.collection('artifacts').doc(tenantId).collection('public').doc('data').collection(path);

for (const tenantId of TENANTS) {
  if (!(await db.collection('tenants').doc(tenantId).get()).exists) {
    console.error(`Tenant "${tenantId}" não existe na coleção 'tenants'.`);
    process.exit(1);
  }
}

// Precondição que falhou: o documento mudou (9) ou sumiu (5) depois da leitura.
const PRECONDICAO_FALHOU = new Set([9, 5]);

async function sweep(tenantId) {
  const [leadsSnap, comprovantesSnap] = await Promise.all([
    col(tenantId, 'stronix_leads').select('consultantAuthUid').get(),
    col(tenantId, 'stronix_comprovantes').get(),
  ]);
  const leads = new Map(leadsSnap.docs.map((d) => [d.id, d.data()]));
  const plano = [];
  for (const d of comprovantesSnap.docs) {
    const para = donoDaParcela({ id: d.id, ...d.data() }, leads);
    if (para !== undefined) plano.push({ ref: d.ref, id: d.id, para, lidoEm: d.updateTime });
  }
  const semDono = plano.filter((p) => p.para === null).length;
  console.log(`  Comprovantes: ${comprovantesSnap.size} | sem o campo: ${plano.length} (${semDono} ficam com null)`);

  if (APPLY) {
    for (let i = 0; i < plano.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const p of plano.slice(i, i + BATCH_SIZE)) batch.update(p.ref, { donoAuthUid: p.para }, { lastUpdateTime: p.lidoEm });
      try {
        await batch.commit();
      } catch (err) {
        if (!PRECONDICAO_FALHOU.has(err?.code)) throw err;
        throw new Error(`Tenant "${tenantId}": o lote ${i / BATCH_SIZE + 1} foi recusado (um comprovante mudou depois da leitura). Nada desse lote foi gravado. Rode de novo, primeiro sem --apply.`);
      }
    }
  }
  return plano.length;
}

console.log(`\ndonoAuthUid dos comprovantes antigos. Modo: ${APPLY ? 'GRAVAR' : 'DRY-RUN'}\n`);
try {
  for (const tenantId of TENANTS) {
    console.log(`Tenant "${tenantId}"`);
    const n = await sweep(tenantId);
    console.log(`  ${APPLY ? 'Gravados' : 'A gravar'}: ${n}\n`);
  }
  if (!APPLY) console.log('DRY-RUN: nada foi gravado. Para gravar, rode de novo com --apply, com o ok do Johnny.');
  process.exit(0);
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
