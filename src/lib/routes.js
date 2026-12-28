// Endereços do app. Tabela única das telas e as regras de ler e montar
// endereço. Puro de propósito (sem React, sem Firebase, sem window): o App lê o
// endereço com parseAppPath e monta link com hrefFor, e tudo isso roda em teste
// no node.
//
// Regras que não podem mudar:
// - O endereço nunca escolhe a academia dos dados. Quem escolhe é o claim
//   tenantId da sessão. O slug do endereço só é conferido contra ele.
// - Nome, telefone, CPF e texto de busca nunca entram no endereço. A ficha leva
//   só o id do documento (isValidLeadId).
// - Parâmetro de query novo nunca pode se chamar invite, t ou ref: o App decide
//   o convite e a indicação pública por eles, antes do roteador.
// - Tela nova com primeiro segmento novo entra também em RESERVED_TENANT_SLUGS
//   (src/lib/tenantSlug.js). O tenantSlug.test.js quebra se faltar.

import { TENANT_SLUG_READ_RE, isReservedTenantSlug, idDaAcademia, enderecoDaAcademia } from './tenantSlug.js';
import { ACTIONS, atendeLeads, can, canOpenScreen, isGestor, isMetaParticipant, podeConfigurar, soDaAula } from './acesso.js';
import { MODULES, hasModule } from './modules.js';
import { lojaDaGestao, temLoja } from './loja.js';
import { NOME_DA_STRONIX } from './marca.js';

const own = (obj, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);

// Tela do endereço curto /<academia>. Mostra o Operacional.
export const HOME_SCREEN = 'dashboard';

const tela = (segs, title, trava = {}) => Object.freeze({ segs: Object.freeze(segs), title, ...trava });

// Abas da ficha da equipe (/configuracoes/equipe/<id>/<aba>). Dados é o
// padrão e não vai para o endereço.
export const PESSOA_ABAS = Object.freeze({ dados: '', movimentacoes: 'movimentacoes', acesso: 'acesso' });
const PESSOA_ABA_BY_SEGMENT = Object.freeze({ movimentacoes: 'movimentacoes', acesso: 'acesso' });

// Sub-telas: id interno para o segmento em português. Molde da subaba do
// super-admin (SUPER_TABS, abaixo). Elas NÃO entram na screenKey nem no molde
// do Sentry: trocar de seção ou de aba não pode remontar a tela.
// `carreira` é o Plano de carreira (spec 2026-11-26-plano-de-carreira-
// configuravel), só com o módulo faltosos (settingsSection). A trilha aberta e
// a aba dela são lidas à parte no readScreen.
export const SETTINGS_SECTIONS = Object.freeze({
  overview: 'visao-geral',
  team: 'equipe',
  carreira: 'carreira',
  transfer: 'transferencia',
  import: 'importacao',
  pace: 'ritmo',
  sched: 'agenda',
  funnels: 'funis',
  catalogs: 'catalogos',
  zap: 'stronizap',
  // Só no trilho do Stronix 2.0 (settingsRail.js). Spec 2026-11-30-catraca.
  catraca: 'catraca',
  // Ponte com o STRONIX Coach, só no trilho do Stronix 2.0
  // (coach-app docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md).
  coach: 'stronix-coach',
  // Só no trilho do Stronix 2.0. Spec stronix-tv 2026-12-03-reconhecimento-pelo-stronilead.
  tv: 'stronix-tv',
  // STRONIX Pay (link de pagamento pela Stripe), só no trilho do Stronix 2.0.
  pay: 'stronix-pay',
  // Só no trilho do Stronix 2.0 (settingsRail.js). Os ids dos catálogos são as
  // chaves de CATALOGS da CatalogsSection.
  contratos: 'contratos',
  // Modelos de contrato para o aluno assinar (proposta aprovada em 14/12/2026).
  // O modelo aberto é lido à parte no readScreen (/modelos-de-contrato/<id>).
  modelosContrato: 'modelos-de-contrato',
  modalidades: 'modalidades',
  // Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas).
  metas: 'metas',
  // Comissões (spec 2026-11-29-comissoes).
  comissoes: 'comissoes',
  // Perfis de acesso (spec 2026-12-01-perfis-de-acesso), só com o Stronix 2.0.
  perfis: 'perfis-de-acesso',
  // Financeiro (spec 2026-12-01-financeiro-c): multa, juros e, no PR 3, as taxas.
  financeiro: 'financeiro',
  // Cadastro obrigatório (src/lib/cadastroObrigatorio.js), só na Gestão.
  cadastro: 'cadastro-obrigatorio',
  tags: 'etiquetas',
  sources: 'origens',
  loss: 'perdas',
  dores: 'dores',
  profile: 'perfil-da-academia',
  // Páginas da organização nova da Gestão (Johnny, 27/12/2026). O Stronilead
  // não as tem, e lá o endereço cai na seção padrão (settingsSection).
  logo: 'logo-e-cor',
  renovacao: 'renovacao',
  faltas: 'faltas-e-risco',
  billing: 'plano-e-faturas',
});
// A aba CRM saiu no desenho A2 (16/10/2026): o compositor e o contexto moram na
// Linha do tempo, e /ficha/<id>/crm cai na regra da sub-tela desconhecida. O
// Cadastro virou aba no mesmo desenho (PR 6), no lugar do modal de cinco abas, e
// só existe para quem edita cadastro: o link dela, para quem não pode, abre a
// Linha do tempo (activeProfileTab, no LeadProfileView.jsx).
export const FICHA_TABS = Object.freeze({
  timeline: 'linha-do-tempo',
  cadastro: 'cadastro',
  contratos: 'contratos',
  referrals: 'indicacoes',
  // Financeiro do cliente: só com o Stronix 2.0 e para quem vende. Para os
  // outros, o link abre a Linha do tempo (activeProfileTab, no LeadProfileView).
  financeiro: 'financeiro',
  // Frequência (presenças e aulas numa aba, 03/12/2026): só cliente e com o
  // Stronix 2.0. Para os outros, o link abre a Linha do tempo.
  frequencia: 'frequencia',
  // Endereços antigos das abas Presenças e Aulas: abrem a Frequência sem
  // trocar o endereço (activeProfileTab, no LeadProfileView).
  presencas: 'presencas',
  aulas: 'aulas',
});
// Abas da tela Rotinas (spec 2026-10-06): Modelos e Hoje. O modelo aberto mora
// em /rotinas/modelos/<id>, lido à parte em readScreen. A aba Modelos é o
// endereço curto /<academia>/rotinas: a RotinasView manda sub null para ela, e
// /rotinas/modelos continua abrindo a lista.
export const ROTINAS_TABS = Object.freeze({
  modelos: 'modelos',
  hoje: 'hoje',
});
// Sub-telas de Professores (spec 2026-11-24-perfil-do-professor, PR 3): só a
// lista, no endereço curto. As pesquisas ganharam tela própria (22/12/2026):
// /carreira/pesquisas é lido à parte (pesquisasAntigas) e leva a ela. As
// metas saíram para Configurações → Plano de carreira (plano
// 2026-11-26-plano-de-carreira-02): /professores/metas é lido à parte
// (metasAntigas) e leva à trilha Professor.
export const PROFESSORES_SUBS = Object.freeze({
  lista: 'lista',
});
// Abas do perfil do professor, em /carreira/professor/<id>/<aba>, lido à parte
// em readScreen. O PR 4 acrescenta a NPS e o PR 6 a Aderência.
export const PERFIL_TABS = Object.freeze({
  carteira: 'carteira',
  aulas: 'aulas',
  nps: 'nps',
  aderencia: 'aderencia',
});
// Abas da trilha aberta em Configurações → Plano de carreira, além de Níveis e
// metas (sem segmento): /configuracoes/carreira/<id>/regras e /pessoas.
const TRILHA_ABAS = Object.freeze(['regras', 'pessoas']);
// Abas do perfil do consultor, em /carreira/consultor/<id>/<aba> (plano de
// carreira, PR 4).
export const CONSULTOR_TABS = Object.freeze({
  vendas: 'vendas',
  renovacao: 'renovacao',
  conversao: 'conversao',
  meta: 'meta-diaria',
});
// Submenus dos Relatórios (spec 2026-10-09): os cinco de Leads e os cinco de
// Clientes (Sem vir e Bloqueados só na Gestão). O id é também o segmento, e a lista ao lado
// (src/lib/relatoriosRail.js) usa os mesmos ids.
export const RELATORIOS_SUBS = Object.freeze({
  // Os grupos são telas só na STRONIX Gestão; no Stronilead abrem a Entrada.
  leads: 'leads',
  clientes: 'clientes',
  financeiro: 'financeiro',
  entrada: 'entrada',
  conversao: 'conversao',
  'visitas-e-aulas': 'visitas-e-aulas',
  perdas: 'perdas',
  parados: 'parados',
  base: 'base',
  renovacoes: 'renovacoes',
  saidas: 'saidas',
  'sem-vir': 'sem-vir',
  bloqueados: 'bloqueados',
  recebimentos: 'recebimentos',
  inadimplencia: 'inadimplencia',
  'a-receber': 'a-receber',
});

