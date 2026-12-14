// A página pública do contrato para assinar (/assinar/<academia>/<id>): o
// endereço é decidido no App(), "assinar" é palavra reservada e o id (o
// segredo do link) sai do Sentry.
import { describe, expect, it } from 'vitest';
import { assinarRouteOf } from '../assinarRoute.js';
import { isReservedTenantSlug } from '../tenantSlug.js';
import { scrubLeadPath } from '../sentryScrub.js';

const ID = 'Ab12Cd34Ef56Gh78Ij90Kl12';

describe('/assinar', () => {
  it('lê academia e id; outro endereço é null', () => {
    expect(assinarRouteOf(`/assinar/Stronix-Academia/${ID}`)).toEqual({ slug: 'stronix-academia', id: ID });
    expect(assinarRouteOf('/stronix-academia/clientes')).toBeNull();
    expect(assinarRouteOf('/assinar')).toEqual({ slug: '', id: '' });
  });
  it('"assinar" e "clientes-bloqueados" não viram academia', () => {
    expect(isReservedTenantSlug('assinar')).toBe(true);
    expect(isReservedTenantSlug('clientes-bloqueados')).toBe(true);
  });
  it('o id do link não vai ao Sentry', () => {
    const limpo = scrubLeadPath(`https://gestaostronix.com.br/assinar/stronix-academia/${ID}?x=1`);
    expect(limpo).not.toContain(ID);
    expect(limpo).toContain('/assinar/stronix-academia/:assinaturaId');
  });
});
