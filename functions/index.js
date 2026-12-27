// O vigia do aviso ao STRONIX Coach (pedido do Johnny, 11/12/2026: "isso tem que
// rodar em tempo real"). A cada gravação de lead de uma academia com o Coach
// ligado, quando muda algo que o Coach mostra (aviso.js), manda à função
// ponte-stronilead do Coach só { acao: 'aluno-mudou', tenant, leadId }. O Coach
// busca o aluno pelo coach-aluno (api/_coach.js) e grava. Nenhum dado do aluno
// sai por aqui, nem vai ao log. Quando a agenda muda (aulas, fixos, grade e
// experimentais), o aviso é { acao: 'agenda-mudou', tenant }.
//
// Publicar (do computador do Johnny, com o OK dele): firebase deploy --only functions
// Segredos (Secret Manager, os mesmos valores da Vercel):
//   firebase functions:secrets:set COACH_PONTE_URL
//   firebase functions:secrets:set COACH_PONTE_SEGREDO
// Retry ligado: com o Coach fora do ar, o Firebase tenta de novo com espera
// crescente. A sincronização inteira das 5h30 do Coach continua como reserva.
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { COLECOES_DA_AGENDA, coachLigado, deveTentarDeNovo, mudouAAgenda, mudouParaOCoach } from './aviso.js';

initializeApp();
const COACH_PONTE_URL = defineSecret('COACH_PONTE_URL');
const COACH_PONTE_SEGREDO = defineSecret('COACH_PONTE_SEGREDO');

// A região do gatilho tem de ser a do banco do Firestore. Conferir antes do deploy.
const REGIAO = 'southamerica-east1';
const TEMPO_MS = 15000;
const CACHE_MS = 60 * 1000;

// A academia com o Coach ligado, lida no máximo uma vez por minuto por instância.
const cache = new Map();
async function academiaComCoach(tenantId) {
  const guardado = cache.get(tenantId);
  if (guardado && Date.now() - guardado.em < CACHE_MS) return guardado.ligado;
  const snap = await getFirestore().collection('tenants').doc(tenantId).get();
  const ligado = coachLigado(snap.exists ? snap.data() : null);
  cache.set(tenantId, { ligado, em: Date.now() });
  return ligado;
}

async function avisar(corpo) {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), TEMPO_MS);
  try {
    const r = await fetch(COACH_PONTE_URL.value(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': COACH_PONTE_SEGREDO.value() },
      body: JSON.stringify(corpo),
      signal: controle.signal,
    });
    return r.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

export const avisarCoach = onDocumentWritten({
  document: 'artifacts/{tenant}/public/data/stronix_leads/{leadId}',
  region: REGIAO,
  retry: true,
  secrets: [COACH_PONTE_URL, COACH_PONTE_SEGREDO],
  maxInstances: 5,
  timeoutSeconds: 30,
  memory: '256MiB',
}, async (event) => {
  const antes = event.data?.before?.exists ? event.data.before.data() : null;
  const depois = event.data?.after?.exists ? event.data.after.data() : null;
  if (!mudouParaOCoach(antes, depois)) return;
  const { tenant, leadId } = event.params;
  if (!(await academiaComCoach(tenant))) return;

  const status = await avisar({ acao: 'aluno-mudou', tenant, leadId });
  // Lança para o Firebase tentar de novo. Só a academia e o status vão ao log.
  if (deveTentarDeNovo(status)) throw new Error(`Coach não recebeu o aviso (${status})`);
  if (status >= 400) logger.warn('Coach recusou o aviso', { tenant, status });
});

// A agenda mudou (Johnny, 27/12/2026: o professor vê a troca na hora). Só a
// academia vai no aviso: o Coach avisa as telas abertas, e cada uma pergunta de
// novo pela coach-semana. Sem retry, porque um aviso atrasado não serve para
// nada e a tela confere sozinha a cada minuto.
const vigiaDaAgenda = (colecao) => onDocumentWritten({
  document: `artifacts/{tenant}/public/data/${colecao}/{id}`,
  region: REGIAO,
  secrets: [COACH_PONTE_URL, COACH_PONTE_SEGREDO],
  maxInstances: 5,
  timeoutSeconds: 30,
  memory: '256MiB',
}, async (event) => {
  const antes = event.data?.before?.exists ? event.data.before.data() : null;
  const depois = event.data?.after?.exists ? event.data.after.data() : null;
  if (!mudouAAgenda(antes, depois)) return;
  const { tenant } = event.params;
  if (!(await academiaComCoach(tenant))) return;
  const status = await avisar({ acao: 'agenda-mudou', tenant });
  if (status === 0 || status >= 400) logger.warn('Coach não recebeu o aviso da agenda', { tenant, status });
});

export const avisarAulas = vigiaDaAgenda(COLECOES_DA_AGENDA.avisarAulas);
export const avisarFixos = vigiaDaAgenda(COLECOES_DA_AGENDA.avisarFixos);
export const avisarGrades = vigiaDaAgenda(COLECOES_DA_AGENDA.avisarGrades);
export const avisarExperimentais = vigiaDaAgenda(COLECOES_DA_AGENDA.avisarExperimentais);