// Abas da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber): a
// fila de cobrança, o que vence no período e o caixa de um dia. A aba Cobrar é
// o endereço curto /<academia>/financeiro: a FinanceiroView manda sub null
// para ela, como as Rotinas. Que submenu da lateral cada aba tem é do
// src/lib/financeiro/menuFinanceiro.js: aba nova entra nos dois.
export const FINANCEIRO_SUBS = Object.freeze({
  cobrar: 'cobrar',
  'a-receber': 'a-receber',
  // As contas da academia, só de quem tem pagar.ver.
  pagar: 'contas-a-pagar',
  caixa: 'caixa',
  vendas: 'vendas',
  // A conta do STRONIX Pay (25/12/2026), só do gestor.
  pay: 'stronix-pay',
  pagamentos: 'pagamentos',
  repasses: 'repasses',
  links: 'links',
  recorrentes: 'recorrentes',
  // Só do gestor, com o STRONIX Coach ligado; sem isso cai na Cobrar.
  fit: 'stronix-fit',
  // Só desenhada com a nota fiscal ligada alguma vez; sem ela cai na Cobrar.
  notas: 'notas-fiscais',
});

// As abas das Mensagens automáticas (proposta de 16/12/2026): as automações
// dos alunos, as réguas dos leads (21/12/2026), as que saíram e os ajustes. A
// aba dos alunos (na tela, "Alunos") é o endereço curto /<academia>/mensagens:
// a MensagensView manda sub null para ela.
export const MENSAGENS_SUBS = Object.freeze({
  automacoes: 'automacoes',
  leads: 'leads',
  enviadas: 'enviadas',
  ajustes: 'ajustes',
});

// As abas do Feed da academia (proposta aprovada pelo Johnny em 18/12/2026):
// as postagens (o endereço curto /<academia>/feed) e os comentários.
export const FEED_SUBS = Object.freeze({
  postagens: 'postagens',
  comentarios: 'comentarios',
});

// As abas das Pesquisas (proposta aprovada pelo Johnny em 22/12/2026). O
// Resultado é o endereço curto /<academia>/pesquisas.
export const PESQUISAS_SUBS = Object.freeze({
  resultado: 'resultado',
  comentarios: 'comentarios',
  professores: 'professores',
  todas: 'todas',
});

// As abas do Clube de recompensas (proposta aprovada pelo Johnny em
// 23/12/2026). Os Resgates são o endereço curto /<academia>/clube.
export const CLUBE_SUBS = Object.freeze({
  resgates: 'resgates',
  premios: 'premios',
  ganhos: 'como-ganha',
});

// A Loja (src/lib/loja.js): a vitrine é o endereço curto /<academia>/loja (a
// LojaView manda sub null para ela), e cada produto tem a página dele: o
// Stronizap no Stronilead, a nota fiscal e a Comunidade na STRONIX Gestão. O
// produto do outro sistema mostra a vitrine (paginaDaLoja).
export const LOJA_SUBS = Object.freeze({
  vitrine: 'vitrine',
  stronizap: 'stronizap',
  notaFiscal: 'nota-fiscal',
  comunidade: 'comunidade',
});

