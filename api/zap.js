// Ponte com o Stronizap. O Zap pergunta quem é a pessoa por trás de um
// telefone e recebe o cartão de contexto. Desde o cadastro pelo Stronizap, ele
// também pede as listas do formulário (lead-options) e cadastra o lead de
// dentro da conversa (create-lead). Desde o agendamento pelo Stronizap, pede
// as listas do balão (schedule-options), agenda visita e aula experimental
// (schedule) e confere os agendamentos antes do lembrete (appointment-status).
// Desde a Parte B, recebe os sinais da conversa (conversation-signal): o lead
// escreveu, a equipe enviou.
// Desde o resumo diário, devolve os números do dia ao Stronizap (daily-summary,
// só leitura): o Stronizap manda o texto pelo WhatsApp. Desde o dashboard com
// gráficos, devolve também a parte do Stronilead no dashboard do Stronizap
// (dashboard-summary, só leitura).
//
// As ações catraca-* (api/_catraca.js) vivem no mesmo endpoint, para não gastar
// uma função da Vercel: o programa da catraca manda as passagens, o vínculo e o
// sinal de vida, com a chave ctk_ no cabeçalho x-catraca-key.
// As ações tv-* (api/_tv.js) também vivem aqui: a STRONIX TV pede os acessos da
// catraca e os aniversariantes, com a chave tvk_ no cabeçalho x-tv-key.
// As ações assinatura-* (api/_assinatura.js) mandam o contrato para assinar
// (Gestão): a prévia e o envio do link, pela equipe logada.
// As ações loja-* (api/_loja.js) são da Loja do Stronilead: a equipe logada
// testa, abre, liga e desliga o Stronizap, e a chave vai de servidor para servidor.
//
// O GET procura também os menores que têm aquele telefone como responsável
// (`guardianZapMatchKey`), e o `match` conta o número do responsável como
// cadastro enquanto ele é o contato do menor.
//
// Autenticação por chave emitida no Stronilead (Configurações → Integrações),
// guardada aqui só como hash em tenants/{id}.integrations.zap.keyHash.
//
// O POST tem dois donos. `generate` e `revoke` são do admin da academia, logado
// no CRM, e autenticam por verifyRequest (ID token). `match`, `lead-options`,
// `create-lead`, `schedule-options`, `schedule`, `appointment-status` e
// `conversation-signal`, `daily-summary` e `dashboard-summary` são do próprio Stronizap e autenticam pela chave, igual
// ao GET. O desvio fica no começo de handlePost, e os dois caminhos nunca se
// misturam.
import { adminDb, admin, verifyRequest } from './_firebaseAdmin.js';
import { withSentry } from './_sentry.js';
import { podeNoServidor } from './_perfis.js';
import { handleCancelamento, handleMetaDaCoordenacao } from './_coordenacao.js';
import { handleMetaDosTreinos } from './_metaDosTreinos.js';
import { ACTIONS } from '../src/lib/acesso.js';
import { checkRateLimit } from './_rateLimit.js';
import { generateZapKey, verifyZapKey } from './_zapAuth.js';
import { handleCatraca } from './_catraca.js';
import { handleCoach } from './_coach.js';
import { handleTv } from './_tv.js';
import { handleLoja } from './_loja.js';
import { handleAssinatura } from './_assinatura.js';
import { handlePay, handlePayAviso } from './_pay.js';
import { handlePayDiario } from './_payRecorrencia.js';
import { handleFaltososDiario } from './_faltososDiario.js';
import { zapMatchKey } from './_zapPhone.js';
import { fillZapMatchKeys } from './_zapMatchKeyFill.js';
import { buildZapCard, buildGuardianCard, buildZapWards } from './_zapCard.js';
import { buildZapStrip } from './_zapStrip.js';
import {
  SIGNAL_LIMIT, ZAP_SIGNAL_MESSAGES, readSignalBody, signalLineId, buildSignalInteraction, signalLeadPatch, signalEligibility
} from './_zapSignal.js';
import {
  LEAD_CREATE_LIMIT, ZAP_LEAD_MESSAGES, refusal, invalidData, tenantBlocked, emailFromActor, findTeamMember,
  buildLeadOptions, readCreateLeadBody, checkMinor, withStoredNames, checkCatalog, resolveOwner, sameStudentName, studentKey,
  buildZapLead, buildZapSignupInteraction, buildRegistrationNote, alreadyRegisteredBody, scrubbedError, signupRefusal
} from './_zapLead.js';
import {
  SCHEDULE_LIMIT, ZAP_SCHEDULE_MESSAGES, unitsView, readScheduleOptionsBody, buildScheduleOptions,
  readScheduleBody, readStatusBody, scheduleWithStoredNames, checkScheduleCatalog, checkFuture, leadBelongsToNumber,
  hasSameAppointment, sameOpenAula, aulaDetailOf,
  scheduleRecordChanges, freepassPlan, buildScheduleWrites, appointmentDetailOf, alreadyScheduledBody, scheduleRefusal,
  isContactType, contactOwnerFor, contactDetailOf, hasSameContact, buildContactWrites
} from './_zapSchedule.js';
import {
  horariosDaPonte, temHorarios, listasDasGrades, janelaDosHorarios, horarioDoPedido, horarioCheio, idsDasVagas, janelaDoDia, vagaDoPedido
} from './_zapHorarios.js';
import { lerPedido, resumoDaAcademia } from './_zapDailySummary.js';
import { lerPedidoDoPainel, painelDaAcademia, PAINEL_LIMIT } from './_zapPainel.js';
import { ZAP_VIA } from '../src/lib/leads.js';
import { contactOf } from '../src/lib/guardian.js';
import { MODULES, hasModule } from '../src/lib/modules.js';
import { normalizeFreepassTypes } from '../src/lib/visitante.js';
import { handleMensagensHora, handleMensagensTeste } from './_mensagens.js';
import { ehDaEquipe, handleAulaDaEquipe } from './_aulaDaEquipe.js';
import { handleAulaPresenca } from './_aulaPresenca.js';
import { handleMensagensZap } from './_mensagensZap.js';
import { handleClube, handleClubeDiario } from './_clube.js';
import { handleComunidade } from './_comunidade.js';
import { handleFit } from './_coachFit.js';
import { handleComunidadeFoto } from './_comunidadeFoto.js';
import { handleNotaAviso, handleNotaFiscal, handleNotasHora } from './_notaFiscal.js';
import { handleMensagensReguas } from './_mensagensReguasLeads.js';

const LEADS_PATH = 'stronix_leads';
// Config geral da academia (mesmo doc que PaceSection.jsx grava em
// Configurações → Metas & ritmo). Não importar src/lib/firebase.js aqui pelo
// mesmo motivo do zapStrip com dailyGoal.js: aquele módulo inicializa o SDK
// CLIENTE do Firebase (App Check, IndexedDB) e quebra em runtime de servidor.
const CONFIG_PATH = 'stronix_config';
const CONFIG_GENERAL_ID = 'general';
const USERS_PATH = 'stronix_users';
const INTERACTIONS_PATH = 'stronix_interactions';
// Listas e registro do agendamento pelo Stronizap.
const UNITS_PATH = 'stronix_units';
const MODALITIES_PATH = 'stronix_modalities';
const PROFESSORS_PATH = 'stronix_professores';
const AULAS_PATH = 'stronix_aulas';
const GRADES_PATH = 'stronix_grades';
// O freepass (entrega 2 do Visitante), só com o módulo Stronix 2.0.
const FREEPASS_PATH = 'stronix_freepass';
const EXP_VAGAS_PATH = 'stronix_exp_vagas';
// Catálogos do formulário do cadastro, na ordem em que readCatalogs devolve.
const CATALOG_PATHS = ['stronix_sources', 'stronix_dores', 'stronix_modalities', 'stronix_funnels', 'stronix_statuses'];

