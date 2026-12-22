// Marca no lead (bloqueioNextFit, src/lib/bloqueioNextFit.js) os clientes que já
// estavam bloqueados na Next Fit, para aparecerem em Clientes bloqueados na
// Gestão. Pedido do Johnny, 22/12/2026.
//
// A lista é um arquivo JSON lido à mão na Next Fit. Ela tem dívida de cliente:
// fica fora do repositório e se apaga depois de usar.
//   { "em": "2026-12-22", "clientes": [
//     { "leadId": "...", "idCliente": "123", "valorCentavos": 11980, "devendoDesde": "2026-07-18" } ] }
// `em` é o dia da leitura; `devendoDesde` é null para quem não deve.
//
// Confere, antes de gravar, que o lead existe, que não é o cliente de teste e
// que o `idCliente` está ligado a ele em stronix_catraca_vinculos (quem não tem
// vínculo aparece na lista para conferir à mão). Um problema na lista para tudo.
// Quem já tem a marca não entra. Atenção: rodar de novo depois de um Liberar
// marca de novo quem foi liberado. Não cria parcela nem mexe na Next Fit.
//
// Uso (mesmas credenciais Admin das funções api/):
//   FIREBASE_ADMIN_PROJECT_ID=... FIREBASE_ADMIN_CLIENT_EMAIL=... FIREBASE_ADMIN_PRIVATE_KEY=... \
//   node scripts/import-bloqueados-next-fit.js <tenantId> <lista.json> [--apply]
//
//   - Sem --apply: DRY-RUN, só mostra o que faria. (padrão)
//   - --apply:     grava, tudo ou nada. Só com o ok do Johnny, depois do DRY-RUN.
//
// A saída mostra ids e contagens, nunca nome nem valor por cliente.

import process from 'node:process';
import { readFileSync } from 'node:fs';
import admin from 'firebase-admin';
import { bloqueioNextFitDe, marcaDoBloqueio } from '../src/lib/bloqueioNextFit.js';

const parar = (...linhas) => { linhas.forEach((l) => console.error(l)); process.exit(1); };
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const [tenantId, arquivo, sobra] = args.filter((a) => !a.startsWith('--'));
const APPLY = flags.includes('--apply');
if (!tenantId || !arquivo || sobra || flags.some((f) => f !== '--apply')) {
  parar('Uso: node scripts/import-bloqueados-next-fit.js <tenantId> <lista.json> [--apply]');
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  parar('Faltam env vars: FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
}

const { em, clientes } = JSON.parse(readFileSync(arquivo, 'utf8'));
// O lote do Firestore vai até 500, e a lista inteira grava ou nada grava.
if (!Array.isArray(clientes) || !clientes.length || clientes.length > 500) parar('A lista precisa ter de 1 a 500 clientes.');
if (new Set(clientes.map((c) => c.leadId)).size !== clientes.length) parar('Há lead repetido na lista.');

admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
const db = admin.firestore();

async function run() {
  const tenant = await db.collection('tenants').doc(tenantId).get();
  if (!tenant.exists) parar(`Tenant "${tenantId}" não existe na coleção 'tenants'.`);
  if (!(tenant.get('modules') || []).includes('faltosos')) parar(`Tenant "${tenantId}" não é da Gestão: a tela não existe lá.`);
  const base = db.collection('artifacts').doc(tenantId).collection('public').doc('data');
  const leads = await db.getAll(...clientes.map((c) => base.collection('stronix_leads').doc(String(c.leadId))));
  const vinculos = await db.getAll(...clientes.map((c) => base.collection('stronix_catraca_vinculos').doc(String(c.idCliente))));

  const problemas = [];
  const semVinculo = [];
  const gravar = [];
  let jaMarcados = 0;
  clientes.forEach((c, i) => {
    const lead = leads[i];
    if (!lead.exists) { problemas.push(`${c.leadId}: lead não existe`); return; }
    if (lead.get('teste') === true) { problemas.push(`${c.leadId}: é o cliente de teste`); return; }
    const ligado = vinculos[i].exists ? vinculos[i].get('leadId') : null;
    if (ligado && ligado !== c.leadId) { problemas.push(`${c.leadId}: o cliente ${c.idCliente} da Next Fit está ligado a outro lead`); return; }
    if (!ligado) semVinculo.push(c.leadId);
    let marca;
    try { marca = marcaDoBloqueio(c, em); } catch (e) { problemas.push(`${c.leadId}: ${e.message}`); return; }
    if (bloqueioNextFitDe(lead.data())) { jaMarcados += 1; return; }
    gravar.push({ ref: lead.ref, marca, lastUpdateTime: lead.updateTime });
  });

  console.log(`\nBloqueados da Next Fit em "${tenantId}", lista de ${em}. Modo: ${APPLY ? 'GRAVAR' : 'DRY-RUN'}`);
  console.log(`  Na lista: ${clientes.length} | já marcados: ${jaMarcados} | ${APPLY ? 'para gravar' : 'a gravar'}: ${gravar.length}`);
  console.log(`  Dívida somada dos que entram: R$ ${(gravar.reduce((s, g) => s + g.marca.valorCentavos, 0) / 100).toFixed(2)}`);
  if (semVinculo.length) console.log(`  Sem vínculo da catraca, confira à mão: ${semVinculo.join(', ')}`);
  if (problemas.length) parar('  Problemas, nada foi gravado:', ...problemas.map((p) => `    ${p}`));
  if (!APPLY) { console.log('DRY-RUN: nada foi gravado. Para gravar, rode de novo com --apply, com o ok do Johnny.'); return; }
  if (!gravar.length) return;

  // update com a hora da leitura: um lead que mudou ou sumiu no meio derruba tudo.
  const batch = db.batch();
  gravar.forEach((g) => batch.update(g.ref, { bloqueioNextFit: g.marca }, { lastUpdateTime: g.lastUpdateTime }));
  await batch.commit();
  console.log(`  Gravados: ${gravar.length}.`);
}

run().then(() => process.exit(0)).catch((err) => { console.error(`Nada foi gravado. ${err.message || err}`); process.exit(1); });