// id da tela (os mesmos valores de activeTab de sempre) para os segmentos
// depois da academia, o título da aba, a trava de acesso e, onde existe, a
// tabela de sub-telas com o padrão de quem abre sem sub-tela no endereço.
export const SCREENS = Object.freeze({
  dashboard: tela([], 'Visão geral', { perm: ACTIONS.TELA_OPERACIONAL }),
  // O Início (spec 2026-11-29-inicio): a primeira tela de todos com o Stronix 2.0.
  inicio: tela(['inicio'], 'Início', { modulo: MODULES.FALTOSOS }),
  dashOperacional: tela(['visao-geral', 'operacional'], 'Operacional', { perm: ACTIONS.TELA_OPERACIONAL }),
  dashCrm: tela(['visao-geral', 'crm'], 'CRM', { perm: ACTIONS.TELA_CRM }),
  dashGerencial: tela(['visao-geral', 'gerencial'], 'Gerencial', { perm: ACTIONS.TELA_GERENCIAL }),
  kanban: tela(['pipeline'], 'Pipeline', { perm: ACTIONS.TELA_LEADS }),
  clientes: tela(['clientes'], 'Clientes', { perm: ACTIONS.TELA_CLIENTES }),
  // O endereço de antes de Clientes bloqueados: leva ao relatório
  // (accessRedirect), com a trava dos Relatórios. Nenhuma tela é desenhada.
  clientesBloqueados: tela(['clientes-bloqueados'], 'Clientes bloqueados', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_RELATORIOS }),
  // O Financeiro da academia, só com o Stronix 2.0. Gestor e consultor veem a
  // academia inteira; o professor não abre (não está em PROFESSOR_SCREENS).
  financeiro: tela(['financeiro'], 'Financeiro', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_FINANCEIRO, subs: FINANCEIRO_SUBS, subPadrao: 'cobrar' }),
  dailyGoal: tela(['meta-diaria'], 'Meta diária'),
  rotinas: tela(['rotinas'], 'Rotinas', { perm: ACTIONS.ROTINAS_MONTAR, subs: ROTINAS_TABS, subPadrao: 'modelos' }),
  // As mensagens automáticas aos alunos, só com o Stronix 2.0 e só de quem
  // tem mensagens.montar (o gestor, ou o perfil que ganhou a permissão).
  mensagens: tela(['mensagens'], 'Automações', { modulo: MODULES.FALTOSOS, perm: ACTIONS.MENSAGENS_MONTAR, subs: MENSAGENS_SUBS, subPadrao: 'automacoes' }),
  // O Feed da academia no app do aluno, só com o Stronix 2.0 e só de quem tem
  // feed.postar (o gestor, ou o perfil que ganhou a permissão).
  feed: tela(['feed'], 'Feed', { modulo: MODULES.FALTOSOS, perm: ACTIONS.FEED_POSTAR, subs: FEED_SUBS, subPadrao: 'postagens' }),
  // As Pesquisas dos alunos, só com o Stronix 2.0 e só de quem tem
  // pesquisas.montar. Com as Pesquisas desligadas na Loja o item sai do menu, e
  // o endereço abre a tela, que explica e leva à Loja (PesquisasView).
  pesquisas: tela(['pesquisas'], 'Pesquisas', { modulo: MODULES.FALTOSOS, perm: ACTIONS.PESQUISAS_MONTAR, subs: PESQUISAS_SUBS, subPadrao: 'resultado' }),
  // O Clube de recompensas do app do aluno, só com o Stronix 2.0. Quem entrega
  // os prêmios abre a tela; as abas Prêmios e Como ganha são de quem tem
  // clube.montar (ClubeView). Desligado na Loja, o item sai do menu e a tela
  // avisa que nenhum aluno vê o Clube.
  clube: tela(['clube'], 'Clube de recompensas', { modulo: MODULES.FALTOSOS, perm: ACTIONS.CLUBE_ENTREGAR, subs: CLUBE_SUBS, subPadrao: 'resgates' }),
  // A grade de horários e a Agenda da semana (spec 2026-12-03-agendas). Valem
  // para todas as academias (Johnny, 10/12/2026): sem o Stronix 2.0, as duas só
  // mostram os horários de aula experimental e de visita (soExp nas telas).
  gradeHorarios: tela(['grade-de-horarios'], 'Grade de horários', { perm: ACTIONS.AGENDA_GRADE }),
  // O professor só tem acesso com o Stronix 2.0 (professorAccessOff): sem ele,
  // a Agenda continua fechada para quem só dá aula (moduloDoProfessor).
  agenda: tela(['agenda'], 'Agenda', { perm: ACTIONS.TELA_AGENDA, moduloDoProfessor: MODULES.FALTOSOS }),
  // A Ocupação conta as aulas da grade, então só existe com o Stronix 2.0.
  ocupacao: tela(['ocupacao'], 'Ocupação', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_OCUPACAO }),
  // As telas de Professores só existem com o módulo da STRONIX (modulo, lido
  // no canAccess). O perfil não tem a trava de gestor porque o professor abre
  // o dele: quem não é professor precisa ser gestor (canAccess).
  // O menu Carreira (plano de carreira, PR 3). Os ids continuam os de antes
  // (professores e professorPerfil) e só os endereços mudaram; o readScreen lê
  // /professores e o accessRedirect leva ao endereço novo (antigo).
  professores: tela(['carreira'], 'Carreira', { perm: ACTIONS.CARREIRA_EQUIPE, modulo: MODULES.FALTOSOS, subs: PROFESSORES_SUBS, subPadrao: 'lista' }),
  professorPerfil: tela(['carreira', 'professor'], 'Carreira', { modulo: MODULES.FALTOSOS, subs: PERFIL_TABS, subPadrao: 'carteira' }),
  // O perfil do consultor (PR 4): o gestor abre qualquer um, e o consultor
  // abre o dele (canAccess e accessRedirect). O perm deixa a tela aberta para
  // quem não atende leads e tem a carreira da equipe (canOpenScreen).
  consultorPerfil: tela(['carreira', 'consultor'], 'Carreira', { perm: ACTIONS.CARREIRA_EQUIPE, modulo: MODULES.FALTOSOS, subs: CONSULTOR_TABS, subPadrao: 'vendas' }),
  leads: tela(['leads'], 'Leads', { perm: ACTIONS.TELA_LEADS }),
  aulas: tela(['leads', 'aulas'], 'Aulas', { perm: ACTIONS.TELA_LEADS }),
  visitas: tela(['leads', 'visitas'], 'Visitas', { perm: ACTIONS.TELA_LEADS }),
  relatorios: tela(['relatorios'], 'Relatórios', { perm: ACTIONS.TELA_RELATORIOS, subs: RELATORIOS_SUBS, subPadrao: 'leads' }),
  settings: tela(['configuracoes'], 'Configurações', { cfg: true, subs: SETTINGS_SECTIONS, subPadrao: 'team' }),
  // No Stronilead, para toda a equipe; na Gestão, para quem configura a nota
  // fiscal (temLoja, lido no canAccess).
  loja: tela(['loja'], 'Loja', { loja: true, subs: LOJA_SUBS, subPadrao: 'vitrine' }),
  profile: tela(['perfil-da-academia'], 'Perfil da academia', { gestor: true }),
  billing: tela(['plano-e-faturas'], 'Plano e faturas', { gestor: true }),
  superadmin: tela(['super-admin'], 'Super-admin', { superAdmin: true }),
  ficha: tela(['ficha'], 'Ficha', { subs: FICHA_TABS, subPadrao: 'timeline' }),
});

// Subabas do super-admin membro de academia: id interno para o segmento.
export const SUPER_TABS = Object.freeze({ overview: 'visao-geral', clients: 'clientes', finance: 'financeiro', plans: 'planos' });
const SUPER_TAB_BY_SEGMENT = Object.fromEntries(Object.entries(SUPER_TABS).map(([id, seg]) => [seg, id]));

// Índice inverso das sub-telas, por tela: segmento em português para id interno.
const SUB_BY_SEGMENT = Object.fromEntries(
  Object.entries(SCREENS)
    .filter(([, def]) => def.subs)
    .map(([id, def]) => [id, Object.fromEntries(Object.entries(def.subs).map(([sub, seg]) => [seg, sub]))]),
);

// Lê o segmento de sub-tela de uma tela que tem tabela. Devolve o id interno,
// ou marca subUnknown quando o segmento não existe ou vem segmento a mais.
// Tela sem tabela continua ignorando o resto calado, como sempre ignorou.
function readSub(screen, extras, out) {
  if (!own(SUB_BY_SEGMENT, screen) || extras.length === 0) return;
  const seg = lower(extras[0]);
  const sub = extras.length === 1 && own(SUB_BY_SEGMENT[screen], seg) ? SUB_BY_SEGMENT[screen][seg] : null;
  if (sub) out.sub = sub;
  else out.subUnknown = true;
}

// Primeiro segmento de cada tela. Todos precisam estar reservados.
export const FIRST_LEVEL_SEGMENTS = Object.freeze([
  ...new Set(Object.values(SCREENS).map((s) => s.segs[0]).filter(Boolean)),
]);