const MATCH_MAX = 30; // teto do operador `in` do Firestore

// Menores por responsável lidos por consulta. Irmãos de verdade passam longe
// disso; o teto só impede um número muito compartilhado de pesar a rota.
const WARDS_MAX = 10;

// Menores lidos por responsável na conferência de duplicado do cadastro. Só
// um teto contra número compartilhado demais: irmãos passam longe disso.
const MINORS_SCAN_MAX = 100;

// Campos de data que os módulos puros esperam como Date. O Firestore devolve
// Timestamp.
const DATE_FIELDS = [
  'currentContractStartsAt', 'currentContractEndsAt',
  'appointmentScheduledFor', 'nextFollowUp', 'lastInteractionAt',
  'birthDate', 'createdAt'
];

const leadDoDoc = (doc) => {
  const lead = { id: doc.id, ...doc.data() };
  for (const campo of DATE_FIELDS) {
    if (lead[campo]?.toDate) lead[campo] = lead[campo].toDate();
  }
  return lead;
};

// Mesmo formato de identificador que tenant-resolve.js aceita. Validar antes de
// ir ao Firestore impede que "a/b" vire caminho aninhado e que um objeto no
// lugar do texto derrube a função antes da autenticação.
const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

// Coleção da academia em artifacts/{academia}/public/data/{nome}.
const academyCollection = (tenantId, nome) =>
  adminDb.collection('artifacts').doc(tenantId)
    .collection('public').doc('data').collection(nome);

const leadsCollection = (tenantId) => academyCollection(tenantId, LEADS_PATH);

// A academia e a integração dela, ou null quando a academia não existe, nunca
// gerou chave (sem keyHash) ou teve a chave revogada. O cadastro pelo Stronizap
// precisa do documento inteiro para conferir se a academia está ativa.
async function loadZapTenant(tenantId) {
  const tenantSnap = await adminDb.collection('tenants').doc(tenantId).get();
  const tenant = tenantSnap.exists ? tenantSnap.data() : null;
  const zap = tenant?.integrations?.zap;
  if (!zap?.keyHash || zap.revokedAt) return null;
  return { tenant, zap };
}

// Integração do tenant, ou null quando o tenant não existe, nunca gerou chave
// (sem keyHash) ou teve a chave revogada.
async function loadZapIntegration(tenantId) {
  return (await loadZapTenant(tenantId))?.zap ?? null;
}

// O dono do número e os menores que o têm como responsável, juntos: a mesma
// seleção serve o cartão e o "Para quem?" do agendamento pelo Stronizap.
//
// No cartão do GET e no do cadastro de lead, a busca dos menores não pode
// derrubar o dono: se ela falhar (índice desligado no console, por exemplo),
// sai só o dono. O log leva só o código do erro: a mensagem do Firestore pode
// trazer o valor da consulta, que é o telefone.
//
// As ações do agendamento passam `strictWards: true`, e ali a falha sobe como
// erro. Engolir esconderia o defeito: o "Para quem?" sairia só com o cadastro
// do próprio número, sem aviso, e o agendamento gravado responderia 201 com um
// cartão sem os menores, quando o contrato promete o cartão já com o
// agendamento novo. Com o erro, o "Tentar de novo" recebe ja_agendado com o
// cartão inteiro. O conversation-signal também passa `strictWards: true`: sem
// os menores, o número de um responsável pareceria desconhecido e o sinal seria
// dado como sem cadastro, quando o 5xx faria o Stronizap tentar de novo.
async function numberPeople(tenantId, matchKey, agora, { strictWards = false } = {}) {
  const menoresQuery = leadsCollection(tenantId).where('guardianZapMatchKey', '==', matchKey).limit(WARDS_MAX).get();
  const [achados, menoresSnap] = await Promise.all([
    leadsCollection(tenantId).where('zapMatchKey', '==', matchKey).limit(1).get(),
    strictWards ? menoresQuery : menoresQuery.catch((e) => {
      console.error('zap: busca dos menores falhou', e?.code ?? 'sem código');
      return null;
    })
  ]);
  const menoresDocs = menoresSnap ? menoresSnap.docs : [];
  const dono = achados.empty ? null : leadDoDoc(achados.docs[0]);
  // Só quem ainda tem o responsável como contato (menor, ou que fez 18 sem
  // WhatsApp próprio), e nunca o próprio dono do número.
  const menores = menoresDocs
    .map(leadDoDoc)
    .filter((m) => m.id !== dono?.id && contactOf(m, agora).viaGuardian);
  return { dono, menores };
}

// O cartão que o GET devolve para esta chave de telefone: o dono do número e
// os menores que o têm como responsável, ou { found: false } quando ninguém
// casa. O cadastro e o agendamento pelo Stronizap respondem com este mesmo
// cartão. `strictWards` é do agendamento (ver numberPeople).
async function cardFor(tenantId, matchKey, { strictWards = false } = {}) {
  const agora = new Date();
  const { dono, menores } = await numberPeople(tenantId, matchKey, agora, { strictWards });
  if (!dono && menores.length === 0) return { found: false };

  // Marcos de renovação da academia. Só lê depois de achar alguém: em
  // 'found: false' não há faixa pra montar, então não vale o custo da
  // consulta. Doc inexistente (academia nunca abriu Configurações → Metas &
  // ritmo) ou campo ausente/malformado: buildZapCard/buildZapStrip caem no
  // padrão 90/60/30 sozinhos, não precisa validar aqui.
  const configSnap = await academyCollection(tenantId, CONFIG_PATH).doc(CONFIG_GENERAL_ID).get();
  const renewalCheckpoints = configSnap.exists ? configSnap.data()?.renewalCheckpoints : undefined;

  if (!dono) return buildGuardianCard(menores, agora, renewalCheckpoints);
  const card = buildZapCard(dono, agora, renewalCheckpoints);
  if (menores.length > 0) card.wards = buildZapWards(menores, agora, renewalCheckpoints);
  return card;
}

