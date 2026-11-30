// Grava o birthMonthDay ('MM-DD') nos leads salvos antes do aviso de
// aniversário do Início (spec 2026-11-29-inicio; decisão do Johnny em
// 29/11/2026).
//
// CONTEXTO: o Início e o sino avisam o aniversário do dia lendo os leads com
// o birthMonthDay de hoje. O campo nasce do birthDate em todo lugar que grava o
// nascimento (src/lib/aniversario.js), mas só a partir do deploy do PR 2 do
// Início. Até este script rodar, só avisam os leads salvos depois do deploy.
//
// A decisão de quem muda mora em planBirthMonthDay (src/lib/aniversario.js),
// com teste: lead com nascimento ganha o campo, o campo que sobrou sem
// nascimento vai para null, e quem já está certo não entra. Rodar de novo é
// seguro.
//
// Cada documento é gravado com a precondição da hora da última gravação que a
// leitura viu (lastUpdateTime). O que mudou depois da leitura derruba o lote
// inteiro, e o script para e diz o que fazer.
//
// Uso (mesmas credenciais Admin das funções api/):
//   FIREBASE_ADMIN_PROJECT_ID=... \
//   FIREBASE_ADMIN_CLIENT_EMAIL=... \
//   FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n" \
//   node scripts/backfill-birth-month-day.js <tenantId> [<tenantId> ...] [--apply]
//
//   - Sem --apply: DRY-RUN, só lista o que mudaria e não grava nada. (padrão)
//   - --apply:     grava. Só com o ok do Johnny, depois do DRY-RUN.
//   - tenantId:    um ou mais, obrigatório. Não existe padrão: errar o alvo
//                  aqui varre a academia errada.
//
// Lê a coleção inteira de leads de cada academia (só o birthDate e o
// birthMonthDay). Grava em lotes de 400. A saída mostra ids e o dia e mês, nunca
// o nome nem a data inteira.

import process from 'node:process';
import admin from 'firebase-admin';
import { planBirthMonthDay } from '../src/lib/aniversario.js';

// O nascimento é gravado à meia-noite do navegador da academia, em Brasília, e
// o dia e o mês saem dos getters locais (src/lib/aniversario.js). Com o fuso
// fixo, a resposta é a mesma em qualquer máquina, como no
// backfill-contract-seamless.js: em UTC, um nascimento gravado à meia-noite de
// Brasília ainda cairia no mesmo dia, mas um gravado fora dela poderia não cair.
process.env.TZ = 'America/Sao_Paulo';

const USO = 'Uso: node scripts/backfill-birth-month-day.js <tenantId> [<tenantId> ...] [--apply]';
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const APPLY = flags.includes('--apply');
const TENANTS = [...new Set(args.filter((a) => !a.startsWith('--')))];

const LEADS_PATH = 'stronix_leads';
const BATCH_SIZE = 400;

// Opção com erro de digitação não pode virar outra coisa em silêncio.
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

const leadsCol = (tenantId) => db
  .collection('artifacts').doc(tenantId)
  .collection('public').doc('data')
  .collection(LEADS_PATH);

// Tenant inexistente varre um caminho vazio e conclui "0 a gravar" como se
// tivesse dado certo. Todos os ids são conferidos antes de varrer qualquer um,
// para o --apply não parar no meio.
const inexistentes = [];
for (const tenantId of TENANTS) {
  const tenantDoc = await db.collection('tenants').doc(tenantId).get();
  if (!tenantDoc.exists) inexistentes.push(tenantId);
}
if (inexistentes.length) {
  for (const tenantId of inexistentes) console.error(`Tenant "${tenantId}" não existe na coleção 'tenants'.`);
  const todos = await db.collection('tenants').listDocuments();
  if (todos.length) {
    console.error('Tenants cadastrados:');
    for (const t of todos) console.error(`  ${t.id}`);
  }
  process.exit(1);
}

// Códigos do Firestore (gRPC) para a precondição que falhou: o documento mudou
// depois da leitura (FAILED_PRECONDITION) ou sumiu (NOT_FOUND).
const PRECONDICAO_FALHOU = new Set([9, 5]);

class LoteRecusado extends Error {}

async function sweep(tenantId) {
  const snap = await leadsCol(tenantId).select('birthDate', 'birthMonthDay').get();
  const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const lidoEm = new Map(snap.docs.map((d) => [d.id, d.updateTime]));
  const plano = planBirthMonthDay(leads);
  const tag = APPLY ? 'GRAVA' : 'DRY  ';
  for (const p of plano) console.log(`  [${tag}] lead ${p.id}: birthMonthDay ${p.de ?? 'vazio'} -> ${p.para ?? 'null'}`);

  if (APPLY) {
    // update, e não set com merge: um lead que sumiu entre a leitura e a
    // gravação derruba o lote. A precondição lastUpdateTime exige o lead como a
    // leitura o viu.
    const lotes = Math.ceil(plano.length / BATCH_SIZE);
    for (let i = 0; i < plano.length; i += BATCH_SIZE) {
      const lote = i / BATCH_SIZE + 1;
      const batch = db.batch();
      for (const p of plano.slice(i, i + BATCH_SIZE)) {
        const lastUpdateTime = lidoEm.get(p.id);
        if (!lastUpdateTime) throw new Error(`Sem a hora da leitura do lead ${p.id}. Nada deste lote foi gravado.`);
        batch.update(leadsCol(tenantId).doc(p.id), { birthMonthDay: p.para }, { lastUpdateTime });
      }
      try {
        await batch.commit();
      } catch (err) {
        if (!PRECONDICAO_FALHOU.has(err?.code)) throw err;
        const anteriores = lote - 1;
        throw new LoteRecusado([
          `Tenant "${tenantId}": o lote ${lote} de ${lotes} foi recusado. Um lead mudou, ou foi apagado, depois da leitura. Nada desse lote foi gravado.`,
          anteriores === 1 ? 'O lote anterior deste tenant já está gravado.' : null,
          anteriores > 1 ? `Os ${anteriores} lotes anteriores deste tenant já estão gravados.` : null,
          'Rode de novo, primeiro sem --apply, para conferir a lista atualizada. Quem já está certo não entra de novo.',
          `Detalhe do Firestore: ${err.message}`,
        ].filter(Boolean).join('\n'));
      }
    }
  }

  return { lidos: leads.length, mudam: plano.length };
}

async function run() {
  console.log(`\nbirthMonthDay dos leads antigos. Modo: ${APPLY ? 'GRAVAR' : 'DRY-RUN'}\n`);
  const feitos = [];
  for (const tenantId of TENANTS) {
    console.log(`Tenant "${tenantId}"`);
    let r;
    try {
      r = await sweep(tenantId);
    } catch (err) {
      if (err instanceof LoteRecusado && feitos.length) {
        err.message += `\nOs tenants anteriores desta execução foram gravados por inteiro: ${feitos.join(', ')}.`;
      }
      throw err;
    }
    console.log(`  Lidos: ${r.lidos} | ${APPLY ? 'gravados' : 'a gravar'}: ${r.mudam}\n`);
    feitos.push(tenantId);
  }
  if (!APPLY) console.log('DRY-RUN: nada foi gravado. Para gravar, rode de novo com --apply, com o ok do Johnny.');
}

run().then(() => process.exit(0)).catch((err) => { console.error(err.message || err); process.exit(1); });