// Índices de leitura, tirados de SCREENS para a tabela morar num lugar só.
// LEAVES: telas de um segmento que aceitam segmentos a mais (vão para `rest`,
// a vaga da entrega 2: /configuracoes/equipe, /ficha/<id>/contratos).
// GROUPS: o segundo segmento escolhe a tela, e filho desconhecido é endereço
// desconhecido, para erro de digitação não cair calado na tela-mãe.
const SPECIAL = new Set(['ficha', 'superadmin', 'rotinas', 'professores', 'professorPerfil', 'consultorPerfil']);
const LEAVES = {};
const GROUPS = {};
for (const [id, def] of Object.entries(SCREENS)) {
  if (def.segs.length !== 2 || SPECIAL.has(id)) continue;
  if (!own(GROUPS, def.segs[0])) GROUPS[def.segs[0]] = { alone: null, children: {} };
  GROUPS[def.segs[0]].children[def.segs[1]] = id;
}
for (const [id, def] of Object.entries(SCREENS)) {
  if (def.segs.length !== 1 || SPECIAL.has(id)) continue;
  if (own(GROUPS, def.segs[0])) GROUPS[def.segs[0]].alone = id;
  else LEAVES[def.segs[0]] = id;
}
// /visao-geral sozinho abre o Operacional.
GROUPS['visao-geral'].alone = 'dashOperacional';

// Regra do Firestore para id de documento, com teto de 128 caracteres. É o
// único validador de id de lead do app: quem monta e quem lê o endereço usam
// este mesmo.
const CONTROL_CHAR_RE = /\p{Cc}/u;
export function isValidLeadId(id) {
  return typeof id === 'string'
    && id.length >= 1
    && id.length <= 128
    && !id.includes('/')
    && id !== '.'
    && id !== '..'
    && !/^__.*__$/.test(id)
    && !CONTROL_CHAR_RE.test(id);
}

// Segmentos crus do caminho, sem os vazios de barra dupla ou final.
const rawSegments = (pathname) => String(pathname ?? '').split('/').filter(Boolean);

// Segmento malformado (% quebrado) vira null e invalida só ele mesmo.
const decodeSegment = (raw) => {
  try { return decodeURIComponent(raw); } catch { return null; }
};

const lower = (s) => (typeof s === 'string' ? s.toLowerCase() : null);

// Lê a tela a partir dos segmentos depois da academia (ou do começo, na tela
// sem academia). Segmento de tela ignora caixa; o id da ficha não, porque id
// do Firestore diferencia maiúscula.
function readScreen(segs, out) {
  const head = lower(segs[0]);
  if (head === 'ficha') {
    out.screen = 'ficha';
    out.leadId = isValidLeadId(segs[1]) ? segs[1] : null;
    out.rest = segs.slice(2);
    readSub('ficha', out.rest, out);
    return;
  }
  if (head === 'carreira' || head === 'professores') {
    // /carreira e /carreira/professor/<id>/<aba>. O endereço de antes
    // (/professores e /professores/perfil/<id>) é lido igual, com `antigo`, e
    // o accessRedirect o leva ao novo.
    const antigo = head === 'professores';
    if (antigo) out.antigo = true;
    // O perfil leva o id da pessoa (cru, como o da ficha) e a aba.
    if (lower(segs[1]) === (antigo ? 'perfil' : 'professor')) {
      out.screen = 'professorPerfil';
      out.profId = isValidLeadId(segs[2]) ? segs[2] : null;
      out.rest = segs.slice(3);
      readSub('professorPerfil', out.rest, out);
      return;
    }
    if (!antigo && lower(segs[1]) === 'consultor') {
      out.screen = 'consultorPerfil';
      out.profId = isValidLeadId(segs[2]) ? segs[2] : null;
      out.rest = segs.slice(3);
      readSub('consultorPerfil', out.rest, out);
      return;
    }
    out.rest = segs.slice(1);
    // As pesquisas moravam numa aba daqui até 22/12/2026. O endereço já é lido
    // como o da tela nova, para valer a trava dela, e o accessRedirect o troca.
    if (out.rest.length === 1 && lower(out.rest[0]) === 'pesquisas') {
      out.screen = 'pesquisas';
      out.sub = 'todas';
      out.pesquisasAntigas = true;
      return;
    }
    out.screen = 'professores';
    if (antigo && out.rest.length === 1 && lower(out.rest[0]) === 'metas') {
      out.metasAntigas = true;
      return;
    }
    readSub('professores', out.rest, out);
    return;
  }
  if (head === 'rotinas') {
    out.screen = 'rotinas';
    out.rest = segs.slice(1);
    if (out.rest.length === 2 && lower(out.rest[0]) === 'modelos' && isValidLeadId(out.rest[1])) {
      out.sub = 'modelos';
      out.modelId = out.rest[1];
      return;
    }
    readSub('rotinas', out.rest, out);
    return;
  }
  if (head === 'configuracoes' && lower(segs[1]) === SETTINGS_SECTIONS.team && segs.length >= 3) {
    // A ficha da equipe é sub-tela das Configurações, como o modelo de rotina:
    // a tela continua 'settings', então o SettingsView não remonta (ele lê a
    // base de leads ao montar). Id inválido ou aba desconhecida abre a lista.
    out.screen = 'settings';
    out.rest = segs.slice(1);
    const aba = segs.length === 3 ? 'dados' : (segs.length === 4 ? PESSOA_ABA_BY_SEGMENT[lower(segs[3])] ?? null : null);
    if (isValidLeadId(segs[2]) && aba) {
      out.sub = 'team';
      out.pessoaId = segs[2];
      out.pessoaAba = aba;
    } else {
      out.subUnknown = true;
    }
    return;
  }
  if (head === 'super-admin') {
    const child = lower(segs[1]);
    const tab = segs.length === 1 ? 'overview'
      : (segs.length === 2 && own(SUPER_TAB_BY_SEGMENT, child) ? SUPER_TAB_BY_SEGMENT[child] : null);
    if (tab) {
      out.screen = 'superadmin';
      out.superTab = tab;
    } else {
      out.unknown = true;
    }
    return;
  }
  if (head === 'configuracoes') {
    // A trilha do plano de carreira e a aba dela, no molde do modelo de rotina:
    // /configuracoes/carreira/<id> (Níveis e metas) e /<id>/regras. O resto
    // segue a tabela de seções.
    out.screen = 'settings';
    out.rest = segs.slice(1);
    const [secao, id, aba, ...sobra] = out.rest;
    if (lower(secao) === SETTINGS_SECTIONS.carreira && isValidLeadId(id) && sobra.length === 0
      && (aba === undefined || TRILHA_ABAS.includes(lower(aba)))) {
      out.sub = 'carreira';
      out.trilhaId = id;
      out.trilhaAba = aba === undefined ? 'metas' : lower(aba);
      return;
    }
    // O modelo de contrato aberto: /configuracoes/modelos-de-contrato/<id>.
    if (lower(secao) === SETTINGS_SECTIONS.modelosContrato && isValidLeadId(id) && aba === undefined) {
      out.sub = 'modelosContrato';
      out.modeloContratoId = id;
      return;
    }
    readSub('settings', out.rest, out);
    return;
  }
  if (own(GROUPS, head)) {
    const { alone, children } = GROUPS[head];
    const child = lower(segs[1]);
    const screen = segs.length === 1 ? alone
      : (segs.length === 2 && own(children, child) ? children[child] : null);
    if (screen) out.screen = screen;
    else out.unknown = true;
    return;
  }
  if (own(LEAVES, head)) {
    out.screen = LEAVES[head];
    out.rest = segs.slice(1);
    readSub(out.screen, out.rest, out);
    return;
  }
  out.unknown = true;
}

