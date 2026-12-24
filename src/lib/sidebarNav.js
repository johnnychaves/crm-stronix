// O que a sessão vê na casca do app: os itens do menu lateral e, para o
// professor, se ele tem tela nenhuma. Puro, testado em node, porque o App.jsx
// não monta em teste.
//
// Cada item de tela pergunta ao mesmo canAccess da decisão de rota
// (src/lib/routes.js), para o menu nunca mostrar uma tela que o endereço
// recusaria com aviso. Hoje só o professor perde itens: ele fica com Meta
// diária e Clientes (spec
// docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md). O Suporte
// não é tela, é o chamado com a equipe do Stronilead (suporteOn). Configurações
// e Organizações continuam no bloco Administração do App, com as travas de
// gestor e de super-admin.
import { canAccess } from './routes.js';
import { isMetaParticipant, isSeller, soDaAula } from './acesso.js';
import { MODULES, hasModule } from './modules.js';

// O Suporte é de quem vende (isSeller) e não existe no Stronix 2.0: com o
// módulo, o item sai do menu e os chamados não são assinados (pedido do
// Johnny, 04/12/2026). A Central de Suporte e os chamados continuam no código
// e no banco; para trazer de volta, tire a trava do módulo daqui.
export function suporteOn(appUser) {
  return isSeller(appUser) && !hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
}

export function sidebarNav(appUser) {
  const tela = (id) => canAccess(id, appUser);
  return Object.freeze({
    // O Início é o primeiro item, só com o Stronix 2.0 (trava modulo).
    inicio: tela('inicio'),
    overview: tela('dashOperacional') && tela('dashCrm') && tela('dashGerencial'),
    kanban: tela('kanban'),
    clientes: tela('clientes'),
    // Clientes bloqueados (contrato não assinado), só com o Stronix 2.0.
    clientesBloqueados: tela('clientesBloqueados'),
    // O Financeiro só existe com o Stronix 2.0 (trava modulo), para quem vende.
    financeiro: tela('financeiro'),
    dailyGoal: tela('dailyGoal'),
    rotinas: tela('rotinas'),
    // As mensagens automáticas, só com o Stronix 2.0 e a permissão do perfil.
    mensagens: tela('mensagens'),
    // O Feed do app do aluno, só com o Stronix 2.0 e a permissão do perfil.
    feed: tela('feed'),
    // As Pesquisas dos alunos. O App ainda junta a chave da Loja, que mora na
    // configuração da academia e não na sessão (src/lib/pesquisasLoja.js).
    pesquisas: tela('pesquisas'),
    // O Clube de recompensas. O App junta a chave da Loja, como nas Pesquisas.
    clube: tela('clube'),
    // A grade de horários: gestor com o módulo, ou quem tem a permissão no perfil.
    gradeHorarios: tela('gradeHorarios'),
    // Agenda da semana e Ocupação: só com o Stronix 2.0, pela permissão do perfil.
    agenda: tela('agenda'),
    ocupacao: tela('ocupacao'),
    leads: tela('leads') && tela('aulas') && tela('visitas'),
    relatorios: tela('relatorios'),
    suporte: suporteOn(appUser),
    // No Stronilead, para toda a equipe; na Gestão, para quem configura as
    // ferramentas da academia (src/lib/loja.js).
    loja: tela('loja'),
    // Carreira é do gestor com o módulo. O Minha carreira
    // é o perfil de quem está logado: o do professor, com o cadastro de
    // professor ligado (appUser.professorId), e o do consultor.
    professores: tela('professores'),
    meuPerfil: (soDaAula(appUser) && Boolean(appUser?.professorId) && tela('professorPerfil'))
      || (isMetaParticipant(appUser) && tela('consultorPerfil')),
  });
}

// Professor numa academia com o módulo Stronix 2.0 (antes "Professor e faltosos") desligado. O
// login continua valendo, mas nenhuma tela é dele: o App mostra só o aviso,
// com o Sair, e as regras do Firestore recusam as gravações dele no lead e nas
// interações (no registro da aula, não: ver stronix_aulas). A lista vem
// do appUser.tenantModules, lida no login; sem ela, vale desligado.
export function professorAccessOff(appUser) {
  return soDaAula(appUser) && !hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
}
