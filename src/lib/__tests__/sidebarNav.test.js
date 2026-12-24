// O menu lateral pergunta ao mesmo canAccess da decisão de rota. O professor
// fica com Meta diária e Clientes (spec
// docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md, "O que ele
// vê"), e o resto da equipe vê o menu de sempre. Com o módulo desligado na
// academia, o professor não tem tela nenhuma e o App mostra só o aviso.
import { describe, it, expect } from 'vitest';
import { sidebarNav, professorAccessOff, suporteOn } from '../sidebarNav.js';
import { hrefFor, parseAppPath, routeDecision } from '../routes.js';

const T = 'stronix-crm-app';
const COM_MODULO = ['faltosos'];
const gestor = { id: 'u1', role: 'admin', tenantId: T, tenantModules: [] };
const consultor = { id: 'u2', role: 'consultant', tenantId: T, tenantModules: [] };
// Cadastro antigo sem papel conta como consultor (roleOf).
const semPapel = { id: 'u3', tenantId: T };
const professor = { id: 'u4', role: 'professor', professorId: 'p1', tenantId: T, tenantModules: COM_MODULO };
const semLigacao = { id: 'u5', role: 'professor', tenantId: T, tenantModules: COM_MODULO };

// A Agenda e a Grade de horários valem para todas as academias (Johnny,
// 10/12/2026); sem o módulo, só com os horários de aula experimental e de visita.
const DO_GESTOR = { inicio: false, overview: true, kanban: true, clientes: true, clientesBloqueados: false, financeiro: false, dailyGoal: true, rotinas: true, mensagens: false, feed: false, leads: true, relatorios: true, suporte: true, pesquisas: false, clube: false, professores: false, gradeHorarios: true, agenda: true, ocupacao: false, meuPerfil: false, loja: true };
const DO_CONSULTOR = { ...DO_GESTOR, rotinas: false, gradeHorarios: false };
const DO_PROFESSOR = { inicio: true, overview: false, kanban: false, clientes: true, clientesBloqueados: false, financeiro: false, dailyGoal: true, rotinas: false, mensagens: false, feed: false, leads: false, relatorios: false, suporte: false, pesquisas: false, clube: false, professores: false, gradeHorarios: false, agenda: true, ocupacao: false, meuPerfil: true, loja: false };

// As telas que cada item do menu abre (App.jsx, bloco Workspace).
const TELAS = {
  inicio: ['inicio'],
  overview: ['dashOperacional', 'dashCrm', 'dashGerencial'],
  kanban: ['kanban'],
  clientes: ['clientes'],
  clientesBloqueados: ['clientesBloqueados'],
  financeiro: ['financeiro'],
  dailyGoal: ['dailyGoal'],
  rotinas: ['rotinas'],
  mensagens: ['mensagens'],
  feed: ['feed'],
  leads: ['leads', 'aulas', 'visitas'],
  relatorios: ['relatorios'],
  professores: ['professores'],
  pesquisas: ['pesquisas'],
  clube: ['clube'],
  gradeHorarios: ['gradeHorarios'],
  agenda: ['agenda'],
  ocupacao: ['ocupacao'],
  loja: ['loja'],
};

describe('sidebarNav', () => {
  it('o gestor vê o menu inteiro, com Rotinas', () => {
    expect(sidebarNav(gestor)).toEqual(DO_GESTOR);
  });

  it('consultor e cadastro sem papel veem o menu de sempre, sem Rotinas', () => {
    for (const u of [consultor, semPapel]) expect(sidebarNav(u), u.id).toEqual(DO_CONSULTOR);
  });

  it('o professor vê a Meta diária, Clientes e a Minha carreira; sem professor ligado, sem o perfil', () => {
    expect(sidebarNav(professor)).toEqual(DO_PROFESSOR);
    expect(sidebarNav(semLigacao)).toEqual({ ...DO_PROFESSOR, meuPerfil: false });
  });

  it('Carreira é do gestor com o módulo, e a Minha carreira do professor e do consultor com o módulo', () => {
    expect(sidebarNav({ ...gestor, tenantModules: COM_MODULO })).toEqual({ ...DO_GESTOR, inicio: true, professores: true, pesquisas: true, clube: true, gradeHorarios: true, agenda: true, ocupacao: true, financeiro: true, clientesBloqueados: true, mensagens: true, feed: true, suporte: false, loja: true });
    expect(sidebarNav({ ...consultor, tenantModules: COM_MODULO })).toEqual({ ...DO_CONSULTOR, inicio: true, clube: true, meuPerfil: true, financeiro: true, clientesBloqueados: true, agenda: true, ocupacao: true, suporte: false, loja: false });
    expect(sidebarNav({ ...professor, tenantModules: [] }).meuPerfil).toBe(false);
  });

  it('todo item aceso abre de primeira, sem aviso de rota', () => {
    for (const u of [gestor, consultor, professor, semLigacao]) {
      const nav = sidebarNav(u);
      for (const [item, ids] of Object.entries(TELAS)) {
        if (!nav[item]) continue;
        for (const id of ids) {
          expect(routeDecision(parseAppPath(hrefFor(T, id)), u), `${u.id} ${id}`).toEqual({ kind: 'ok' });
        }
      }
    }
  });

  it('todo item apagado seria recusado pelo endereço', () => {
    for (const u of [professor, semLigacao]) {
      const nav = sidebarNav(u);
      for (const [item, ids] of Object.entries(TELAS)) {
        if (nav[item]) continue;
        for (const id of ids) {
          expect(routeDecision(parseAppPath(hrefFor(T, id)), u).kind, `${u.id} ${id}`).toBe('redirect');
        }
      }
    }
  });

  it('sem sessão não mostra o Suporte', () => {
    expect(sidebarNav(null).suporte).toBe(false);
  });

  // O Suporte não existe no Stronix 2.0 (Johnny, 04/12/2026): com o módulo,
  // nem gestor nem consultor veem o item, e o App não assina os chamados.
  it('com o Stronix 2.0 ninguém vê o Suporte; sem ele, quem vende vê', () => {
    for (const u of [gestor, consultor, semPapel]) {
      expect(suporteOn(u), u.id).toBe(true);
      expect(suporteOn({ ...u, tenantModules: COM_MODULO }), u.id).toBe(false);
    }
    expect(suporteOn(professor)).toBe(false);
    expect(suporteOn(null)).toBe(false);
  });
});

