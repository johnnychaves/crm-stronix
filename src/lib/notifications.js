// Regra pura do SINO do header: monta o feed de avisos e diz quantos estão por
// ler. Três fontes, duas semânticas de leitura:
//   • novidades  — anúncios de feature (lib/announcements.js), "visto" por id
//     no localStorage do usuário (padrão que já existia no pop-up).
//   • indicações — leads que entraram pelo LINK público (campo referralVia),
//     "visto" por carimbo de tempo (lastSeenReferralsAt).
//   • passados pra você — leads/clientes que outra pessoa reatribuiu pra sua
//     carteira (campo consultantChangedAt), no MESMO carimbo das indicações:
//     o "marcar tudo como lido" é um clique só, então um carimbo basta.
// Indicações e passados pra você são avisos de carteira, e só chegam a quem
// tem ACTIONS.SINO_EQUIPE (lib/acesso.js). O professor fica só com as
// novidades.
// Sem React, sem Firestore: os leads já vêm da assinatura que o app mantém em
// memória, então o sino não custa nenhuma leitura nova.
//
// Aqui também mora a LEITURA do "já li" (readSeenState), porque ela precisa ser
// pura: o hook a chama a cada render em vez de congelar o valor no mount.

import { getSafeDateOrNull } from './dates.js';
import { seenAnnouncementIds } from './announcements.js';
import { ACTIONS, can, isGestor } from './acesso.js';

// Janela do feed de indicações. Passou disso, o lead virou trabalho de
// pipeline, não aviso.
const REFERRAL_WINDOW_DAYS = 30;

export function buildNotificationFeed({
  announcements = [],
  appUser,
  seenIds = [],
  leads = [],
  handoffLeads = [],
  cancelamentos: cancelamentosIn = [],
  // Os tipos novos do Início (src/lib/inicio/avisosNovos.js), já recortados
  // por quem recebe. O "já li" deles é pelo id, como o das novidades.
  parcelas: parcelasIn = [],
  metasBatidas: metasIn = [],
  aniversarios: aniversariosIn = [],
  vendasTrocadas: vendasTrocadasIn = [],
  catraca: catracaIn = [],
  lastSeenReferralsAt = 0,
  now = new Date(),
  maxReferrals = 15,
  windowDays = REFERRAL_WINDOW_DAYS
} = {}) {
  if (!appUser?.id) return { news: [], referrals: [], handoffs: [], cancelamentos: [], parcelas: [], metas: [], aniversarios: [], vendasTrocadas: [], catraca: [], idsNovos: [], unreadCount: 0 };

  const isAdmin = isGestor(appUser);
  // Os dois grupos de carteira (indicações e passados pra você). Quem não
  // vende, o professor, fica só com as novidades.
  const teamFeed = can(appUser, ACTIONS.SINO_EQUIPE);
  const seen = new Set(seenIds || []);

  const news = (announcements || [])
    .filter((a) => a?.audience === 'todos' || (a?.audience === 'gestor' && isAdmin))
    .map((a) => ({
      id: a.id,
      eyebrow: a.eyebrow || 'Novidade',
      title: a.title,
      summary: a.summary,
      articleId: a.articleId || null,
      at: a.date ? new Date(a.date) : null,
      unread: !seen.has(a.id)
    }));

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

  // Passados pra você. Duas fontes somadas e deduplicadas por id: a consulta
  // do sino (useHandoffs, alcança cliente e perda) e os leads ATIVOS que já
  // estão em memória (pega a troca que acontece com o app aberto).
  // A dona aqui é sempre a pessoa, nunca o atalho de admin: senão o gestor
  // receberia aviso de toda troca da academia.
  const isStrictlyMine = (l) =>
    (Boolean(appUser.authUid) && l?.consultantAuthUid === appUser.authUid) ||
    (Boolean(appUser.id) && l?.consultantId === appUser.id);

  const handoffById = new Map();
  const handoffSources = teamFeed ? [...(handoffLeads || []), ...(leads || [])] : [];
  handoffSources.forEach((l) => {
    if (!l?.id || handoffById.has(l.id)) return;
    if (!isStrictlyMine(l)) return;
    // Troca feita por você mesmo não é aviso.
    if (appUser.authUid && l.consultantChangedByAuthUid === appUser.authUid) return;
    const at = getSafeDateOrNull(l.consultantChangedAt);
    if (!at || at.getTime() < cutoff) return;
    handoffById.set(l.id, {
      id: l.id,
      name: l.name || 'Sem nome',
      byName: l.consultantChangedByName || null,
      isClient: l.lifecycleBucket === 'cliente',
      at,
      unread: at.getTime() > (lastSeenReferralsAt || 0)
    });
  });
  const handoffs = Array.from(handoffById.values())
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
  const parcelas = lidos(parcelasIn);
  const metas = lidos(metasIn);
  const aniversarios = lidos(aniversariosIn);
  const vendasTrocadas = lidos(vendasTrocadasIn);
  const catraca = lidos(catracaIn);
  // Os ids que o "Marcar tudo como lido" guarda junto com as novidades.
  const idsNovos = [...parcelas, ...metas, ...aniversarios, ...vendasTrocadas, ...catraca].map((x) => x.id);

  const unreadCount =
    [...parcelas, ...metas, ...aniversarios, ...vendasTrocadas, ...catraca].filter((x) => x.unread).length
    + cancelamentos.filter((c) => c.unread).length
    + news.filter((n) => n.unread).length
    + referrals.filter((r) => r.unread).length
    + handoffs.filter((h) => h.unread).length;

  return { news, referrals, handoffs, cancelamentos, parcelas, metas, aniversarios, vendasTrocadas, catraca, idsNovos, unreadCount };
}

// Texto do sino sem nenhum aviso. Diz só o que a pessoa pode receber: quem
// não tem os grupos de carteira não ouve falar de indicação nem de lead
// passado.
export function emptyBellText(appUser) {
  return can(appUser, ACTIONS.SINO_EQUIPE)
    ? 'Nada por aqui ainda. Novidades do sistema, indicações pelo link e leads que passarem pra você aparecem neste espaço.'
    : 'Nada por aqui ainda. As novidades do Stronilead aparecem neste espaço.';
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

// O que este usuário já leu. SEM usuário devolve vazio, e é justamente por isso
// que ela tem de ser chamada de novo quando a sessão chega: no primeiro render
// do app o appUser ainda é null (a sessão é resolvida depois, no
// onAuthStateChanged). Guardar este retorno no mount marcava tudo como não lido
// para sempre, e todo F5 trazia os mesmos avisos de volta.
export function readSeenState(appUser) {
  if (!appUser?.id) return { seenIds: [], lastSeenReferralsAt: 0 };
  return {
    seenIds: seenAnnouncementIds(appUser),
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
