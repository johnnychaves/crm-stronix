// Contas dos perfis de acesso que a tela e o servidor dividem (spec
// docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md). O catálogo e
// o `can` moram em acesso.js; aqui fica o que liga o perfil ao cadastro da
// pessoa. Só importa acesso.js, porque a api/ lê este arquivo
// (perfisImports.test.js).
import {
  ROLES, roleOf, AREAS, CATALOGO_IDS, PERFIS_FABRICA, COACH_PAPEIS, permissoesDe, alcanceDe, atendeLeads,
  metasDoPerfil, metaDoPerfil, metaDe,
} from './acesso.js';

export const PERFIS_PATH = 'stronix_perfis';
export const PERFIL_GESTOR = 'gestor';
export const PERFIL_SALVAR_ACTION = 'perfil-salvar';
export const PERFIL_APAGAR_ACTION = 'perfil-apagar';
export const PERFIL_ATRIBUIR_ACTION = 'perfil-atribuir';

const AREAS_COM_ALCANCE = AREAS.filter((a) => a.alcance).map((a) => a.id);

export const PERFIL_MESSAGES = Object.freeze({
  moduloDesligado: 'Os perfis de acesso só existem com o Stronix 2.0.',
  soGestor: 'Só o gestor mexe nos perfis de acesso.',
  naoExiste: 'Esse perfil não existe mais. Atualize a tela.',
  invalido: 'Perfil inválido.',
  tipoFabrica: 'O Atende leads não muda nos perfis fixos.',
  tipoComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de mudar o Atende leads.`,
  apagarFabrica: 'Os perfis fixos não podem ser excluídos. Dá para voltar ao padrão.',
  apagarComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de apagar.`,
  gestorFixo: 'O perfil Gestor não se dá por aqui. O gestor entra por convite.',
  gestorNaoMuda: 'O perfil do gestor não muda por aqui.',
  proprio: 'Você não pode trocar o seu próprio perfil.',
  naoCombina: 'O perfil escolhido não combina com o papel.',
  conviteVencido: 'Este convite não vale mais. Peça um convite novo ao gestor.',
});

// Perfis livres, PR 2: o perfil não diz mais "Vende" ou "Dá aula". Ele tem o
// Atende leads (`atende`) e o papel no STRONIX Coach (`coach`). O papel do
// cadastro (role) passa a ser da pessoa: quem atende leads é consultor; no
// perfil que não atende, professor é quem dá aula (ligado a um professor do
// cadastro) e consultor quem não dá. O documento antigo só tem o `tipo`.
const atendeDoDoc = (dados) => (typeof dados?.atende === 'boolean' ? dados.atende : dados?.tipo !== 'aula');
const coachDoDoc = (dados, atende) => (COACH_PAPEIS.includes(dados?.coach) ? dados.coach : atende ? 'off' : 'professor');

// O papel combina com o perfil? Professor só num perfil que não atende leads
// (quem atende e dá aula chega no PR 3).
export const perfilCombina = (perfil, role) => roleOf({ role }) !== ROLES.PROFESSOR || perfil?.atende === false;

// O papel que a pessoa fica tendo no perfil. `daAula` true ou false é a
// escolha da tela; sem ela, quem já era professor continua professor.
export function papelNoPerfil(perfil, { roleAtual = null, daAula = null } = {}) {
  if (perfil?.atende !== false) return ROLES.CONSULTOR;
  if (daAula === true) return ROLES.PROFESSOR;
  if (daAula === false) return ROLES.CONSULTOR;
  return roleOf({ role: roleAtual }) === ROLES.PROFESSOR ? ROLES.PROFESSOR : ROLES.CONSULTOR;
}

// O pedido de perfil-salvar como as contas leem. A aba aberta antes da tela
// nova manda o `tipo` no lugar do Atende leads e não manda o `coach`: vale o
// tipo, e o papel no Coach fica o que o perfil já tinha. A que é de antes da
// Meta diária do perfil não manda a `meta`: fica a que ele tinha.
export function entradaDoPerfil(entrada, anterior = null) {
  const lida = semTipoAntigo(entrada, anterior);
  if (!lida || lida.meta !== undefined || typeof lida.atende !== 'boolean') return lida;
  const meta = metasDoPerfil(lida.atende).includes(anterior?.meta) ? anterior.meta : metaDoPerfil(lida, lida.atende);
  return { ...lida, meta };
}
function semTipoAntigo(entrada, anterior) {
  const legado = typeof entrada?.atende !== 'boolean' && (entrada?.tipo === 'vende' || entrada?.tipo === 'aula');
  if (!legado) return entrada;
  const atende = entrada.tipo !== 'aula';
  const coach = entrada.coach ?? (anterior && anterior.atende === atende ? anterior.coach : atende ? 'off' : 'professor');
  return { ...entrada, atende, coach };
}

