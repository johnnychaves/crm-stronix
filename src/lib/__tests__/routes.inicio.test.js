// O Início (spec 2026-11-29-inicio): com o Stronix 2.0 ele é a primeira tela de
// todos os papéis, e o endereço curto da academia leva a ele sem aviso. Sem o
// módulo, a tela não existe e a inicial continua a de antes.
import { describe, it, expect } from 'vitest';
import { parseAppPath, routeDecision, homeScreenFor, backTarget, canAccess, hrefFor, ROUTE_NOTICES } from '../routes.js';
import { sidebarNav } from '../sidebarNav.js';

const T = 'stronix-crm-app';
const MOD = ['faltosos'];
const gestor = { id: 'u1', role: 'admin', tenantId: T, tenantModules: MOD };
const consultor = { id: 'u2', role: 'consultant', tenantId: T, tenantModules: MOD };
const professor = { id: 'u6', authUid: 'uid-6', role: 'professor', professorId: 'p1', tenantId: T, tenantModules: MOD };
const gestorSem = { ...gestor, tenantModules: [] };
const consultorSem = { ...consultor, tenantModules: [] };

const decide = (path, user, opts) => routeDecision(parseAppPath(path), user, opts);

describe('Início: a tela inicial', () => {
  it('com o módulo, é o Início para os três papéis', () => {
    for (const u of [gestor, consultor, professor]) {
      expect(homeScreenFor(u)).toBe('inicio');
      expect(canAccess('inicio', u)).toBe(true);
      expect(sidebarNav(u).inicio).toBe(true);
    }
  });

  it('sem o módulo, a inicial é a de antes e a tela não existe', () => {
    expect(homeScreenFor(gestorSem)).toBe('dashboard');
    expect(homeScreenFor(consultorSem)).toBe('dashboard');
    expect(canAccess('inicio', gestorSem)).toBe(false);
    expect(sidebarNav(gestorSem).inicio).toBe(false);
  });

  it('com o módulo, o endereço curto da academia e a raiz levam ao Início, sem aviso', () => {
    for (const u of [gestor, consultor, professor]) {
      const r = decide(`/${T}`, u);
      expect(r.kind).toBe('redirect');
      expect(r.to).toBe(`/${T}/inicio`);
      expect(r.target.screen).toBe('inicio');
      expect(r.notice).toBe(null);
      expect(decide('/', u).to).toBe(`/${T}/inicio`);
      expect(decide(`/${T}/inicio`, u)).toEqual({ kind: 'ok' });
    }
  });

  it('sem o módulo, o endereço curto continua o Operacional e /inicio não existe', () => {
    expect(decide(`/${T}`, gestorSem)).toEqual({ kind: 'ok' });
    const r = decide(`/${T}/inicio`, gestorSem);
    expect(r.to).toBe(`/${T}`);
    expect(ROUTE_NOTICES[r.notice]).toBe('Não achamos essa tela. Abrimos o Operacional.');
  });

  it('com o módulo, o endereço desconhecido diz que abriu o Início', () => {
    const r = decide(`/${T}/nao-existe`, gestor);
    expect(r.to).toBe(`/${T}/inicio`);
    expect(ROUTE_NOTICES[r.notice]).toBe('Não achamos essa tela. Abrimos o Início.');
    const p = decide(`/${T}/pipeline`, professor);
    expect(p.to).toBe(`/${T}/inicio`);
    expect(ROUTE_NOTICES[p.notice]).toBe('Essa tela não está liberada para o seu acesso.');
  });

  it('o Operacional tem o endereço explícito, que não cai no Início', () => {
    expect(hrefFor(T, 'dashOperacional')).toBe(`/${T}/visao-geral/operacional`);
    expect(decide(`/${T}/visao-geral/operacional`, gestor)).toEqual({ kind: 'ok' });
  });

  it('o professor volta da ficha de lead para o Início', () => {
    expect(backTarget({ historyState: null, isClient: false, tenantId: T, appUser: professor }))
      .toEqual({ type: 'replace', href: `/${T}/inicio` });
    // Com histórico do app na aba, o Voltar é o do navegador.
    expect(backTarget({ historyState: { idx: 2 }, isClient: false, tenantId: T, appUser: professor })).toEqual({ type: 'back' });
  });
});