export default withSentry(async function handler(req, res) {
  // O aviso do Asaas (STRONIX Pay) vem sem `action` no corpo: é decidido
  // pela query, antes do caminho do login.
  if (req.method === 'POST' && req.query?.acao === 'pay-aviso') return handlePayAviso(req, res);
  // O aviso do emissor das notas fiscais (segredo próprio, api/_notaFiscal.js). O
  // corpo é o do emissor, sem `action`, por isso o desvio é pela query.
  if (req.method === 'POST' && req.query?.acao === 'nota-aviso') return handleNotaAviso(req, res);
  if (req.method === 'POST') return handlePost(req, res);
  // A tarefa agendada da Vercel (vercel.json, crons): a conta diária dos
  // faltosos pela catraca, com o CRON_SECRET, antes do caminho do cartão.
  if (req.method === 'GET' && req.query?.acao === 'faltosos-diario') return handleFaltososDiario(req, res);
  // E as mensagens automáticas aos alunos, de hora em hora (api/_mensagens.js).
  if (req.method === 'GET' && req.query?.acao === 'mensagens-hora') return handleMensagensHora(req, res);
  // E as notas fiscais de serviço, também de hora em hora (api/_notaFiscal.js).
  if (req.method === 'GET' && req.query?.acao === 'notas-hora') return handleNotasHora(req, res);
  // E os pontos do Clube de recompensas, uma vez por dia (api/_clube.js).
  if (req.method === 'GET' && req.query?.acao === 'pay-diario') return handlePayDiario(req, res);
  if (req.method === 'GET' && req.query?.acao === 'clube-diario') return handleClubeDiario(req, res);

  // A foto do cadastro na Comunidade do app do aluno (api/_comunidadeFoto.js).
  if (req.method === 'GET' && req.query?.acao === 'comunidade-foto') return handleComunidadeFoto(req, res);

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido' });
    return;
  }

  const chave = req.headers['x-stronizap-key'];
  const tenantId = req.query.tenant;
  const matchKey = zapMatchKey(req.query.phone);

  if (!chave || !tenantId) {
    res.status(401).json({ error: 'Credencial ausente' });
    return;
  }
  // Mesmo formato do match. Fora dele responde igual a chave errada, e nunca
  // chega ao Firestore: "a/b" viraria caminho aninhado e lançaria erro antes
  // da autenticação.
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) {
    res.status(401).json({ error: 'Credencial inválida' });
    return;
  }
  if (!matchKey) {
    res.status(400).json({ error: 'Telefone inválido' });
    return;
  }

  // Tenant inexistente responde igual a chave errada: não confirmamos quais
  // academias existem para quem não tem credencial.
  const zap = await loadZapIntegration(tenantId);
  if (!zap || !verifyZapKey(chave, zap.keyHash)) {
    res.status(401).json({ error: 'Credencial inválida' });
    return;
  }

  const card = await cardFor(tenantId, matchKey);
  if (!card.found) {
    res.status(200).json({ found: false });
    return;
  }

  res.setHeader('Cache-Control', 'private, max-age=120');
  res.status(200).json(card);
});

