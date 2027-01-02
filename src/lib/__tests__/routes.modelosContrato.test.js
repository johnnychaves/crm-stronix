// Configurações → Modelos de contrato no endereço: a lista em
// /configuracoes/modelos-de-contrato e o modelo aberto em /<id>, lido à parte
// no readScreen, no molde da trilha do plano de carreira.
import { describe, it, expect } from 'vitest';
import { hrefFor, parseAppPath, routeDecision, routeTemplate, screenKey } from '../routes.js';
import { screenState } from '../appShell.js';
import { scrubLeadPath } from '../sentryScrub.js';

const T = 'academia-alpha';
const gestor = { id: 'u1', role: 'admin', tenantId: T, tenantModules: ['faltosos'] };
const decide = (path, user) => routeDecision(parseAppPath(path), user);
const L = `/${T}/configuracoes/modelos-de-contrato`;

describe('endereço dos modelos de contrato', () => {
  it('a lista e o modelo aberto', () => {
    expect(parseAppPath(L)).toMatchObject({ screen: 'settings', sub: 'modelosContrato' });
    expect('modeloContratoId' in parseAppPath(L)).toBe(false);
    expect(parseAppPath(`${L}/AbC123`)).toMatchObject({ screen: 'settings', sub: 'modelosContrato', modeloContratoId: 'AbC123' });
    // Segmento a mais não abre o modelo.
    expect('modeloContratoId' in parseAppPath(`${L}/AbC123/outra`)).toBe(false);
  });

  it('o link do modelo e o id que não serve caindo na lista', () => {
    expect(hrefFor(T, 'settings', { sub: 'modelosContrato' })).toBe(L);
    expect(hrefFor(T, 'settings', { sub: 'modelosContrato', modeloContratoId: 'AbC123' })).toBe(`${L}/AbC123`);
    expect(hrefFor(T, 'settings', { sub: 'modelosContrato', modeloContratoId: 'a/b' })).toBe(L);
  });

  it('o modelo não entra na chave da tela nem no molde do Sentry, e o id sai do texto', () => {
    expect(screenKey(parseAppPath(`${L}/AbC123`))).toBe('settings');
    expect(routeTemplate(`${L}/AbC123`)).toBe('/:tenant/configuracoes');
    expect(scrubLeadPath(`${L}/AbC123?x=1`)).toBe(`${L}/:modeloId?x=1`);
    expect(scrubLeadPath(L)).toBe(L);
  });

  it('o screenState devolve o modelo aberto', () => {
    expect(screenState(parseAppPath(`${L}/AbC123`), null, gestor)).toMatchObject({ activeTab: 'settings', sub: 'modelosContrato', modeloContratoId: 'AbC123' });
    expect(screenState(parseAppPath(L), null, gestor)).toMatchObject({ modeloContratoId: null });
  });

  it('abre de primeira; o de outra academia cai na lista da sessão; a correção leva o id no alvo', () => {
    expect(decide(`${L}/AbC123`, gestor)).toEqual({ kind: 'ok' });
    expect(decide('/outra-academia/configuracoes/modelos-de-contrato/AbC123', gestor)).toMatchObject({ kind: 'redirect', to: L });
    expect(decide(`/ACADEMIA-ALPHA/configuracoes/modelos-de-contrato/AbC123`, gestor)).toMatchObject({
      kind: 'redirect', to: `${L}/AbC123`, target: { screen: 'settings', sub: 'modelosContrato', modeloContratoId: 'AbC123' },
    });
  });
});
