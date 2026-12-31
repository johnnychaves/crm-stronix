// Lista única do que cada papel pode fazer no Stronilead. Toda tela e todo
// botão perguntam aqui, em vez de comparar o papel do cadastro na mão. O
// acessoSweep.test.js reprova comparar `role` com o texto de um papel fora
// deste arquivo.
//
// Puro e sem import nenhum, de propósito: a api/ também lê este arquivo
// (cadastro e agendamento pelo Stronizap), e as regras do Firestore repetem
// a trava do professor em firestore.rules.
//
// Os perfis de acesso (spec 2026-12-01) moram aqui: o catálogo, os perfis de
// fábrica e o can, que lê a cópia do perfil gravada no cadastro.
// Spec: docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md

// Valores gravados em stronix_users.role.
export const ROLES = Object.freeze({
  GESTOR: 'admin',
  CONSULTOR: 'consultant',
  PROFESSOR: 'professor',
});

// Papel do cadastro. A comparação é exata, igual à das regras do Firestore.
// Sem papel, ou com um papel que não existe ('consultor' de cadastro antigo,
// 'superadmin' da sessão do super-admin puro), vale consultor: é o que o app
// sempre fez com quem não era gestor.
export function roleOf(user) {
  const role = user?.role;
  if (role === ROLES.GESTOR) return ROLES.GESTOR;
  if (role === ROLES.PROFESSOR) return ROLES.PROFESSOR;
  return ROLES.CONSULTOR;
}

export const isGestor = (user) => roleOf(user) === ROLES.GESTOR;
// O papel professor do cadastro. Decide só o que ainda é do papel: as vagas e
// a cobrança e o campo Papel do Editar acesso. As telas perguntam ao
// soDaAula, e quem atende leads ao isSeller (perfis livres, PR 1).
export const isProfessor = (user) => roleOf(user) === ROLES.PROFESSOR;

// Atende leads (perfis livres, plano
// docs/superpowers/plans/2026-12-07-perfis-livres-01-decisoes-pelo-perfil.md):
// o gestor sempre; com a cópia do perfil, o `acesso.atende`; sem o campo (a
// cópia gravada antes dele) ou sem cópia, quem não tem o papel professor. A
// regra `atende` do firestore.rules faz a mesma conta.
export function atendeLeads(user) {
  if (!user) return false;
  if (isGestor(user)) return true;
  const marca = user.acesso?.atende;
  if (typeof marca === 'boolean') return marca;
  return !isProfessor(user);
}

// Quem vende é quem atende leads. Decide quem aparece na escolha de consultor
// responsável, nos rankings e nos painéis por pessoa. Quem não atende não é
// dono de lead e não conta em venda.
export const isSeller = (user) => atendeLeads(user);

// Dá aula: a pessoa ligada a um professor do cadastro, ou o papel professor
// ainda sem a ligação.
export const daAula = (user) => !!user && (Boolean(user.professorId) || isProfessor(user));

// Só dá aula: dá aula e não atende leads. É a experiência do professor (Meta
// dos faltosos, Minha carreira de professor, Início da turma).
export const soDaAula = (user) => daAula(user) && !atendeLeads(user);

// Quem participa da Meta Diária pelo papel: só o consultor. O gestor fica fora
// da régua (acompanha a equipe pela Visão geral) e o professor não vende. Decide quem
// fica com a tarefa da visita ou da aula que agenda no lead de outro consultor
// (appointmentTaskOwnerFor, em src/lib/schedulePatch.js), e a ponte com o
// Stronizap soma a ela o dia da meta no countsForMeta (api/_zapSchedule.js).
export const isMetaParticipant = (user) => isSeller(user) && !isGestor(user);

// Nome do papel na tela.
export const ROLE_LABELS = Object.freeze({
  [ROLES.GESTOR]: 'Gestor',
  [ROLES.CONSULTOR]: 'Consultor',
  [ROLES.PROFESSOR]: 'Professor',
});
export const roleLabel = (user) => ROLE_LABELS[roleOf(user)];

