// Importa da Next Fit as parcelas em aberto (Financeiro B, spec
// docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md,
// Parte 2). Lê o export "Contas a receber", casa cada linha com o cliente por
// telefone e nome (as regras do acerto de 11/11) e cria os títulos em aberto,
// no contrato do aluno ou como avulsa. Fica de fora o No Limit e o que está
// "Em andamento": a Next Fit Pay continua cobrando esses.
// As regras moram em src/lib/nextFitTitulos.js, com teste.
//
// Uso (a credencial de administrador vem do .env.local do checkout principal):
//   node --env-file=/Users/johnnybittencourt/STRONIX-FIRMA/06-sistemas/stronilead/.env.local \
//     scripts/import-titulos-next-fit.js <tenantId> \
//     --arquivo=<contas-receber.xlsx> --planos=<plano-next-fit.json> [--apply]
//
//   - Sem --apply: só o relatório. (padrão)
//   - Com --apply: cria os títulos que ainda não existem. Rodar de novo não
//     duplica: o id do título sai da própria linha do export.
//
// O relatório sai em ~/Backups/next-fit-sync/<tenant>-titulos-<data>/, fora do
// repositório, porque leva nome e telefone. O console mostra só contagens.

import process from 'node:process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import admin from 'firebase-admin';
import * as XLSX from 'xlsx';
import { buildIndex, leadItem, matchOne } from '../src/lib/nextFitSync.js';
import {
  chavesComOcorrencia, contratoDaLinha, faltamColunas, lerLinha, motivoFora, notaDoCasamento, ordensNoContrato, tituloDaLinha,
} from '../src/lib/nextFitTitulos.js';

const USO = 'Uso: node --env-file=<.env.local> scripts/import-titulos-next-fit.js <tenantId> --arquivo=<xlsx> --planos=<json> [--apply]';
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const APPLY = args.includes('--apply');
const TENANT = args.find((a) => !a.startsWith('--'));
const ARQUIVO = flag('arquivo');
const PLANOS = flag('planos');

