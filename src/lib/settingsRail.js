// Trilho das Configurações: os destinos da tela, na ordem em que aparecem, e a
// escolha da seção que a tela desenha. Puro de propósito (sem React, sem JSX):
// o id de cada item é também o que vira segmento do endereço, então ele precisa
// existir em SETTINGS_SECTIONS (src/lib/routes.js). Id fora da tabela some do
// endereço calado no hrefFor, o clique leva para a seção padrão e nada reclama.
// Quem cobra esse contrato é o settingsRail.test.js.
//
// O ícone de cada item e de cada grupo mora em
// src/views/settings/settingsRailIcons.js, porque aqui não entra JSX. O que liga
// os dois é o id.

import { SCREENS } from './routes.js';
import { MODULES, hasModule } from './modules.js';
import { ACTIONS, can, isGestor } from './acesso.js';

const P = ACTIONS;

// Grupos do trilho, na ordem da tela, no desenho do mockup A (17/10/2026). O
// `id` do grupo é a chave do resumo (railSummaries) e do ícone. `soAssumida`
// marca o item que só existe na sessão assumida do super console, e `modulo`,
// o que só existe com um módulo da academia. `screen`
// marca o item que leva a OUTRA tela do app (Rotinas): ele fica fora de
// SETTINGS_RAIL_IDS, porque o contrato "todo destino é uma seção da tabela de
// endereços" não vale para ele.
export const SETTINGS_RAIL_GROUPS = Object.freeze([
  { id: 'overview', label: null, items: [{ id: 'overview', label: 'Visão geral', perm: null }] },
  {
    id: 'academia',
    label: 'Academia',
    items: [
      { id: 'profile', label: 'Perfil da academia', perm: null },
      { id: 'billing', label: 'Plano & faturas', perm: null },
    ],
  },
  {
    id: 'equipe',
    label: 'Equipe',
    items: [
      { id: 'team', label: 'Equipe & acessos', perm: P.CFG_EQUIPE },
    ],
  },
  {
    id: 'dia',
    label: 'Dia a dia',
    items: [
      { id: 'pace', label: 'Metas & ritmo', perm: [P.CFG_DIAADIA, P.FALTOSOS_IMPORTAR] },
      { id: 'sched', label: 'Agendamento', perm: P.CFG_DIAADIA },
      { id: 'rotinas', label: 'Rotinas', screen: 'rotinas', perm: P.ROTINAS_MONTAR },
    ],
  },
  {
    id: 'funil',
    label: 'Funil',
    items: [
      { id: 'funnels', label: 'Funis & etapas', perm: P.CFG_CRM },
      { id: 'catalogs', label: 'Catálogos', perm: P.CFG_CRM },
    ],
  },
  { id: 'conexoes', label: 'Conexões', items: [{ id: 'zap', label: 'Stronizap', perm: P.CFG_CONEXOES }] },
  {
    id: 'base',
    label: 'Manutenção da base',
    items: [
      { id: 'transfer', label: 'Transferir carteira', perm: null },
      { id: 'referral-owners', label: 'Indicações sem dono', perm: P.CFG_MANUTENCAO },
      { id: 'import', label: 'Importar clientes', soAssumida: true, perm: P.CFG_MANUTENCAO },
    ],
  },
]);