// parseAppPath('/stronix-crm-app/ficha/AbC') →
//   { pathname, tenantSlug, screen, leadId, superTab, rest, unknown }
//   (mais `modelId`, só quando existe: /rotinas/modelos/<id>, e `pessoaId` e
//   `pessoaAba`, só na ficha da equipe: /configuracoes/equipe/<id>[/<aba>])
// - modeloContratoId: o modelo de contrato aberto
//   (/configuracoes/modelos-de-contrato/<id>), com sub 'modelosContrato'.
// - trilhaId e trilhaAba: a trilha aberta do plano de carreira
//   (/configuracoes/carreira/<id>, aba 'metas', ou /<id>/regras, aba
//   'regras'), com sub 'carreira'. Como o modelId, só existem quando o id passa
//   no isValidLeadId e não vem segmento a mais.
// - raiz: tudo null e unknown false;
// - tenantSlug: o 1º segmento em minúsculas quando tem formato de academia e
//   não é palavra reservada. Senão fica null e o 1º segmento é lido como tela
//   (tela sem academia, como /pipeline);
// - ficha com id inválido ou sem id: screen 'ficha' e leadId null, que é
//   "ficha não encontrada" e não endereço desconhecido;
// - sub: a seção das Configurações, a aba da ficha ou a aba de Rotinas, quando
//   o endereço traz um segmento a mais que a tabela da tela conhece. Segmento
//   desconhecido não é endereço desconhecido: vira subUnknown e a decisão de
//   rota abre a tela-mãe com replace, sem aviso;
// - antigo: o endereço é /professores (de antes do menu Carreira) e leva ao
//   /carreira, com a query.
// - modelId: o id do modelo de rotina aberto (/rotinas/modelos/<id>), com sub
//   'modelos'. Só existe quando o id passa no isValidLeadId e não vem segmento
//   depois dele; senão a chave nem aparece e a tela abre a lista (subUnknown).
//   Como o leadId, é o id cru do documento e nunca vai para o Sentry nem para o
//   título da aba.
export function parseAppPath(pathname) {
  const out = {
    pathname: typeof pathname === 'string' ? pathname : '',
    tenantSlug: null, screen: null, leadId: null, superTab: null, rest: [], unknown: false,
    // Sub-tela: id interno quando o segmento existe na tabela da tela, e
    // subUnknown quando veio segmento que ela não conhece.
    sub: null, subUnknown: false,
  };
  const segs = rawSegments(pathname).map(decodeSegment);
  if (segs.length === 0) return out;
  const first = lower(segs[0]);
  if (first !== null && TENANT_SLUG_READ_RE.test(first) && !isReservedTenantSlug(first)) {
    // O apelido do endereço vira o id: daqui para dentro só existe o id.
    out.tenantSlug = idDaAcademia(first);
    if (segs.length === 1) {
      out.screen = HOME_SCREEN;
      return out;
    }
    readScreen(segs.slice(1), out);
    return out;
  }
  readScreen(segs, out);
  return out;
}

const encode = (s) => {
  try { return encodeURIComponent(s); } catch { return null; }
};

// hrefFor('stronix-crm-app', 'kanban') → '/stronix-crm-app/pipeline'.
// Aceita qualquer academia não vazia, com encode, para o link nunca sair
// quebrado; academia com id fora do formato de leitura fica sempre no
// Operacional, porque o endereço não relê o id (hoje nenhuma está nesse caso,
// e a validação do tenantSlug.js impede criar outra). null quando não dá para
// montar (sem academia, ficha sem id válido): quem chama não navega. Tela
// desconhecida vira a inicial.
export function hrefFor(tenantId, screen, opts = {}) {
  const { leadId, superTab, sub, modelId, profId, pessoaId, pessoaAba, trilhaId, trilhaAba, modeloContratoId } = opts || {};
  if (typeof tenantId !== 'string' || tenantId === '') return null;
  const t = encode(enderecoDaAcademia(tenantId));
  if (t === null) return null;
  const base = `/${t}`;
  // O Operacional tem dois endereços. O link dele é o explícito, porque com o
  // Início o endereço curto da academia leva ao Início.
  if (!own(SCREENS, screen) || screen === HOME_SCREEN) return base;
  // Sub-tela fora da tabela some do endereço e a tela abre no padrão dela, do
  // mesmo jeito que a subaba do super-admin cai em visao-geral.
  const subs = SCREENS[screen].subs;
  const trecho = subs && own(subs, sub) ? `/${subs[sub]}` : '';
  if (screen === 'ficha') {
    const id = isValidLeadId(leadId) ? encode(leadId) : null;
    return id === null ? null : `${base}/ficha/${id}${trecho}`;
  }
  if (screen === 'superadmin') {
    return `${base}/super-admin/${own(SUPER_TABS, superTab) ? SUPER_TABS[superTab] : SUPER_TABS.overview}`;
  }
  if (screen === 'professorPerfil') {
    const id = isValidLeadId(profId) ? encode(profId) : null;
    return id === null ? null : `${base}/carreira/professor/${id}${trecho}`;
  }
  if (screen === 'consultorPerfil') {
    const id = isValidLeadId(profId) ? encode(profId) : null;
    return id === null ? null : `${base}/carreira/consultor/${id}${trecho}`;
  }
  if (screen === 'settings' && sub === 'carreira') {
    // Id que não serve cai na lista das trilhas, como o modelo de rotina.
    const tid = isValidLeadId(trilhaId) ? encode(trilhaId) : null;
    if (tid !== null) return `${base}/configuracoes/carreira/${tid}${TRILHA_ABAS.includes(trilhaAba) ? `/${trilhaAba}` : ''}`;
  }
  if (screen === 'settings' && sub === 'modelosContrato') {
    const mid = isValidLeadId(modeloContratoId) ? encode(modeloContratoId) : null;
    if (mid !== null) return `${base}/configuracoes/${SETTINGS_SECTIONS.modelosContrato}/${mid}`;
  }
  if (screen === 'rotinas') {
    // Como na ficha: id aceito pelo isValidLeadId que o encode recusa (metade de
    // um emoji) cai na lista, nunca em /rotinas/modelos/null.
    const mid = isValidLeadId(modelId) ? encode(modelId) : null;
    if (mid !== null) return `${base}/rotinas/modelos/${mid}`;
  }
  if (screen === 'settings' && sub === 'team') {
    const pid = isValidLeadId(pessoaId) ? encode(pessoaId) : null;
    if (pid !== null) {
      const aba = own(PESSOA_ABAS, pessoaAba) && PESSOA_ABAS[pessoaAba] ? `/${PESSOA_ABAS[pessoaAba]}` : '';
      return `${base}/configuracoes/${SETTINGS_SECTIONS.team}/${pid}${aba}`;
    }
  }
  return `${base}/${SCREENS[screen].segs.join('/')}${trecho}`;
}

// O Voltar da ficha só volta pelo navegador quando há tela do app antes dela
// nesta aba. Quem diz isso é o idx que o React Router grava em
// window.history.state: 0 na primeira entrada da aba, +1 a cada push, igual no
// replace. location.key não serve, porque o replace da correção de endereço
// troca a key e mantém o idx. O routes.test.js trava esse contrato na versão
// instalada do react-router.
export function canGoBackInApp(historyState) {
  return Number.isInteger(historyState?.idx) && historyState.idx > 0;
}

