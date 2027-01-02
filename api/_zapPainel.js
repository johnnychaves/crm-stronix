// Ação dashboard-summary da ponte: a parte do Stronilead no dashboard do Stronizap
// ("Do WhatsApp à matrícula"). Só lê, e só devolve contagens, as metas e, por e-mail
// da equipe, quanto cada pessoa agendou e vendeu: nada de lead nem telefone de cliente.
// As contas reaproveitam as do resumo diário (_resumoDiario.js).
import { zapMatchKey } from './_zapPhone.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';
import { normalizeContracts, personStatesAt } from '../src/lib/operacional/base.js';
import { deriveLeadState } from '../src/lib/leadState.js';
import { medirMetas } from '../src/lib/metas/medir.js';
import { niveisDaAcademia } from '../src/lib/metas/niveis.js';
import { nomeDaMeta } from '../src/lib/metas/metas.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { ehTeste, leadsDeTeste, semTitulosDeTeste } from '../src/lib/clienteTeste.js';
import { AULA_STATUS, isAulaRecord } from '../src/lib/aulas.js';
import { salesOf } from '../src/lib/gerencial/sales.js';
import { enderecoDoProdutoDe } from '../src/lib/produto.js';
import { enderecoDaAcademia } from '../src/lib/tenantSlug.js';
import {
  contarConversas, vendasDoDia, experimentaisMarcadasNoDia, pessoasDoResumo, metasDoResumo,
} from './_resumoDiario.js';

export const MAX_CONVERSAS = 2000;
export const MAX_EQUIPE = 200;
// O Stronizap guarda a resposta por 10 minutos por período e filtro: 120 por hora sobra.
export const PAINEL_LIMIT = { limit: 120, windowMs: 60 * 60 * 1000 };
const MAX_DIAS = 62;
const UM_DIA_MS = 24 * 60 * 60 * 1000;
const TIPOS_DE_AGENDAMENTO = new Set(['visita', 'aula_experimental']);

const DATAS_DO_LEAD = [
  'currentContractStartsAt', 'currentContractEndsAt', 'inUseContractEndsAt',
  'appointmentScheduledFor', 'nextFollowUp', 'lastInteractionAt', 'birthDate', 'createdAt',
];
const comDatas = (doc, campos) => {
  const out = { ...doc };
  for (const c of campos) if (out[c]) out[c] = getSafeDateOrNull(out[c]);
  return out;
};
const comoData = (v) => (v instanceof Date ? v : getSafeDateOrNull(v));
const emailLimpo = (v) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null);

