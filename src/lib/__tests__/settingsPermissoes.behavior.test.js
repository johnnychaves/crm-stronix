// @vitest-environment jsdom
// Configurações segue o perfil de acesso (spec 2026-12-01, PR 4b), em jsdom e
// sem Firebase: o trilho de quem tem só cfg.crm mostra só o CRM, e Metas &
// ritmo mostra as regras do dia a dia só com cfg.diaadia, com o bloco Faltosos
// à parte.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { SETTINGS_SECTIONS } from '../routes.js';
import { settingsRailGroups, settingsSection } from '../settingsRail.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config', CONFIG_GENERAL_ID: 'general', USERS_PATH: 'stronix_users' }));
vi.mock('firebase/firestore', () => ({
  doc: () => ({}), setDoc: vi.fn(async () => {}), updateDoc: vi.fn(async () => {}),
  serverTimestamp: () => 'agora', deleteField: () => null,
}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }) }));
vi.mock('../../views/settings/FaltososPanel.jsx', async () => {
  const { createElement } = await import('react');
  return { FaltososPanel: () => createElement('div', { 'data-faltosos': '' }) };
});
vi.mock('../../views/settings/RiscoPanel.jsx', () => ({ RiscoPanel: () => null }));

const { SettingsRail } = await import('../../views/settings/SettingsRail.jsx');
const { PaceSection } = await import('../../views/settings/PaceSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

const MOD = ['faltosos'];
const comPerfil = (permissoes) => ({
  id: 'e', name: 'Estela', role: 'consultant', tenantModules: MOD,
  acesso: { perfilId: 'x', permissoes, alcance: {}, versao: 1 },
});

let root = null;
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(el); });
  return container;
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

describe('Configurações por permissão', () => {
  it('quem tem só cfg.crm vê só as seções do CRM e entra em Funis & etapas', async () => {
    const crm = comPerfil(['cfg.crm']);
    const secao = settingsSection('team', false, MOD, crm);
    expect(secao).toBe('funnels');
    const c = await montar(h(MemoryRouter, { initialEntries: ['/acad/configuracoes'] },
      h(SettingsRail, {
        aberto: true, groups: settingsRailGroups(false, MOD, crm), section: secao, summaries: {}, counts: {},
        hrefOf: (i) => `/acad/configuracoes/${SETTINGS_SECTIONS[i.id]}`, onSection: vi.fn(),
      })));
    const textos = [...c.querySelectorAll('nav a')].map((a) => a.textContent);
    expect(textos.some((t) => t.includes('Funis & etapas'))).toBe(true);
    for (const fora of ['Equipe & acessos', 'Contratos', 'Perfis de acesso', 'Stronizap', 'Perfil da academia']) {
      expect(textos.some((t) => t.includes(fora)), fora).toBe(false);
    }
  });

  it('quem tem cfg.equipe vê Equipe & acessos e não Perfis de acesso (PR 4c)', () => {
    const ids = settingsRailGroups(false, MOD, comPerfil(['cfg.equipe'])).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toEqual(['team']);
    expect(settingsSection(undefined, false, MOD, comPerfil(['cfg.conexoes']))).toBe('zap');
  });

  it('Metas & ritmo: as regras do dia a dia só com cfg.diaadia; o Faltosos fica', async () => {
    const pace = (appUser) => h(GeneralConfigContext.Provider, { value: {} },
      h(PaceSection, { db: {}, usersList: [], metaWeekdays: [1, 2, 3, 4, 5], appUser }));
    let c = await montar(pace(comPerfil(['faltosos.importar'])));
    expect(c.textContent).not.toContain('Dias de meta');
    expect(c.querySelector('[data-faltosos]')).not.toBeNull();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    c = await montar(pace(comPerfil(['cfg.diaadia'])));
    expect(c.textContent).toContain('Dias de meta');
    expect(c.textContent).toContain('Marcos de renovação');
  });
});