// Gera e revoga a chave de conexão do Stronizap (ação do admin da academia, pela
// tela de Configurações → Integrações) e atende as ações do próprio Stronizap,
// autenticadas pela chave: o match em lote, as opções e o cadastro de lead, e
// as opções, a gravação e a conferência do agendamento. Ver o desvio logo
// abaixo.
async function handlePost(req, res) {
  // match, lead-options, create-lead, schedule-options, schedule,
  // appointment-status, conversation-signal, daily-summary e dashboard-summary são do próprio Stronizap e
  // autenticam pela chave do Zap. generate e revoke são do admin logado e seguem exigindo ID token.
  // Ação desconhecida cai no caminho do login e é recusada lá.
  const action = req.body?.action;
  // As ações catraca-* são do programa da catraca (chave própria, ctk_) e do
  // gestor da tela de Conexões. Quem as atende é o api/_catraca.js.
  if (typeof action === 'string' && action.startsWith('catraca-')) return handleCatraca(req, res);
  // As ações coach-* são da ponte com o STRONIX Coach (chave própria, sck_) e do
  // gestor da tela de Conexões. Quem as atende é o api/_coach.js.
  if (typeof action === 'string' && action.startsWith('coach-')) return handleCoach(req, res);
  // As ações tv-* são da STRONIX TV (chave própria, tvk_) e do gestor da tela
  // de Conexões. Quem as atende é o api/_tv.js.
  if (typeof action === 'string' && action.startsWith('tv-')) return handleTv(req, res);
  // As ações loja-* são da Loja do Stronilead (equipe logada, pelo ID token):
  // criar a conta no Stronizap e entrar sem senha. Quem as atende é o api/_loja.js.
  if (typeof action === 'string' && action.startsWith('loja-')) return handleLoja(req, res);
  // As ações assinatura-* são do contrato para assinar da Gestão (equipe logada,
  // pelo ID token): a prévia do Lançar contrato e o envio do link. Quem as
  // atende é o api/_assinatura.js.
  if (typeof action === 'string' && action.startsWith('assinatura-')) return handleAssinatura(req, res);
  // STRONIX Pay (link de pagamento da parcela pelo Asaas): ID token da equipe.
  if (typeof action === 'string' && action.startsWith('pay-')) return handlePay(req, res);
  // As ações nota-* são da nota fiscal de serviço (equipe logada, pelo ID
  // token). Quem as atende é o api/_notaFiscal.js.
  if (typeof action === 'string' && action.startsWith('nota-')) return handleNotaFiscal(req, res);
  // As ações clube-* são do Clube de recompensas (equipe logada, pelo ID token).
  // Quem as atende é o api/_clube.js.
  if (typeof action === 'string' && action.startsWith('clube-')) return handleClube(req, res);
  // As comunidade-* são da Comunidade do app do aluno (equipe logada, pelo ID token).
  if (typeof action === 'string' && action.startsWith('comunidade-')) return handleComunidade(req, res);
  // Quem assina o STRONIX Fit, perguntado ao Coach (gestor logado, pelo ID token).
  if (action === 'fit-situacao') return handleFit(req, res);
  // Marcar, cancelar, reagendar e o recado da experimental pela Agenda (equipe
  // logada, pelo ID token). Quem as atende é o api/_aulaDaEquipe.js.
  if (ehDaEquipe(action)) return handleAulaDaEquipe(req, res);
  // As outras aula-* são da confirmação de presença pela Agenda (equipe logada,
  // pelo ID token). Quem as atende é o api/_aulaPresenca.js.
  if (typeof action === 'string' && action.startsWith('aula-')) return handleAulaPresenca(req, res);
  // O "Quer cancelar" da ficha (equipe logada, pelo ID token), no api/_coordenacao.js.
  if (action === 'cancelamento-marcar') return handleCancelamento(req, res);
  // A Meta do Coordenador e a do Gestor (equipe logada, pelo ID token), no mesmo arquivo.
  if (typeof action === 'string' && action.startsWith('meta-coordenacao')) return handleMetaDaCoordenacao(req, res);
  if (typeof action === 'string' && action.startsWith('meta-treinos')) return handleMetaDosTreinos(req, res);
  // "Mandar um teste para mim" das mensagens automáticas (equipe logada, pelo ID token).
  if (action === 'mensagens-teste') return handleMensagensTeste(req, res);
  // O WhatsApp das mensagens automáticas (equipe logada, pelo ID token): os
  // números do Stronizap, ligar um novo e o QR. Quem atende é o api/_mensagensZap.js.
  if (typeof action === 'string' && action.startsWith('mensagens-zap-')) return handleMensagensZap(req, res);
  // A aba Leads das réguas (equipe logada, pelo ID token): os números de 30
  // dias, quem está na régua agora e o Tirar. Quem atende é o api/_mensagensReguasLeads.js.
  if (typeof action === 'string' && action.startsWith('mensagens-reguas-')) return handleMensagensReguas(req, res);
  if (action === 'match') return handleMatch(req, res);
  if (action === 'lead-options') return handleLeadOptions(req, res);
  if (action === 'create-lead') return handleCreateLead(req, res);
  if (action === 'schedule-options') return handleScheduleOptions(req, res);
  if (action === 'schedule') return handleSchedule(req, res);
  if (action === 'appointment-status') return handleAppointmentStatus(req, res);
  if (action === 'conversation-signal') return handleConversationSignal(req, res);
  if (action === 'daily-summary') return handleDailySummary(req, res);
  if (action === 'dashboard-summary') return handleDashboardSummary(req, res);

  try {
    const auth = await verifyRequest(req);
    if (!auth || !auth.tenantId) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }

    // O gestor ou quem tem cfg.conexoes no perfil (perfis de acesso, PR 4c).
    if (!(await podeNoServidor(auth.tenantId, auth.uid, ACTIONS.CFG_CONEXOES)).pode) {
      return res.status(403).json({ error: 'Só o admin da academia pode alterar a integração' });
    }

    const tenantRef = adminDb.collection('tenants').doc(auth.tenantId);

    if (action === 'generate') {
      // Antes da chave, a chave do telefone dos leads antigos: sem ela o
      // Stronizap não acha o lead e o Cadastrar cria outro com o mesmo número.
      // Se falhar, a chave não é gerada e o admin tenta de novo.
      const filled = await fillZapMatchKeys(adminDb, leadsCollection(auth.tenantId));
      console.info('zap generate: chave do telefone', { tenant: auth.tenantId, ...filled });
      const { key, keyPrefix, keyHash } = generateZapKey();
      await tenantRef.set({
        integrations: {
          zap: {
            keyHash,
            keyPrefix,
            revokedAt: null,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            createdBy: auth.uid
          }
        }
      }, { merge: true });
      // Única vez que a chave em claro sai do servidor: quem perder isto tem
      // que gerar outra.
      return res.status(200).json({ key, keyPrefix });
    }

    if (action === 'revoke') {
      await tenantRef.set({
        integrations: {
          zap: { revokedAt: admin.firestore.FieldValue.serverTimestamp() }
        }
      }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ação inválida' });
  } catch (error) {
    console.error('zap POST', error);
    return res.status(500).json({ error: 'Erro interno ao alterar a integração.' });
  }
}

// Diz quais dos telefones recebidos têm cadastro nesta academia. Devolve os
// telefones NA FORMA EM QUE CHEGARAM, para o Stronizap não precisar recalcular
// a chave de casamento. Nada além disso sai daqui: nem nome, nem id, nem plano.
async function handleMatch(req, res) {
  const chave = req.headers['x-stronizap-key'];
  const tenantId = req.body?.tenant;
  const phones = req.body?.phones;

  if (!chave || !tenantId) {
    return res.status(401).json({ error: 'Credencial ausente' });
  }
  // Identificador fora do formato responde igual a chave errada: não dá pista
  // de quais academias existem.
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) {
    return res.status(401).json({ error: 'Credencial inválida' });
  }
  if (!Array.isArray(phones)) {
    return res.status(400).json({ error: 'Envie a lista de telefones em phones.' });
  }
  if (phones.length > MATCH_MAX) {
    return res.status(400).json({ error: `No máximo ${MATCH_MAX} telefones por chamada.` });
  }

  const zap = await loadZapIntegration(tenantId);
  if (!zap || !verifyZapKey(chave, zap.keyHash)) {
    return res.status(401).json({ error: 'Credencial inválida' });
  }

  // Telefone que não vira chave válida (menos de 10 dígitos) fica fora da
  // consulta e volta como não encontrado, sem derrubar o lote. Dois telefones
  // podem cair na mesma chave (com e sem o nono dígito), e os dois voltam.
  const porMatchKey = new Map();
  for (const phone of phones) {
    if (typeof phone !== 'string') continue;
    const matchKey = zapMatchKey(phone);
    if (!matchKey) continue;
    const lista = porMatchKey.get(matchKey) || [];
    lista.push(phone);
    porMatchKey.set(matchKey, lista);
  }
  if (porMatchKey.size === 0) {
    return res.status(200).json({ found: [] });
  }

  // A busca dos responsáveis não pode derrubar o lote inteiro: se ela falhar
  // (índice desligado no console, por exemplo), o match segue só com os donos.
  // O log leva só o código do erro, nunca telefone nem mensagem do Firestore.
  const chaves = [...porMatchKey.keys()];
  const [snap, snapMenores] = await Promise.all([
    leadsCollection(tenantId).where('zapMatchKey', 'in', chaves).select('zapMatchKey').get(),
    leadsCollection(tenantId)
      .where('guardianZapMatchKey', 'in', chaves)
      .select('guardianZapMatchKey', 'isMinor', 'guardian', 'birthDate', 'whatsapp')
      .get()
      .catch((e) => {
        console.error('zap: busca dos responsáveis no match falhou', e?.code ?? 'sem código');
        return null;
      })
  ]);
  const found = new Set();
  for (const doc of snap.docs) {
    for (const phone of porMatchKey.get(doc.data()?.zapMatchKey) || []) found.add(phone);
  }
  // Responsável conta como cadastro enquanto é o contato do menor.
  const agora = new Date();
  for (const doc of snapMenores ? snapMenores.docs : []) {
    const menor = leadDoDoc(doc);
    if (!contactOf(menor, agora).viaGuardian) continue;
    for (const phone of porMatchKey.get(menor.guardianZapMatchKey) || []) found.add(phone);
  }
  return res.status(200).json({ found: [...found] });
}

// ---------------------------------------------------------------------------
// Cadastro de lead pelo Stronizap. As regras moram em api/_zapLead.js; aqui
// ficam a leitura e a gravação. Spec em
// docs/superpowers/specs/2026-09-29-cadastro-de-lead-pelo-stronizap-design.md
// ---------------------------------------------------------------------------

const responder = (res, { status, body }) => res.status(status).json(body);

const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

// Autenticação das ações do Stronizap no POST: identificador no formato da
// casa, chave da academia e academia ativa. Devolve { tenantId, tenant } ou
// { refusal }, com o documento da academia já lido (o agendamento confere nele
// o módulo do professor). Academia inexistente responde igual a chave errada,
// como no GET.
// `checkBlocked: false` fica só com as conferências do GET (chave e
// identificador): é o appointment-status, que o lembrete do Stronizap consulta.
async function openByKey(req, { checkBlocked = true } = {}) {
  const chave = req.headers['x-stronizap-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: { status: 401, body: { error: 'Credencial ausente' } } };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) {
    return { refusal: { status: 401, body: { error: 'Credencial inválida' } } };
  }
  const loaded = await loadZapTenant(tenantId);
  if (!loaded || !verifyZapKey(chave, loaded.zap.keyHash)) {
    return { refusal: { status: 401, body: { error: 'Credencial inválida' } } };
  }
  // O firebase-admin passa por cima das regras do Firestore, então a conta do
  // tenantActive (firestore.rules) é refeita aqui. Vale também para as
  // opções: o formulário nem abre.
  if (checkBlocked && tenantBlocked(loaded.tenant, new Date())) {
    return { refusal: refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked) };
  }
  return { tenantId, tenant: loaded.tenant };
}

// A equipe inteira da academia: quem cadastra (pelo e-mail), o dono que o
// gestor escolhe e a lista de Consultor responsável. Equipe cabe numa leitura.
async function readTeam(tenantId) {
  return docsOf(await academyCollection(tenantId, USERS_PATH).get());
}

