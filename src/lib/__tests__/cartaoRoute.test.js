// src/lib/__tests__/cartaoRoute.test.js
// A página pública /cartao/<academia>/<id> (STRONIX Pay): o endereço, o nome
// reservado e o id do link fora do Sentry.
import { describe, it, expect } from 'vitest';
import { cartaoRouteOf } from '../cartaoRoute.js';
import { isReservedTenantSlug } from '../tenantSlug.js';
import { scrubLeadPath } from '../sentryScrub.js';

const ID = 'Ab12Cd34Ef56Gh78Ij90Kl12';

describe('cartaoRouteOf', () => {
  it('lê a academia e o id, e só no próprio endereço', () => {
    expect(cartaoRouteOf(`/cartao/Stronix-Academia/${ID}`)).toEqual({ slug: 'stronix-academia', id: ID, voltou: false });
    expect(cartaoRouteOf(`/cartao/stronix-academia/${ID}/`, '?volta=1')).toEqual({ slug: 'stronix-academia', id: ID, voltou: true });
    expect(cartaoRouteOf('/cartao')).toEqual({ slug: '', id: '', voltou: false });
    expect(cartaoRouteOf(`/assinar/stronix-academia/${ID}`)).toBeNull();
    expect(cartaoRouteOf('/stronix-academia/cartao')).toBeNull();
  });
  it('é nome reservado de academia', () => {
    expect(isReservedTenantSlug('cartao')).toBe(true);
  });
  it('o id não vai para o Sentry', () => {
    const limpo = scrubLeadPath(`https://gestaostronix.com.br/cartao/stronix-academia/${ID}?volta=1`);
    expect(limpo).toContain('/cartao/stronix-academia/:cartaoId');
    expect(limpo).not.toContain(ID);
  });
});
