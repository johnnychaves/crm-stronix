// Cobertura do link universal de indicação numa academia: quantos clientes
// ativos o link reconheceria hoje e o que falta nos outros. SÓ LEITURA: nunca
// grava nada. Imprime contagens e ids de ficha, nunca nome, CPF ou telefone.
//
// Uso (mesmas credenciais Admin das funções api/, do .env.local do checkout
// principal):
//   node --env-file=<checkout principal>/.env.local scripts/cobertura-link-indicacao.js <tenantId>
//
// O que fazer com o resultado:
//   - cpfSemDigitos: corrigir com scripts/backfill-scale-fields.js (primeiro --dry-run).
//   - cpfInvalido: CPF gravado com dígito verificador errado; a recepção corrige
//     no Cadastro da ficha, senão o aluno não acha a própria ficha.
//   - semCpf e semNascimento: a recepção completa no Cadastro da ficha, ou o
//     motor da Next Fit (scripts/sync-clientes-next-fit.js) quando houver
//     exportação nova.
//   - nascimentoEstranho: conferir a ficha; a comparação do link lê o dia em UTC.
//   - cpfRepetido: dois clientes ativos com o mesmo CPF; corrigir antes de ligar.

import process from 'node:process';
import admin from 'firebase-admin';
import { coverageOf } from '../api/_referralCoverage.js';

const TENANT_ID = process.argv.slice(2).find((a) => !a.startsWith('--')) || '';

if (!TENANT_ID) {
  console.error('Uso: node scripts/cobertura-link-indicacao.js <tenantId>');
  console.error('O tenant é obrigatório. Não existe default: errar o alvo aqui mede a academia errada.');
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

// Tenant inexistente varre um caminho vazio e conclui "0 clientes" como se
// tivesse dado certo. Recusar antes de medir.
const tenantDoc = await db.collection('tenants').doc(TENANT_ID).get();
if (!tenantDoc.exists) {
  console.error(`Tenant "${TENANT_ID}" não existe na coleção 'tenants'.`);
  process.exit(1);
}

const snap = await db
  .collection('artifacts').doc(TENANT_ID)
  .collection('public').doc('data')
  .collection('stronix_leads')
  .where('lifecycleBucket', '==', 'cliente')
  .get();

const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const r = coverageOf(leads, new Date());

console.log(`Academia: ${TENANT_ID}`);
console.log(`Clientes lidos: ${leads.length}`);
console.log(`Clientes com contrato ativo ou a vencer: ${r.clientesAtivos}`);
console.log(`Prontos para o link (CPF, nascimento e CPF único): ${r.prontos}`);
const lista = (titulo, ids) => {
  console.log(`\n${titulo}: ${ids.length}`);
  if (ids.length) console.log(ids.join(', '));
};
lista('Sem CPF', r.semCpf);
lista('CPF no cadastro, sem os dígitos derivados (cpfDigits)', r.cpfSemDigitos);
lista('CPF gravado com dígito verificador errado', r.cpfInvalido);
lista('Sem data de nascimento', r.semNascimento);
lista('Nascimento gravado em horário fora do esperado', r.nascimentoEstranho);
lista('CPF repetido entre clientes ativos', r.cpfRepetido);
console.log('\nSomente leitura: nada foi gravado.');
process.exit(0);