// Os catálogos do formulário, lidos a cada pedido: item novo no Stronilead
// aparece na próxima abertura, e item apagado é recusado no cadastro.
async function readCatalogs(tenantId) {
  const [sources, dores, modalities, funnels, statuses] = await Promise.all(
    CATALOG_PATHS.map((nome) => academyCollection(tenantId, nome).get())
  );
  return {
    sources: docsOf(sources),
    dores: docsOf(dores),
    modalities: docsOf(modalities),
    funnels: docsOf(funnels),
    statuses: docsOf(statuses)
  };
}

// Opções do formulário: quem pede (achado pelo e-mail da sessão do Stronizap)
// e as listas da academia. Só lê.
async function handleLeadOptions(req, res) {
  try {
    const access = await openByKey(req);
    if (access.refusal) return responder(res, access.refusal);

    const email = emailFromActor(req.body?.actor);
    if (!email) return responder(res, invalidData('actor', ZAP_LEAD_MESSAGES.actor));

    const [team, catalogs] = await Promise.all([readTeam(access.tenantId), readCatalogs(access.tenantId)]);
    const actor = findTeamMember(team, email);
    // Fora da equipe ou professor: o formulário nem abre.
    const barrado = signupRefusal(actor, email);
    if (barrado) return responder(res, barrado);

    return res.status(200).json(buildLeadOptions({ actor, team, catalogs }));
  } catch (e) {
    throw scrubbedError('lead-options', e);
  }
}

// Cadastro do lead de dentro da conversa. Só cadastra quem está na equipe, com
// as regras do Stronilead, e responde 201 com o mesmo cartão que o GET devolve
// para o número.
async function handleCreateLead(req, res) {
  try {
    const access = await openByKey(req);
    if (access.refusal) return responder(res, access.refusal);
    const { tenantId } = access;

    const read = readCreateLeadBody(req.body);
    if (read.refusal) return responder(res, read.refusal);
    const { phone, matchKey, email, actorName, channelName, byAi = false } = read.value;

    const limit = await checkRateLimit(`zap-create-lead:${tenantId}`, LEAD_CREATE_LIMIT);
    if (!limit.ok) return responder(res, refusal(429, 'limite', ZAP_LEAD_MESSAGES.rateLimited));

    const [team, catalogs] = await Promise.all([readTeam(tenantId), readCatalogs(tenantId)]);
    const member = findTeamMember(team, email);
    const barrado = signupRefusal(member, email);
    if (barrado) return responder(res, barrado);
    // O nome do autor é o do Stronilead, como em toda interação do app. O que
    // o Stronizap manda só entra se o cadastro da equipe não tiver nome.
    const actor = { ...member, name: member.name || actorName };

    // O Stronizap apara as pontas do texto; o lead guarda o nome gravado.
    const lead = withStoredNames(read.value.lead, catalogs);
    const problem = checkMinor({ minor: lead.minor, phone }) || checkCatalog(lead, catalogs);
    if (problem) return responder(res, problem);
    const ownership = resolveOwner({ actor, ownerId: lead.ownerId, team });
    if (ownership.refusal) return responder(res, ownership.refusal);

    const serverTime = admin.firestore.FieldValue.serverTimestamp();
    const leadRef = leadsCollection(tenantId).doc();
    const markRef = academyCollection(tenantId, INTERACTIONS_PATH).doc();
    const newLead = buildZapLead({ lead, phone, actor, owner: ownership.owner, serverTime });
    const mark = buildZapSignupInteraction({
      leadId: leadRef.id, leadName: newLead.name, actor, owner: ownership.owner, channelName, serverTime, byAi
    });
    // A observação do cadastro, como no Novo lead, na mesma gravação: ou entra
    // tudo, ou nada, e o "Tentar de novo" não deixa lead sem a nota.
    const noteRef = lead.observacao ? academyCollection(tenantId, INTERACTIONS_PATH).doc() : null;
    const note = noteRef
      ? buildRegistrationNote({
          leadId: leadRef.id, leadName: newLead.name, actor, owner: ownership.owner, observacao: lead.observacao, serverTime
        })
      : null;
    const studentMatch = studentKey(lead.minor);

    // Conferência de duplicado e gravação na MESMA transação: dois cliques,
    // duas pessoas ou o "Tentar de novo" depois de uma resposta perdida caem
    // num lead só.
    const outcome = await adminDb.runTransaction(async (tx) => {
      if (!lead.minor) {
        const owners = await tx.get(leadsCollection(tenantId).where('zapMatchKey', '==', matchKey).limit(1));
        if (!owners.empty) return { repeated: leadDoDoc(owners.docs[0]) };
      } else {
        // O telefone do responsável não barra: irmãos dividem o número. Barra
        // o mesmo aluno com o mesmo responsável.
        const wards = await tx.get(
          leadsCollection(tenantId).where('guardianZapMatchKey', '==', matchKey).limit(MINORS_SCAN_MAX)
        );
        const same = wards.docs.map(leadDoDoc).find((m) => sameStudentName(m.name, lead.name));
        if (same) return { repeated: same };
        if (studentMatch) {
          const student = await tx.get(leadsCollection(tenantId).where('zapMatchKey', '==', studentMatch).limit(1));
          if (!student.empty) return { studentTaken: true };
        }
      }
      tx.create(leadRef, newLead);
      tx.create(markRef, mark);
      if (noteRef) tx.create(noteRef, note);
      return { created: true };
    });

    if (outcome.studentTaken) {
      return responder(res, refusal(422, 'menor_invalido', ZAP_LEAD_MESSAGES.studentTaken, { field: 'studentWhatsapp' }));
    }
    const card = await cardFor(tenantId, matchKey);
    if (outcome.repeated) {
      return res.status(409).json(alreadyRegisteredBody({ repeated: outcome.repeated, card, minor: Boolean(lead.minor) }));
    }
    return res.status(201).json({ card });
  } catch (e) {
    throw scrubbedError('create-lead', e);
  }
}

// ---------------------------------------------------------------------------
// Agendamento pelo Stronizap. As regras moram em api/_zapSchedule.js; aqui
// ficam a leitura e a gravação. Spec em
// docs/superpowers/specs/2026-09-29-agendamento-pelo-stronizap-design.md
// ---------------------------------------------------------------------------

// As listas do agendamento, lidas a cada pedido, como as do cadastro: item
// novo no Stronilead aparece na próxima abertura do balão, e item apagado é
// recusado na gravação.
async function readScheduleCatalogs(tenantId) {
  const [units, modalities, professors, configSnap] = await Promise.all([
    academyCollection(tenantId, UNITS_PATH).get(),
    academyCollection(tenantId, MODALITIES_PATH).get(),
    academyCollection(tenantId, PROFESSORS_PATH).get(),
    academyCollection(tenantId, CONFIG_PATH).doc(CONFIG_GENERAL_ID).get()
  ]);
  return {
    units: docsOf(units),
    modalities: docsOf(modalities),
    professors: docsOf(professors),
    config: configSnap.exists ? configSnap.data() : null
  };
}