/** `de` e `ate` são instantes (ISO), com até 62 dias entre eles. `pessoa` é o e-mail de quem o painel filtra. */
export function lerPedidoDoPainel(body) {
  const { de, ate, conversas, equipe, pessoa, canal } = body ?? {};
  const inicio = typeof de === 'string' ? new Date(de) : null;
  const fim = typeof ate === 'string' ? new Date(ate) : null;
  if (!inicio || !fim || Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return null;
  if (fim <= inicio || fim.getTime() - inicio.getTime() > MAX_DIAS * UM_DIA_MS) return null;
  if (!Array.isArray(conversas) || conversas.length > MAX_CONVERSAS) return null;
  if (equipe !== undefined && (!Array.isArray(equipe) || equipe.length > MAX_EQUIPE)) return null;
  if (pessoa != null && !emailLimpo(pessoa)) return null;
  if (canal != null && (typeof canal !== 'string' || canal.length > 120)) return null;
  return {
    de: inicio,
    ate: fim,
    conversas: conversas
      .filter((c) => c && typeof c.telefone === 'string')
      .map((c) => ({ telefone: c.telefone, email: emailLimpo(c.email) })),
    equipe: [...new Set((equipe ?? []).map(emailLimpo).filter(Boolean))],
    pessoa: emailLimpo(pessoa),
    canal: typeof canal === 'string' && canal.trim() ? canal.trim() : null,
  };
}

/** Os leads de cada telefone (o próprio e o do responsável do menor). */
function leadsPorChave(leads) {
  const m = new Map();
  const juntar = (chave, lead) => {
    if (!chave) return;
    if (!m.has(chave)) m.set(chave, []);
    m.get(chave).push(lead);
  };
  for (const l of leads) {
    juntar(l.zapMatchKey, l);
    juntar(l.guardianZapMatchKey, l);
  }
  return m;
}

/**
 * O caminho de quem conversou no período e não era cliente: quantos agendaram (visita ou aula
 * experimental marcada no período, sem as canceladas), quantos vieram e quantos se matricularam
 * (venda no período, a conta do Gerencial). Cada telefone conta uma vez.
 */
export function caminhoDasConversas({ conversas, leads, aulas, contratos, de, ate }) {
  const porChave = leadsPorChave(leads);
  const noPeriodo = (v) => {
    const d = comoData(v);
    return d && d >= de && d < ate;
  };
  const marcados = new Map();
  for (const a of aulas) {
    if (a.status === AULA_STATUS.CANCELLED || !noPeriodo(a.createdAt)) continue;
    const atual = marcados.get(a.leadId);
    marcados.set(a.leadId, atual === true || a.status === AULA_STATUS.ATTENDED);
  }
  // Cliente no começo do período é quem tinha contrato valendo (ou trancado) naquele instante.
  const clientesNoComeco = personStatesAt(contratos, de);
  const vendidos = new Set(salesOf(contratos, { start: de, end: ate }).rows.map((c) => c.leadId).filter(Boolean));
  const chaves = new Set(conversas.map((c) => zapMatchKey(c.telefone)).filter(Boolean));
  const caminho = { oportunidades: 0, agendaram: 0, vieram: 0, matricularam: 0 };
  for (const chave of chaves) {
    const doNumero = porChave.get(chave) ?? [];
    if (doNumero.some((l) => clientesNoComeco.has(l.id))) continue;
    caminho.oportunidades += 1;
    if (doNumero.some((l) => marcados.has(l.id))) caminho.agendaram += 1;
    if (doNumero.some((l) => marcados.get(l.id) === true)) caminho.vieram += 1;
    if (doNumero.some((l) => vendidos.has(l.id))) caminho.matricularam += 1;
  }
  return caminho;
}

/**
 * Os agendamentos feitos pelo Stronizap no período (pela equipe ou pela IA) e como terminaram.
 * O desfecho é o do registro em Aulas e Visitas: o registro mais novo do lead, do mesmo tipo,
 * criado até o instante do agendamento (o Stronizap reaproveita o registro em aberto).
 */
export function agendamentosDoStronizap({ interacoes, aulas, de, ate, agora, canal = null, actorId = null }) {
  const doPeriodo = interacoes.filter((i) => {
    const em = comoData(i.createdAt);
    return i.type === 'note' && TIPOS_DE_AGENDAMENTO.has(i.volumeKind) && em && em >= de && em < ate
      && (!canal || i.zapChannelName === canal) && (!actorId || i.actorId === actorId);
  });
  const registrosDoLead = new Map();
  for (const a of aulas) {
    if (!registrosDoLead.has(a.leadId)) registrosDoLead.set(a.leadId, []);
    registrosDoLead.get(a.leadId).push(a);
  }
  const r = { marcados: 0, pelaIa: 0, vieram: 0, faltaram: 0, aguardando: 0, cancelados: 0, comparecimento: null };
  for (const i of doPeriodo) {
    const em = comoData(i.createdAt);
    const registro = (registrosDoLead.get(i.leadId) ?? [])
      .filter((a) => isAulaRecord(a) === (i.volumeKind === 'aula_experimental') && comoData(a.createdAt) && comoData(a.createdAt) <= em)
      .sort((x, y) => comoData(y.createdAt) - comoData(x.createdAt))[0];
    if (registro?.status === AULA_STATUS.CANCELLED) {
      r.cancelados += 1;
      continue;
    }
    r.marcados += 1;
    if (i.byAi === true) r.pelaIa += 1;
    if (registro?.status === AULA_STATUS.ATTENDED) r.vieram += 1;
    else if (registro?.status === AULA_STATUS.NO_SHOW) r.faltaram += 1;
    else if (!registro || !comoData(registro.scheduledFor) || comoData(registro.scheduledFor) > agora) r.aguardando += 1;
    // Passou da hora sem desfecho: fica só em marcados.
  }
  const decididos = r.vieram + r.faltaram;
  r.comparecimento = decididos ? Math.round((r.vieram / decididos) * 100) : null;
  return r;
}

/** `ler(nome)` devolve os docs da coleção; `lerDoc(nome, id)` um doc ou null; `lerInteracoesDoStronizap()` as interações com `via: 'stronizap'`. */
export async function painelDaAcademia({ tenantId, tenant, pedido, ler, lerDoc, lerInteracoesDoStronizap, agora = new Date() }) {
  const fim = pedido.ate < agora ? pedido.ate : agora;
  const mes = isoDoDia(diaDeBrasilia(new Date(pedido.ate.getTime() - 1))).slice(0, 7);
  const [users, fichas, leadsBrutos, contratosBrutos, aulasBrutas, planos, titulosBrutos, metasDoc, configMetas, interacoes] = await Promise.all([
    ler('stronix_users'), ler('stronix_equipe'), ler('stronix_leads'), ler('stronix_contratos'), ler('stronix_aulas'),
    ler('stronix_planos'), ler('stronix_titulos'), lerDoc('stronix_metas', mes), lerDoc('stronix_config', 'metas'),
    lerInteracoesDoStronizap(),
  ]);
  // O cliente de teste (clienteTeste.js) não entra em conta nenhuma.
  const leads = leadsBrutos.filter((l) => !ehTeste(l)).map((l) => comDatas(l, DATAS_DO_LEAD));
  const idsDeTeste = new Set([...leadsBrutos.filter(ehTeste).map((l) => l.id), ...leadsDeTeste(contratosBrutos)]);
  const aulas = aulasBrutas.filter((a) => !idsDeTeste.has(a.leadId));
  const contratos = normalizeContracts(contratosBrutos);
  const titulos = semTitulosDeTeste(titulosBrutos, leadsDeTeste(contratosBrutos));
  const pessoas = pessoasDoResumo(users, fichas);
  const userIdPorEmail = new Map(pessoas.map((p) => [p.email, p.userId]));
  const pessoaId = pedido.pessoa ? userIdPorEmail.get(pedido.pessoa) ?? null : null;
  const janela = { start: pedido.de, end: fim };

  const conversas = contarConversas({ conversas: pedido.conversas, leads, estadoDe: (l) => deriveLeadState(l, fim, 30)?.key, userIdPorEmail });
  const agendou = experimentaisMarcadasNoDia(aulas, janela).porUserId;
  const vendeu = vendasDoDia(contratos, janela).porUserId;
  const porPessoa = {};
  for (const email of new Set([...pedido.equipe, ...pedido.conversas.map((c) => c.email).filter(Boolean)])) {
    const userId = userIdPorEmail.get(email);
    if (userId) porPessoa[email] = { agendou: agendou.get(userId) ?? 0, vendeu: vendeu.get(userId) ?? 0 };
  }
  // shortcut: medirMetas usa o fuso do servidor (UTC na Vercel), como no resumo diário.
  const medidas = medirMetas({ metas: metasDoc?.metas ?? [], mes, agora: fim, contratos, titulos, fit: titulos, niveis: niveisDaAcademia(configMetas) });
  const metas = metasDoResumo(medidas, (m) => nomeDaMeta(m, planos));

  return {
    de: pedido.de.toISOString(),
    ate: fim.toISOString(),
    conversaram: conversas.total,
    caminho: caminhoDasConversas({ conversas: pedido.conversas, leads, aulas, contratos, de: pedido.de, ate: fim }),
    agendamentos: agendamentosDoStronizap({
      interacoes: interacoes.filter((i) => !idsDeTeste.has(i.leadId)),
      aulas, de: pedido.de, ate: fim, agora, canal: pedido.canal, actorId: pedido.pessoa ? pessoaId ?? '-' : null,
    }),
    // Com a pessoa, só as partes dela nas metas; sem divisão para ela, a lista vai vazia.
    metas: pedido.pessoa ? (pessoaId ? metas.porUserId.get(pessoaId) ?? [] : []) : metas.academia,
    porPessoa,
    linkDashboard: `${enderecoDoProdutoDe(tenant)}/${enderecoDaAcademia(tenantId)}/visao-geral/crm`,
  };
}