// O catálogo de permissões dos perfis de acesso (spec
// docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md). O valor de
// cada uma fica gravado nos perfis e no cadastro das pessoas, então nunca muda
// depois de publicado; o nome da constante pode mudar.
export const ACTIONS = Object.freeze({
  TELA_OPERACIONAL: 'tela.operacional',
  TELA_CRM: 'tela.crm',
  TELA_GERENCIAL: 'tela.gerencial',
  TELA_LEADS: 'tela.leads',
  TELA_CLIENTES: 'tela.clientes',
  TELA_FINANCEIRO: 'tela.financeiro',
  TELA_RELATORIOS: 'tela.relatorios',
  LEAD_CRIAR: 'lead.criar',
  FICHA_MUDAR_FASE: 'ficha.mudarFase',
  LEAD_PERDA: 'lead.perda',
  LEAD_RESPONSAVEL: 'lead.responsavel',
  LEAD_EXCLUIR: 'lead.excluir',
  CADASTRO_EDITAR: 'cadastro.editar',
  INDICACAO_CADASTRAR: 'indicacao.cadastrar',
  CLIENTES_EXPORTAR: 'clientes.exportar',
  // Ver o Registro geral da ficha (quem mudou o quê, com o antes e o depois).
  FICHA_REGISTRO: 'ficha.registro',
  // Vender e renovar. O nome antigo ficou, porque já era o da venda.
  CONTRATO_EDITAR: 'contrato.editar',
  CONTRATO_CORRIGIR: 'contrato.corrigir',
  CONTRATO_TRANCAR: 'contrato.trancar',
  CONTRATO_TRANCAR_ACIMA: 'contrato.trancarAcima',
  // Desfazer o trancamento lançado por engano: como se não tivesse trancado.
  CONTRATO_DESFAZER_TRANCAMENTO: 'contrato.desfazerTrancamento',
  CONTRATO_CANCELAR: 'contrato.cancelar',
  CONTRATO_RESPONSAVEL: 'contrato.responsavel',
  // Passar os dias do contrato a outra pessoa e mudar a validade (Registro
  // geral, fase 2, transferencia.js).
  CONTRATO_TRANSFERIR: 'contrato.transferir',
  CONTRATO_DAR_DIAS: 'contrato.darDias',
  FREEPASS_LANCAR: 'freepass.lancar',
  FREEPASS_REPETIR: 'freepass.repetir',
  FIN_RECEBER: 'fin.receber',
  FIN_VENCIMENTO: 'fin.vencimento',
  FIN_RENEGOCIAR: 'fin.renegociar',
  FIN_COBRANCA: 'fin.cobranca',
  FIN_CANCELAR: 'fin.cancelar',
  FIN_DESFAZER: 'fin.desfazer',
  PAGAR_VER: 'pagar.ver',
  PAGAR_LANCAR: 'pagar.lancar',
  PAGAR_PAGAR: 'pagar.pagar',
  PAGAR_CANCELAR: 'pagar.cancelar',
  PAGAR_CATEGORIAS: 'pagar.categorias',
  META_VER_OUTROS: 'meta.verOutros',
  ROTINAS_MONTAR: 'rotinas.montar',
  RELATORIOS_EXPORTAR: 'relatorios.exportar',
  CARREIRA_EQUIPE: 'carreira.equipe',
  FALTOSOS_IMPORTAR: 'faltosos.importar',
  TELA_AGENDA: 'tela.agenda',
  TELA_OCUPACAO: 'tela.ocupacao',
  AGENDA_MARCAR: 'agenda.marcar',
  AGENDA_FIXO: 'agenda.fixo',
  AGENDA_GRADE: 'agenda.grade',
  AGENDA_EXCECAO: 'agenda.excecao',
  AGENDA_CANCELAR_AULA: 'agenda.cancelarAula',
  MENSAGENS_MONTAR: 'mensagens.montar',
  FEED_POSTAR: 'feed.postar',
  PESQUISAS_MONTAR: 'pesquisas.montar',
  CLUBE_ENTREGAR: 'clube.entregar',
  CLUBE_MONTAR: 'clube.montar',
  CFG_CONTRATOS: 'cfg.contratos',
  CFG_CRM: 'cfg.crm',
  CFG_METAS: 'cfg.metas',
  CFG_EQUIPE: 'cfg.equipe',
  CFG_DIAADIA: 'cfg.diaadia',
  CFG_CONEXOES: 'cfg.conexoes',
  CFG_MANUTENCAO: 'cfg.manutencao',
});