describe('professorAccessOff', () => {
  it('professor com o módulo ligado entra nas telas dele', () => {
    expect(professorAccessOff(professor)).toBe(false);
    expect(professorAccessOff(semLigacao)).toBe(false);
  });

  it('professor sem o módulo fica só com o aviso, inclusive quando a lista não veio', () => {
    expect(professorAccessOff({ ...professor, tenantModules: [] })).toBe(true);
    expect(professorAccessOff({ ...professor, tenantModules: undefined })).toBe(true);
    expect(professorAccessOff({ ...professor, tenantModules: 'faltosos' })).toBe(true);
    expect(professorAccessOff({ ...professor, tenantModules: ['outro'] })).toBe(true);
  });

  it('gestor, consultor, cadastro sem papel e sessão vazia nunca caem no aviso', () => {
    for (const u of [gestor, consultor, semPapel, null, undefined]) expect(professorAccessOff(u)).toBe(false);
  });
});

describe('Loja no menu', () => {
  const TESTE = 'academia-stronix-teste';
  it('no Stronilead, para toda a equipe; na Gestão, para quem configura a nota fiscal', () => {
    expect(sidebarNav({ ...gestor, tenantId: TESTE }).loja).toBe(true);
    expect(sidebarNav({ ...consultor, tenantId: TESTE }).loja).toBe(true);
    expect(sidebarNav({ ...semPapel, tenantId: TESTE }).loja).toBe(true);
    // A Loja da STRONIX Gestão é a da nota fiscal (Johnny, 22/12/2026).
    expect(sidebarNav({ ...gestor, tenantId: TESTE, tenantModules: COM_MODULO }).loja).toBe(true);
    expect(sidebarNav({ ...consultor, tenantId: TESTE, tenantModules: COM_MODULO }).loja).toBe(false);
    // A coordenação que não atende leads configurava pelas Configurações e
    // continua podendo.
    const coordenacao = { ...consultor, tenantId: TESTE, tenantModules: COM_MODULO, acesso: { atende: false, permissoes: ['cfg.contratos'] } };
    expect(sidebarNav(coordenacao).loja).toBe(true);
    expect(sidebarNav({ ...professor, tenantId: TESTE }).loja).toBe(false);
    // Aberta a todas as academias do Stronilead (Johnny, 11/12/2026).
    expect(sidebarNav({ ...gestor, tenantId: 'shape-one' }).loja).toBe(true);
  });

  it('a rota segue o menu: /loja e /loja/stronizap', () => {
    const u = { ...consultor, tenantId: TESTE };
    expect(parseAppPath(`/${TESTE}/loja`)).toMatchObject({ screen: 'loja', sub: null });
    expect(parseAppPath(`/${TESTE}/loja/stronizap`)).toMatchObject({ screen: 'loja', sub: 'stronizap' });
    expect(hrefFor(TESTE, 'loja', { sub: 'stronizap' })).toBe(`/${TESTE}/loja/stronizap`);
    expect(routeDecision(parseAppPath(`/${TESTE}/loja/stronizap`), u).kind).toBe('ok');
    expect(routeDecision(parseAppPath('/shape-one/loja'), { ...consultor, tenantId: 'shape-one' }).kind).toBe('ok');
    expect(routeDecision(parseAppPath('/shape-one/loja'), { ...consultor, tenantId: 'shape-one', tenantModules: COM_MODULO })).toMatchObject({ kind: 'redirect', notice: 'nao-liberada' });
    expect(hrefFor(TESTE, 'loja', { sub: 'notaFiscal' })).toBe(`/${TESTE}/loja/nota-fiscal`);
    expect(routeDecision(parseAppPath(`/${TESTE}/loja/nota-fiscal`), { ...gestor, tenantId: TESTE, tenantModules: COM_MODULO }).kind).toBe('ok');
  });
});