// Quem pode ver cada tela. Primeiro a lista do papel (canOpenScreen, em
// acesso.js: o professor só abre a Meta diária, Clientes e a ficha), depois o
// módulo, a permissão da tela (perm, can em acesso.js) e as travas de gestor e
// de super-admin. Tela sem trava, e id que não é tela,
// passam.
export function canAccess(screen, appUser) {
  if (!own(SCREENS, screen)) return true;
  const def = SCREENS[screen];
  // A Loja da Gestão vai pela permissão, como as Configurações: quem não atende
  // leads mas configura a nota fiscal também entra.
  if (def.loja && lojaDaGestao(appUser)) return true;
  if (!canOpenScreen(appUser, screen, def)) return false;
  if (def.loja && !temLoja(appUser)) return false;
  if (def.modulo && !hasModule(appUser?.tenantModules, def.modulo)) return false;
  if (def.moduloDoProfessor && soDaAula(appUser) && !hasModule(appUser?.tenantModules, def.moduloDoProfessor)) return false;
  if (screen === 'professorPerfil' && !soDaAula(appUser)) return can(appUser, ACTIONS.CARREIRA_EQUIPE);
  // O consultor abre o próprio perfil (o accessRedirect leva ao dele); quem tem
  // a carreira da equipe abre qualquer um.
  if (screen === 'consultorPerfil') return can(appUser, ACTIONS.CARREIRA_EQUIPE) || isMetaParticipant(appUser);
  // Sem usuário a trava não recusa: quem decide o login é o routeDecision.
  if (def.perm && appUser && !can(appUser, def.perm)) return false;
  // Configurações abre com qualquer permissão de seção; cada seção confere a
  // dela no trilho (settingsRail.js).
  if (def.cfg) return podeConfigurar(appUser);
  if (def.gestor) return isGestor(appUser);
  if (def.superAdmin) return appUser?.superAdmin === true;
  return true;
}

// Tela inicial da sessão, para onde vai quem abre um endereço que não pode
// ver. A Visão geral para quem a abre; a Meta diária para o professor, que não
// a abre (docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md).
// Com o Stronix 2.0, a inicial de todos é o Início (spec 2026-11-29-inicio).
export function homeScreenFor(appUser) {
  if (canAccess('inicio', appUser)) return 'inicio';
  return canAccess(HOME_SCREEN, appUser) ? HOME_SCREEN : 'dailyGoal';
}

// O aviso de endereço desconhecido diz para onde a pessoa foi.
const NAO_ENCONTRADA = Object.freeze({ inicio: 'nao-encontrada-inicio', dailyGoal: 'nao-encontrada-meta' });
const notFoundNotice = (appUser) => NAO_ENCONTRADA[homeScreenFor(appUser)] || 'nao-encontrada';

// Avisos da troca de endereço. O App mostra com toast.warning.
export const ROUTE_NOTICES = Object.freeze({
  'so-gestor': 'Essa tela é só do gestor.',
  'nao-liberada': 'Essa tela não está liberada para o seu acesso.',
  'nao-encontrada': 'Não achamos essa tela. Abrimos o Operacional.',
  'nao-encontrada-meta': 'Não achamos essa tela. Abrimos a Meta diária.',
  'nao-encontrada-inicio': 'Não achamos essa tela. Abrimos o Início.',
});

const OK = Object.freeze({ kind: 'ok' });

// `path` é sempre um caminho limpo, que começa com uma barra só (o navigate do
// React Router recusa //host como destino externo). O alvo é a tela que o App
// desenha já neste render, antes de o endereço trocar.
function redirectTo(path, { search = '', notice = null } = {}) {
  const r = parseAppPath(path);
  // O `sub` vai no alvo junto com a tela: sem ele, a correção de academia
  // desenharia a seção padrão por um render antes de saltar para a certa.
  return { kind: 'redirect', to: path + search, target: { screen: r.screen, leadId: r.leadId, superTab: r.superTab, sub: r.sub, ...(r.modelId ? { modelId: r.modelId } : {}), ...(r.profId ? { profId: r.profId } : {}), ...(r.pessoaId ? { pessoaId: r.pessoaId, pessoaAba: r.pessoaAba } : {}), ...(r.trilhaId ? { trilhaId: r.trilhaId, trilhaAba: r.trilhaAba } : {}), ...(r.modeloContratoId ? { modeloContratoId: r.modeloContratoId } : {}) }, notice };
}

const joinPath = (base, raw) => (raw.length ? `${base}/${raw.join('/')}` : base);

// Aviso de quem não pode ver a tela. O super-admin some em silêncio, como
// sempre; a tela fora da lista do papel não está liberada; a de gestor é só do
// gestor.
function blockedNotice(screen, appUser) {
  const def = SCREENS[screen];
  if (def.superAdmin) return null;
  if (!canOpenScreen(appUser, screen, def)) return 'nao-liberada';
  // Sem o módulo, a tela não existe para a academia (spec 2026-11-24): o aviso é
  // o de endereço desconhecido.
  if (def.modulo && !hasModule(appUser?.tenantModules, def.modulo)) return notFoundNotice(appUser);
  // Com o perfil de acesso gravado, a tela é do perfil, não do gestor. Sem ele,
  // quem esbarra numa tela do catálogo esbarrou no que era só do gestor. Quem
  // não atende leads nunca teve essas telas: não estão liberadas.
  if (def.loja) return 'nao-liberada';
  const doPerfil = Boolean(appUser?.acesso) || (Boolean(appUser) && !atendeLeads(appUser));
  if (def.perm && !can(appUser, def.perm)) return doPerfil ? 'nao-liberada' : 'so-gestor';
  if (def.cfg && !podeConfigurar(appUser)) return doPerfil ? 'nao-liberada' : 'so-gestor';
  return def.gestor || screen === 'professorPerfil' || screen === 'consultorPerfil' ? 'so-gestor' : null;
}