const A = ACTIONS;

// As áreas da tela de perfis, na ordem da tela. `telas` são as permissões de
// entrar (a área sem nenhuma é a que não tem tela própria); `alcance` diz se a
// área tem "Toda a academia" ou "Só os dele".
const area = (id, nome, telas, acoes, alcance = false) => Object.freeze({
  id, nome, telas: Object.freeze(telas), acoes: Object.freeze(acoes), alcance,
});
export const AREAS = Object.freeze([
  area('visao', 'Visão geral', [A.TELA_OPERACIONAL, A.TELA_CRM, A.TELA_GERENCIAL], [], true),
  area('leads', 'Pipeline e leads', [A.TELA_LEADS], [A.LEAD_CRIAR, A.FICHA_MUDAR_FASE, A.LEAD_PERDA, A.LEAD_RESPONSAVEL, A.LEAD_EXCLUIR], true),
  area('clientes', 'Clientes e ficha', [A.TELA_CLIENTES], [A.CADASTRO_EDITAR, A.INDICACAO_CADASTRAR, A.CLIENTES_EXPORTAR, A.FICHA_REGISTRO], true),
  area('contratos', 'Contratos e freepass', [], [A.CONTRATO_EDITAR, A.CONTRATO_CORRIGIR, A.CONTRATO_TRANCAR, A.CONTRATO_TRANCAR_ACIMA, A.CONTRATO_DESFAZER_TRANCAMENTO, A.CONTRATO_CANCELAR, A.CONTRATO_RESPONSAVEL, A.CONTRATO_TRANSFERIR, A.CONTRATO_DAR_DIAS, A.FREEPASS_LANCAR, A.FREEPASS_REPETIR]),
  area('financeiro', 'Financeiro', [A.TELA_FINANCEIRO], [A.FIN_RECEBER, A.FIN_VENCIMENTO, A.FIN_RENEGOCIAR, A.FIN_COBRANCA, A.FIN_CANCELAR, A.FIN_DESFAZER], true),
  area('pagar', 'Contas a pagar', [], [A.PAGAR_VER, A.PAGAR_LANCAR, A.PAGAR_PAGAR, A.PAGAR_CANCELAR, A.PAGAR_CATEGORIAS]),
  area('meta', 'Meta diária e rotinas', [], [A.META_VER_OUTROS, A.ROTINAS_MONTAR]),
  area('relatorios', 'Relatórios', [A.TELA_RELATORIOS], [A.RELATORIOS_EXPORTAR], true),
  area('carreira', 'Carreira', [], [A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR]),
  area('agenda', 'Agenda', [A.TELA_AGENDA, A.TELA_OCUPACAO], [A.AGENDA_MARCAR, A.AGENDA_FIXO, A.AGENDA_GRADE, A.AGENDA_EXCECAO, A.AGENDA_CANCELAR_AULA]),
  area('mensagens', 'Automações', [], [A.MENSAGENS_MONTAR]),
  area('feed', 'Feed da academia', [], [A.FEED_POSTAR]),
  area('pesquisas', 'Pesquisas dos alunos', [], [A.PESQUISAS_MONTAR]),
  area('clube', 'Clube de recompensas', [], [A.CLUBE_ENTREGAR, A.CLUBE_MONTAR]),
  area('config', 'Configurações', [], [A.CFG_CONTRATOS, A.CFG_CRM, A.CFG_METAS, A.CFG_EQUIPE, A.CFG_DIAADIA, A.CFG_CONEXOES, A.CFG_MANUTENCAO]),
]);

