// As contas da tela de um perfil de acesso (perfis livres, PR 2; mockup
// polido da proposta https://claude.ai/artifact/4sgEnnXibbgSabPzq3Pi64): o
// mapa das áreas em grupos, o estado de cada uma, o resumo do topo, o que
// mudou desde o último salvar, a comparação com outro perfil e os pontos de
// partida do perfil novo. Puro: só importa acesso.js e perfis.js.
import { ACTIONS, AREAS, PERFIS_FABRICA, metasDoPerfil } from './acesso.js';
import { nivelDaArea } from './perfis.js';

// O STRONIX Coach entra no mapa como uma área a mais, mas não tem permissão do
// catálogo: é o `coach` do perfil.
export const AREA_COACH = 'coach';

export const GRUPOS_DE_AREAS = Object.freeze([
  ['Vendas e dinheiro', ['visao', 'leads', 'contratos', 'financeiro', 'pagar', 'relatorios']],
  ['Alunos e aulas', ['clientes', 'agenda', AREA_COACH]],
  ['Equipe e academia', ['meta', 'carreira', 'mensagens', 'feed', 'pesquisas', 'clube', 'config']],
]);

// O que a área cobre, em uma frase, e o nome que ela tem no menu.
export const SOBRE_A_AREA = Object.freeze({
  visao: ['Os painéis Operacional, CRM e Gerencial.', 'Visão geral'],
  leads: ['Pipeline, Todos os leads, Aulas e Visitas. Aqui também se decide se a pessoa fica com leads.', 'Pipeline e Leads'],
  clientes: ['A lista de Clientes e a ficha de cada um.', 'Clientes'],
  contratos: ['Vender, renovar, trancar, cancelar e lançar freepass, na ficha do cliente.', 'Contratos'],
  financeiro: ['A tela Financeiro e a aba Financeiro da ficha.', 'Financeiro'],
  pagar: ['As contas da academia: lançar, pagar e cancelar. Fica dentro da tela Financeiro, então a pessoa também precisa dela.', 'Contas a pagar'],
  meta: ['Ver a Meta diária de outra pessoa e montar as rotinas da equipe.', 'Rotinas'],
  relatorios: ['Os relatórios de leads.', 'Relatórios'],
  carreira: ['O plano de carreira, o perfil de cada pessoa da equipe e a importação dos faltosos.', 'Carreira'],
  agenda: ['Agenda diária, Grade de horários e Ocupação.', 'Agenda'],
  mensagens: ['As mensagens automáticas aos alunos, por app, WhatsApp e e-mail.', 'Automações'],
  feed: ['As postagens no Feed do app do aluno e os comentários dos alunos.', 'Feed'],
  pesquisas: ['As pesquisas com os alunos: a nota da academia, a de cada professor e os comentários, com o nome de quem escreveu. O menu só aparece com as Pesquisas ligadas na Loja.', 'Pesquisas'],
  clube: ['O Clube de recompensas do app do aluno: entregar os prêmios na recepção e montar os prêmios e as regras. O menu só aparece com o Clube ligado na Loja.', 'Clube'],
  config: ['As seções de Configurações, uma por uma.', 'Configurações'],
  [AREA_COACH]: ['O papel da pessoa no STRONIX Coach, o sistema de treino.', 'STRONIX Coach'],
});

// O papel no STRONIX Coach: [valor, nome, o que faz].
export const COACH_OPCOES = Object.freeze([
  ['off', 'Sem acesso', 'Não entra no STRONIX Coach.'],
  ['professor', 'Professor', 'Abre em Meus alunos e monta e edita o treino de qualquer aluno.'],
  ['coordenacao', 'Coordenação', 'Também troca o professor do aluno.'],
]);
export const nomeDoCoach = (coach) => (COACH_OPCOES.find(([v]) => v === coach) || COACH_OPCOES[0])[1];

const porId = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const areaDoMapa = (id) => (id === AREA_COACH
  ? { id: AREA_COACH, nome: 'STRONIX Coach', telas: [], acoes: [], alcance: false, coach: true }
  : porId[id] || null);
export const IDS_DO_MAPA = Object.freeze(GRUPOS_DE_AREAS.flatMap(([, ids]) => ids));

// O que se liga e desliga uma a uma na área: as ações ou, na Visão geral (que
// não tem ação), os painéis.
export const itensDaArea = (area) => (area.acoes.length ? area.acoes : area.telas);