// Os números do resumo diário que o Stronizap manda no WhatsApp. Só lê, e só
// devolve contagens e a equipe: nada de lead nem telefone de cliente.
async function handleDailySummary(req, res) {
  try {
    const aberta = await openByKey(req);
    if (aberta.refusal) return responder(res, aberta.refusal);
    const pedido = lerPedido(req.body);
    if (!pedido) return res.status(400).json({ error: 'Pedido do resumo diário inválido.' });
    const ler = async (nome) => docsOf(await academyCollection(aberta.tenantId, nome).get());
    const lerDoc = async (nome, id) => {
      const snap = await academyCollection(aberta.tenantId, nome).doc(id).get();
      return snap.exists ? snap.data() : null;
    };
    const corpo = await resumoDaAcademia({ tenantId: aberta.tenantId, tenant: aberta.tenant, pedido, ler, lerDoc });
    return res.status(200).json(corpo);
  } catch (e) {
    throw scrubbedError('daily-summary', e);
  }
}

// A parte do Stronilead no dashboard do Stronizap (api/_zapPainel.js). Só lê,
// e só devolve contagens, as metas e, por e-mail da equipe, quanto cada pessoa
// agendou e vendeu. Lê a base toda: o Stronizap guarda a resposta por um tempo.
async function handleDashboardSummary(req, res) {
  try {
    const aberta = await openByKey(req);
    if (aberta.refusal) return responder(res, aberta.refusal);
    const pedido = lerPedidoDoPainel(req.body);
    if (!pedido) return res.status(400).json({ error: 'Pedido do dashboard inválido.' });
    const limit = await checkRateLimit(`zap-painel:${aberta.tenantId}`, PAINEL_LIMIT);
    if (!limit.ok) return responder(res, refusal(429, 'limite', 'Muitos pedidos do dashboard. Tente de novo em alguns minutos.'));
    const ler = async (nome) => docsOf(await academyCollection(aberta.tenantId, nome).get());
    const lerDoc = async (nome, id) => {
      const snap = await academyCollection(aberta.tenantId, nome).doc(id).get();
      return snap.exists ? snap.data() : null;
    };
    // Índice automático de um campo; o período é filtrado na conta.
    const lerInteracoesDoStronizap = async () =>
      docsOf(await academyCollection(aberta.tenantId, INTERACTIONS_PATH).where('via', '==', ZAP_VIA).get());
    const corpo = await painelDaAcademia({ tenantId: aberta.tenantId, tenant: aberta.tenant, pedido, ler, lerDoc, lerInteracoesDoStronizap });
    return res.status(200).json(corpo);
  } catch (e) {
    throw scrubbedError('dashboard-summary', e);
  }
}

// Os horários de aula experimental e de visita, com as vagas de cada um nos
// próximos dias (api/_zapHorarios.js). Valem para todas as academias (Johnny,
// 10/12/2026), com ou sem o Stronix 2.0. Sem horário cadastrado, as listas vão
// vazias e os registros não são lidos.
// Os horários moram na Grade de horários (as grades de aula experimental e de
// visita).
async function lerListasDosHorarios(tenantId) {
  return listasDasGrades(docsOf(await academyCollection(tenantId, GRADES_PATH).get()));
}

async function horariosDasOpcoes(tenantId, catalogs, agora) {
  const vazio = { aula: [], visita: [] };
  const listas = await lerListasDosHorarios(tenantId);
  if (!listas || !temHorarios(listas)) return vazio;
  const { de, ate } = janelaDosHorarios(agora);
  const registros = docsOf(await academyCollection(tenantId, AULAS_PATH)
    .where('scheduledFor', '>=', de).where('scheduledFor', '<', ate).get());
  return horariosDaPonte({
    listas, modalities: catalogs.modalities, units: catalogs.units, registros, now: agora
  });
}

// Opções do balão: quem pede (achado pelo e-mail da sessão do Stronizap), os
// cadastros do número, as listas e os dias sugeridos. Só lê. A falha na busca
// dos menores sobe como erro: o balão não abre com o "Para quem?" incompleto.
async function handleScheduleOptions(req, res) {
  try {
    const access = await openByKey(req);
    if (access.refusal) return responder(res, access.refusal);
    const { tenantId, tenant } = access;

    const read = readScheduleOptionsBody(req.body);
    if (read.refusal) return responder(res, read.refusal);
    const { matchKey, email } = read.value;

    const agora = new Date();
    const [team, catalogs, people] = await Promise.all([
      readTeam(tenantId), readScheduleCatalogs(tenantId), numberPeople(tenantId, matchKey, agora, { strictWards: true })
    ]);
    const member = findTeamMember(team, email);
    // Fora da equipe, ou professor com o módulo desligado: o balão nem abre.
    const barrado = scheduleRefusal(member, email, tenant);
    if (barrado) return responder(res, barrado);

    const horarios = await horariosDasOpcoes(tenantId, catalogs, agora);
    return res.status(200).json(
      buildScheduleOptions({ member, catalogs, owner: people.dono, wards: people.menores, team, horarios, now: agora })
    );
  } catch (e) {
    throw scrubbedError('schedule-options', e);
  }
}