export const CATALOGO_IDS = Object.freeze(AREAS.flatMap((a) => [...a.telas, ...a.acoes]));
const AREAS_COM_ALCANCE = Object.freeze(AREAS.filter((a) => a.alcance).map((a) => a.id));

// O que era só do gestor até 01/12/2026 (isGestor espalhado pelo app). O
// consultor de fábrica tem todo o resto, que é o que ele podia.
const SO_DO_GESTOR = Object.freeze([
  A.LEAD_EXCLUIR, A.CONTRATO_TRANCAR_ACIMA, A.CONTRATO_DESFAZER_TRANCAMENTO, A.CONTRATO_RESPONSAVEL, A.FREEPASS_REPETIR,
  A.CONTRATO_TRANSFERIR, A.CONTRATO_DAR_DIAS,
  A.FIN_CANCELAR, A.FIN_DESFAZER, A.PAGAR_VER, A.PAGAR_LANCAR, A.PAGAR_PAGAR, A.PAGAR_CANCELAR, A.PAGAR_CATEGORIAS,
  A.META_VER_OUTROS, A.ROTINAS_MONTAR,
  A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR, A.AGENDA_GRADE,
  A.AGENDA_EXCECAO, A.AGENDA_CANCELAR_AULA, A.MENSAGENS_MONTAR, A.FEED_POSTAR, A.PESQUISAS_MONTAR, A.CLUBE_MONTAR,
  A.CFG_CONTRATOS, A.CFG_CRM, A.CFG_METAS, A.CFG_EQUIPE, A.CFG_DIAADIA, A.CFG_CONEXOES, A.CFG_MANUTENCAO,
]);

// `atende` é o Atende leads do perfil e `coach`, o papel no STRONIX Coach
// (perfis livres, PR 2). Nos de fábrica o Atende leads não muda.
const fabrica = (id, nome, atende, coach, permissoes) => Object.freeze({
  id, nome, atende, coach, meta: id, permissoes: Object.freeze(permissoes), alcance: Object.freeze({}),
});
// Os perfis fixos: não se excluem, e cada um diz qual Meta diária a pessoa
// segue (Johnny, 31/12/2026). O Gestor não está aqui: ele é o papel 'admin' e
// pode tudo (can). O professor fica com Clientes e a Agenda (só para ver); na ficha ele
// registra anotação, WhatsApp, ligação e agendamento, que não passam pelo
// catálogo, e as travas dele moram em firestore.rules.
export const PERFIS_FABRICA = Object.freeze({
  consultor: fabrica('consultor', 'Consultor', true, 'off', CATALOGO_IDS.filter((p) => !SO_DO_GESTOR.includes(p))),
  coordenador: fabrica('coordenador', 'Coordenador', false, 'coordenacao', [
    A.TELA_OPERACIONAL, A.TELA_LEADS, A.TELA_CLIENTES, A.CADASTRO_EDITAR, A.FICHA_REGISTRO,
    A.CONTRATO_TRANCAR, A.FREEPASS_LANCAR, A.TELA_FINANCEIRO, A.META_VER_OUTROS, A.ROTINAS_MONTAR,
    A.TELA_AGENDA, A.TELA_OCUPACAO, A.AGENDA_MARCAR, A.AGENDA_FIXO, A.AGENDA_GRADE, A.AGENDA_EXCECAO,
    A.AGENDA_CANCELAR_AULA, A.TELA_RELATORIOS, A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR,
  ]),
  professor: fabrica('professor', 'Professor', false, 'professor', [A.TELA_CLIENTES, A.TELA_AGENDA]),
});

