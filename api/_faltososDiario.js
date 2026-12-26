// A conta diária dos faltosos nas academias com a catraca, no lugar da
// importação semanal do Faltantes. A tarefa agendada da Vercel chama o GET de
// api/zap.js com acao=faltosos-diario de manhã (8h UTC, 5h de Brasília; no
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
import { normalizarConfigFaltosos, normalizarUltimaImportacao } from '../src/lib/faltosos/configFaltosos.js';
import { riscoDe } from '../src/lib/faltosos/risco.js';
import { diaValido, hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { comTrancamento, trancamentosDaAcademia } from './_trancamentoDiario.js';
import { pagarDoDia } from './_pagarDiario.js';
import { stronizapDoDia } from './_loja.js';
import { stronizapNoBoleto } from '../src/lib/stronizapNoBoleto.js';

// Os mesmos valores de src/lib/firebase.js (CONFIG_PATH, CONFIG_FALTOSOS_ID e
// PROFESSORS_PATH), que a api não importa por trazer o SDK do navegador. O
// teste compara.
export const CONFIG_FALTOSOS = Object.freeze({ colecao: 'stronix_config', id: 'faltosos' });
const PROFESSORES = 'stronix_professores';
// O CONTRACTS_PATH de src/lib/firebase.js. O teste compara.
export const CONTRATOS = 'stronix_contratos';
// Documentos por getAll.
const LOTE_DE_LEITURA = 100;
// Transações de aluno que andam juntas, como as passagens da catraca.
const GRUPO = 20;
// Sem sinal do programa por mais que isso, a catraca está parada (PC desligado,
// programa fechado): contar viraria falta em massa.
const CATRACA_PARADA_MS = 2 * 24 * 60 * 60 * 1000;
// Depois disso não começa academia nova, para caber nos 30 s da função.
const PRAZO_MS = 20 * 1000;

const catracaParada = (t, agora) => {
  const visto = getSafeDateOrNull(t?.integrations?.catraca?.lastSeenAt);
  return !visto || agora.getTime() - visto.getTime() > CATRACA_PARADA_MS;
};

function autorizado(req) {
  const esperado = Buffer.from(`Bearer ${process.env.CRON_SECRET}`);
  const veio = Buffer.from(String(req.headers?.authorization || ''));
  return veio.length === esperado.length && timingSafeEqual(veio, esperado);
}

const comCatraca = (t) => Boolean(t?.integrations?.catraca?.keyHash) && !t.integrations.catraca.revokedAt
  && hasModule(t, MODULES.FALTOSOS);

// O primeiro dia do histórico da catraca: a menor chave das contagens do dia.
const inicioDoHistorico = (t) => Object.keys(t?.integrations?.catraca?.contagens || {}).filter(diaValido).sort()[0] || null;

// Relê o estado e o lead, refaz a conta só deste aluno e grava o estado,
// quando ele voltou, a linha da ficha (mesmo id da catraca e da importação), e
// o risco de abandono do lead, num update só desse campo. Não grava nada
// quando a conta, com o que está lá agora, não muda.
function gravarAluno(tenantId, leadId, contexto) {
  return adminDb.runTransaction(async (tx) => {
    const estadoRef = colecaoDaAcademia(tenantId, PATHS.FALTOSOS).doc(leadId);
    const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
    const estadoSnap = await tx.get(estadoRef);
    const leadSnap = await tx.get(leadRef);
    const lead = leadSnap.exists && leadSnap.data().lifecycleBucket === 'cliente' ? { id: leadSnap.id, ...leadSnap.data() } : null;
    const fora = leadSnap.exists && !lead && leadSnap.data().risco ? [{ id: leadSnap.id, ...leadSnap.data() }] : [];
    const p = planejarDia({
      ...contexto,
      clientes: lead ? [lead] : [],
      comRiscoFora: fora,
      estados: estadoSnap.exists ? { [leadId]: estadoSnap.data() } : {},
    });
    const novo = p.estados.find((e) => e.leadId === leadId);
    if (novo) {
      tx.set(estadoRef, novo.doc);
      const v = p.voltas.find((x) => x.leadId === leadId);
      if (v && lead) {
        const linha = linhaDaVolta({ lead, inicioFalta: v.inicioFalta, voltouEm: v.voltouEm, carimbo: admin.firestore.FieldValue.serverTimestamp() });
        tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(linha.id), linha.dados);
      }
    }
    const r = p.riscos.find((x) => x.leadId === leadId);
    if (r && leadSnap.exists) tx.update(leadRef, { risco: r.risco });
  });
}

