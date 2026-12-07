// Contas dos perfis de acesso que a tela e o servidor dividem (spec
// docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md). O catálogo e
// o `can` moram em acesso.js; aqui fica o que liga o perfil ao cadastro da
// pessoa. Só importa acesso.js, porque a api/ lê este arquivo
// (perfisImports.test.js).
import {
  ROLES, roleOf, AREAS, CATALOGO_IDS, PERFIS_FABRICA, permissoesDe, alcanceDe, atendeLeads,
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
  tipoFabrica: 'O que a pessoa faz não muda nos perfis Consultor e Professor.',
  tipoComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de mudar o que ele faz.`,
  apagarFabrica: 'Os perfis Consultor e Professor não se apagam. Dá para voltar ao padrão.',
  apagarComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de apagar.`,
  gestorFixo: 'O perfil Gestor não se dá por aqui. O gestor entra por convite.',
  gestorNaoMuda: 'O perfil do gestor não muda por aqui.',
  proprio: 'Você não pode trocar o seu próprio perfil.',
  naoCombina: 'O perfil escolhido não combina com o papel.',
  conviteVencido: 'Este convite não vale mais. Peça um convite novo ao gestor.',
});

export const roleDoTipo = (tipo) => (tipo === 'aula' ? ROLES.PROFESSOR : ROLES.CONSULTOR);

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
// documento não existe (null). O tipo dos de fábrica nunca muda.
export function perfilDe(id, dados) {
  const fab = PERFIS_FABRICA[id] || null;
  if (!dados) {
    return fab ? { id, nome: fab.nome, tipo: fab.tipo, permissoes: [...fab.permissoes], alcance: {}, fabrica: true, versao: 0, salvo: false } : null;
  }
  return {
    id,
    nome: String(dados.nome || fab?.nome || ''),
    tipo: fab ? fab.tipo : (dados.tipo === 'aula' ? 'aula' : 'vende'),
    permissoes: permissoesLimpas(dados.permissoes),
    alcance: alcanceLimpo(dados.alcance),
    fabrica: !!fab,
    versao: Number.isInteger(dados.versao) ? dados.versao : 0,
    salvo: true,
  };
}

// O que vai para stronix_users.acesso.
// `atende` é o Atende leads da pessoa (atendeLeads, em acesso.js). Até a tela
// nova (perfis livres, PR 2) ele sai do tipo do perfil.
export const copiaDoPerfil = (perfil) => ({
  perfilId: perfil.id,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
  atende: perfil.tipo !== 'aula',
  versao: perfil.versao,
});

const chaveDaCopia = (c) => (c
  ? JSON.stringify([c.perfilId ?? null, [...(c.permissoes || [])].sort(), Object.entries(c.alcance || {}).sort(), typeof c.atende === 'boolean' ? c.atende : null, c.versao ?? null])
  : null);
export const copiaIgual = (a, b) => chaveDaCopia(a) === chaveDaCopia(b);

// O documento de stronix_perfis, sem quem gravou nem quando (quem grava junta).
export function perfilParaGravar(entrada, { id, anterior }) {
  const fab = PERFIS_FABRICA[id] || null;
  return {
    nome: String(entrada?.nome || '').trim(),
    tipo: fab ? fab.tipo : (entrada?.tipo === 'aula' ? 'aula' : 'vende'),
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
  const efeito = (u) => JSON.stringify([[...permissoesDe(u)].sort(), AREAS_COM_ALCANCE.map((k) => alcanceDe(u, k)), atendeLeads(u)]);
  return efeito(user) !== efeito(depois);
}

// Os nomes que o perfil `exceptoId` não pode repetir, com o Gestor.
export const nomesUsadosPor = (perfis, exceptoId) => [
  ...perfis.filter((p) => p.id !== exceptoId).map((p) => p.nome),
  'Gestor',
];

// O selo Novo do item do trilho (isNewFeatureOn).
export const PERFIS_NOVO_ATE = '2027-01-01';

// Os perfis da academia na ordem da tela: Consultor e Professor primeiro (o de
// fábrica quando não foi salvo), depois os outros em ordem de nome. `salvos` é
// [{ id, data }], o que o servidor e a tela leem de stronix_perfis.
export function listaDePerfis(salvos) {
  const porId = new Map((salvos || []).map((s) => [s.id, s.data]));
  const fab = ['consultor', 'professor'].map((id) => perfilDe(id, porId.get(id) ?? null));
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
  tipo: perfil.tipo,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
});
export const perfilDoRascunho = (r) => ({
  id: r.id, nome: r.nome, tipo: r.tipo, permissoes: permissoesLimpas(r.permissoes), alcance: alcanceLimpo(r.alcance),
});
export function mudouORascunho(r, perfil) {
  const a = perfilDoRascunho(r);
  const b = perfilDoRascunho(rascunhoDe(perfil));
  return JSON.stringify([a.nome.trim(), a.tipo, a.permissoes, a.alcance]) !== JSON.stringify([b.nome.trim(), b.tipo, b.permissoes, b.alcance]);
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
  'contrato.darDias': 'Dar dias de bônus no contrato',
  'freepass.lancar': 'Lançar freepass',
  'freepass.repetir': 'Segundo freepass na mesma modalidade',
  'fin.receber': 'Receber parcela',
  'fin.vencimento': 'Trocar vencimento de parcela',
  'fin.renegociar': 'Renegociar parcelas',
  'fin.cobranca': 'Lançar nova cobrança',
  'fin.cancelar': 'Cancelar parcela',
  'fin.desfazer': 'Desfazer recebimento',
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
  'cfg.contratos': 'Contratos, modalidades e unidades',
  'cfg.crm': 'Funis, etiquetas, origens, perdas e dores',
  'cfg.metas': 'Metas da academia e comissões',
  'cfg.equipe': 'Equipe e plano de carreira',
  'cfg.diaadia': 'Metas & ritmo',
  'cfg.conexoes': 'Stronizap e catraca',
  'cfg.manutencao': 'Migrar leads e indicações sem dono',
});
