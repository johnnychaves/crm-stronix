// src/lib/__tests__/comprovanteRoute.test.js
// O endereço público do comprovante (/c/<academia>/<id>, Financeiro C, PR 2):
// a leitura do caminho, o "c" como palavra reservada de academia e o id do
// comprovante fora do Sentry, porque ele é a chave do link.
import { describe, it, expect } from 'vitest';
import { comprovanteRouteOf } from '../comprovanteRoute.js';
import { isReservedTenantSlug } from '../tenantSlug.js';
import { scrubLeadPath } from '../sentryScrub.js';

const ID = 'Ab12Cd34Ef56Gh78Ij90';

describe('comprovanteRouteOf', () => {
  it('lê a academia (em minúsculas) e o id (como veio)', () => {
    expect(comprovanteRouteOf(`/c/stronix-crm-app/${ID}`)).toEqual({ slug: 'stronix-crm-app', id: ID });
    expect(comprovanteRouteOf(`/c/Stronix-CRM-App/${ID}/`)).toEqual({ slug: 'stronix-crm-app', id: ID });
  });

  it('endereço incompleto ainda é da página, que mostra o não encontrado', () => {
    expect(comprovanteRouteOf('/c')).toEqual({ slug: '', id: '' });
    expect(comprovanteRouteOf('/c/stronix-crm-app')).toEqual({ slug: 'stronix-crm-app', id: '' });
  });

  it('outro endereço não é da página', () => {
    expect(comprovanteRouteOf('/stronix-crm-app/clientes')).toBeNull();
    expect(comprovanteRouteOf('/cadastro/x')).toBeNull();
    expect(comprovanteRouteOf('/')).toBeNull();
  });
});

describe('"c" é palavra reservada', () => {
  it('nenhuma academia pode se chamar c', () => {
    expect(isReservedTenantSlug('c')).toBe(true);
    expect(isReservedTenantSlug(' C ')).toBe(true);
  });
});

describe('o id do comprovante sai do Sentry', () => {
  it('troca o id do caminho, mantém a query e é idempotente', () => {
    const limpo = 'https://stronilead.com.br/c/stronix-crm-app/:comprovanteId';
    expect(scrubLeadPath(`https://stronilead.com.br/c/stronix-crm-app/${ID}`)).toBe(limpo);
    expect(scrubLeadPath(limpo)).toBe(limpo);
    expect(scrubLeadPath(`/c/stronix-crm-app/${ID}?x=1`)).toBe('/c/stronix-crm-app/:comprovanteId?x=1');
  });

  it('não mexe nos outros caminhos', () => {
    expect(scrubLeadPath('/stronix-crm-app/ficha/abc123')).toBe('/stronix-crm-app/ficha/:leadId');
    expect(scrubLeadPath('/stronix-crm-app/clientes')).toBe('/stronix-crm-app/clientes');
  });
});