// O trilho do Stronix 2.0 (spec 2026-11-28-contratos-e-configuracoes, mockup
// A): aberto, sem a Visão geral e sem o Plano & faturas (que continua no menu
// da conta), com o Administrativo e o CRM. O Plano de carreira só existe aqui,
// porque também é do módulo. Os ids dos catálogos são as chaves de CATALOGS da
// CatalogsSection. `novoAte` é o último dia do selo Novo (isNewFeatureOn).
export const SETTINGS_RAIL_GROUPS_2 = Object.freeze([
  { id: 'academia', label: 'Academia', items: [{ id: 'profile', label: 'Perfil da academia', perm: null }] },
  {
    id: 'equipe',
    label: 'Equipe',
    items: [
      { id: 'team', label: 'Equipe & acessos', perm: P.CFG_EQUIPE },
      { id: 'carreira', label: 'Plano de carreira', perm: P.CARREIRA_EQUIPE },
      { id: 'perfis', label: 'Perfis de acesso', novoAte: '2027-01-01', perm: null },
    ],
  },
  {
    id: 'adm',
    label: 'Administrativo',
    items: [
      { id: 'contratos', label: 'Contratos', novoAte: '2026-12-28', perm: P.CFG_CONTRATOS },
      { id: 'modelosContrato', label: 'Modelos de contrato', novoAte: '2027-01-31', perm: P.CFG_CONTRATOS },
      { id: 'modalidades', label: 'Modalidades e unidades', perm: P.CFG_CONTRATOS },
      { id: 'metas', label: 'Metas da academia', perm: P.CFG_METAS },
      { id: 'comissoes', label: 'Comissões', perm: P.CFG_METAS },
      { id: 'financeiro', label: 'Financeiro', perm: P.CFG_CONTRATOS },
    ],
  },
  {
    id: 'crm',
    label: 'CRM',
    items: [
      { id: 'funnels', label: 'Funis & etapas', perm: P.CFG_CRM },
      // O que a equipe precisa preencher no lead e no cliente (Johnny, 27/12/2026).
      // Só do gestor: a regra do Firestore ainda não aceita `cfg.crm` neste documento.
      { id: 'cadastro', label: 'Cadastro obrigatório', novoAte: '2027-01-31', perm: null },
      { id: 'tags', label: 'Etiquetas', perm: P.CFG_CRM },
      { id: 'sources', label: 'Origens', perm: P.CFG_CRM },
      { id: 'loss', label: 'Motivos de perda', perm: P.CFG_CRM },
      { id: 'dores', label: 'Dores', perm: P.CFG_CRM },
    ],
  },
  {
    id: 'dia',
    label: 'Dia a dia',
    items: [
      { id: 'pace', label: 'Metas & ritmo', perm: [P.CFG_DIAADIA, P.FALTOSOS_IMPORTAR] },
      { id: 'rotinas', label: 'Rotinas', screen: 'rotinas', perm: P.ROTINAS_MONTAR },
    ],
  },
  { id: 'conexoes', label: 'Conexões', items: [{ id: 'zap', label: 'Stronizap', perm: P.CFG_CONEXOES }, { id: 'catraca', label: 'Catraca', perm: P.CFG_CONEXOES }, { id: 'coach', label: 'STRONIX Coach', perm: P.CFG_CONEXOES }, { id: 'tv', label: 'STRONIX TV', perm: P.CFG_CONEXOES }, { id: 'pay', label: 'STRONIX Pay', perm: P.CFG_CONEXOES }] },
  {
    id: 'base',
    label: 'Manutenção da base',
    items: [
      { id: 'transfer', label: 'Transferir carteira', perm: null },
      { id: 'referral-owners', label: 'Indicações sem dono', perm: P.CFG_MANUTENCAO },
      { id: 'import', label: 'Importar clientes', soAssumida: true, perm: P.CFG_MANUTENCAO },
    ],
  },
]);

// Endereços antigos com o módulo: abrem a seção nova sem reescrever o
// endereço, que se acerta no primeiro clique do trilho.
const LEGADO_2 = Object.freeze({ overview: 'team', catalogs: 'tags', sched: 'modalidades' });
// Seção que continua abrindo com o módulo, mas fora do trilho.
const FORA_DO_TRILHO_2 = Object.freeze(['billing']);

// A academia tem o Stronix 2.0 (chave faltosos), que troca a tabela do trilho.
export const temStronix2 = (modules) => hasModule(modules, MODULES.FALTOSOS);