const desconhecidas = args.filter((a) => a.startsWith('--') && a !== '--apply' && !/^--(arquivo|planos)=/.test(a));
if (desconhecidas.length || !TENANT || !ARQUIVO || !PLANOS) {
  console.error(`${desconhecidas.length ? `Opção desconhecida: ${desconhecidas.join(', ')}\n` : ''}${USO}\nO tenant é obrigatório. Não existe padrão.`);
  process.exit(1);
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  console.error('Faltam env vars: FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
  process.exit(1);
}
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
const db = admin.firestore();

const col = (name) => db.collection('artifacts').doc(TENANT).collection('public').doc('data').collection(name);
const readAll = async (name) => (await col(name).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const asDate = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null);
const idDoTitulo = (chave) => `nf-${crypto.createHash('sha1').update(chave).digest('hex').slice(0, 20)}`;

async function run() {
  if (!(await db.collection('tenants').doc(TENANT).get()).exists) {
    console.error(`Tenant "${TENANT}" não existe na coleção 'tenants'.`);
    process.exit(1);
  }

  // As datas do export são texto dd/mm/aaaa: lidas como vêm (raw), sem conversão de fuso.
  const wb = XLSX.read(fs.readFileSync(ARQUIVO), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
  const faltam = faltamColunas(Object.keys(rows[0] || {}));
  if (faltam.length) {
    console.error(`O arquivo não é o export de Contas a receber da Next Fit. Faltam: ${faltam.join(', ')}`);
    process.exit(1);
  }
  const planMap = JSON.parse(fs.readFileSync(PLANOS, 'utf8'));

  const [leads, contratos, titulos] = await Promise.all([readAll('stronix_leads'), readAll('stronix_contratos'), readAll('stronix_titulos')]);
  const index = buildIndex(leads.map(leadItem));
  // O dono de hoje de cada lead, copiado na parcela (perfis de acesso, PR 5).
  const donoDoLead = new Map(leads.map((l) => [l.id, l.consultantAuthUid ?? null]));
  const contratosDoLead = new Map();
  for (const k of contratos) {
    if (!k.leadId) continue;
    if (!contratosDoLead.has(k.leadId)) contratosDoLead.set(k.leadId, []);
    contratosDoLead.get(k.leadId).push({ ...k, startsAt: asDate(k.startsAt), endsAt: asDate(k.endsAt) });
  }
  const existentes = new Set(titulos.map((t) => t.id));
  const maiorOrdem = new Map();
  for (const t of titulos) {
    if (t.contratoId) maiorOrdem.set(t.contratoId, Math.max(maiorOrdem.get(t.contratoId) ?? 0, Number(t.ordem) || 0));
  }

  const fora = [];
  const semCliente = [];
  const entram = [];
  const jaExistem = [];
  const linhas = rows.map(lerLinha);
  // O contador de ocorrência conta o arquivo inteiro, para o id não mudar com os filtros.
  const chaves = chavesComOcorrencia(linhas);
  linhas.forEach((linha, i) => {
    const motivo = motivoFora(linha);
    if (motivo) { fora.push({ linha, motivo }); return; }
    const r = matchOne({ cpfDigits: null, phoneKey: linha.phoneKey, nameLower: linha.nameLower }, index, { prefer: (it) => it.isClient });
    if (!r.item) { semCliente.push({ linha, motivo: r.kind === 'ambiguous' ? 'Homônimo' : 'Não achado' }); return; }
    const id = idDoTitulo(chaves[i]);
    // Garantia extra: um id repetido cai aqui em vez de derrubar o lote no create.
    if (existentes.has(id)) { jaExistem.push({ linha, id }); return; }
    existentes.add(id);
    const leadId = r.item.id;
    const contrato = contratoDaLinha(linha, contratosDoLead.get(leadId), planMap);
    entram.push({ id, linha, leadId, donoAuthUid: donoDoLead.get(leadId) ?? null, contratoId: contrato?.id ?? null, nota: notaDoCasamento(r.kind) });
  });
  // A ordem dentro do contrato segue o vencimento, não a ordem do arquivo.
  const ordens = ordensNoContrato(entram, maiorOrdem);
  const aCriar = entram.map((e) => ({
    ...e, data: tituloDaLinha({ linha: e.linha, leadId: e.leadId, contratoId: e.contratoId, ordem: ordens.get(e.id), tenantId: TENANT, donoAuthUid: e.donoAuthUid }),
  }));

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const outDir = path.join(os.homedir(), 'Backups', 'next-fit-sync', `${TENANT}-titulos-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const reais = (c) => (c / 100).toFixed(2).replace('.', ',');
  const txt = ({ linha }, extra = '') => `${linha.cliente} | ${linha.descricao} | venc. ${linha.vencimento ?? '?'} | R$ ${Number.isFinite(linha.valorCentavos) ? reais(linha.valorCentavos) : '?'}${extra}`;
  const noContrato = aCriar.filter((x) => x.data.contratoId);
  const avulsas = aCriar.filter((x) => !x.data.contratoId);
  const soma = (lista) => reais(lista.reduce((s, x) => s + x.data.valorCentavos, 0));
  // Recebido e Cancelado são a maior parte do arquivo e não interessam na lista; contam no total.
  const foraQueImporta = fora.filter((x) => !['Situação Recebido', 'Situação Cancelado'].includes(x.motivo));
  const relatorio = [
    `Importação de parcelas em aberto da Next Fit, ${TENANT}, ${stamp}`,
    `Linhas no arquivo: ${rows.length}`,
    `A criar no contrato: ${noContrato.length} (R$ ${soma(noContrato)})`,
    `A criar como avulsa: ${avulsas.length} (R$ ${soma(avulsas)})`,
    `Já importadas antes: ${jaExistem.length}`,
    `Sem cliente: ${semCliente.length}`,
    `Fora: ${fora.length}`,
    '',
    '## No contrato', ...noContrato.map((x) => txt(x, ` -> ${x.data.rotulo}${x.nota}`)),
    '', '## Avulsas', ...avulsas.map((x) => txt(x, x.nota)),
    '', '## Sem cliente (não entram)', ...semCliente.map((x) => txt(x, ` -> ${x.motivo}`)),
    '', '## Fora (não entram, sem Recebido e Cancelado)', ...foraQueImporta.map((x) => txt(x, ` -> ${x.motivo}`)),
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'relatorio.txt'), relatorio, { mode: 0o600 });

  console.log(`No contrato: ${noContrato.length} · avulsas: ${avulsas.length} · já importadas: ${jaExistem.length} · sem cliente: ${semCliente.length} · fora: ${fora.length}`);
  console.log(`Relatório em ${outDir}`);

  if (!APPLY) { console.log('Sem --apply: nada foi gravado.'); return; }

  const { FieldValue } = admin.firestore;
  for (let i = 0; i < aCriar.length; i += 400) {
    const lote = db.batch();
    for (const x of aCriar.slice(i, i + 400)) lote.create(col('stronix_titulos').doc(x.id), { ...x.data, criadoEm: FieldValue.serverTimestamp() });
    await lote.commit();
    console.log(`Gravados ${Math.min(i + 400, aCriar.length)} de ${aCriar.length}`);
  }
}

run().catch((e) => {
  console.error('Falhou:', e?.code || '', e?.message || e);
  process.exit(1);
});
