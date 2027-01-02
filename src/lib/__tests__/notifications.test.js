// Regras puras do SINO: o que entra no feed (parcelas, indicações pelo link,
// transferências de carteira...), quem vê o quê e o que conta como não lido.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildNotificationFeed, readSeenState, mergeSeenIds, writeReferralStamp, writeSeenIds } from '../notifications.js';

const NOW = new Date(2026, 7, 9, 12, 0);
const ago = (h) => new Date(NOW.getTime() - h * 3600_000);

const consultor = { id: 'u1', authUid: 'uid1', role: 'consultant' };
const admin = { id: 'u9', authUid: 'uid9', role: 'admin' };

const lead = (over) => ({
  id: 'l1', name: 'João', referralVia: 'link', referredByName: 'Maria',
  consultantId: 'u1', consultantAuthUid: 'uid1', createdAt: ago(1), ...over
});

describe('buildNotificationFeed — indicações pelo link', () => {
  it('só entra lead marcado como vindo do link', () => {
    const leads = [lead(), lead({ id: 'l2', referralVia: null }), lead({ id: 'l3', referralVia: 'link' })];
    const { referrals } = buildNotificationFeed({ appUser: admin, leads, now: NOW });
    expect(referrals.map((r) => r.id).sort()).toEqual(['l1', 'l3']);
  });

  it('consultor vê só a própria carteira; admin vê todas', () => {
    const leads = [lead(), lead({ id: 'l2', consultantId: 'u2', consultantAuthUid: 'uid2' })];
    expect(buildNotificationFeed({ appUser: consultor, leads, now: NOW }).referrals.map((r) => r.id)).toEqual(['l1']);
    expect(buildNotificationFeed({ appUser: admin, leads, now: NOW }).referrals).toHaveLength(2);
  });

  it('não lido é o que chegou depois da última visita, e a ordem é do mais novo', () => {
    const leads = [lead({ id: 'velho', createdAt: ago(50) }), lead({ id: 'novo', createdAt: ago(2) })];
    const { referrals } = buildNotificationFeed({
      appUser: admin, leads, lastSeenReferralsAt: ago(24).getTime(), now: NOW
    });
    expect(referrals.map((r) => r.id)).toEqual(['novo', 'velho']);
    expect(referrals[0].unread).toBe(true);
    expect(referrals[1].unread).toBe(false);
  });

  it('ignora indicação antiga demais e respeita o teto da lista', () => {
    const leads = [
      lead({ id: 'antigo', createdAt: new Date(2026, 5, 1) }),
      ...Array.from({ length: 20 }, (_, i) => lead({ id: `l${i}`, createdAt: ago(i + 1) }))
    ];
    const { referrals } = buildNotificationFeed({ appUser: admin, leads, now: NOW, maxReferrals: 15 });
    expect(referrals).toHaveLength(15);
    expect(referrals.some((r) => r.id === 'antigo')).toBe(false);
  });

  it('lead sem createdAt não quebra e fica de fora', () => {
    const { referrals } = buildNotificationFeed({
      appUser: admin, leads: [lead({ createdAt: null })], now: NOW
    });
    expect(referrals).toEqual([]);
  });
});

describe('buildNotificationFeed — contagem do badge', () => {
  const parcela = (id) => ({ id, tituloId: id, valorCentavos: 100 });

  it('cada pilha de parcelas conta uma vez, junto das indicações novas', () => {
    const leads = [lead({ id: 'a', createdAt: ago(1) }), lead({ id: 'b', createdAt: ago(48) })];
    const { unreadCount, aVencer, parcelas, idsNovos } = buildNotificationFeed({
      appUser: admin, leads, lastSeenReferralsAt: ago(24).getTime(), now: NOW,
      aVencer: [parcela('v1'), parcela('v2')], parcelas: [parcela('p1'), parcela('p2'), parcela('p3')],
    });
    expect(unreadCount).toBe(3); // a pilha a vencer, a das vencidas e uma indicação
    expect([aVencer.length, parcelas.length]).toEqual([2, 3]);
    expect(idsNovos).toEqual(['v1', 'v2', 'p1', 'p2', 'p3']);
  });

  it('a pilha toda lida não conta, e uma parcela nova dentro dela volta a contar', () => {
    const base = { appUser: admin, now: NOW, parcelas: [parcela('p1'), parcela('p2')] };
    expect(buildNotificationFeed({ ...base, seenIds: ['p1', 'p2'] }).unreadCount).toBe(0);
    expect(buildNotificationFeed({ ...base, seenIds: ['p1'] }).unreadCount).toBe(1);
  });

  it('sem usuário devolve feed vazio', () => {
    expect(buildNotificationFeed({ appUser: null, now: NOW }))
      .toEqual({ aVencer: [], parcelas: [], referrals: [], handoffs: [], cancelamentos: [], metas: [], aniversarios: [], vendasTrocadas: [], catraca: [], contasAtrasadas: [], contasDeHoje: [], idsNovos: [], unreadCount: 0 });
  });
});