// Os destinos que são seção desta tela, das duas tabelas e sem repetir, para o
// teste de contrato com a tabela de endereços. Item de outra tela (`screen`)
// fica de fora.
export const SETTINGS_RAIL_IDS = Object.freeze([...new Set(
  [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2].flatMap((g) => g.items.filter((i) => !i.screen).map((i) => i.id)),
)]);

// A seção de quem abre /configuracoes sem seção. Sai da tabela de endereços
// para não existirem duas verdades: mudar o subPadrao lá muda o destino daqui
// junto.
export const SETTINGS_DEFAULT_SECTION = SCREENS.settings.subPadrao;

// O item vale nesta sessão: Importar clientes só na sessão assumida do super
// console (spec 2026-09-03), o item com `modulo` só com o módulo e, com
// `appUser`, só o item da permissão de quem abre (perfis de acesso, PR 4b:
// `perm` null é só do gestor). Sem `appUser` vale o trilho do gestor.
export function itemPermitido(item, appUser) {
  if (!appUser || isGestor(appUser)) return true;
  if (!item.perm) return false;
  return [].concat(item.perm).some((p) => can(appUser, p));
}
const itemVale = (item, canImport, modules, appUser) => (!item.soAssumida || canImport)
  && (!item.modulo || hasModule(modules, item.modulo))
  && itemPermitido(item, appUser);

// Trilho desta sessão, com os itens que valem. `modules` é a lista da academia
// (appUser.tenantModules): com o Stronix 2.0 vale a tabela nova.
export function settingsRailGroups(canImport, modules = [], appUser = null) {
  const base = temStronix2(modules) ? SETTINGS_RAIL_GROUPS_2 : SETTINGS_RAIL_GROUPS;
  if (base.every((g) => g.items.every((it) => itemVale(it, canImport, modules, appUser)))) return base;
  return base
    .map((g) => ({ ...g, items: g.items.filter((it) => itemVale(it, canImport, modules, appUser)) }))
    .filter((g) => g.items.length > 0);
}

// Seção que a tela realmente desenha. O endereço pede uma seção, mas Importar
// clientes só existe na sessão assumida e as seções do Stronix 2.0 só com o
// módulo: sem isso, o lado direito ficaria em branco. Seção fora do trilho
// desta sessão cai na seção padrão, do mesmo jeito calado que uma sub-tela
// desconhecida cai na tela-mãe. Com o módulo, os endereços antigos (LEGADO_2)
// abrem a seção nova e o Plano & faturas abre fora do trilho. O endereço não é
// reescrito: ele se acerta no primeiro clique do trilho.
export function settingsSection(section, canImport, modules = [], appUser = null) {
  const dois = temStronix2(modules);
  const pedida = dois ? (LEGADO_2[section] || section) : section;
  const gestor = !appUser || isGestor(appUser);
  if (dois && gestor && FORA_DO_TRILHO_2.includes(pedida)) return pedida;
  const secoes = settingsRailGroups(canImport, modules, appUser).flatMap((g) => g.items.filter((it) => !it.screen).map((it) => it.id));
  if (secoes.includes(pedida)) return pedida;
  // Quem não é gestor cai na primeira seção que pode abrir.
  return gestor || secoes.includes(SETTINGS_DEFAULT_SECTION) ? SETTINGS_DEFAULT_SECTION : (secoes[0] ?? SETTINGS_DEFAULT_SECTION);
}

// Busca do trilho aberto: pelo nome do item ou do grupo (o grupo achado traz
// todos os itens), sem acento e sem caixa. Grupo sem item achado some.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
export function filtrarTrilho(groups, termo) {
  const t = semAcento(termo);
  if (!t) return groups;
  return groups
    .map((g) => (semAcento(g.label).includes(t) ? g : { ...g, items: g.items.filter((it) => semAcento(it.label).includes(t)) }))
    .filter((g) => g.items.length > 0);
}