// As permissões de quem não é gestor: a cópia do perfil gravada no cadastro
// pelo servidor (acesso.permissoes) ou, sem ela, o perfil de fábrica do papel.
export function permissoesDe(user) {
  const salvas = user?.acesso?.permissoes;
  if (Array.isArray(salvas)) return salvas;
  return (isProfessor(user) ? PERFIS_FABRICA.professor : PERFIS_FABRICA.consultor).permissoes;
}

// Permissão que não está no catálogo é recusada em silêncio, para todos, para
// nada quebrar em produção. Por isso um nome errado (ACTIONS.LEAD_CRAIR vira
// undefined) esconderia o botão de todo mundo sem erro: o
// acessoActionsRef.test.js confere que todo ACTIONS.NOME de src/ e api/ existe.
//
// `can` olha só o perfil. Ter login (authUid, canEditLead em leads.js)
// continua sendo conferido à parte.
export function can(user, action) {
  if (!user || !CATALOGO_IDS.includes(action)) return false;
  if (isGestor(user)) return true;
  return permissoesDe(user).includes(action);
}

// Quem troca a trilha e o nível de uma pessoa no plano de carreira: quem tem a
// carreira da equipe, menos os próprios. Só o gestor troca os dele. As regras
// do Firestore recusam o mesmo (carreiraKept). `pessoa` é { tipo, id }, com o id
// de stronix_professores no professor e o de stronix_users no consultor.
export function podeTrocarNivel(user, pessoa) {
  if (!can(user, ACTIONS.CARREIRA_EQUIPE) || !pessoa?.id) return false;
  if (isGestor(user)) return true;
  if (pessoa.tipo === 'professor') return user.professorId !== pessoa.id;
  return user.id !== pessoa.id;
}

// "Toda a academia" ('tudo') ou "Só os dele" ('meu') numa área com alcance.
// Sem a cópia gravada, toda a academia, como sempre foi.
export function alcanceDe(user, areaId) {
  if (!user) return 'meu';
  if (isGestor(user)) return 'tudo';
  return user.acesso?.alcance?.[areaId] === 'meu' ? 'meu' : 'tudo';
}

// As permissões que abrem alguma seção de Configurações (spec 2026-12-01, PRs
// 4b e 4c). O settingsRail.test.js confere que todo `perm` do trilho está aqui.
// CFG_MANUTENCAO fica de fora: ela só vale para Importar clientes, que é da
// sessão assumida, e quem só tem ela abriria uma tela vazia.
export const PERMS_DE_CONFIG = Object.freeze([
  A.CFG_CONTRATOS, A.CFG_CRM, A.CFG_METAS, A.CFG_EQUIPE, A.CFG_DIAADIA, A.CFG_CONEXOES,
  A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR,
]);
export const podeConfigurar = (user) => isGestor(user) || PERMS_DE_CONFIG.some((p) => can(user, p));

// O uid de quem está logado quando a área está em "Só os dele", senão null: as
// consultas acrescentam where(<dono>, '==', uid) só quando há uid (perfis de
// acesso, PR 5).
export function donoFiltro(user, areaId) {
  if (alcanceDe(user, areaId) !== 'meu') return null;
  return user?.authUid || null;
}

// O papel no STRONIX Coach que o perfil dá (perfis livres, PR 2): sem acesso,
// professor ou coordenação. O gestor é sempre o dono, fora daqui.
export const COACH_PAPEIS = Object.freeze(['off', 'professor', 'coordenacao']);

// A Meta diária de cada perfil (Johnny, 31/12/2026). Os fixos seguem a deles;
// o perfil da academia escolhe uma, ou nenhuma. Quem atende leads segue sempre a
// do Consultor, senão os leads dele ficariam sem ninguém cobrando.
export const METAS = Object.freeze(['nenhuma', 'consultor', 'coordenador', 'professor']);
export const metasDoPerfil = (atende) => (atende ? ['consultor'] : ['nenhuma', 'coordenador', 'professor']);