// O nível da área no perfil: 'off', 'view' ou 'edit'. O Coach está ligado com
// qualquer papel.
export function nivelNoPerfil(area, r) {
  if (area.coach) return r.coach && r.coach !== 'off' ? 'edit' : 'off';
  return nivelDaArea(r.permissoes, area);
}

// O selo da área no mapa: { nivel, texto }. Nunca só a cor: a tela junta o
// ícone e o texto.
export function seloDaArea(area, r) {
  const nivel = nivelNoPerfil(area, r);
  if (area.coach) return { nivel, texto: nomeDoCoach(r.coach) };
  if (nivel === 'off') return { nivel, texto: 'Desligada' };
  if (nivel === 'view' && area.acoes.length) return { nivel, texto: 'Só vê' };
  const itens = itensDaArea(area);
  if (itens.length <= 1) return { nivel: 'edit', texto: 'Ligada' };
  const n = itens.filter((p) => r.permissoes.includes(p)).length;
  return { nivel: 'edit', texto: `${n} de ${itens.length}` };
}

// O que a pessoa vê no menu com este perfil, na ordem do menu. `soVe` marca a
// tela que abre sem os botões de ação.
export function menuDoPerfil(r) {
  const tem = (p) => r.permissoes.includes(p);
  const itens = [['Início', false]];
  if (r.meta !== 'nenhuma' || tem(ACTIONS.META_VER_OUTROS)) itens.push(['Meta diária', false]);
  const comTela = ['visao', 'leads', 'clientes', 'financeiro', 'relatorios'];
  for (const id of comTela) {
    const area = porId[id];
    const nivel = nivelDaArea(r.permissoes, area);
    if (nivel !== 'off') itens.push([SOBRE_A_AREA[id][1], nivel === 'view' && area.acoes.length > 0]);
  }
  if (tem(ACTIONS.TELA_AGENDA)) itens.push(['Agenda', !tem(ACTIONS.AGENDA_MARCAR) && !tem(ACTIONS.AGENDA_FIXO)]);
  if (tem(ACTIONS.AGENDA_GRADE)) itens.push(['Grade de horários', false]);
  if (tem(ACTIONS.TELA_OCUPACAO)) itens.push(['Ocupação', false]);
  if (tem(ACTIONS.ROTINAS_MONTAR)) itens.push(['Rotinas', false]);
  if (tem(ACTIONS.CARREIRA_EQUIPE)) itens.push(['Carreira', false]);
  if (tem(ACTIONS.MENSAGENS_MONTAR)) itens.push(['Automações', false]);
  if (tem(ACTIONS.FEED_POSTAR)) itens.push(['Feed', false]);
  if (porId.config.acoes.some(tem) || tem(ACTIONS.CARREIRA_EQUIPE) || tem(ACTIONS.FALTOSOS_IMPORTAR)) itens.push(['Configurações', false]);
  return itens.map(([nome, soVe]) => ({ nome, soVe }));
}

// O resumo do topo do editor.
export function resumoDoPerfil(r) {
  const ligadas = IDS_DO_MAPA.filter((id) => nivelNoPerfil(areaDoMapa(id), r) !== 'off').length;
  return {
    ligadas,
    total: IDS_DO_MAPA.length,
    atende: r.atende !== false,
    soOsDele: Object.values(r.alcance || {}).includes('meu'),
    coach: nomeDoCoach(r.coach),
  };
}

export const pessoasTexto = (n) => (n === 1 ? '1 pessoa' : `${n} pessoas`);

// O perfil em uma linha, na lista e embaixo do nome.
export function fraseDoPerfil(r) {
  const { ligadas, total, atende, coach } = resumoDoPerfil(r);
  const areas = ligadas === 0 ? 'Nenhuma área ligada' : `${ligadas} de ${total} áreas`;
  return [areas, atende && 'atende leads', r.coach && r.coach !== 'off' && `${coach} no Coach`].filter(Boolean).join(', ');
}

// O perfil pedido no endereço, ainda sem conferir se existe: a casca das
// Configurações precisa saber que há um aberto antes de os perfis chegarem.
export const PERFIL_NOVO = 'novo';

const idsDaArea = (area) => [...area.telas, ...area.acoes];