// Os contratos (atual e em uso) de quem pode ter risco: quem já tem lead.risco
// e quem teria risco sem conferir os trancamentos, que só seguram a queda. Os
// outros nunca dependem do contrato, e não são lidos.
async function contratosDoRisco(tenantId, { clientes, estados, config, hojeDia, agora, inicioHistorico }) {
  const configRisco = normalizarConfigFaltosos(config).risco;
  const ids = [...new Set(clientes
    .filter((l) => l.risco || riscoDe({ lead: l, estado: estados[l.id] || null, hojeDia, agora, config: configRisco, inicioHistorico }))
    .flatMap((l) => [l.currentContractId, l.inUseContractId])
    .filter((id) => typeof id === 'string' && id))];
  const contratos = {};
  for (let i = 0; i < ids.length; i += LOTE_DE_LEITURA) {
    const refs = ids.slice(i, i + LOTE_DE_LEITURA).map((id) => colecaoDaAcademia(tenantId, CONTRATOS).doc(id));
    for (const snap of await adminDb.getAll(...refs)) if (snap.exists) contratos[snap.id] = snap.data();
  }
  return contratos;
}

async function contarAcademia(tenantId, tenant, agora) {
  const hojeDia = hojeEmBrasilia(agora);
  const configRef = colecaoDaAcademia(tenantId, CONFIG_FALTOSOS.colecao).doc(CONFIG_FALTOSOS.id);
  const [leadsSnap, estadosSnap, profsSnap, configSnap, vinculosSnap, comRiscoSnap] = await Promise.all([
    colecaoDaAcademia(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').get(),
    colecaoDaAcademia(tenantId, PATHS.FALTOSOS).get(),
    colecaoDaAcademia(tenantId, PROFESSORES).get(),
    configRef.get(),
    colecaoDaAcademia(tenantId, PATHS.VINCULOS).get(),
    // Os leads com risco, para quem saiu dos clientes perder o risco. Campo
    // de mapa, no índice automático.
    colecaoDaAcademia(tenantId, PATHS.LEADS).where('risco.nivel', 'in', ['alto', 'medio']).get(),
  ]);
  const config = configSnap.exists ? configSnap.data() : null;
  const clientes = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // Nenhum cliente com faltosos (ou riscos) abertos é leitura errada, e
  // encerraria todos (ou apagaria todos os riscos).
  if (clientes.length === 0 && (comRiscoSnap.size > 0 || estadosSnap.docs.some((d) => ['faltando', 'risco'].includes(d.data().status)))) {
    return { pulada: 'sem-clientes' };
  }
  // A passagem da importação para a catraca continua de onde o último
  // Faltantes parou.
  const contaAnterior = diaValido(config?.ultimaContaCatraca)
    ? config.ultimaContaCatraca
    : normalizarUltimaImportacao(config?.ultimaImportacao)?.dataFaltantes ?? null;

  const estados = Object.fromEntries(estadosSnap.docs.map((d) => [d.id, d.data()]));
  const inicioHistorico = inicioDoHistorico(tenant);
  const contexto = {
    contratos: await contratosDoRisco(tenantId, { clientes, estados, config, hojeDia, agora, inicioHistorico }),
    professoresAtivos: new Set(profsSnap.docs.filter((d) => d.data().ativo !== false).map((d) => d.id)),
    config,
    hojeDia,
    agora,
    contaAnterior,
    inicioHistorico,
    // Quem está ligado a um cliente da catraca: sem vínculo e sem presença, o
    // aluno não tem como ser medido e fica de fora.
    ligados: new Set(vinculosSnap.docs.map((d) => d.data().leadId).filter(Boolean)),
  };
  const plano = planejarDia({
    ...contexto,
    clientes,
    estados,
    comRiscoFora: comRiscoSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  });

  // A leitura de cima é só para achar quem muda. Cada um desses grava numa
  // transação que relê o estado e o lead e refaz a conta dele: o contato que o
  // professor registrou ou a volta que a catraca gravou depois da leitura não
  // são desfeitos. Quem só mudou o risco também entra.
  const ids = [...new Set([...plano.estados, ...plano.riscos].map((e) => e.leadId))];
  for (let i = 0; i < ids.length; i += GRUPO) {
    await Promise.all(ids.slice(i, i + GRUPO).map((leadId) => gravarAluno(tenantId, leadId, contexto)));
  }
  await configRef.set({ ultimaContaCatraca: hojeDia }, { merge: true });
  return { resumo: plano.resumo };
}

export async function handleFaltososDiario(req, res) {
  if (!process.env.CRON_SECRET) return res.status(503).json({ error: 'desligado' });
  if (!autorizado(req)) return res.status(401).json({ error: 'Credencial inválida' });

  const agora = new Date();
  // O prazo conta desde o começo, com o trancamento junto.
  const inicio = Date.now();
  const todas = (await adminDb.collection('tenants').get()).docs.map((d) => ({ id: d.id, dados: d.data() }));

  // Primeiro o trancamento (spec 2026-12-04-trancamento): quem volta hoje já
  // conta como ativo na conta dos faltosos, e quem tranca hoje sai dela.
  let trancamentoFalhou = 0;
  for (const t of todas.filter((x) => comTrancamento(x.dados))) {
    const avisar = async (err) => {
      trancamentoFalhou += 1;
      await captureError(scrubbedError('trancamento-diario', err), req);
      console.error('trancamento-diario falhou', t.id, err?.code ?? err?.name);
    };
    try {
      const r = await trancamentosDaAcademia(t.id, agora, avisar);
      if (r.trancados || r.reativados || r.desmarcados) console.info('trancamento-diario', t.id, r);
    } catch (err) {
      await avisar(err);
    }
  }

  // As contas a pagar que se repetem: o mês que falta nasce aqui, nas mesmas
  // academias do trancamento (a Gestão que não está arquivada).
  let pagarFalhou = 0;
  for (const t of todas.filter((x) => comTrancamento(x.dados))) {
    const avisar = async (err) => {
      pagarFalhou += 1;
      await captureError(scrubbedError('pagar-diario', err), req);
      console.error('pagar-diario falhou', t.id, err?.code ?? err?.name);
    };
    try {
      const r = await pagarDoDia(t.id, agora, avisar);
      if (r.lancadas) console.info('pagar-diario', t.id, r);
    } catch (err) {
      await avisar(err);
    }
  }

  // O Stronizap da Loja no boleto do Stronilead: a linha entra na mensalidade
  // quando o teste acaba e sai com o cancelamento, e a situação da mensalidade
  // vai de novo ao Stronizap (api/_loja.js).
  let stronizapFalhou = 0;
  for (const t of todas.filter((x) => stronizapNoBoleto(x.dados))) {
    try {
      const r = await stronizapDoDia(t.id, t.dados, agora);
      if (r.sincronizou) console.info('stronizap-diario', t.id, r);
    } catch (err) {
      stronizapFalhou += 1;
      await captureError(scrubbedError('stronizap-diario', err), req);
      console.error('stronizap-diario falhou', t.id, err?.code ?? err?.name);
    }
  }

  const tenants = todas.filter((t) => comCatraca(t.dados));
  let falharam = 0;
  const puladas = [];
  const pular = (academia, motivo) => {
    puladas.push({ academia, motivo });
    console.warn('faltosos-diario pulou', academia, motivo);
  };
  for (const t of tenants) {
    if (Date.now() - inicio > PRAZO_MS) { pular(t.id, 'prazo'); continue; }
    if (catracaParada(t.dados, agora)) { pular(t.id, 'catraca-parada'); continue; }
    try {
      const r = await contarAcademia(t.id, t.dados, agora);
      if (r.pulada) pular(t.id, r.pulada);
      else console.info('faltosos-diario', t.id, r.resumo);
    } catch (err) {
      falharam += 1;
      // Só o código e a pilha: a mensagem do Firestore pode levar dado do aluno.
      await captureError(scrubbedError('faltosos-diario', err), req);
      console.error('faltosos-diario falhou', t.id, err?.code ?? err?.name);
    }
  }
  return res.status(200).json({ ok: true, academias: tenants.length, falharam, puladas, ...(trancamentoFalhou ? { trancamentoFalhou } : {}), ...(pagarFalhou ? { pagarFalhou } : {}), ...(stronizapFalhou ? { stronizapFalhou } : {}) });
}
