// Configurações segue o perfil de acesso (spec 2026-12-01, PR 4b e 4c): o que
// cada permissão abre. A tela em uso é o configuracoesGestao.behavior.test.js.
import { describe, it, expect } from 'vitest';
import { settingsRailGroups, settingsSection } from '../settingsRail.js';

const MOD = ['faltosos'];
const comPerfil = (permissoes) => ({
  id: 'e', name: 'Estela', role: 'consultant', tenantModules: MOD,
  acesso: { perfilId: 'x', permissoes, alcance: {}, versao: 1 },
});

describe('Configurações por permissão', () => {
  it('quem tem só cfg.crm entra em Funis e etapas', () => {
    expect(settingsSection('team', false, MOD, comPerfil(['cfg.crm']))).toBe('funnels');
  });

  it('quem tem cfg.equipe vê Equipe & acessos e não Perfis de acesso (PR 4c)', () => {
    const ids = settingsRailGroups(false, MOD, comPerfil(['cfg.equipe'])).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toEqual(['team']);
    expect(settingsSection(undefined, false, MOD, comPerfil(['cfg.conexoes']))).toBe('zap');
  });
});