// ---------------------------------------------------------------------------
// "Já li" — a leitura que quebrava no F5
// ---------------------------------------------------------------------------
// O app monta ANTES de a sessão existir (appUser null) e só depois o usuário
// chega. A leitura tem de acompanhar essa troca: era isso que faltava, e por
// isso os mesmos avisos voltavam como não lidas a cada atualização da página.

describe('readSeenState — leitura do "já li"', () => {
  const fakeStorage = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k)
    };
  };

  beforeEach(() => { globalThis.localStorage = fakeStorage(); });
  afterEach(() => { delete globalThis.localStorage; });

  const u = { id: 'u1', role: 'consultant' };

  it('sem sessão devolve vazio (é o estado do primeiro render do app)', () => {
    expect(readSeenState(null)).toEqual({ seenIds: [], lastSeenReferralsAt: 0 });
    expect(readSeenState({})).toEqual({ seenIds: [], lastSeenReferralsAt: 0 });
  });

  it('quando a sessão chega, devolve o que o usuário já tinha lido', () => {
    // 1º render: ainda não há sessão.
    expect(readSeenState(null).seenIds).toEqual([]);

    // Usuário leu numa visita anterior (o que markAllSeen gravou).
    writeSeenIds(u.id, ['a1']);
    writeReferralStamp(u.id, 1_700_000_000_000);

    // Render seguinte, já com a sessão: a leitura acompanha.
    const s = readSeenState(u);
    expect(s.seenIds).toEqual(['a1']);
    expect(s.lastSeenReferralsAt).toBe(1_700_000_000_000);
  });

  it('não mistura usuários: o que um leu não conta para o outro', () => {
    writeSeenIds(u.id, ['a1']);
    writeReferralStamp(u.id, 1_700_000_000_000);
    expect(readSeenState({ id: 'u2' })).toEqual({ seenIds: [], lastSeenReferralsAt: 0 });
  });

  it('carimbo das indicações é o maior entre o doc do usuário e o localStorage', () => {
    writeReferralStamp(u.id, 100);
    expect(readSeenState({ ...u, lastSeenReferralsAtMs: 500 }).lastSeenReferralsAt).toBe(500);
    writeReferralStamp(u.id, 900);
    expect(readSeenState({ ...u, lastSeenReferralsAtMs: 500 }).lastSeenReferralsAt).toBe(900);
  });

  it('localStorage indisponível não derruba a leitura', () => {
    globalThis.localStorage = { getItem: () => { throw new Error('bloqueado'); } };
    expect(readSeenState({ ...u, lastSeenReferralsAtMs: 42 })).toEqual({ seenIds: [], lastSeenReferralsAt: 42 });
  });
});

describe('mergeSeenIds', () => {
  it('junta o gravado com o que foi marcado agora, sem repetir', () => {
    expect(mergeSeenIds(['a1'], ['a1', 'a2'])).toEqual(['a1', 'a2']);
    expect(mergeSeenIds(undefined, undefined)).toEqual([]);
  });
});


