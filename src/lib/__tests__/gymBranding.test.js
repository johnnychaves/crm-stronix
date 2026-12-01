// O logo e a cor de destaque da academia: o que vale como URL de logo, o que o
// servidor aceita gravar e o fato de o arquivo continuar puro (a api/ também o lê).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  LOGO_FIELDS, logoFolder, logoPath, storagePathOf, isTenantLogoUrl, sanitizeBranding,
} from '../gymBranding.js';

const T = 'stronix-crm-app';
const BUCKET = 'crm-stronix.firebasestorage.app';
const urlDe = (path, bucket = BUCKET) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=3f1c9e52-0a64-4d7e-9a53-1c0d5e1b7a11`;
const LOGO = urlDe(`tenants/${T}/logo/escuro-m3x9k2.png`);

describe('o caminho do logo no Storage', () => {
  it('mora na pasta de logo da academia, com nome novo a cada envio', () => {
    expect(logoFolder(T)).toBe('tenants/stronix-crm-app/logo/');
    expect(logoPath(T, 'dark', 'abc')).toBe('tenants/stronix-crm-app/logo/escuro-abc.png');
    expect(logoPath(T, 'light', 'abc')).toBe('tenants/stronix-crm-app/logo/claro-abc.png');
    expect(logoPath(T, 'dark', 'abc')).not.toBe(logoPath(T, 'dark', 'abd'));
  });

  it('cada espaço grava no campo certo das settings', () => {
    expect(LOGO_FIELDS).toEqual({ dark: 'logoFundoEscuroUrl', light: 'logoUrl' });
  });
});

describe('storagePathOf e isTenantLogoUrl', () => {
  it('aceita a URL de download de um logo da própria academia e devolve o caminho', () => {
    expect(isTenantLogoUrl(LOGO, T)).toBe(true);
    expect(storagePathOf(LOGO, T)).toBe(`tenants/${T}/logo/escuro-m3x9k2.png`);
    expect(isTenantLogoUrl(urlDe(`tenants/${T}/logo/claro-1.webp`, 'crm-stronix.appspot.com'), T)).toBe(true);
  });

  it.each([
    ['logo de outra academia', urlDe('tenants/outra-academia/logo/escuro-1.png')],
    ['foto de lead da própria academia', urlDe(`tenants/${T}/leads/L1/avatar.jpg`)],
    ['subpasta dentro da pasta de logo', urlDe(`tenants/${T}/logo/x/escuro-1.png`)],
    ['subida com ..', urlDe(`tenants/${T}/logo/../leads/L1/avatar.jpg`)],
    ['arquivo fora do formato', urlDe(`tenants/${T}/logo/script.svg`)],
    ['arquivo sem nome', urlDe(`tenants/${T}/logo/`)],
    ['prefixo parecido', urlDe(`tenants/${T}-x/logo/escuro-1.png`)],
    ['outro host', `https://exemplo.com/v0/b/${BUCKET}/o/${encodeURIComponent(`tenants/${T}/logo/escuro-1.png`)}`],
    ['http sem TLS', LOGO.replace('https:', 'http:')],
    ['usuário na URL', LOGO.replace('https://', 'https://quem@')],
    ['caminho sem codificar', `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/tenants/${T}/logo/escuro-1.png`],
    ['texto qualquer', 'logo.png'],
    ['vazio', ''],
    ['null', null],
    ['objeto', {}],
    ['longa demais', `${LOGO}&${'a'.repeat(600)}`],
  ])('recusa %s', (_nome, url) => {
    expect(isTenantLogoUrl(url, T)).toBe(false);
  });

  it('recusa quando falta a academia', () => {
    expect(isTenantLogoUrl(LOGO, '')).toBe(false);
    expect(isTenantLogoUrl(LOGO, undefined)).toBe(false);
  });
});

describe('sanitizeBranding', () => {
  it('devolve só o que foi enviado, com a cor em maiúsculas', () => {
    expect(sanitizeBranding({ logoFundoEscuroUrl: LOGO, accentColor: ' #ea5636 ' }, T))
      .toEqual({ settings: { logoFundoEscuroUrl: LOGO, accentColor: '#EA5636' } });
    expect(sanitizeBranding({ accentColor: 'EA5636' }, T)).toEqual({ settings: { accentColor: '#EA5636' } });
  });

  it('o valor vazio apaga o campo', () => {
    expect(sanitizeBranding({ logoFundoEscuroUrl: '', logoUrl: '  ', accentColor: '' }, T))
      .toEqual({ settings: { logoFundoEscuroUrl: '', logoUrl: '', accentColor: '' } });
  });

  it('ignora campo desconhecido, então o pedido não grava o que não é logo nem cor', () => {
    expect(sanitizeBranding({ accentColor: '#2B59FF', city: 'POA', modules: ['faltosos'] }, T))
      .toEqual({ settings: { accentColor: '#2B59FF' } });
  });

  it('recusa o logo que não é da própria academia e diz qual campo', () => {
    const outro = urlDe('tenants/outra-academia/logo/escuro-1.png');
    expect(sanitizeBranding({ logoFundoEscuroUrl: outro }, T))
      .toEqual({ error: 'O logo precisa ser enviado pela tela do Perfil da academia.', field: 'logoFundoEscuroUrl' });
    expect(sanitizeBranding({ logoUrl: 'https://exemplo.com/logo.png' }, T).field).toBe('logoUrl');
  });

  it('recusa a cor inválida', () => {
    for (const cor of ['#FFF', 'vermelho', '#GGGGGG', '#1234567', 'rgb(1,2,3)']) {
      expect(sanitizeBranding({ accentColor: cor }, T))
        .toEqual({ error: 'Use uma cor no formato #RRGGBB, como #EA5636.', field: 'accentColor' });
    }
  });

  it('não grava nada quando um campo é recusado, mesmo com os outros certos', () => {
    const r = sanitizeBranding({ logoFundoEscuroUrl: LOGO, accentColor: 'azul' }, T);
    expect(r.settings).toBeUndefined();
    expect(r.error).toBeTruthy();
  });

  it.each([[undefined], [null], ['texto'], [42], [{}], [{ city: 'POA' }]])('pedido sem logo nem cor (%j) não tem o que atualizar', (corpo) => {
    expect(sanitizeBranding(corpo, T)).toEqual({ error: 'Nada para atualizar.' });
  });
});

describe('o arquivo continua puro', () => {
  // A api/asaas.js importa este arquivo: nada além de accentColor.js (puro) pode entrar.
  it('importa só o accentColor.js', () => {
    const fonte = readFileSync(fileURLToPath(new URL('../gymBranding.js', import.meta.url)), 'utf8');
    const imports = [...fonte.matchAll(/^\s*import\b[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./accentColor.js']);
  });
});