// Agenda a visita ou a aula experimental, gravando o que o assistente da
// ficha grava, numa transação só. Responde 201 com o cartão do número já
// atualizado e o agendamento. A falha na busca dos menores, na leitura do
// cartão depois da gravação, sobe como erro: o "Tentar de novo" recebe
// ja_agendado com o cartão inteiro.
async function handleSchedule(req, res) {
  try {
    const access = await openByKey(req);
    if (access.refusal) return responder(res, access.refusal);
    const { tenantId, tenant } = access;

    const read = readScheduleBody(req.body);
    if (read.refusal) return responder(res, read.refusal);
    const { matchKey, email, actorName, channelName, at, byAi = false } = read.value;

    const limit = await checkRateLimit(`zap-schedule:${tenantId}`, SCHEDULE_LIMIT);
    if (!limit.ok) return responder(res, refusal(429, 'limite', ZAP_SCHEDULE_MESSAGES.rateLimited));

    const [team, catalogs] = await Promise.all([readTeam(tenantId), readScheduleCatalogs(tenantId)]);
    const member = findTeamMember(team, email);
    const barrado = scheduleRefusal(member, email, tenant);
    if (barrado) return responder(res, barrado);
    // O nome de quem agendou é o do Stronilead, como no cadastro. O que o
    // Stronizap manda só entra se o cadastro da equipe não tiver nome.
    const actor = { ...member, name: member.name || actorName };

    const agora = new Date();
    if (isContactType(read.value.schedule.type)) {
      return scheduleContact(res, { tenantId, matchKey, at, channelName, actor, team, schedule: read.value.schedule, agora });
    }
    // O Stronizap apara as pontas do texto; o registro guarda o nome gravado.
    const schedule = scheduleWithStoredNames(read.value.schedule, catalogs);
    const problem = checkScheduleCatalog(schedule, catalogs) || checkFuture(at, agora);
    if (problem) return responder(res, problem);
    // A modalidade (ou a unidade) com horários só aceita um horário da lista,
    // e a vaga vai na mesma transação.
    const listas = await lerListasDosHorarios(tenantId);
    const slot = listas
      ? horarioDoPedido({ listas, schedule, at, modalities: catalogs.modalities, units: catalogs.units })
      : { horario: null };
    if (slot.refusal) return responder(res, slot.refusal);

    const serverTime = admin.firestore.FieldValue.serverTimestamp();
    const leadRef = leadsCollection(tenantId).doc(schedule.leadId);
    const aulas = academyCollection(tenantId, AULAS_PATH);
    const interactions = academyCollection(tenantId, INTERACTIONS_PATH);
    const interactionRef = interactions.doc();
    // Com o módulo Stronix 2.0, a aula entra no freepass (freepassPlan). Sem
    // ele, tudo fica como antes do freepass.
    const freepassCol = hasModule(tenant, MODULES.FALTOSOS) ? academyCollection(tenantId, FREEPASS_PATH) : null;

    // Conferência do lead, do pedido repetido e gravação na MESMA transação:
    // dois cliques, duas pessoas ou o "Tentar de novo" depois de uma resposta
    // perdida gravam uma vez só e dão um ponto só na Meta. Só o pedido idêntico
    // ao agendamento em aberto, sem desfecho, é o repetido: mudar unidade,
    // professor, modalidade ou (sem o módulo Stronix 2.0) quantidade, ou
    // escrever uma anotação diferente da do lead, no mesmo horário, é
    // remarcação e grava. Com o módulo, a quantidade não conta, e o pedido que
    // bate com outra aula em aberto do lead também é o repetido
    // (sameOpenAula). Agendamento com
    // desfecho marcado (compareceu ou não compareceu) também grava, e o
    // desfecho sai. Pedido sem anotação nunca conta como mudança, porque o
    // balão do Stronizap não recebe a anotação que o lead já tem
    // (hasSameAppointment).
    const outcome = await adminDb.runTransaction(async (tx) => {
      const leadSnap = await tx.get(leadRef);
      const lead = leadSnap.exists ? leadDoDoc(leadSnap) : null;
      if (!leadBelongsToNumber(lead, matchKey, agora)) return { notTheLead: true };
      if (hasSameAppointment(lead, { type: schedule.type, at, schedule, freepassOn: Boolean(freepassCol) })) {
        return { repeated: lead };
      }

      // Os registros do lead em stronix_aulas, lidos antes de qualquer
      // gravação. Deles sai o que o assistente da ficha faria
      // (scheduleRecordChanges): o registro do agendamento que o lead tinha
      // fecha quando ele não vai mais acontecer (com o "Compareceu" ou o "Não
      // veio" do lead, ou cancelado na troca de tipo), e o registro em aberto
      // do tipo novo é reaproveitado. A api/ grava com poder de admin, então a
      // aula só reaproveita o registro do currentAulaId se ele for mesmo uma
      // aula deste lead (isOpenAulaRecord); senão, nasce outro.
      const records = docsOf(await tx.get(aulas.where('leadId', '==', lead.id)));
      const twin = freepassCol && schedule.type === 'aula_experimental' ? sameOpenAula(lead, records, { at, schedule }) : null;
      if (twin) return { repeated: lead, repeatedAula: twin };
      // Os freepass do lead também são lidos antes de qualquer gravação.
      const freepasses = freepassCol ? docsOf(await tx.get(freepassCol.where('leadId', '==', lead.id))) : null;
      const { close, openRecordId } = scheduleRecordChanges({ lead, schedule, at, records });
      const newRecordRef = openRecordId ? null : aulas.doc();
      const newRecordId = newRecordRef ? newRecordRef.id : null;
      // O horário da lista: os registros do dia e as vagas do horário, lidos
      // antes de qualquer gravação, decidem qual vaga gravar (a mesma conta da
      // regra de stronix_exp_vagas, que o firebase-admin não passa).
      let vaga = null;
      if (slot.horario) {
        const { de, ate } = janelaDoDia(slot.dia);
        const doDia = docsOf(await tx.get(aulas.where('scheduledFor', '>=', de).where('scheduledFor', '<', ate)));
        const vagasCol = academyCollection(tenantId, EXP_VAGAS_PATH);
        const vagaSnaps = await tx.getAll(...idsDasVagas(slot).map((id) => vagasCol.doc(id)));
        const escolha = vagaDoPedido({
          tenantId, horario: slot.horario, tipo: slot.tipo, dia: slot.dia, at,
          // O registro que fecha deixa de ocupar com o status novo.
          registros: doDia.map((r) => (r.id === close?.id ? { ...r, status: close.status } : r)),
          vagas: vagaSnaps.map((v) => (v.exists ? v.data() : null)),
          aulaId: openRecordId || newRecordId, porUid: actor.authUid || null, em: serverTime,
          modalities: catalogs.modalities, units: catalogs.units
        });
        if (!escolha) return { cheio: true };
        if (escolha.doc) vaga = { ref: vagasCol.doc(escolha.id), doc: escolha.doc };
      }
      const freepass = freepasses && freepassPlan({
        lead, actor, schedule, at, records, freepasses, close, openRecordId, newRecordId, byAi, now: agora,
        types: normalizeFreepassTypes(catalogs.config?.freepassTypes), modalities: catalogs.modalities,
        newFreepassId: () => freepassCol.doc().id
      });
      const writes = buildScheduleWrites({
        lead, actor, schedule, at, professors: catalogs.professors, channelName, close, openRecordId, newRecordId,
        serverTime, byAi, freepass,
        // O lançamento do freepass é a segunda interação da gravação, como no logInteractions.
        increment: admin.firestore.FieldValue.increment(freepass?.launch ? 2 : 1)
      });
      if (writes.closed) tx.update(aulas.doc(writes.closed.id), writes.closed.update);
      if (openRecordId) tx.update(aulas.doc(openRecordId), writes.record.update);
      else tx.create(newRecordRef, writes.record.create);
      for (const fp of writes.freepassWrites) {
        if (fp.create) tx.create(freepassCol.doc(fp.id), fp.create);
        else tx.update(freepassCol.doc(fp.id), fp.update);
      }
      tx.create(interactionRef, writes.interaction);
      if (writes.launchInteraction) tx.create(interactions.doc(), writes.launchInteraction);
      tx.update(leadRef, writes.leadPatch);
      if (vaga) tx.set(vaga.ref, vaga.doc);
      // Quando o lead aponta para outro compromisso (o pendente mais cedo), a
      // resposta descreve o pedido, porque é dele que o Stronizap monta a confirmação.
      return { scheduled: { ...lead, ...writes.leadPatch }, requested: writes.requestedLead };
    });

    if (outcome.notTheLead) {
      return responder(res, refusal(422, 'lead_nao_confere', ZAP_SCHEDULE_MESSAGES.notTheLead));
    }
    if (outcome.cheio) return responder(res, horarioCheio());
    const units = unitsView(catalogs.units);
    const card = await cardFor(tenantId, matchKey, { strictWards: true });
    if (outcome.repeated) {
      const appointment = outcome.repeatedAula
        ? aulaDetailOf(outcome.repeated, outcome.repeatedAula)
        : appointmentDetailOf(outcome.repeated, units);
      return res.status(409).json(alreadyScheduledBody({ card, appointment }));
    }
    const appointment = appointmentDetailOf(outcome.requested || outcome.scheduled, units);
    return res.status(201).json({ card, appointment });
  } catch (e) {
    throw scrubbedError('schedule', e);
  }
}

