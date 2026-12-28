// O App.jsx não monta em teste (Firebase, roteador e dezenas de assinaturas).
// Esta varredura lê o código dele e cobra as ligações do professor que os
// módulos puros não enxergam: o aviso de acesso desligado no lugar do app, o
// menu pelo sidebarNav, o Suporte pela lista de permissões e a Meta diária do
// professor no lugar da Meta do consultor (spec
// docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Tira comentário de bloco e de linha, no molde das outras varreduras: uma
// linha comentada tem o mesmo texto da ligada e não liga nada.
const semComentarios = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const app = semComentarios(readFileSync(fileURLToPath(new URL('../../App.jsx', import.meta.url)), 'utf8'));

describe('casca do App para o professor', () => {
  it('com o módulo desligado, o aviso entra depois do bloqueio da academia e antes do Console e do app', () => {
    const bloqueio = app.indexOf('if (!appUser.superAdminOnly && tenantBlock)');
    const aviso = app.indexOf('if (professorAccessOff(appUser)) {', bloqueio);
    const superPuro = app.indexOf('if (appUser.superAdminOnly) {', bloqueio);
    const casca = app.indexOf('<GeneralConfigContext.Provider', bloqueio);
    expect(bloqueio).toBeGreaterThan(-1);
    expect(aviso).toBeGreaterThan(bloqueio);
    expect(superPuro).toBeGreaterThan(aviso);
    expect(casca).toBeGreaterThan(superPuro);
    expect(app.slice(aviso, superPuro)).toContain('return <ProfessorAccessOffScreen onLogout={handleLogout} />;');
  });

  it('com o módulo desligado, a leitura de dados não assina nada, logo depois da trava da academia bloqueada', () => {
    const efeito = app.indexOf('if (appUser.superAdminOnly) { setLoadingData(false); return; }');
    const bloqueio = app.indexOf('if (tenantBlock) { setLoadingData(false); return; }', efeito);
    const guarda = 'if (professorAccessOff(appUser)) { setLoadingData(false); return; }';
    expect(efeito).toBeGreaterThan(-1);
    expect(bloqueio).toBeGreaterThan(efeito);
    // A guarda é a próxima instrução depois da trava da academia bloqueada.
    const depois = app.slice(bloqueio + 'if (tenantBlock) { setLoadingData(false); return; }'.length).trimStart();
    expect(depois.startsWith(guarda)).toBe(true);
    // E vem antes da primeira assinatura do efeito.
    expect(app.indexOf(guarda, bloqueio)).toBeLessThan(app.indexOf('onSnapshot(', bloqueio));
  });

  it('com o módulo desligado, o título, o sino e os chamados não leem nada do professor', () => {
    expect(app).toMatch(/const titleScreen = appUser && !appUser\.superAdminOnly && !tenantBlock && !professorAccessOff\(appUser\) \?/);
    expect(app).toMatch(/useHandoffs\(\{[^}]*enabled: [^}]*!professorAccessOff\(appUser\)[^}]*\}\)/);
    expect(app).toMatch(/const ticketsOn = [^;]*!professorAccessOff\(appUser\)[^;]*;/);
  });

  it('o menu de trabalho mostra cada item pelo sidebarNav', () => {
    expect(app).toContain('const nav = sidebarNav(appUser);');
    const menu = app.slice(app.indexOf('>Workspace</div>'), app.indexOf('>Administração</div>'));
    const itens = [
      ['overview', 'Visão geral'], ['kanban', 'Pipeline'], ['clientes', 'Clientes'], ['financeiro', 'Financeiro'],
      ['dailyGoal', 'Meta diária'], ['meuPerfil', 'Minha carreira'], ['leads', 'Leads'], ['relatorios', 'Relatórios'], ['suporte', 'Suporte'],
      ['agenda', 'Agenda diária'], ['gradeHorarios', 'Grade de horários'], ['ocupacao', 'Ocupação'],
    ];
    for (const [chave, rotulo] of itens) {
      const idx = menu.indexOf(`label="${rotulo}"`);
      expect(idx, rotulo).toBeGreaterThan(-1);
      // O Pipeline e os Leads soltos são do Stronilead: na Gestão eles moram no grupo CRM (menuCrm.test.js).
      const guarda = Math.max(menu.lastIndexOf(`{nav.${chave} && `, idx), menu.lastIndexOf(`{!gestao && nav.${chave} && `, idx));
      expect(guarda, rotulo).toBeGreaterThan(-1);
      // Entre a guarda e o rótulo não pode haver outro item do menu.
      expect(menu.slice(guarda, idx).match(/label="/g) ?? [], rotulo).toEqual([]);
    }
  });

  // O Financeiro (spec 2026-12-01) fica logo depois de Clientes e antes da
  // Meta diária, acende pela seção aberta e manda a aba e a query pelo goToSub.
  // A key pela academia remonta a tela no "Acessar como" (os hooks não têm a
  // academia nas dependências), e o contratosProntos diz se os contratos da
  // academia da sessão já chegaram.
  it('Financeiro fica entre Clientes e Meta diária, e a tela recebe a aba do endereço', () => {
    const menu = app.slice(app.indexOf('>Workspace</div>'), app.indexOf('>Administração</div>'));
    const clientes = menu.indexOf('label="Clientes"');
    const financeiro = menu.indexOf('label="Financeiro"');
    const meta = menu.indexOf('label="Meta diária"');
    expect(financeiro).toBeGreaterThan(clientes);
    expect(financeiro).toBeLessThan(meta);
    // Um grupo que desliza, com os submenus do useMenuFinanceiro (25/12/2026).
    const grupo = menu.slice(menu.lastIndexOf('{nav.financeiro && ', financeiro), menu.indexOf('</SidebarGroup>', financeiro));
    expect(grupo).toContain('<SidebarGroup');
    expect(grupo).toContain('active={isFinanceiroTab}');
    expect(grupo).toMatch(/itensDoFinanceiro\.map\(i => \(\s*<SidebarSubItem\s/);
    expect(grupo).toContain("href={menuHref('financeiro', { sub: i.sub })}");
    expect(grupo).toContain('active={i.ativo}');
    expect(app).toContain("abre: nav.financeiro, naTela: activeTab === 'financeiro', aba: sub");
    expect(app).toContain("import { FinanceiroView } from './views/financeiro/FinanceiroView.jsx';");
    expect(app).toContain("{activeTab === 'financeiro' && 'Financeiro'}");
    expect(app).toMatch(/\{activeTab === 'financeiro' && <FinanceiroView [^>]*aba=\{sub\}[^>]*onAba=\{\(id, query\) => goToSub\('financeiro', id, undefined, query\)\}[^>]*\/>\}/);
    expect(app).toMatch(/<FinanceiroView [^>]*listenersActive=\{listenersActive\}/);
    expect(app).toMatch(/<FinanceiroView [^\n]*\n\s*key=\{sessionTenant\} \/>\}/);
    expect(app).toMatch(/<FinanceiroView [^>]*contratosProntos=\{contractsTenant === sessionTenant\}/);
  });

  // Relatórios fica no bloco Workspace, logo abaixo do grupo Leads e acima do
  // Suporte (spec 2026-10-09), e acende pela tela aberta: a ficha que se abre
  // da lista de um relatório continua com ele aceso, porque o activeTab dela é a
  // tela de origem. O endereço do item sai do menuHref, da academia da sessão.
  it('Relatórios fica logo abaixo de Leads, acima de Suporte', () => {
    const inicio = app.indexOf('>Workspace</div>');
    const fim = app.indexOf('>Administração</div>');
    const leads = app.indexOf('label="Leads"', inicio);
    const fimDoLeads = app.indexOf('</SidebarGroup>', leads);
    const relatorios = app.indexOf('label="Relatórios"', inicio);
    const suporte = app.indexOf('label="Suporte"', inicio);
    expect(leads).toBeGreaterThan(inicio);
    expect(fimDoLeads).toBeGreaterThan(leads);
    expect(app.indexOf('label="Relatórios"')).toBe(relatorios);
    expect(relatorios).toBeGreaterThan(fimDoLeads);
    expect(relatorios).toBeLessThan(suporte);
    expect(suporte).toBeLessThan(fim);
    // Do fim do grupo Leads até o Suporte só existe o item Relatórios.
    expect(app.slice(fimDoLeads, suporte).match(/label="/g) ?? []).toEqual(['label="']);
    const item = app.slice(app.lastIndexOf('{nav.relatorios && ', relatorios), app.indexOf('/>', relatorios));
    expect(item).toContain("href={menuHref('relatorios')}");
    expect(item).toContain("active={activeTab === 'relatorios'}");
    // O balão "Novo" até o RELATORIOS_NOVO_ATE, como o das Rotinas.
    expect(item).toContain('novo={isNewFeatureOn(RELATORIOS_NOVO_ATE) ? <RelatoriosNovo tone="alert"');
    expect(app).toContain("import { RelatoriosNovo, NOVO_ATE as RELATORIOS_NOVO_ATE } from './views/relatorios/RelatoriosNovo.jsx';");
  });

  // Rotinas fica em Administração, logo acima de Configurações (pedido do
  // Johnny no teste do preview, 08/10/2026), e aparece pelo sidebarNav.
  it('Rotinas fica em Administração, acima de Configurações', () => {
    const inicio = app.indexOf('>Administração</div>');
    const rotinas = app.indexOf('label="Rotinas"', inicio);
    const config = app.indexOf('label="Configurações"', inicio);
    expect(app.indexOf('label="Rotinas"')).toBe(rotinas);
    expect(rotinas).toBeGreaterThan(inicio);
    expect(rotinas).toBeLessThan(config);
    const guarda = app.lastIndexOf('{nav.rotinas && ', rotinas);
    expect(guarda).toBeGreaterThan(inicio);
    expect(app.slice(guarda, rotinas).match(/label="/g) ?? []).toEqual([]);
    expect(app.slice(rotinas, config).match(/label="/g) ?? []).toEqual(['label="']);
  });

  // A Agenda é um grupo logo depois da Meta diária, com Agenda diária, Grade de
  // horários e Ocupação nesta ordem (Johnny, 04/12/2026). O grupo aparece com
  // qualquer uma das três, e a Grade e a Ocupação saem de Administração.
  it('a Agenda é um grupo depois da Meta diária, com Agenda diária, Grade de horários e Ocupação', () => {
    const meta = app.indexOf('label="Meta diária"');
    const agenda = app.indexOf('label="Agenda"');
    expect(agenda).toBeGreaterThan(meta);
    expect(app.slice(meta, agenda).match(/label="/g)).toEqual(['label="']);
    expect(app.slice(app.lastIndexOf('{(nav.agenda || nav.gradeHorarios || nav.ocupacao) && (', agenda), agenda)).toContain('<SidebarGroup');
    const fim = app.indexOf('</SidebarGroup>', agenda);
    const grupo = app.slice(agenda + 'label="Agenda"'.length, fim);
    expect(grupo.match(/label="[^"]*"/g)).toEqual(['label="Agenda diária"', 'label="Grade de horários"', 'label="Ocupação"']);
    for (const [chave, rotulo] of [['agenda', 'Agenda diária'], ['gradeHorarios', 'Grade de horários'], ['ocupacao', 'Ocupação']]) {
      const idx = grupo.indexOf(`label="${rotulo}"`);
      const item = grupo.slice(grupo.lastIndexOf(`{nav.${chave} && <SidebarSubItem `, idx), grupo.indexOf('/>}', idx));
      expect(item, rotulo).toContain(`href={menuHref('${chave}')}`);
      expect(item, rotulo).toContain(`active={activeTab === '${chave}'}`);
    }
    expect(app.indexOf('label="Grade de horários"', fim)).toBe(-1);
    expect(app.indexOf('label="Ocupação"', fim)).toBe(-1);
    expect(app).toContain('nav.professores || nav.rotinas || podeConfigurar(appUser)');
  });

  // O balão "Novo" vermelho fica no item Rotinas do menu até o último dia
  // (mockup 2026-10-08-balao-novo-rotinas.html, opção C), sob a mesma guarda
  // do item, e não na tela.
  it('o balão "Novo" das Rotinas fica no item Rotinas do menu, sob a mesma guarda', () => {
    const inicio = app.indexOf('>Administração</div>');
    const rotinas = app.indexOf('label="Rotinas"', inicio);
    const config = app.indexOf('label="Configurações"', inicio);
    const guarda = app.lastIndexOf('{nav.rotinas && ', rotinas);
    const balao = app.indexOf('<RotinasNovo tone="alert" db={db} appUser={appUser} />', inicio);
    expect(app.indexOf('<RotinasNovo')).toBe(balao);
    expect(balao).toBeGreaterThan(rotinas);
    expect(balao).toBeLessThan(config);
    // É a prop `novo` do próprio SidebarItem do Rotinas, e some com a data.
    const item = app.slice(guarda, config);
    expect(item).toMatch(/^\{nav\.rotinas && \(\s*<SidebarItem\s[\s\S]*?label="Rotinas"[\s\S]*?novo=\{isNewFeatureOn\(ROTINAS_NOVO_ATE\) \? <RotinasNovo tone="alert" db=\{db\} appUser=\{appUser\} \/> : null\}\s*\/>\s*\)\}/);
    expect(app).toContain("import { RotinasNovo, NOVO_ATE as ROTINAS_NOVO_ATE } from './components/rotinas/RotinasIntro.jsx';");
  });

  it('os chamados do Suporte só são assinados por quem pode abrir o Suporte', () => {
    expect(app).toMatch(/const ticketsOn = [^;]*&& suporteOn\(appUser\);/);
  });

  it('a Meta diária passa pela MetaDiariaRoute, que decide entre a do professor e a DailyGoalView', () => {
    expect(app).toMatch(/activeTab === 'dailyGoal' && \(\s*<MetaDiariaRoute/);
    expect(app).not.toMatch(/ProfessorGoalPlaceholder/);
  });

  it('só quem vende tem a Meta do consultor no selo do menu e nas consultas de renovação e de contato de hoje', () => {
    // O total e as pendências vêm do MetaUrgentCount, montado só para quem vende.
    expect(app).toMatch(/const dailyGoalPending = isSeller\(appUser\) && metaProgress \? metaProgress\.pending : 0;/);
    expect(app).toMatch(/const metaProgressCurrent = isSeller\(appUser\) && metaProgress/);
    expect(app).toMatch(/useRenewalClients\(\{[^}]*enabled: isSeller\(appUser\) \}\)/);
    expect(app).toMatch(/useClientsWithContactToday\(\{[^}]*enabled: isSeller\(appUser\) \}\)/);
  });

  it('Carreira fica em Administração, antes de Rotinas, pelo sidebarNav', () => {
    const adm = app.slice(app.indexOf('>Administração</div>'));
    const prof = adm.indexOf('label="Carreira"');
    expect(prof).toBeGreaterThan(-1);
    expect(adm.lastIndexOf('{nav.professores && ', prof)).toBeGreaterThan(-1);
    expect(prof).toBeLessThan(adm.indexOf('label="Rotinas"'));
  });
});

describe('Minha carreira do consultor (plano de carreira, PR 4)', () => {
  it('o link leva ao perfil do consultor, e o App monta a tela', () => {
    expect(app).toMatch(/menuHref\('consultorPerfil', \{ profId: appUser\.id \}\)/);
    expect(app).toMatch(/activeTab === 'consultorPerfil' && \(\s*<ConsultorPerfilView/);
  });
});
