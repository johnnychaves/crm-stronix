import { describe, it, expect } from 'vitest';
import { catracaSemSinal } from '../inicio/avisosNovos.js';
import { buildNotificationFeed } from '../notifications.js';

const SEG_12H = new Date('2026-11-30T15:00:00Z');
const GESTOR = { id: 'u1', role: 'admin', authUid: 'a1', tenantId: 'acad', tenantModules: ['faltosos'] };
const CONSULTOR = { id: 'u2', role: 'consultant', authUid: 'a2', tenantId: 'acad', tenantModules: ['faltosos'] };
const semSinal = { keyHash: 'h', lastSeenAt: new Date(SEG_12H.getTime() - 30 * 60000) };

describe('catracaSemSinal', () => {
  it('só o gestor recebe, e só quando há o que avisar', () => {
    const lista = catracaSemSinal({ integracao: semSinal, appUser: GESTOR, agora: SEG_12H });
    expect(lista).toHaveLength(1);
    expect(lista[0].id).toBe('catraca-sem-sinal:2026-11-30');
    expect(catracaSemSinal({ integracao: semSinal, appUser: CONSULTOR, agora: SEG_12H })).toEqual([]);
    expect(catracaSemSinal({ integracao: { keyHash: 'h', lastSeenAt: new Date(SEG_12H.getTime() - 60000) }, appUser: GESTOR, agora: SEG_12H })).toEqual([]);
    expect(catracaSemSinal({ integracao: null, appUser: GESTOR, agora: SEG_12H })).toEqual([]);
  });
});

describe('o aviso no feed do sino', () => {
  const [aviso] = catracaSemSinal({ integracao: semSinal, appUser: GESTOR, agora: SEG_12H });

  it('entra como não lido, soma no contador e no "marcar tudo como lido"', () => {
    const feed = buildNotificationFeed({ appUser: GESTOR, catraca: [aviso], now: SEG_12H });
    expect(feed.catraca).toHaveLength(1);
    expect(feed.catraca[0].unread).toBe(true);
    expect(feed.idsNovos).toContain(aviso.id);
    expect(feed.unreadCount).toBe(1);
  });

  it('o "já li" pelo id apaga o não lido até a virada do dia', () => {
    const feed = buildNotificationFeed({ appUser: GESTOR, catraca: [aviso], seenIds: [aviso.id], now: SEG_12H });
    expect(feed.catraca[0].unread).toBe(false);
    expect(feed.unreadCount).toBe(0);
  });

  it('sem aviso, o feed continua com o grupo vazio', () => {
    expect(buildNotificationFeed({ appUser: GESTOR, now: SEG_12H }).catraca).toEqual([]);
    expect(buildNotificationFeed({ appUser: null }).catraca).toEqual([]);
  });
});
