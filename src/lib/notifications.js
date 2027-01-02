// Regra pura do SINO do header: monta o feed de avisos e diz quantos estão por
// ler. Em 24/12/2026 as novidades do sistema saíram de vez (pedido do Johnny),
// e o sino ficou só com avisos da academia. Duas semânticas de leitura:
//   • por id, no localStorage: parcelas a vencer e vencidas, contas a
//     pagar, metas, aniversários, vendas trocadas e catraca.
//   • por carimbo de tempo (lastSeenReferralsAt): indicações pelo LINK público
//     (campo referralVia), transferências de carteira (consultantChangedAt) e
//     quem quer cancelar. O "marcar como lidas" é um clique só, então um
//     carimbo basta.
// Indicações e transferências são avisos de carteira, e só chegam a quem vende
// (isSeller, lib/acesso.js). A ordem, os textos e o pop-up moram em
// lib/avisosTela.js.
// Sem React, sem Firestore.
//
// Aqui também mora a LEITURA do "já li" (readSeenState), porque ela precisa ser
// pura: o hook a chama a cada render em vez de congelar o valor no mount.

import { getSafeDateOrNull } from './dates.js';
import { isGestor, isSeller } from './acesso.js';
import { hasModule, MODULES } from './modules.js';

// Janela do feed de indicações. Passou disso, o lead virou trabalho de
// pipeline, não aviso.
const REFERRAL_WINDOW_DAYS = 30;

const FEED_VAZIO = Object.freeze({
  aVencer: [], parcelas: [], contasAtrasadas: [], contasDeHoje: [], referrals: [], handoffs: [], cancelamentos: [], metas: [],
  aniversarios: [], vendasTrocadas: [], catraca: [], idsNovos: [], unreadCount: 0,
});