// O perfil que vale para quem está no papel e não tem cópia. O gestor não tem.
export function perfilPadraoDoPapel(role) {
  const r = roleOf({ role });
  if (r === ROLES.GESTOR) return null;
  return r === ROLES.PROFESSOR ? 'professor' : 'consultor';
}

// Em qual perfil a pessoa está: o da cópia gravada ou o padrão do papel.
export function perfilIdDe(user) {
  if (roleOf(user) === ROLES.GESTOR) return PERFIL_GESTOR;
  const id = user?.acesso?.perfilId;
  return typeof id === 'string' && id ? id : perfilPadraoDoPapel(user?.role);
}

function alcanceLimpo(alcance) {
  const out = {};
  for (const k of AREAS_COM_ALCANCE) if (alcance?.[k] === 'meu') out[k] = 'meu';
  return out;
}
const permissoesLimpas = (lista) => CATALOGO_IDS.filter((p) => Array.isArray(lista) && lista.includes(p));

// O perfil como as contas usam. `dados` é o documento de stronix_perfis, ou
// null. Sem documento, os de fábrica valem como estão no código; outro id sem
// documento não existe (null). O Atende leads dos de fábrica nunca muda.
export function perfilDe(id, dados) {
  const fab = PERFIS_FABRICA[id] || null;
  if (!dados) {
    return fab ? { id, nome: fab.nome, atende: fab.atende, coach: fab.coach, meta: fab.meta, permissoes: [...fab.permissoes], alcance: {}, fabrica: true, versao: 0, salvo: false } : null;
  }
  const atende = fab ? fab.atende : atendeDoDoc(dados);
  const coach = coachDoDoc(dados, atende);
  return {
    id,
    nome: String(dados.nome || fab?.nome || ''),
    atende,
    coach,
    meta: fab ? fab.meta : metaDoPerfil({ meta: dados.meta, coach }, atende),
    permissoes: permissoesLimpas(dados.permissoes),
    alcance: alcanceLimpo(dados.alcance),
    fabrica: !!fab,
    versao: Number.isInteger(dados.versao) ? dados.versao : 0,
    salvo: true,
  };
}

// O que vai para stronix_users.acesso.
// `atende` é o Atende leads da pessoa (atendeLeads, em acesso.js) e `coach`, o
// papel dela no STRONIX Coach (papelNoCoach, em api/_coachEquipe.js). `meta` é
// a Meta diária que ela segue (metaDe, em acesso.js).
export const copiaDoPerfil = (perfil) => ({
  perfilId: perfil.id,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
  atende: perfil.atende !== false,
  coach: COACH_PAPEIS.includes(perfil.coach) ? perfil.coach : 'off',
  meta: metaDoPerfil(perfil, perfil.atende !== false),
  versao: perfil.versao,
});

const chaveDaCopia = (c) => (c
  ? JSON.stringify([c.perfilId ?? null, [...(c.permissoes || [])].sort(), Object.entries(c.alcance || {}).sort(), typeof c.atende === 'boolean' ? c.atende : null, c.coach ?? null, c.meta ?? null, c.versao ?? null])
  : null);
export const copiaIgual = (a, b) => chaveDaCopia(a) === chaveDaCopia(b);

// O documento de stronix_perfis, sem quem gravou nem quando (quem grava junta).
export function perfilParaGravar(entrada, { id, anterior }) {
  const fab = PERFIS_FABRICA[id] || null;
  const atende = fab ? fab.atende : entrada?.atende !== false;
  const coach = COACH_PAPEIS.includes(entrada?.coach) ? entrada.coach : atende ? 'off' : 'professor';
  return {
    nome: String(entrada?.nome || '').trim(),
    atende,
    coach,
    meta: fab ? fab.meta : metaDoPerfil({ meta: entrada?.meta, coach }, atende),
    // O tipo antigo vai junto para a aba aberta antes da atualização ler certo.
    tipo: atende ? 'vende' : 'aula',
    permissoes: permissoesLimpas(entrada?.permissoes),
    alcance: alcanceLimpo(entrada?.alcance),
    fabrica: !!fab,
    versao: (Number.isInteger(anterior?.versao) ? anterior.versao : 0) + 1,
  };
}