// A Meta gravada no perfil ou na cópia e, no que é de antes dela, a que o papel
// no STRONIX Coach já dizia.
export function metaDoPerfil(dados, atende) {
  if (atende) return 'consultor';
  if (metasDoPerfil(false).includes(dados?.meta)) return dados.meta;
  if (dados?.coach === 'coordenacao') return 'coordenador';
  return dados?.coach === 'professor' ? 'professor' : 'nenhuma';
}

// Qual Meta diária a pessoa segue: 'gestor', 'consultor', 'coordenador',
// 'professor' ou 'nenhuma'. Quem dá aula num perfil sem Meta continua com a da
// turma dele, para nenhum faltoso ficar sem dono.
export function metaDe(user) {
  if (!user) return 'nenhuma';
  if (isGestor(user)) return 'gestor';
  const meta = metaDoPerfil(user.acesso, atendeLeads(user));
  return meta === 'nenhuma' && daAula(user) ? 'professor' : meta;
}

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// O que impede salvar um perfil, ou '' quando nada impede. A tela e o
// servidor (api/admin-users.js, PR 2) usam a mesma conta. `nomesUsados` traz os
// nomes dos outros perfis da academia, com o Gestor.
export function problemaDoPerfil(perfil, { nomesUsados = [], comModulo = false } = {}) {
  const nome = String(perfil?.nome || '').trim();
  if (!nome || nome.length > 40) return 'Dê um nome ao perfil, com até 40 caracteres.';
  if (nomesUsados.some((n) => semAcento(n) === semAcento(nome))) return 'Já existe um perfil com esse nome.';
  if (typeof perfil.atende !== 'boolean') return 'Diga se quem está no perfil atende leads.';
  if (!perfil.atende && !comModulo) return 'O perfil que não atende leads só existe com o Stronix 2.0.';
  if (!COACH_PAPEIS.includes(perfil.coach)) return 'Escolha o papel no STRONIX Coach.';
  if (!metasDoPerfil(perfil.atende).includes(perfil.meta)) return 'Escolha a Meta diária do perfil.';
  if (!Array.isArray(perfil.permissoes) || perfil.permissoes.some((p) => !CATALOGO_IDS.includes(p))) {
    return 'Há uma permissão que não existe mais. Recarregue a página.';
  }
  const alcance = perfil.alcance || {};
  if (typeof alcance !== 'object' || Object.entries(alcance).some(([k, v]) => !AREAS_COM_ALCANCE.includes(k) || (v !== 'tudo' && v !== 'meu'))) {
    return 'Há um alcance que não existe. Recarregue a página.';
  }
  return '';
}

// Telas que o professor abre (ids de SCREENS, em src/lib/routes.js). As
// outras mostram "Essa tela não está liberada para o seu acesso." e levam à
// Meta diária. O perfil de professor ele abre só no dele, com o módulo
// (canAccess e a decisão de rota, em routes.js).
export const PROFESSOR_SCREENS = Object.freeze(['inicio', 'dailyGoal', 'clientes', 'agenda', 'ficha', 'professorPerfil']);

// Quem atende leads passa aqui em toda tela: as travas de gestor, de
// super-admin e de permissão da tabela SCREENS continuam valendo no canAccess.
// Quem não atende abre as telas do professor e as que têm permissão própria
// (`def` é a entrada da tela em SCREENS: `perm` ou `cfg`), que o canAccess
// confere em seguida.
// A Meta diária é de quem segue uma, ou de quem pode ver a dos outros.
export function canOpenScreen(user, screenId, def = null) {
  if (!user || atendeLeads(user)) return true;
  if (screenId === 'dailyGoal') return metaDe(user) !== 'nenhuma' || can(user, ACTIONS.META_VER_OUTROS);
  if (PROFESSOR_SCREENS.includes(screenId)) return true;
  return Boolean(def?.perm || def?.cfg);
}