// Mensagem e ligação: o lembrete de contato da Meta Diária, como o Agendar da
// ficha grava. Mexe só no próximo contato do lead, numa transação com a
// conferência do lead e do pedido repetido. Responde 201 com o cartão e o
// contato, ou 409 com o contato que já existia.
async function scheduleContact(res, { tenantId, matchKey, at, channelName, actor, team, schedule, agora }) {
  const problem = checkFuture(at, agora);
  if (problem) return responder(res, problem);
  const leadRef = leadsCollection(tenantId).doc(schedule.leadId);
  const interactionRef = academyCollection(tenantId, INTERACTIONS_PATH).doc();
  const serverTime = admin.firestore.FieldValue.serverTimestamp();
  const outcome = await adminDb.runTransaction(async (tx) => {
    const leadSnap = await tx.get(leadRef);
    const lead = leadSnap.exists ? leadDoDoc(leadSnap) : null;
    if (!leadBelongsToNumber(lead, matchKey, agora)) return { notTheLead: true };
    const pick = contactOwnerFor({ schedule, team, lead });
    if (pick.refusal) return { refusal: pick.refusal };
    if (hasSameContact(lead, { type: schedule.type, at, schedule, ownerId: pick.owner?.id || null })) {
      return { repeated: lead };
    }
    const writes = buildContactWrites({
      lead, actor, schedule, at, owner: pick.owner, channelName, serverTime,
      increment: admin.firestore.FieldValue.increment(1)
    });
    tx.create(interactionRef, writes.interaction);
    tx.update(leadRef, writes.leadPatch);
    return { scheduled: { ...lead, ...writes.leadPatch, nextFollowUp: at } };
  });
  if (outcome.notTheLead) return responder(res, refusal(422, 'lead_nao_confere', ZAP_SCHEDULE_MESSAGES.notTheLead));
  if (outcome.refusal) return responder(res, outcome.refusal);
  const card = await cardFor(tenantId, matchKey, { strictWards: true });
  if (outcome.repeated) {
    return res.status(409).json(alreadyScheduledBody({ card, contact: contactDetailOf(outcome.repeated, schedule.type) }));
  }
  return res.status(201).json({ card, contact: contactDetailOf(outcome.scheduled, schedule.type) });
}

// O agendamento de cada lead, como a ficha, o cartão e a Meta mostram hoje.
// Quem pergunta é o lembrete do Stronizap, antes de enviar. Só lê, e fica só
// com as conferências do GET (chave e identificador).
async function handleAppointmentStatus(req, res) {
  try {
    const access = await openByKey(req, { checkBlocked: false });
    if (access.refusal) return responder(res, access.refusal);
    const { tenantId } = access;

    const read = readStatusBody(req.body);
    if (read.refusal) return responder(res, read.refusal);
    const { leadIds } = read.value;

    const [snaps, unitsSnap] = await Promise.all([
      Promise.all(leadIds.map((id) => leadsCollection(tenantId).doc(id).get())),
      academyCollection(tenantId, UNITS_PATH).get()
    ]);
    const units = unitsView(docsOf(unitsSnap));
    const appointments = Object.fromEntries(leadIds.map((id, i) => [
      id, snaps[i].exists ? appointmentDetailOf(leadDoDoc(snaps[i]), units) : null
    ]));
    return res.status(200).json({ appointments });
  } catch (e) {
    throw scrubbedError('appointment-status', e);
  }
}

// O Stronizap avisa que o lead escreveu ou que a equipe (pessoa ou IA) enviou
// mensagem. Grava, em cada cadastro que o número tem (o dono e os menores de
// quem ele é responsável), no máximo uma linha por tipo de sinal e por dia de
// Brasília, e mantém a marca de espera (awaitingReplySince) no lead. Cliente só
// entra quando o cartão já mostra uma faixa de prazo. Nada daqui toca
// lastInteractionAt, interactionsCount nem volumeKind: contato puro não é
// prospecção. As regras moram em _zapSignal.js.
async function handleConversationSignal(req, res) {
  try {
    const access = await openByKey(req);
    if (access.refusal) return responder(res, access.refusal);
    const { tenantId } = access;

    const agora = new Date();
    const read = readSignalBody(req.body, agora);
    if (read.refusal) return responder(res, read.refusal);
    const signal = read.value;

    const limit = await checkRateLimit(`zap-signal:${tenantId}`, SIGNAL_LIMIT);
    if (!limit.ok) return responder(res, refusal(429, 'limite', ZAP_SIGNAL_MESSAGES.rateLimited));

    // Sinal é gravação sem volta: com a busca dos menores falhando, o 5xx faz o
    // Stronizap tentar de novo, em vez de dar o número como desconhecido.
    const { dono, menores } = await numberPeople(tenantId, signal.matchKey, agora, { strictWards: true });
    const alvos = [dono, ...menores].filter(Boolean);
    if (alvos.length === 0) return res.status(200).json({ ok: true, found: false, recorded: false });

    // Os marcos da academia só são lidos quando há cliente entre os alvos.
    const temCliente = alvos.some((l) => l.lifecycleStage === 'cliente');
    const configSnap = temCliente ? await academyCollection(tenantId, CONFIG_PATH).doc(CONFIG_GENERAL_ID).get() : null;
    const marcos = configSnap?.exists ? configSnap.data()?.renewalCheckpoints : undefined;

    // A faixa do cliente é avaliada pelo dia de hoje (`agora`), e não pelo dia da
    // mensagem: um sinal que volta da fila no dia seguinte entra na linha do dia
    // dele, mas com a faixa de hoje. É raro e aceitável.
    const entram = alvos.filter((alvo) =>
      signalEligibility(alvo, alvo.lifecycleStage === 'cliente' ? buildZapStrip(alvo, agora, marcos) : null));
    if (entram.length === 0) return res.status(200).json({ ok: true, found: true, recorded: false, reason: 'cliente_sem_tarefa' });

    // Quem enviou: só pessoa da equipe com login. Mensagem enviada pelo celular
    // da academia, ou e-mail que a equipe não conhece, grava sem autor. A equipe
    // só é lida quando alguém entra.
    const member = signal.email ? findTeamMember(await readTeam(tenantId), signal.email) : null;
    const actor = member ? { ...member, name: member.name || signal.actorName } : null;

    const resultados = [];
    for (const alvo of entram) {
      resultados.push(await adminDb.runTransaction(async (tx) => {
        const leadRef = leadsCollection(tenantId).doc(alvo.id);
        const lineRef = academyCollection(tenantId, INTERACTIONS_PATH).doc(signalLineId(alvo.id, signal.at, signal.kind));
        // As duas leituras antes de qualquer gravação, como exige a transação.
        const leadSnap = await tx.get(leadRef);
        const lineSnap = await tx.get(lineRef);
        // O lead pode ter sido apagado entre a busca do número e agora.
        if (!leadSnap.exists) return { gone: true };
        const lead = leadDoDoc(leadSnap);
        const patch = signalLeadPatch(lead, signal);
        if (!lineSnap.exists) tx.create(lineRef, buildSignalInteraction({ lead, actor, signal }));
        if (patch) tx.update(leadRef, patch);
        return { lineCreated: !lineSnap.exists, flagChanged: Boolean(patch) };
      }));
    }

    if (resultados.every((r) => r.gone)) return res.status(200).json({ ok: true, found: false, recorded: false });

    const recorded = resultados.some((r) => r.lineCreated || r.flagChanged);
    const body = { ok: true, found: true, recorded };
    if (!recorded) body.reason = 'ja_registrado_hoje';
    return res.status(200).json(body);
  } catch (e) {
    throw scrubbedError('conversation-signal', e);
  }
}
