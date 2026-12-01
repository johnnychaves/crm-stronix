// A conta diária dos faltosos nas academias com a catraca, no lugar da
// importação semanal do Faltantes. A tarefa agendada da Vercel chama o GET de
// api/zap.js com acao=faltosos-diario de manhã (9h UTC, 6h de Brasília; no
// plano Hobby, em qualquer minuto dessa hora) e o cabeçalho
// Authorization: Bearer <CRON_SECRET>. A conta é a de
// src/lib/faltosos/planoDiario.js; aqui só se lê e se grava.
// Spec: docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md.
import { timingSafeEqual } from 'node:crypto';
import { admin, adminDb } from './_firebaseAdmin.js';
import { captureError } from './_sentry.js';
import { PATHS, colecaoDaAcademia } from './_catracaBase.js';
import { linhaDaVolta } from './_catracaPresenca.js';
import { scrubbedError } from './_zapLead.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { planejarDia } from '../src/lib/faltosos/planoDiario.js';
import { normalizarUltimaImportacao } from '../src/lib/faltosos/configFaltosos.js';
import { diaValido, hojeEmBrasilia } from '../src/lib/faltosos/dias.js';

// Os mesmos valores de src/lib/firebase.js (CONFIG_PATH, CONFIG_FALTOSOS_ID e
// PROFESSORS_PATH), que a api não importa por trazer o SDK do navegador. O
// teste compara.
export const CONFIG_FALTOSOS = Object.freeze({ colecao: 'stronix_config', id: 'faltosos' });
const PROFESSORES = 'stronix_professores';
const LOTE = 400;

function autorizado(req) {
  const esperado = Buffer.from(`Bearer ${process.env.CRON_SECRET}`);
  const veio = Buffer.from(String(req.headers?.authorization || ''));
  return veio.length === esperado.length && timingSafeEqual(veio, esperado);
}

const comCatraca = (t) => Boolean(t?.integrations?.catraca?.keyHash) && !t.integrations.catraca.revokedAt
  && hasModule(t, MODULES.FALTOSOS);

// O primeiro dia do histórico da catraca: a menor chave das contagens do dia.
const inicioDoHistorico = (t) => Object.keys(t?.integrations?.catraca?.contagens || {}).filter(diaValido).sort()[0] || null;

async function contarAcademia(tenantId, tenant, agora) {
  const hojeDia = hojeEmBrasilia(agora);
  const configRef = colecaoDaAcademia(tenantId, CONFIG_FALTOSOS.colecao).doc(CONFIG_FALTOSOS.id);
  const [leadsSnap, estadosSnap, profsSnap, configSnap, vinculosSnap] = await Promise.all([
    colecaoDaAcademia(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').get(),
    colecaoDaAcademia(tenantId, PATHS.FALTOSOS).get(),
    colecaoDaAcademia(tenantId, PROFESSORES).get(),
    configRef.get(),
    colecaoDaAcademia(tenantId, PATHS.VINCULOS).get(),
  ]);
  const config = configSnap.exists ? configSnap.data() : null;
  const clientes = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // A passagem da importação para a catraca continua de onde o último
  // Faltantes parou.
  const contaAnterior = diaValido(config?.ultimaContaCatraca)
    ? config.ultimaContaCatraca
    : normalizarUltimaImportacao(config?.ultimaImportacao)?.dataFaltantes ?? null;

  const plano = planejarDia({
    clientes,
    estados: Object.fromEntries(estadosSnap.docs.map((d) => [d.id, d.data()])),
    professoresAtivos: new Set(profsSnap.docs.filter((d) => d.data().ativo !== false).map((d) => d.id)),
    config,
    hojeDia,
    agora,
    contaAnterior,
    inicioHistorico: inicioDoHistorico(tenant),
    // Quem está ligado a um cliente da catraca: sem vínculo e sem presença, o
    // aluno não tem como ser medido e fica de fora.
    ligados: new Set(vinculosSnap.docs.map((d) => d.data().leadId).filter(Boolean)),
  });

  // Um aluno por unidade, que nunca se parte entre lotes: o estado e, quando
  // ele voltou, a linha da ficha, com o mesmo id da catraca e da importação.
  const porId = new Map(clientes.map((l) => [l.id, l]));
  const voltaDe = new Map(plano.voltas.map((v) => [v.leadId, v]));
  const carimbo = admin.firestore.FieldValue.serverTimestamp();
  const unidades = plano.estados.map(({ leadId, doc }) => {
    const ops = [[colecaoDaAcademia(tenantId, PATHS.FALTOSOS).doc(leadId), doc]];
    const v = voltaDe.get(leadId);
    if (v) {
      const linha = linhaDaVolta({ lead: porId.get(leadId), inicioFalta: v.inicioFalta, voltouEm: v.voltouEm, carimbo });
      ops.push([colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(linha.id), linha.dados]);
    }
    return ops;
  });
  let lote = [];
  const gravar = async () => {
    if (!lote.length) return;
    const b = adminDb.batch();
    for (const [ref, dados] of lote) b.set(ref, dados);
    await b.commit();
    lote = [];
  };
  for (const ops of unidades) {
    if (lote.length + ops.length > LOTE) await gravar();
    lote.push(...ops);
  }
  await gravar();
  await configRef.set({ ultimaContaCatraca: hojeDia }, { merge: true });
  return plano.resumo;
}

export async function handleFaltososDiario(req, res) {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'desligado' });
  if (!autorizado(req)) return res.status(401).json({ error: 'Credencial inválida' });

  const agora = new Date();
  const tenants = (await adminDb.collection('tenants').get()).docs
    .map((d) => ({ id: d.id, dados: d.data() }))
    .filter((t) => comCatraca(t.dados));
  let falharam = 0;
  for (const t of tenants) {
    try {
      const resumo = await contarAcademia(t.id, t.dados, agora);
      console.info('faltosos-diario', t.id, resumo);
    } catch (err) {
      falharam += 1;
      // Só o código e a pilha: a mensagem do Firestore pode levar dado do aluno.
      await captureError(scrubbedError('faltosos-diario', err), req);
      console.error('faltosos-diario falhou', t.id, err?.code ?? err?.name);
    }
  }
  return res.status(200).json({ ok: true, academias: tenants.length, falharam });
}
