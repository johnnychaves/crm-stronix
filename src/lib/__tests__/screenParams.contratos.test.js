// src/lib/__tests__/screenParams.contratos.test.js
// Os filtros da tela Contratos moram no endereço, na tabela das Configurações:
// `tipo` (contratos ou freepass; ausente é tudo) e `mod` (a modalidade,
// conferida contra as da academia).
import { describe, it, expect } from 'vitest';
import { readScreenParams, screenParamsQuery } from '../screenParams.js';

const ctx = { modalidades: ['m1', 'm2'] };

describe('filtros de Contratos no endereço', () => {
  it('lê o tipo e a modalidade, e ignora o que não vale', () => {
    expect(readScreenParams('settings', '?tipo=freepass&mod=m2', ctx)).toMatchObject({ tipoContrato: 'freepass', modalidadeContrato: 'm2' });
    expect(readScreenParams('settings', '?tipo=adicionais', ctx)).toMatchObject({ tipoContrato: 'adicionais' });
    expect(readScreenParams('settings', '?tipo=adicional', ctx)).toMatchObject({ tipoContrato: null });
    expect(readScreenParams('settings', '?tipo=outro&mod=m9', ctx)).toMatchObject({ tipoContrato: null, modalidadeContrato: null });
    expect(readScreenParams('settings', '?mod=m1', {})).toMatchObject({ modalidadeContrato: null });
  });

  it('escreve só o que foi escolhido', () => {
    const padrao = readScreenParams('settings', '', ctx);
    expect(screenParamsQuery('settings', padrao, ctx)).toBe('');
    expect(screenParamsQuery('settings', { ...padrao, tipoContrato: 'contratos', modalidadeContrato: 'm1' }, ctx)).toBe('?tipo=contratos&mod=m1');
    expect(screenParamsQuery('settings', { ...padrao, tipoContrato: 'adicionais' }, ctx)).toBe('?tipo=adicionais');
  });
});

describe('perfil escolhido em Perfis de acesso', () => {
  it('aceita o id de um perfil e o novo, e o que não é id cai na lista', () => {
    expect(readScreenParams('settings', '?perfil=estag', {})).toMatchObject({ perfilEscolhido: 'estag' });
    expect(readScreenParams('settings', '?perfil=novo', {})).toMatchObject({ perfilEscolhido: 'novo' });
    expect(readScreenParams('settings', '?perfil=a/b', {})).toMatchObject({ perfilEscolhido: null });
    const padrao = readScreenParams('settings', '', {});
    expect(screenParamsQuery('settings', { ...padrao, perfilEscolhido: 'estag' }, {})).toBe('?perfil=estag');
  });
});
