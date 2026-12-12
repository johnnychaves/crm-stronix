import { describe, it, expect } from 'vitest';
import {
  APELIDOS_DAS_ACADEMIAS, idDaAcademia, enderecoDaAcademia, tenantSlugProblem,
  TENANT_SLUG_CREATE_RE, isReservedTenantSlug,
} from '../tenantSlug.js';
import { parseAppPath, hrefFor, routeDecision } from '../routes.js';
import { buildUniversalReferralLink } from '../universalReferral.js';
import { buildReferralShareLink } from '../referrals.js';
import { npsLinkDe } from '../npsLink.js';
import { linkDoComprovante } from '../financeiro/comprovante.js';

// Apelido do endereço (Johnny, 11/12/2026): a STRONIX aparece como
// stronix-academia no endereço, e por dentro o id continua stronix-crm-app.

const ID = 'stronix-crm-app';
const APELIDO = 'stronix-academia';
const gestor = { id: 'u1', role: 'admin', tenantId: ID };
const decide = (path, user, opts) => routeDecision(parseAppPath(path), user, opts);

describe('apelido da academia', () => {
  it('troca nos dois sentidos, e quem não tem apelido fica como veio', () => {
    expect(enderecoDaAcademia(ID)).toBe(APELIDO);
    expect(idDaAcademia(APELIDO)).toBe(ID);
    expect(idDaAcademia(ID)).toBe(ID);
    expect(enderecoDaAcademia('academia-teste')).toBe('academia-teste');
    expect(idDaAcademia('academia-teste')).toBe('academia-teste');
    expect(enderecoDaAcademia('constructor')).toBe('constructor');
    expect(idDaAcademia('constructor')).toBe('constructor');
  });

  it('todo apelido tem formato de academia, não é palavra reservada nem id de outra', () => {
    const ids = Object.keys(APELIDOS_DAS_ACADEMIAS);
    for (const apelido of Object.values(APELIDOS_DAS_ACADEMIAS)) {
      expect(TENANT_SLUG_CREATE_RE.test(apelido), apelido).toBe(true);
      expect(isReservedTenantSlug(apelido), apelido).toBe(false);
      expect(ids.includes(apelido), apelido).toBe(false);
    }
  });

  it('ninguém cria academia nova com o nome de um apelido', () => {
    expect(tenantSlugProblem(APELIDO)).toBe('reservado');
  });
});

describe('endereço com o apelido', () => {
  it('o endereço do apelido é lido como a academia de verdade', () => {
    const r = parseAppPath(`/${APELIDO}/pipeline`);
    expect(r.tenantSlug).toBe(ID);
    expect(r.screen).toBe('kanban');
    expect(parseAppPath('/STRONIX-ACADEMIA').tenantSlug).toBe(ID);
  });

  it('os links do app saem com o apelido', () => {
    expect(hrefFor(ID, 'kanban')).toBe(`/${APELIDO}/pipeline`);
    expect(hrefFor(ID, 'ficha', { leadId: 'AbC123' })).toBe(`/${APELIDO}/ficha/AbC123`);
  });

  it('o endereço do apelido abre de primeira', () => {
    expect(decide(`/${APELIDO}/pipeline`, gestor)).toEqual({ kind: 'ok' });
  });

  it('o link antigo, com o id, leva ao apelido com a tela, a ficha e o filtro', () => {
    const fila = decide(`/${ID}/pipeline`, gestor, { search: '?mes=2026-12' });
    expect(fila.kind).toBe('redirect');
    expect(fila.to).toBe(`/${APELIDO}/pipeline?mes=2026-12`);
    expect(decide(`/${ID}/ficha/AbC123`, gestor).to).toBe(`/${APELIDO}/ficha/AbC123`);
    expect(decide(`/${ID}`, gestor).to).toBe(`/${APELIDO}`);
  });

  it('o link antigo continua levando ao apelido quando é outra academia que abre', () => {
    const outra = { id: 'u2', role: 'admin', tenantId: 'academia-teste' };
    expect(decide(`/${APELIDO}/pipeline`, outra).to).toBe('/academia-teste/pipeline');
  });
});

describe('links públicos com o apelido', () => {
  it('indicação, NPS e comprovante saem com o apelido', () => {
    expect(buildUniversalReferralLink(ID)).toMatch(new RegExp(`/i/${APELIDO}$`));
    expect(buildReferralShareLink('https://x.com', ID, 'L1')).toBe(`https://x.com/i/${APELIDO}?ref=L1`);
    expect(npsLinkDe('https://x.com', ID, 'abcdefghij')).toBe(`https://x.com/avaliar/${APELIDO}/abcdefghij`);
    expect(linkDoComprovante(ID, 'C1')).toMatch(new RegExp(`/c/${APELIDO}/C1$`));
  });

  it('a academia sem apelido continua com o id', () => {
    expect(npsLinkDe('https://x.com', 'academia-teste', 'abcdefghij')).toBe('https://x.com/avaliar/academia-teste/abcdefghij');
  });
});