export function buildNotificationFeed({
  appUser,
  seenIds = [],
  leads = [],
  handoffLeads = [],
  cancelamentos: cancelamentosIn = [],
  // Os tipos novos do Início (src/lib/inicio/avisosNovos.js), já recortados
  // por quem recebe. O "já li" deles é pelo id.
  aVencer: aVencerIn = [],
  parcelas: parcelasIn = [],
  contasAtrasadas: contasAtrasadasIn = [],
  contasDeHoje: contasDeHojeIn = [],
  metasBatidas: metasIn = [],
  aniversarios: aniversariosIn = [],
  vendasTrocadas: vendasTrocadasIn = [],
  catraca: catracaIn = [],
  lastSeenReferralsAt = 0,
  now = new Date(),
  maxReferrals = 15,
  windowDays = REFERRAL_WINDOW_DAYS
} = {}) {
  if (!appUser?.id) return FEED_VAZIO;

  const isAdmin = isGestor(appUser);
  // Os dois grupos de carteira (indicações e transferências) são de quem vende.
  const teamFeed = isSeller(appUser);
  const seen = new Set(seenIds || []);

  // Admin vê as indicações da academia inteira; consultor vê a própria carteira
  // (o indicado herda o consultor do cliente que compartilhou o link).
  const isMine = (l) =>
    isAdmin ||
    (Boolean(appUser.authUid) && l?.consultantAuthUid === appUser.authUid) ||
    (Boolean(appUser.id) && l?.consultantId === appUser.id);

  const cutoff = now.getTime() - windowDays * 86_400_000;
  const referrals = (teamFeed ? (leads || []) : [])
    .filter((l) => l?.referralVia === 'link' && isMine(l))
    .map((l) => ({ lead: l, at: getSafeDateOrNull(l.createdAt) }))
    .filter((x) => x.at && x.at.getTime() >= cutoff)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, maxReferrals)
    .map(({ lead, at }) => ({
      id: lead.id,
      name: lead.name || 'Sem nome',
      referredByName: lead.referredByName || null,
      modalidade: lead.modalidade || null,
      at,
      unread: at.getTime() > (lastSeenReferralsAt || 0)
    }));

  // Transferência de carteira. Duas fontes somadas e deduplicadas por id: a consulta
  // do sino (useHandoffs, alcança cliente e perda) e os leads ATIVOS que já
  // estão em memória (pega a troca que acontece com o app aberto).
  // A dona aqui é sempre a pessoa, nunca o atalho de admin: senão o gestor
  // receberia aviso de toda troca da academia.
  const isStrictlyMine = (l) =>
    (Boolean(appUser.authUid) && l?.consultantAuthUid === appUser.authUid) ||
    (Boolean(appUser.id) && l?.consultantId === appUser.id);

  // A transferência em lote (Configurações → Transferir carteira) carimba em
  // cada lead o `consultantChangedLote` ({ id, total }): vira um aviso só, com
  // as pessoas dentro, em vez de um por lead. O total vem do carimbo porque a
  // consulta do sino traz só os mais novos.
  const vistos = new Set();
  const porChave = new Map();
  const handoffSources = teamFeed ? [...(handoffLeads || []), ...(leads || [])] : [];
  handoffSources.forEach((l) => {
    if (!l?.id || vistos.has(l.id)) return;
    if (!isStrictlyMine(l)) return;
    // Troca feita por você mesmo não é aviso.
    if (appUser.authUid && l.consultantChangedByAuthUid === appUser.authUid) return;
    const at = getSafeDateOrNull(l.consultantChangedAt);
    if (!at || at.getTime() < cutoff) return;
    vistos.add(l.id);
    const lote = l.consultantChangedLote?.id && l.consultantChangedLote.total > 1 ? l.consultantChangedLote : null;
    const chave = lote ? `lote:${lote.id}` : l.id;
    const pessoa = { id: l.id, name: l.name || 'Sem nome', isClient: l.lifecycleBucket === 'cliente' };
    const ja = porChave.get(chave);
    if (ja) {
      ja.pessoas.push(pessoa);
      if (at > ja.at) ja.at = at;
      return;
    }
    porChave.set(chave, { ...pessoa, id: chave, leadId: lote ? null : l.id, byName: l.consultantChangedByName || null, at, total: lote ? lote.total : 1, pessoas: [pessoa] });
  });
  const handoffs = Array.from(porChave.values())
    .map((h) => ({ ...h, total: Math.max(h.total, h.pessoas.length), unread: h.at.getTime() > (lastSeenReferralsAt || 0) }))
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, maxReferrals);

  // Aluno que disse "quer cancelar" no contato de falta (Meta do professor).
  // Só o gestor recebe; o "já li" é o mesmo carimbo das indicações.
  const cancelamentos = isAdmin ? (cancelamentosIn || [])
    .map((c) => ({ id: c.id, name: c.querCancelarAluno || 'Aluno', por: c.querCancelarPorNome || '', at: getSafeDateOrNull(c.querCancelarEm) }))
    .filter((c) => c.at && c.at.getTime() >= cutoff)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((c) => ({ ...c, unread: c.at.getTime() > (lastSeenReferralsAt || 0) })) : [];

  const lidos = (lista) => (lista || []).map((x) => ({ ...x, unread: !seen.has(x.id) }));
  const aVencer = lidos(aVencerIn);
  const parcelas = lidos(parcelasIn);
  const contasAtrasadas = lidos(contasAtrasadasIn);
  const contasDeHoje = lidos(contasDeHojeIn);
  const metas = lidos(metasIn);
  const aniversarios = lidos(aniversariosIn);
  const vendasTrocadas = lidos(vendasTrocadasIn);
  const catraca = lidos(catracaIn);
  const avulsos = [...metas, ...aniversarios, ...vendasTrocadas, ...catraca];
  // Os ids que o "Marcar como lidas" guarda.
  const pilhas = [aVencer, parcelas, contasAtrasadas, contasDeHoje];
  const idsNovos = [...pilhas.flat(), ...avulsos].map((x) => x.id);

  // Cada pilha (de parcelas ou de contas a pagar) conta uma vez: com 40 vencidas, o número do sino
  // seria sempre "9+" e esconderia a indicação que acabou de chegar.
  const porLer = (lista) => lista.filter((x) => x.unread).length;
  const unreadCount =
    pilhas.filter((pilha) => porLer(pilha) > 0).length
    + porLer(referrals) + porLer(handoffs) + porLer(cancelamentos) + porLer(avulsos);

  return { aVencer, parcelas, contasAtrasadas, contasDeHoje, referrals, handoffs, cancelamentos, metas, aniversarios, vendasTrocadas, catraca, idsNovos, unreadCount };
}

