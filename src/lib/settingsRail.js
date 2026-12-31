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
      { id: 'import', label: 'Importar clientes', soAssumida: true, perm: P.CFG_MANUTENCAO },
    ],
  },
]);

// A organização das Configurações da STRONIX Gestão (aprovada pelo Johnny em
// 27/12/2026, desenho https://claude.ai/artifact/FGC2xzEaBJdbUNAw2Y66yG): cinco
// grupos, um por vez na entrada. `frase` diz o que a página tem e `busca`, as
// outras palavras por que ela é procurada. `abas` são as seções que uma página
// só reúne (as Listas do cadastro), cada uma com o endereço dela. `novoAte` é o
// último dia do selo Novo (isNewFeatureOn).
export const SETTINGS_RAIL_GROUPS_2 = Object.freeze([
  {
    id: 'academia',
    label: 'Academia',
    assunto: 'laranja',
    items: [
      { id: 'profile', label: 'Dados da academia', frase: 'Nome, CNPJ, endereço e contato', busca: 'perfil telefone responsável razão social', perm: null },
      { id: 'logo', label: 'Logo e cor', frase: 'O que o aluno vê nos links e nos recibos', busca: 'identidade visual marca', perm: null },
      { id: 'modalidades', label: 'Modalidades e unidades', frase: 'O que a academia oferece e onde', busca: 'pilates funcional musculação agenda local', perm: P.CFG_CONTRATOS },
      { id: 'financeiro', label: 'Cobrança e taxas', frase: 'Multa, juros, bloqueio e maquininha', busca: 'financeiro inadimplência tolerância cartão nota fiscal parcela atrasada', perm: P.CFG_CONTRATOS },
    ],
  },
  {
    id: 'equipe',
    label: 'Equipe',
    assunto: 'roxo',
    items: [
      { id: 'team', label: 'Pessoas', frase: 'Cadastro e acesso de cada um', busca: 'equipe acessos login senha convite professor consultor', perm: P.CFG_EQUIPE },
      { id: 'perfis', label: 'Perfis de acesso', frase: 'O que cada pessoa vê, faz e recebe na Meta diária', busca: 'permissões gestor consultor professor recepção coordenação coordenador', novoAte: '2027-01-01', perm: null },
      { id: 'carreira', label: 'Plano de carreira', frase: 'Níveis e metas para crescer', busca: 'trilhas júnior pleno sênior estagiário', perm: P.CARREIRA_EQUIPE },
      { id: 'rotinas', label: 'Rotinas', frase: 'Tarefas do dia de cada consultor', busca: 'modelo tarefas', screen: 'rotinas', perm: P.ROTINAS_MONTAR },
      { id: 'transfer', label: 'Transferir carteira', frase: 'Passar leads ou alunos para outra pessoa', busca: 'migrar trocar consultor professor', perm: null },
    ],
  },
  {
    id: 'vendas',
    label: 'Vendas',
    assunto: 'ciano',
    items: [
      { id: 'contratos', label: 'Planos', frase: 'Planos, passes livres e adicionais', busca: 'contratos freepass preço parcelas trancamento recorrente', perm: P.CFG_CONTRATOS },
      { id: 'modelosContrato', label: 'Contrato para assinar', frase: 'O texto que o aluno assina no celular', busca: 'modelos de contrato assinatura', novoAte: '2027-01-31', perm: P.CFG_CONTRATOS },
      { id: 'metas', label: 'Metas', frase: 'O alvo do mês e a parte de cada um', busca: 'faturamento receita supermeta níveis', perm: P.CFG_METAS },
      { id: 'comissoes', label: 'Comissões', frase: 'Quanto cada venda e meta paga', busca: 'prêmio pagamento vendedor', perm: P.CFG_METAS },
    ],
  },
  {
    id: 'crm',
    label: 'Leads e alunos',
    assunto: 'azul',
    items: [
      { id: 'funnels', label: 'Funis e etapas', frase: 'O caminho do lead até a matrícula', busca: 'pipeline crm fases negociação', perm: P.CFG_CRM },
      // O que a equipe precisa preencher no lead e no cliente (Johnny, 27/12/2026).
      // Só do gestor: a regra do Firestore ainda não aceita `cfg.crm` neste documento.
      { id: 'cadastro', label: 'Cadastro obrigatório', frase: 'O que a equipe precisa preencher', busca: 'campos cpf nascimento', novoAte: '2027-01-31', perm: null },
      {
        id: 'sources',
        label: 'Listas do cadastro',
        frase: 'Origens, objetivos, etiquetas e motivos',
        busca: 'catálogos dores motivos de perda tags',
        abas: [['sources', 'Origens'], ['dores', 'Objetivos'], ['tags', 'Etiquetas'], ['loss', 'Motivos']],
        perm: P.CFG_CRM,
      },
      { id: 'pace', label: 'Ritmo do atendimento', frase: 'Dias de meta e quantos contatos por dia', busca: 'metas prospecção atraso crítico', perm: P.CFG_DIAADIA },
      { id: 'renovacao', label: 'Renovação', frase: 'Quando chamar quem está vencendo', busca: 'marcos vencidos tolerância', perm: P.CFG_DIAADIA },
      { id: 'faltas', label: 'Faltas e risco', frase: 'Quando o professor chama quem sumiu', busca: 'faltosos abandono frequência catraca next fit importar planilhas', perm: P.FALTOSOS_IMPORTAR },
      { id: 'import', label: 'Importar clientes', frase: 'Trazer a planilha da academia', busca: 'excel', soAssumida: true, perm: P.CFG_MANUTENCAO },
    ],
  },
  {
    id: 'conexoes',
    label: 'Conexões',
    assunto: 'rosa',
    items: [
      { id: 'zap', label: 'Stronizap', frase: 'WhatsApp e Instagram da equipe', busca: 'chave integração', perm: P.CFG_CONEXOES },
      { id: 'catraca', label: 'Catraca', frase: 'Presença e avisos na recepção', busca: 'computador liberação foto', perm: P.CFG_CONEXOES },
      { id: 'coach', label: 'STRONIX Coach', frase: 'Treino e app do aluno', busca: 'aplicativo', perm: P.CFG_CONEXOES },
      { id: 'tv', label: 'STRONIX TV', frase: 'Telas de reconhecimento na academia', busca: 'televisão aniversário', perm: P.CFG_CONEXOES },
      { id: 'pay', label: 'STRONIX Pay', frase: 'Link de pagamento e cartão todo mês', busca: 'stripe pix recorrente', perm: P.CFG_CONEXOES },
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

// As seções que um item abre: a dele ou, nas Listas do cadastro, uma por aba.
export const secoesDoItem = (item) => (item.abas ? item.abas.map(([id]) => id) : [item.id]);

// Os destinos que são seção desta tela, das duas tabelas e sem repetir, para o
// teste de contrato com a tabela de endereços. Item de outra tela (`screen`)
// fica de fora.
export const SETTINGS_RAIL_IDS = Object.freeze([...new Set(
  [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2].flatMap((g) => g.items.filter((i) => !i.screen).flatMap(secoesDoItem)),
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
  const secoes = settingsRailGroups(canImport, modules, appUser).flatMap((g) => g.items.filter((it) => !it.screen).flatMap(secoesDoItem));
  if (secoes.includes(pedida)) return pedida;
  // Quem não é gestor cai na primeira seção que pode abrir.
  return gestor || secoes.includes(SETTINGS_DEFAULT_SECTION) ? SETTINGS_DEFAULT_SECTION : (secoes[0] ?? SETTINGS_DEFAULT_SECTION);
}

// O item da tabela que abre a seção: o dela ou o que a reúne numa aba.
export const itemDaSecao = (groups, secao) => groups.flatMap((g) => g.items).find((it) => secoesDoItem(it).includes(secao)) ?? null;
export const grupoDaSecao = (groups, secao) => groups.find((g) => g.items.some((it) => secoesDoItem(it).includes(secao))) ?? null;

// Busca da entrada das Configurações da Gestão: olha o nome da página, a frase,
// as abas, o grupo e as outras palavras dela, sem acento e sem caixa. Todas as palavras
// digitadas precisam aparecer. Nome achado vem antes de frase achada.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
export function buscarConfiguracao(groups, termo) {
  const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
  if (!palavras.length) return [];
  const achados = groups.flatMap((g) => g.items.map((item) => {
    const nome = semAcento(item.label);
    const texto = semAcento([item.label, item.frase, item.busca, g.label, ...(item.abas ?? []).map(([, n]) => n)].join(' '));
    if (!palavras.every((p) => texto.includes(p))) return null;
    return { item, grupo: g, noNome: palavras.every((p) => nome.includes(p)) };
  }).filter(Boolean));
  return [...achados.filter((a) => a.noNome), ...achados.filter((a) => !a.noNome)];
}
