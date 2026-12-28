// A trava `perm` de SCREENS: a tela do catálogo de perfis abre para quem tem a
// permissão. Sem perfil gravado, o resultado é o de antes (spec 2026-12-01).
import { describe, it, expect } from 'vitest';
import { SCREENS, canAccess, hrefFor, parseAppPath, routeDecision } from '../routes.js';

const mod = { tenantModules: ['faltosos'] };
const gestor = { id: 'g', role: 'admin', ...mod };
const consultor = { id: 'c', role: 'consultant', ...mod };
const professor = { id: 'p', role: 'professor', professorId: 'x', ...mod };
const comPerfil = (permissoes) => ({ id: 'e', role: 'consultant', ...mod, acesso: { permissoes } });

describe('perm em SCREENS', () => {
  it('as telas do catálogo têm a permissão de entrar', () => {
    expect(SCREENS.dashOperacional.perm).toBe('tela.operacional');
    expect(SCREENS.dashCrm.perm).toBe('tela.crm');
    expect(SCREENS.dashGerencial.perm).toBe('tela.gerencial');
    for (const id of ['kanban', 'leads', 'aulas', 'visitas']) expect(SCREENS[id].perm, id).toBe('tela.leads');
    expect(SCREENS.clientes.perm).toBe('tela.clientes');
    expect(SCREENS.financeiro.perm).toBe('tela.financeiro');
    expect(SCREENS.relatorios.perm).toBe('tela.relatorios');
    expect(SCREENS.rotinas.perm).toBe('rotinas.montar');
    expect(SCREENS.professores.perm).toBe('carreira.equipe');
  });

  it('sem perfil gravado, igual a antes', () => {
    for (const id of ['dashOperacional', 'dashCrm', 'dashGerencial', 'kanban', 'clientes', 'financeiro', 'relatorios']) {
      expect(canAccess(id, consultor), id).toBe(true);
      expect(canAccess(id, gestor), id).toBe(true);
    }
    expect(canAccess('rotinas', consultor)).toBe(false);
    expect(canAccess('rotinas', gestor)).toBe(true);
    expect(canAccess('professores', consultor)).toBe(false);
    expect(canAccess('professores', gestor)).toBe(true);
    expect(canAccess('clientes', professor)).toBe(true);
    expect(canAccess('kanban', professor)).toBe(false);
    expect(canAccess('settings', consultor)).toBe(false);
  });

  it('com perfil gravado, a permissão decide', () => {
    const estagiario = comPerfil(['tela.leads', 'tela.clientes']);
    expect(canAccess('kanban', estagiario)).toBe(true);
    expect(canAccess('financeiro', estagiario)).toBe(false);
    expect(canAccess('dashGerencial', estagiario)).toBe(false);
    const coordenador = comPerfil(['rotinas.montar', 'carreira.equipe']);
    expect(canAccess('rotinas', coordenador)).toBe(true);
    expect(canAccess('professores', coordenador)).toBe(true);
    expect(canAccess('professorPerfil', coordenador)).toBe(true);
    expect(canAccess('consultorPerfil', coordenador)).toBe(true);
  });

  // A Grade e a Agenda valem para todas as academias (Johnny, 10/12/2026).
  it('a grade de horários pede a permissão, com ou sem o módulo', () => {
    expect(SCREENS.gradeHorarios.perm).toBe('agenda.grade');
    expect(canAccess('gradeHorarios', { ...gestor, tenantModules: [] })).toBe(true);
    expect(canAccess('gradeHorarios', { ...consultor, tenantModules: [] })).toBe(false);
    expect(canAccess('gradeHorarios', gestor)).toBe(true);
    expect(canAccess('gradeHorarios', consultor)).toBe(false);
    expect(canAccess('gradeHorarios', comPerfil(['agenda.grade']))).toBe(true);
    expect(canAccess('gradeHorarios', professor)).toBe(false);
    expect(hrefFor('acad', 'gradeHorarios')).toBe('/acad/grade-de-horarios');
    expect(parseAppPath('/acad/grade-de-horarios').screen).toBe('gradeHorarios');
    expect(routeDecision(parseAppPath('/acad/grade-de-horarios'), { ...consultor, tenantId: 'acad' }).kind).toBe('redirect');
  });

  it('Configurações abre com qualquer permissão de configuração (PR 4b)', () => {
    expect(canAccess('settings', comPerfil(['cfg.contratos']))).toBe(true);
    expect(canAccess('settings', comPerfil(['carreira.equipe']))).toBe(true);
    expect(canAccess('settings', comPerfil(['faltosos.importar']))).toBe(true);
    expect(canAccess('settings', comPerfil(['tela.leads']))).toBe(false);
    // Desde o PR 4c, também Equipe e Conexões.
    expect(canAccess('settings', comPerfil(['cfg.equipe']))).toBe(true);
    expect(canAccess('settings', comPerfil(['cfg.conexoes']))).toBe(true);
    expect(canAccess('settings', gestor)).toBe(true);
  });

  it('Perfil da academia e Plano continuam só do gestor', () => {
    const tudo = comPerfil(['cfg.contratos', 'cfg.equipe']);
    for (const id of ['profile', 'billing']) {
      expect(canAccess(id, tudo), id).toBe(false);
      expect(canAccess(id, gestor), id).toBe(true);
    }
  });

  it('na Gestão, o perfil e o plano são páginas das Configurações; no Stronilead seguem telas', () => {
    for (const caminho of ['perfil-da-academia', 'plano-e-faturas']) {
      const ir = (modulos) => routeDecision(parseAppPath(`/acad/${caminho}`), { ...gestor, tenantId: 'acad', tenantModules: modulos });
      expect(ir(['faltosos'])).toMatchObject({ kind: 'redirect', to: `/acad/configuracoes/${caminho}` });
      expect(ir([]).kind, caminho).toBe('ok');
    }
  });

  it('Agenda para todas as academias, Ocupação só com o módulo, e a Ocupação não é do professor', () => {
    expect(SCREENS.agenda.perm).toBe('tela.agenda');
    expect(SCREENS.ocupacao.perm).toBe('tela.ocupacao');
    for (const u of [gestor, consultor]) expect(canAccess('agenda', { ...u, tenantModules: [] }), u.id).toBe(true);
    // Sem o módulo não existe professor com acesso: a Agenda fica fechada para ele.
    expect(canAccess('agenda', { ...professor, tenantModules: [] })).toBe(false);
    for (const u of [gestor, consultor, professor]) {
      expect(canAccess('ocupacao', { ...u, tenantModules: [] }), u.id).toBe(false);
    }
    for (const u of [gestor, consultor]) {
      expect(canAccess('agenda', u), u.id).toBe(true);
      expect(canAccess('ocupacao', u), u.id).toBe(true);
    }
    expect(canAccess('agenda', professor)).toBe(true);
    expect(canAccess('ocupacao', professor)).toBe(false);
    expect(parseAppPath('/acad/ficha/abc/aulas').sub).toBe('aulas');
  });
});