describe('buildNotificationFeed — transferência de carteira', () => {
  const passado = (over) => ({
    id: 'l9', name: 'Carla', consultantId: 'u1', consultantAuthUid: 'uid1',
    consultantChangedAt: ago(2), consultantChangedByName: 'Bruno', consultantChangedByAuthUid: 'uid2',
    ...over
  });

  it('mostra o lead que outra pessoa passou pra sua carteira', () => {
    const { handoffs, unreadCount } = buildNotificationFeed({
      appUser: consultor, handoffLeads: [passado()], now: NOW
    });
    expect(handoffs).toHaveLength(1);
    expect(handoffs[0]).toMatchObject({ id: 'l9', name: 'Carla', byName: 'Bruno', unread: true });
    expect(unreadCount).toBe(1);
  });

  it('troca feita por você mesmo não vira aviso', () => {
    const { handoffs } = buildNotificationFeed({
      appUser: consultor,
      handoffLeads: [passado({ consultantChangedByAuthUid: 'uid1' })],
      now: NOW
    });
    expect(handoffs).toEqual([]);
  });

  it('lead de outra carteira não aparece, nem para o admin', () => {
    const deOutro = passado({ consultantId: 'u7', consultantAuthUid: 'uid7' });
    expect(buildNotificationFeed({ appUser: consultor, handoffLeads: [deOutro], now: NOW }).handoffs).toEqual([]);
    expect(buildNotificationFeed({ appUser: admin, handoffLeads: [deOutro], now: NOW }).handoffs).toEqual([]);
  });

  it('lead sem carimbo de troca fica de fora', () => {
    const { handoffs } = buildNotificationFeed({
      appUser: consultor, handoffLeads: [passado({ consultantChangedAt: null })], now: NOW
    });
    expect(handoffs).toEqual([]);
  });

  it('troca de mais de 30 dias sai do feed', () => {
    const { handoffs } = buildNotificationFeed({
      appUser: consultor, handoffLeads: [passado({ consultantChangedAt: ago(24 * 31) })], now: NOW
    });
    expect(handoffs).toEqual([]);
  });

  it('carimbo de leitura zera o não lido', () => {
    const { handoffs, unreadCount } = buildNotificationFeed({
      appUser: consultor, handoffLeads: [passado()], lastSeenReferralsAt: NOW.getTime(), now: NOW
    });
    expect(handoffs[0].unread).toBe(false);
    expect(unreadCount).toBe(0);
  });

  it('o mesmo lead nas duas fontes conta uma vez só, e o cliente é marcado', () => {
    const cliente = passado({ lifecycleBucket: 'cliente' });
    const { handoffs } = buildNotificationFeed({
      appUser: consultor, handoffLeads: [cliente], leads: [cliente], now: NOW
    });
    expect(handoffs).toHaveLength(1);
    expect(handoffs[0].isClient).toBe(true);
  });

  it('ordena da troca mais recente para a mais antiga', () => {
    const { handoffs } = buildNotificationFeed({
      appUser: consultor,
      handoffLeads: [passado({ id: 'a', consultantChangedAt: ago(10) }), passado({ id: 'b', consultantChangedAt: ago(1) })],
      now: NOW
    });
    expect(handoffs.map((h) => h.id)).toEqual(['b', 'a']);
  });

  it('a transferência em lote vira um aviso só, com o total do carimbo', () => {
    const lote = { id: 'tr1', total: 40 };
    const { handoffs, unreadCount } = buildNotificationFeed({
      appUser: consultor, now: NOW,
      handoffLeads: [
        passado({ id: 'a', name: 'Ana', consultantChangedLote: lote }),
        passado({ id: 'b', name: 'Beto', consultantChangedLote: lote }),
        passado({ id: 'c', name: 'Caio' }),
      ],
    });
    expect(handoffs.map((h) => [h.id, h.leadId, h.total])).toEqual([['lote:tr1', null, 40], ['c', 'c', 1]]);
    expect(handoffs[0].pessoas.map((p) => p.name)).toEqual(['Ana', 'Beto']);
    expect(unreadCount).toBe(2);
  });

  it('o lote de uma pessoa só é um aviso comum', () => {
    const { handoffs } = buildNotificationFeed({
      appUser: consultor, now: NOW, handoffLeads: [passado({ consultantChangedLote: { id: 'tr2', total: 1 } })],
    });
    expect(handoffs[0]).toMatchObject({ id: 'l9', leadId: 'l9', total: 1 });
  });
});

describe('buildNotificationFeed: quer cancelar', () => {
  it('só para o gestor, com o não lido pelo carimbo de sempre', () => {
    const at = new Date('2026-11-26T15:00:00Z');
    const cancelamentos = [{ id: 'l1', querCancelarEm: { toDate: () => at }, querCancelarAluno: 'Marina', querCancelarPorNome: 'Heloísa' }];
    const comum = { seenIds: [], leads: [], handoffLeads: [], cancelamentos, lastSeenReferralsAt: 0, now: new Date('2026-11-27T12:00:00Z') };
    const gestor = buildNotificationFeed({ ...comum, appUser: admin });
    expect(gestor.cancelamentos).toEqual([{ id: 'l1', name: 'Marina', por: 'Heloísa', at, unread: true }]);
    expect(gestor.unreadCount).toBe(1);
    expect(buildNotificationFeed({ ...comum, appUser: consultor }).cancelamentos).toEqual([]);
  });
});

describe('buildNotificationFeed: contas a pagar', () => {
  it('cada pilha conta 1 e o "já li" vale por conta', () => {
    const conta = (id) => ({ id, nome: 'Luz', valorCentavos: 100, vencimento: '2026-11-27' });
    const dados = { appUser: admin, contasAtrasadas: [conta('pagar-atrasada:a'), conta('pagar-atrasada:b')], contasDeHoje: [conta('pagar-hoje:c')] };
    const feed = buildNotificationFeed(dados);
    expect(feed.unreadCount).toBe(2);
    expect(feed.idsNovos).toEqual(['pagar-atrasada:a', 'pagar-atrasada:b', 'pagar-hoje:c']);
    expect(buildNotificationFeed({ ...dados, seenIds: feed.idsNovos }).unreadCount).toBe(0);
    // Lida no dia do vencimento, volta como nova quando atrasa: é outro id.
    expect(buildNotificationFeed({ ...dados, contasAtrasadas: [conta('pagar-atrasada:c')], contasDeHoje: [], seenIds: ['pagar-hoje:c'] }).unreadCount).toBe(1);
  });
});