// Regras 6, 7 e 8, sobre um endereço que já é da academia da sessão. A trava de
// tela vem antes da sub-tela: quem não pode ver a tela vai para a inicial com
// aviso, e não para a tela-mãe de uma seção que ele não abriria.
function accessRedirect(route, appUser, home, { tenantId = null, search = '' } = {}) {
  // Com o Início, o endereço curto da academia (onde o login e o Sair caem)
  // leva a ele, sem aviso. O Operacional continua em /visao-geral/operacional.
  if (route.screen === HOME_SCREEN && homeScreenFor(appUser) === 'inicio') return redirectTo(home);
  if (route.screen && !canAccess(route.screen, appUser)) {
    // O endereço curto /<academia> não é tela pedida: é onde o login e o Sair
    // caem. Quem não abre a Visão geral vai para a tela inicial dele sem aviso.
    if (route.screen === HOME_SCREEN) return redirectTo(home);
    return redirectTo(home, { notice: blockedNotice(route.screen, appUser) });
  }
  // O endereço antigo das metas leva à trilha Professor em Configurações →
  // Plano de carreira. Depois da trava de tela: sem o módulo, ou sem ser
  // gestor, o aviso é o da tela Professores.
  if (route.metasAntigas) {
    const destino = hrefFor(tenantId, 'settings', { sub: 'carreira', trilhaId: 'professor' });
    if (destino) return redirectTo(destino);
  }
  // As pesquisas que moravam na Carreira, depois da trava da tela nova.
  if (route.pesquisasAntigas) {
    const destino = hrefFor(tenantId, 'pesquisas', { sub: 'todas' });
    if (destino) return redirectTo(destino);
  }
  // Na Gestão, o perfil da academia e o plano são páginas das Configurações.
  if ((route.screen === 'profile' || route.screen === 'billing') && hasModule(appUser?.tenantModules, MODULES.FALTOSOS)) {
    const destino = hrefFor(tenantId, 'settings', { sub: route.screen });
    if (destino) return redirectTo(destino);
  }
  // Clientes bloqueados saiu do menu (Johnny, 25/12/2026): o endereço de antes
  // leva ao relatório, com a trava dos Relatórios.
  if (route.screen === 'clientesBloqueados') {
    const destino = hrefFor(tenantId, 'relatorios', { sub: 'bloqueados' });
    if (destino) return redirectTo(destino);
  }
  // O professor abre só o próprio perfil: o de outro leva ao dele, na mesma
  // aba, com o aviso de tela não liberada (spec 2026-11-24); sem cadastro de
  // professor ligado, não há perfil para abrir. Quem tem a carreira da equipe
  // (a coordenação que também dá aula) abre o de qualquer um.
  if (route.screen === 'professorPerfil' && soDaAula(appUser) && !can(appUser, ACTIONS.CARREIRA_EQUIPE)) {
    const dele = hrefFor(tenantId, 'professorPerfil', { profId: appUser.professorId, sub: route.sub });
    if (!dele) return redirectTo(home, { notice: 'nao-liberada' });
    if (route.profId !== appUser.professorId) return redirectTo(dele, { search, notice: 'nao-liberada' });
  }
  // O consultor abre só o próprio perfil de carreira: o de outro leva ao dele.
  if (route.screen === 'consultorPerfil' && !can(appUser, ACTIONS.CARREIRA_EQUIPE)) {
    const dele = hrefFor(tenantId, 'consultorPerfil', { profId: appUser?.id, sub: route.sub });
    if (!dele) return redirectTo(home, { notice: 'nao-liberada' });
    if (route.profId !== appUser.id) return redirectTo(dele, { search, notice: 'nao-liberada' });
  }
  // O endereço de antes do menu Carreira leva ao novo, com a query, sem aviso.
  if (route.antigo) {
    // Perfil sem id que serve (/professores/perfil) vai para a lista.
    const novo = hrefFor(tenantId, route.screen, { profId: route.profId, sub: route.sub })
      ?? hrefFor(tenantId, 'professores');
    if (novo) return redirectTo(novo, { search });
  }
  if (route.unknown) {
    return redirectTo(home, { notice: notFoundNotice(appUser) });
  }
  // Regra 8: sub-tela desconhecida abre a tela-mãe, com replace e sem aviso.
  // Erro de digitação na seção não pode punir com perda de contexto, e o aviso
  // de "não achamos essa tela" continua só para endereço de tela.
  if (route.subUnknown) {
    // Aba desconhecida da ficha da equipe cai na lista da equipe, não nas Configurações.
    const naEquipe = route.screen === 'settings' && lower(route.rest[0]) === SETTINGS_SECTIONS.team;
    const mae = hrefFor(tenantId, route.screen, { leadId: route.leadId, ...(naEquipe ? { sub: 'team' } : {}) });
    if (mae) return redirectTo(mae, { search });
  }
  return null;
}

// Regra 4, a volta da visualização. Só vale enquanto o endereço ainda é da
// academia que estava assumida, e o caminho guardado é da academia da sessão e
// abre de primeira. Sem isso, o caminho guardado prenderia a pessoa nele.
function returnPathFor(route, appUser, returnTo) {
  const from = returnTo?.fromTenant;
  if (typeof from !== 'string' || from === '' || from === appUser.tenantId) return null;
  if (route.tenantSlug !== from || typeof returnTo.path !== 'string') return null;
  const path = `/${rawSegments(returnTo.path).join('/')}`;
  return routeDecision(parseAppPath(path), appUser).kind === 'ok' ? path : null;
}

// Regra 5: o endereço não é da academia da sessão. Devolve o caminho corrigido,
// ou null quando o endereço já é dela. Os segmentos depois da academia vão
// crus, do jeito que chegaram, para o id da ficha não mudar. `base` é a raiz da
// academia da sessão, em que a tela do endereço é remontada; `home` é a tela
// inicial da sessão, para onde vai o endereço que não tem tela para levar. Só
// para o professor as duas diferem (a inicial dele é a Meta diária), e usar a
// inicial como base faria /pipeline virar /<academia>/meta-diaria/pipeline.
function sessionPathFor(route, tenantId, base, home) {
  const raw = rawSegments(route.pathname);
  if (raw.length === 0) return home;
  if (route.tenantSlug === tenantId) {
    // Mesma academia com outra caixa (/STRONIX/...) ou pelo id quando ela tem
    // apelido (/stronix-crm-app/...): troca só o slug.
    return decodeSegment(raw[0]) === enderecoDaAcademia(tenantId) ? null : joinPath(base, raw.slice(1));
  }
  // Tela sem academia (/pipeline, /ficha/<id>): põe a academia na frente.
  if (route.tenantSlug === null) return route.unknown ? home : joinPath(base, raw);
  // Outra academia: a tela vem junto, a ficha e o super-admin não, porque são
  // dados da outra academia. O modelo de rotina também é dado de lá: a tela
  // Rotinas fica e o id do modelo é largado, então cai na lista da sessão.
  const keepsScreen = route.screen && route.screen !== 'ficha' && route.screen !== 'superadmin';
  if (!keepsScreen) return home;
  if (route.modelId) return joinPath(base, SCREENS[route.screen].segs);
  // A ficha da equipe também é dado de lá: cai na lista da equipe da sessão.
  if (route.pessoaId) return joinPath(base, ['configuracoes', SETTINGS_SECTIONS.team]);
  // A trilha de carreira também é dado de lá: cai na lista das trilhas.
  if (route.trilhaId) return joinPath(base, [...SCREENS.settings.segs, SETTINGS_SECTIONS.carreira]);
  // O modelo de contrato também: cai na lista dos modelos.
  if (route.modeloContratoId) return joinPath(base, [...SCREENS.settings.segs, SETTINGS_SECTIONS.modelosContrato]);
  // O perfil é de alguém da outra academia: cai na lista da sessão.
  if (route.screen === 'professorPerfil' || route.screen === 'consultorPerfil') return joinPath(base, SCREENS.professores.segs);
  return joinPath(base, raw.slice(1));
}

