// Grava o resumo da presença (lead.presenca { ultimoDia, ultimaHora, dias })
// nos leads que já tinham presença antes do deploy da última presença na Meta
// diária (spec 2026-12-01-meta-ultima-presenca).
//
// CONTEXTO: a Meta diária mostra a última presença e as vezes nos últimos 30
// dias lendo o lead.presenca, que a transação da catraca grava desde o deploy
// (mesclarResumo, em api/_catracaPresenca.js). Quem não passou na catraca
// depois do deploy fica sem o resumo até este script rodar.
//
// O resumo sai de resumoDosDocs (api/_catracaPresenca.js, com teste), a partir
// dos documentos de stronix_presencas do lead com `mes` nos últimos 150 dias
// (catraca e agenda). Quem já está certo não entra. Rodar de novo é seguro.
//
// Cada lead é gravado com a precondição da hora da última gravação que a
// leitura viu (lastUpdateTime). O que mudou depois da leitura derruba o lote
// inteiro, e o script para e diz o que fazer.
//
// Uso (mesmas credenciais Admin das funções api/):
//   FIREBASE_ADMIN_PROJECT_ID=... \
//   FIREBASE_ADMIN_CLIENT_EMAIL=... \
//   FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n" \
//   node scripts/backfill-presenca-resumo.js <tenantId> [<tenantId> ...] [--apply]
//
//   - Sem --apply: DRY-RUN, só lista o que mudaria e não grava nada. (padrão)
//   - --apply:     grava. Só com o ok do Johnny, depois do DRY-RUN.
//   - tenantId:    um ou mais, obrigatório. Não existe padrão: errar o alvo
//                  aqui varre a academia errada.
//
// Grava em lotes de 400. A saída mostra ids e datas, nunca o nome.

import process from 'node:process';
import admin from 'firebase-admin';
import { resumoDosDocs } from '../api/_catracaPresenca.js';
import { hojeEmBrasilia, mesDoDia, somarDias } from '../src/lib/faltosos/dias.js';

const USO = 'Uso: node scripts/backfill-presenca-resumo.js <tenantId> [<tenantId> ...] [--apply]';
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const APPLY = flags.includes('--apply');
const TENANTS = [...new Set(args.filter((a) => !a.startsWith('--')))];

const BATCH_SIZE = 400;
const LEITURA = 300;
const MOSTRA = 10;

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
const baseDe = (tenantId) => db.collection('artifacts').doc(tenantId).collection('public').doc('data');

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

// O Firestore pode devolver as chaves do mapa em outra ordem: compara campo a campo.
const igual = (a, b) => Boolean(a) && a.ultimoDia === b.ultimoDia && (a.ultimaHora ?? null) === b.ultimaHora
  && Array.isArray(a.dias) && a.dias.join() === b.dias.join();

// Lê os documentos de presença com `mes` a partir de 150 dias atrás (o
// histórico da catraca começa em 03/08/2026), junta por lead e compara com o
// resumo gravado. Os documentos semanais antigos, sem `mes`, ficam de fora.
async function planejar(tenantId) {
  const base = baseDe(tenantId);
  const desde = mesDoDia(somarDias(hojeEmBrasilia(), -150));
  const snap = await base.collection('stronix_presencas').where('mes', '>=', desde).get();
  const porLead = new Map();
  snap.forEach((d) => {
    const v = d.data();
    if (!v?.leadId) return;
    if (!porLead.has(v.leadId)) porLead.set(v.leadId, []);
    porLead.get(v.leadId).push(v);
  });
  const ids = [...porLead.keys()];
  const mudancas = [];
  for (let i = 0; i < ids.length; i += LEITURA) {
    const refs = ids.slice(i, i + LEITURA).map((id) => base.collection('stronix_leads').doc(id));
    const leads = await db.getAll(...refs);
    for (const lead of leads) {
      if (!lead.exists) continue;
      // Dia no futuro (relógio errado num documento importado) não vira o último dia.
      const hoje = hojeEmBrasilia();
      const docs = porLead.get(lead.id).map((d) => ({ ...d, dias: Object.fromEntries(Object.entries(d.dias || {}).filter(([dia]) => dia <= hoje)) }));
      const resumo = resumoDosDocs(docs);
      if (!resumo || igual(lead.get('presenca'), resumo)) continue;
      mudancas.push({ ref: lead.ref, resumo, lastUpdateTime: lead.updateTime });
    }
  }
  return { alunos: porLead.size, mudancas };
}

async function sweep(tenantId) {
  const { alunos, mudancas } = await planejar(tenantId);
  const tag = APPLY ? 'GRAVA' : 'DRY  ';
  console.log(`  ${alunos} alunos com presença, ${mudancas.length} resumos para gravar.`);
  for (const m of mudancas.slice(0, MOSTRA)) {
    console.log(`  [${tag}] lead ${m.ref.id}: último dia ${m.resumo.ultimoDia}, ${m.resumo.dias.length} dias`);
  }
  if (mudancas.length > MOSTRA) console.log(`  ... e mais ${mudancas.length - MOSTRA}.`);

  if (APPLY) {
    // update, e não set com merge: um lead que sumiu entre a leitura e a
    // gravação derruba o lote. A precondição lastUpdateTime exige o lead como a
    // leitura o viu.
    const lotes = Math.ceil(mudancas.length / BATCH_SIZE);
    for (let i = 0; i < mudancas.length; i += BATCH_SIZE) {
      const lote = i / BATCH_SIZE + 1;
      const batch = db.batch();
      for (const m of mudancas.slice(i, i + BATCH_SIZE)) {
        if (!m.lastUpdateTime) throw new Error(`Sem a hora da leitura do lead ${m.ref.id}. Nada deste lote foi gravado.`);
        batch.update(m.ref, { presenca: m.resumo }, { lastUpdateTime: m.lastUpdateTime });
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

  return { alunos, mudam: mudancas.length };
}

async function run() {
  console.log(`\nResumo da presença dos leads. Modo: ${APPLY ? 'GRAVAR' : 'DRY-RUN'}\n`);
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
    console.log(`  Alunos: ${r.alunos} | ${APPLY ? 'gravados' : 'a gravar'}: ${r.mudam}\n`);
    feitos.push(tenantId);
  }
  if (!APPLY) console.log('DRY-RUN: nada foi gravado. Para gravar, rode de novo com --apply, com o ok do Johnny.');
}

run().then(() => process.exit(0)).catch((err) => { console.error(err.message || err); process.exit(1); });