// A cópia nova muda o que a pessoa pode ou vê? A versão sozinha não conta. É o
// que decide se a sessão dela é encerrada. `copia` null quer dizer sem cópia.
export function mudaParaAPessoa(user, copia) {
  const depois = { ...user, acesso: copia ?? undefined };
  const efeito = (u) => JSON.stringify([[...permissoesDe(u)].sort(), AREAS_COM_ALCANCE.map((k) => alcanceDe(u, k)), atendeLeads(u), metaDe(u)]);
  return efeito(user) !== efeito(depois);
}

// Os nomes que o perfil `exceptoId` não pode repetir, com o Gestor.
export const nomesUsadosPor = (perfis, exceptoId) => [
  ...perfis.filter((p) => p.id !== exceptoId).map((p) => p.nome),
  'Gestor',
];

// O selo Novo do item do trilho (isNewFeatureOn).
export const PERFIS_NOVO_ATE = '2027-01-01';

// Os perfis da academia na ordem da tela: os fixos primeiro (o de fábrica
// quando não foi salvo), depois os outros em ordem de nome. `salvos` é
// [{ id, data }], o que o servidor e a tela leem de stronix_perfis.
export function listaDePerfis(salvos) {
  const porId = new Map((salvos || []).map((s) => [s.id, s.data]));
  const fab = Object.keys(PERFIS_FABRICA).map((id) => perfilDe(id, porId.get(id) ?? null));
  const outros = [...porId.keys()].filter((id) => !PERFIS_FABRICA[id])
    .map((id) => perfilDe(id, porId.get(id)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return [...fab, ...outros];
}

// Quem está em cada perfil, pelo perfilIdDe. O gestor fica em 'gestor'.
export function pessoasPorPerfil(usuarios) {
  const out = {};
  for (const u of usuarios || []) {
    const id = perfilIdDe(u);
    (out[id] ||= []).push(u);
  }
  return out;
}

// O nível de uma área (spec "Os níveis da tela"): 'off' sem a tela (ou, na
// área sem tela própria, sem nenhuma ação), 'view' com a tela e sem ação,
// 'edit' com pelo menos uma ação.
export function nivelDaArea(permissoes, area) {
  const tem = (p) => permissoes.includes(p);
  const acoes = area.acoes.filter(tem).length;
  if (area.telas.length === 0) return acoes > 0 ? 'edit' : 'off';
  if (!area.telas.some(tem)) return 'off';
  return acoes > 0 ? 'edit' : 'view';
}

// Aplica um nível à área: 'off' tira a tela e as ações, 'view' deixa as telas
// e tira as ações, 'edit' liga as telas e todas as ações. A Visão geral, que
// tem três telas, liga as três.
export function aplicarNivel(permissoes, area, nivel) {
  const daArea = new Set([...area.telas, ...area.acoes]);
  const fora = permissoes.filter((p) => !daArea.has(p));
  const novas = nivel === 'off' ? [] : nivel === 'view' ? [...area.telas] : [...area.telas, ...area.acoes];
  return permissoesLimpas([...fora, ...novas]);
}

// O rascunho do editor e o que vai para o perfil-salvar.
export const rascunhoDe = (perfil) => ({
  id: perfil.salvo || perfil.fabrica ? perfil.id : null,
  nome: perfil.nome,
  atende: perfil.atende,
  coach: perfil.coach,
  meta: perfil.meta,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
});
export const perfilDoRascunho = (r) => ({
  id: r.id, nome: r.nome, atende: r.atende, coach: r.coach, meta: r.meta, permissoes: permissoesLimpas(r.permissoes), alcance: alcanceLimpo(r.alcance),
});
export function mudouORascunho(r, perfil) {
  const a = perfilDoRascunho(r);
  const b = perfilDoRascunho(rascunhoDe(perfil));
  const chave = (x) => JSON.stringify([x.nome.trim(), x.atende, x.coach, x.meta, x.permissoes, x.alcance]);
  return chave(a) !== chave(b);
}

// O nome de cada permissão do catálogo na tela. O teste confere que cobre o
// CATALOGO_IDS inteiro.
export const NOMES_DAS_PERMISSOES = Object.freeze({
  'tela.operacional': 'Painel Operacional',
  'tela.crm': 'Painel CRM',
  'tela.gerencial': 'Painel Gerencial',
  'tela.leads': 'Pipeline, Leads, Aulas e Visitas',
  'tela.clientes': 'Clientes e ficha do cliente',
  'tela.financeiro': 'Tela Financeiro e aba da ficha',
  'tela.relatorios': 'Relatórios',
  'lead.criar': 'Cadastrar lead',
  'ficha.mudarFase': 'Mudar a fase do lead',
  'lead.perda': 'Marcar perda',
  'lead.responsavel': 'Trocar o consultor responsável',
  'lead.excluir': 'Excluir lead',
  'cadastro.editar': 'Editar o cadastro do cliente',
  'indicacao.cadastrar': 'Cadastrar indicação',
  'clientes.exportar': 'Exportar a lista de clientes',
  'ficha.registro': 'Ver o Registro geral da ficha',
  'contrato.editar': 'Vender e renovar contrato',
  'contrato.corrigir': 'Corrigir contrato',
  'contrato.trancar': 'Trancar e reativar contrato',
  'contrato.trancarAcima': 'Trancar acima do limite do contrato',
  'contrato.desfazerTrancamento': 'Desfazer trancamento lançado por engano',
  'contrato.cancelar': 'Cancelar contrato',
  'contrato.responsavel': 'Registrar a venda para outra pessoa',
  'contrato.transferir': 'Transferir contrato para outra pessoa',
  'contrato.darDias': 'Mudar a validade do contrato (mês bônus)',
  'freepass.lancar': 'Lançar freepass',
  'freepass.repetir': 'Segundo freepass na mesma modalidade',
  'fin.receber': 'Receber parcela',
  'fin.vencimento': 'Trocar vencimento de parcela',
  'fin.renegociar': 'Renegociar parcelas',
  'fin.cobranca': 'Lançar nova cobrança',
  'fin.cancelar': 'Cancelar parcela',
  'fin.desfazer': 'Desfazer recebimento',
  'pagar.ver': 'Ver as contas a pagar',
  'pagar.lancar': 'Lançar e editar contas a pagar',
  'pagar.pagar': 'Pagar contas',
  'pagar.cancelar': 'Cancelar conta e desfazer pagamento',
  'pagar.categorias': 'Mudar as categorias das contas',
  'meta.verOutros': 'Ver a Meta diária de outra pessoa',
  'rotinas.montar': 'Montar as rotinas da equipe',
  'relatorios.exportar': 'Exportar e imprimir relatórios',
  'carreira.equipe': 'Ver a carreira da equipe',
  'faltosos.importar': 'Importar planilhas de faltosos',
  'tela.agenda': 'Abrir a Agenda',
  'tela.ocupacao': 'Abrir a Ocupação',
  'agenda.marcar': 'Marcar e cancelar aula',
  'agenda.fixo': 'Pôr e tirar horário fixo',
  'agenda.grade': 'Montar a grade de horários',
  'agenda.excecao': 'Marcar aula acima do limite, com exceção',
  'agenda.cancelarAula': 'Cancelar aula ou dia inteiro',
  'mensagens.montar': 'Montar as mensagens automáticas aos alunos',
  'feed.postar': 'Postar no Feed do app do aluno e cuidar dos comentários',
  'pesquisas.montar': 'Criar pesquisas e ver as notas e os comentários dos alunos',
  'clube.entregar': 'Abrir o Clube e entregar os prêmios',
  'clube.montar': 'Montar os prêmios e as regras do clube e marcar o Pix pago',
  'cfg.contratos': 'Planos, contrato para assinar, cobrança e modalidades',
  'cfg.crm': 'Funis, origens, objetivos e etiquetas',
  'cfg.metas': 'Metas da academia e comissões',
  'cfg.equipe': 'Equipe e plano de carreira',
  'cfg.diaadia': 'Ritmo do atendimento e renovação',
  'cfg.conexoes': 'Stronizap e catraca',
  'cfg.manutencao': 'Importação de clientes, com o suporte',
});