// O que fazer com o endereço atual nesta sessão. Roda a cada render do app
// logado e para na primeira regra que se aplica:
// 1. sem sessão: ok (o login aparece em qualquer endereço e volta para ele);
// 2. super-admin puro: o console só existe em '/';
// 3. sessão assumida ("Acessar como") com o endereço de outra academia: vai
//    para a tela inicial da assumida;
// 4. volta da visualização: vai para o caminho guardado na entrada;
// 5. endereço sem a academia da sessão: corrige o slug, sem aviso;
// 6. tela que a sessão não vê: tela inicial da sessão, com aviso de gestor ou
//    de tela não liberada (o professor); o endereço curto da academia leva o
//    professor à Meta diária sem aviso;
// 7. endereço desconhecido: tela inicial, com aviso;
// 8. sub-tela desconhecida: a tela-mãe, sem aviso.
// A regra 5 já sai com as regras 6, 7 e 8 aplicadas ao endereço corrigido, então
// o destino de todo redirect é aceito de primeira: nada pisca e nada entra em
// laço. Devolve { kind: 'ok' } ou { kind: 'redirect', to, target, notice }.
export function routeDecision(route, appUser, opts = {}) {
  const { search = '', returnTo = null } = opts || {};
  if (!appUser) return OK;
  if (appUser.superAdminOnly) return route.pathname === '/' ? OK : redirectTo('/');
  const tenantId = appUser.tenantId;
  // Raiz da academia (/<academia>), base de toda correção de endereço, e a tela
  // inicial da sessão (homeScreenFor), para onde vai quem não pode ficar.
  const base = hrefFor(tenantId, HOME_SCREEN);
  const home = hrefFor(tenantId, homeScreenFor(appUser));
  // Trava contra laço: academia cujo id não relê como ela mesma (fora do
  // formato ou palavra reservada) não é mandada pelo endereço. Sem isso, o
  // redirect cairia nele mesmo para sempre. Vale para as regras 3 a 8.
  if (!base || !home || parseAppPath(base).tenantSlug !== tenantId) return OK;
  if (appUser.impersonating && route.tenantSlug !== tenantId) return redirectTo(home);
  const back = returnPathFor(route, appUser, returnTo);
  if (back) return redirectTo(back);
  const fixed = sessionPathFor(route, tenantId, base, home);
  const extra = { tenantId, search };
  if (fixed !== null) return accessRedirect(parseAppPath(fixed), appUser, home, extra) ?? redirectTo(fixed, { search });
  return accessRedirect(route, appUser, home, extra) ?? OK;
}

// Voltar da ficha: pelo navegador quando há tela do app antes dela nesta aba;
// senão, troca a entrada por Clientes (cliente) ou Pipeline (lead). Quem não
// abre o Pipeline (o professor) volta da ficha de lead para a tela inicial
// dele, a Meta diária. Sem appUser vale o Pipeline, como sempre.
//
// A tela de origem que o state da navegação carrega (`from`) não entra aqui
// porque o ramo seria código morto: no app logado, state literal só nasce no
// caminho da ficha (o `openProfile` do App.jsx e o `state` do LeadLink); o
// `openProfile` empilha, e no único ramo em que ele faz replace (a mesma ficha
// já aberta) o `profileFrom` é nulo, então o state gravado ali é nulo. Todo
// push soma 1 no idx, então esta função já devolveu 'back' antes de chegar no
// ramo do `from`. Quem garante isso é o app, não a biblioteca: medido na
// 7.18.4 em 23/09/2026, um replace com state na primeira entrada da aba grava
// o state com idx 0. O routes.test.js registra a medição, e quem cobra a forma
// dentro de `src/` é a varredura dos filtros no endereço. Levar o recorte para
// a guia nova é decisão em aberto do Johnny, no risco da ficha aberta em outra
// guia do spec de 2026-09-23.
export function backTarget({ historyState, isClient, tenantId, appUser = null } = {}) {
  if (canGoBackInApp(historyState)) return { type: 'back' };
  if (isClient) return { type: 'replace', href: hrefFor(tenantId, 'clientes') };
  const lista = canAccess('kanban', appUser) ? 'kanban' : homeScreenFor(appUser);
  return { type: 'replace', href: hrefFor(tenantId, lista) };
}

// Chave da tela mostrada, para a key do AppErrorBoundary e para a rolagem.
// /<academia> e /visao-geral/operacional são a mesma tela, o `rest`, a `sub` e a
// subaba do super-admin não trocam a chave (o SuperAdminView não remonta nem
// refaz a busca a cada subaba), outra ficha troca, e o modelo de rotina aberto
// também: ele é tela própria, como a ficha, e a lista de modelos é outra. Assim
// abrir um modelo leva ao topo, o Voltar do navegador devolve a posição da lista
// (scrollActionFor trata chave diferente como outra tela) e o erro de um modelo
// não fica preso na tela quando a pessoa volta.
export function screenKey(route) {
  const screen = route?.screen;
  if (screen === 'ficha') return `ficha:${route.leadId}`;
  if (screen === 'rotinas' && route.modelId) return `rotinas:${route.modelId}`;
  if (screen === 'professorPerfil') return `professorPerfil:${route.profId ?? ''}`;
  if (screen === 'consultorPerfil') return `consultorPerfil:${route.profId ?? ''}`;
  if (screen === HOME_SCREEN || screen === 'dashOperacional') return 'dashOperacional';
  return screen || 'dashboard';
}

// Título da aba do navegador: tela primeiro, para distinguir várias abas.
// Nunca leva nome de lead, porque o histórico do navegador guarda o título.
// `urgent` é a contagem de tarefas urgentes da Meta (metaFoco.urgentCount): só
// um número, entre parênteses, na frente. Zero ou valor que não seja número
// positivo deixa o título como estava.
// `marca` é o nome no fim (nomeDaMarca). Na STRONIX ele já é o nome da academia, que não
// aparece duas vezes.
export function documentTitle({ screen, tenantName, urgent, marca = 'STRONILEAD' } = {}) {
  const parts = [];
  if (own(SCREENS, screen)) parts.push(SCREENS[screen].title);
  if (tenantName && marca !== NOME_DA_STRONIX) parts.push(tenantName);
  parts.push(marca);
  const base = parts.join(' · ');
  const n = typeof urgent === 'number' && Number.isFinite(urgent) ? Math.floor(urgent) : 0;
  return n > 0 ? `(${n > 99 ? '99+' : n}) ${base}` : base;
}

// Molde do endereço para o Sentry: '/:tenant' no lugar da academia e ':leadId'
// no lugar do id da ficha. O `rest` fica de fora. Nunca devolve dado real.
export function routeTemplate(pathname) {
  const r = parseAppPath(pathname);
  if (rawSegments(r.pathname).length === 0) return '/';
  const prefix = r.tenantSlug ? '/:tenant' : '';
  if (r.unknown || !r.screen) return `${prefix}/*`;
  if (r.screen === 'ficha') return `${prefix}/ficha/:leadId`;
  if (r.screen === 'superadmin') return `${prefix}/super-admin/${SUPER_TABS[r.superTab]}`;
  const segs = SCREENS[r.screen].segs;
  return segs.length ? `${prefix}/${segs.join('/')}` : prefix;
}

// Rolagem do container compartilhado. Outra tela por push ou replace: topo.
// Voltar ou avançar para outra tela: devolve a posição daquela entrada. Mesma
// tela, ou a primeira tela da aba: não mexe.
export function scrollActionFor({ navigationType, prevScreenKey, screenKey: key } = {}) {
  if (prevScreenKey == null || prevScreenKey === key) return 'none';
  return navigationType === 'POP' ? 'restore' : 'top';
}