// As áreas em que o rascunho difere de `base`: as permissões da área, o
// Atende leads (na área de leads) e o papel no Coach.
export function areasMudadas(r, base) {
  if (!base) return [];
  return IDS_DO_MAPA.filter((id) => {
    const area = areaDoMapa(id);
    if (area.coach) return (r.coach || 'off') !== (base.coach || 'off');
    if (id === 'leads' && (r.atende !== false) !== (base.atende !== false)) return true;
    const alc = (x) => (x.alcance?.[id] === 'meu' ? 'meu' : 'tudo');
    if (area.alcance && alc(r) !== alc(base)) return true;
    return idsDaArea(area).some((p) => r.permissoes.includes(p) !== base.permissoes.includes(p));
  });
}

// A diferença de uma área contra o perfil comparado: { mais, menos, outro }
// (`outro` é o Atende leads ou o papel no Coach diferente).
export function diferencaDaArea(area, r, cmp) {
  if (!cmp) return { mais: 0, menos: 0, outro: false };
  if (area.coach) return { mais: 0, menos: 0, outro: (r.coach || 'off') !== (cmp.coach || 'off') };
  const ids = idsDaArea(area);
  return {
    mais: ids.filter((p) => r.permissoes.includes(p) && !cmp.permissoes.includes(p)).length,
    menos: ids.filter((p) => !r.permissoes.includes(p) && cmp.permissoes.includes(p)).length,
    outro: area.id === 'leads' && (r.atende !== false) !== (cmp.atende !== false),
  };
}

// A Meta diária de cada perfil: a frase da lista e o que aparece nela hoje. A do
// Coordenador ainda mora no STRONIX Coach, e a do Professor não tem aqui os
// treinos nem as mensagens dos alunos (etapas 2 e 3 do plano de 31/12/2026).
export const SOBRE_A_META = Object.freeze({
  gestor: { frase: 'Meta dos leads dele, e vê a de cada pessoa', itens: [] },
  consultor: {
    frase: 'Meta de vendas: leads, visitas, aulas, renovações e vencidos',
    itens: ['Visitas e aulas de hoje', 'Leads novos', 'Contatos de hoje e atrasados', 'Renovações', 'Contratos vencidos'],
  },
  coordenador: {
    frase: 'Meta da coordenação, por enquanto no STRONIX Coach',
    itens: ['Querem cancelar', 'Renovações, até 60 dias antes', 'Contratos vencidos', 'Avaliações físicas', 'Equipe'],
    nota: 'Por enquanto, essa Meta aparece no STRONIX Coach.',
  },
  professor: {
    frase: 'Meta da turma: faltosos, em risco e aulas experimentais do dia',
    itens: ['Faltosos', 'Em risco', 'Aulas experimentais do dia'],
    nota: 'Os treinos e as mensagens dos alunos, por enquanto, ficam no STRONIX Coach.',
  },
  nenhuma: { frase: 'Sem Meta diária', itens: [] },
});
export const NOMES_DAS_METAS = Object.freeze({
  nenhuma: 'Nenhuma', consultor: 'Consultor', coordenador: 'Coordenador', professor: 'Professor',
});

// O rascunho com a Meta que o Atende leads permite: quem atende segue a do
// Consultor, e quem deixa de atender fica sem nenhuma até o gestor escolher.
export function comMetaPossivel(r) {
  const opcoes = metasDoPerfil(r.atende !== false);
  return opcoes.includes(r.meta) ? r : { ...r, meta: opcoes[0] };
}

// Pontos de partida do perfil novo ("Começar de"): os fixos e a Recepção, que é
// uma sugestão. O perfil nasce com o nome que o gestor der e fica todo editável.
// A Recepção não cadastra lead, porque o lead nasce com quem cadastra como dono
// e ela não atende leads.
export const MODELOS_DE_PERFIL = Object.freeze([
  ...Object.values(PERFIS_FABRICA).map(({ id, nome, atende, coach, meta, permissoes }) => ({
    id, nome, atende, coach, meta, permissoes: [...permissoes], alcance: {},
  })),
  {
    id: 'recepcao', nome: 'Recepção', atende: false, coach: 'off', meta: 'nenhuma',
    permissoes: [
      ACTIONS.TELA_LEADS,
      ACTIONS.TELA_CLIENTES, ACTIONS.CADASTRO_EDITAR,
      ACTIONS.CONTRATO_EDITAR, ACTIONS.FREEPASS_LANCAR,
      ACTIONS.TELA_FINANCEIRO, ACTIONS.FIN_RECEBER, ACTIONS.FIN_VENCIMENTO,
      ACTIONS.TELA_AGENDA, ACTIONS.AGENDA_MARCAR, ACTIONS.AGENDA_FIXO,
    ],
    alcance: {},
  },
]);