// Texto do sino sem nenhum aviso. Diz só o que a pessoa pode receber.
export function emptyBellText(appUser) {
  if (!isSeller(appUser)) return 'Nada por aqui ainda. Os avisos da academia aparecem neste espaço.';
  return hasModule(appUser?.tenantModules, MODULES.FALTOSOS)
    ? 'Nada por aqui ainda. Parcelas, indicações e transferências de carteira aparecem neste espaço.'
    : 'Nada por aqui ainda. Indicações pelo link e transferências de carteira aparecem neste espaço.';
}

// ---------------------------------------------------------------------------
// "JÁ LI" — leitura
// ---------------------------------------------------------------------------
// O carimbo das indicações tem duas moradas: o doc do usuário (viaja entre
// aparelhos) e o localStorage (reserva para conta antiga cujo id do doc não é o
// auth uid, em que a regra nega a escrita). Vale sempre o maior dos dois.

const REFERRAL_STAMP_KEY = (uid) => `stronix_seen_referrals_${uid || 'anon'}`;

export function readReferralStamp(uid) {
  try { return Number(localStorage.getItem(REFERRAL_STAMP_KEY(uid))) || 0; }
  catch { return 0; }
}

export function writeReferralStamp(uid, ms) {
  try { localStorage.setItem(REFERRAL_STAMP_KEY(uid), String(ms)); }
  catch { /* sem localStorage: fica só o doc do usuário */ }
}

// Os avisos com "já li" por id. O nome da chave é o das antigas novidades: trocar
// faria todo mundo ver de novo, como não lido, o que já tinha marcado.
const SEEN_KEY = (uid) => `stronix_seen_announcements_${uid || 'anon'}`;

function readSeenIds(uid) {
  try {
    const ids = JSON.parse(localStorage.getItem(SEEN_KEY(uid)) || '[]');
    return Array.isArray(ids) ? ids : [];
  } catch { return []; }
}

export function writeSeenIds(uid, ids) {
  if (!uid || !ids?.length) return;
  try { localStorage.setItem(SEEN_KEY(uid), JSON.stringify(mergeSeenIds(readSeenIds(uid), ids))); }
  catch { /* sem localStorage: volta como não lido na próxima abertura */ }
}

// O que este usuário já leu. SEM usuário devolve vazio, e é justamente por isso
// que ela tem de ser chamada de novo quando a sessão chega: no primeiro render
// do app o appUser ainda é null (a sessão é resolvida depois, no
// onAuthStateChanged). Guardar este retorno no mount marcava tudo como não lido
// para sempre, e todo F5 trazia os mesmos avisos de volta.
export function readSeenState(appUser) {
  if (!appUser?.id) return { seenIds: [], lastSeenReferralsAt: 0 };
  return {
    seenIds: readSeenIds(appUser.id),
    lastSeenReferralsAt: Math.max(
      Number(appUser.lastSeenReferralsAtMs) || 0,
      readReferralStamp(appUser.id)
    )
  };
}

// Junta o que está gravado com o que foi marcado agora, nesta sessão.
export function mergeSeenIds(stored = [], justMarked = []) {
  return [...new Set([...(stored || []), ...(justMarked || [])])];
}
