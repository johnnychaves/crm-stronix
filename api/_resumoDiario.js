// Contas do resumo diário que o Stronizap manda no WhatsApp.
// Tudo aqui é puro: o handler em _zapDailySummary.js lê o Firestore e passa os dados.
import { zapMatchKey } from './_zapPhone.js';
import { salesOf } from '../src/lib/gerencial/sales.js';
import { AULA_STATUS } from '../src/lib/aulas.js';
import { appointmentsOf } from '../src/lib/crm/appointments.js';

const BALDES = ['leads', 'clientesAtivos', 'exClientes', 'perdidos', 'semCadastro'];
const ORDEM = { clientesAtivos: 4, exClientes: 3, leads: 2, perdidos: 1, semCadastro: 0 };

export function baldeDaSituacao(key) {
  if (key === 'lead') return 'leads';
  if (['cliente_ativo', 'a_vencer', 'agendado', 'trancado'].includes(key)) return 'clientesAtivos';
  if (key === 'inativo' || key === 'cancelado') return 'exClientes';
  if (key === 'perdido') return 'perdidos';
  return 'semCadastro';
}

export const contagemVazia = () => ({ total: 0, ...Object.fromEntries(BALDES.map((b) => [b, 0])) });

function somar(c, balde) {
  c.total += 1;
  c[balde] += 1;
}

/** `estadoDe(lead)` devolve a chave de `deriveLeadState`; vem de fora para o teste não depender dela. */
export function contarConversas({ conversas, leads, estadoDe, userIdPorEmail }) {
  const baldePorChave = new Map();
  const guardar = (chave, balde) => {
    if (!chave) return;
    const atual = baldePorChave.get(chave);
    if (atual === undefined || ORDEM[balde] > ORDEM[atual]) baldePorChave.set(chave, balde);
  };
  for (const lead of leads) {
    const balde = baldeDaSituacao(estadoDe(lead));
    guardar(lead.zapMatchKey, balde);
    guardar(lead.guardianZapMatchKey, balde);
  }
  const total = contagemVazia();
  const porUserId = new Map();
  for (const c of conversas) {
    const balde = baldePorChave.get(zapMatchKey(c.telefone)) ?? 'semCadastro';
    somar(total, balde);
    const userId = c.email ? userIdPorEmail.get(String(c.email).toLowerCase()) : undefined;
    if (!userId) continue;
    if (!porUserId.has(userId)) porUserId.set(userId, contagemVazia());
    somar(porUserId.get(userId), balde);
  }
  return { total, porUserId };
}

const comoData = (v) => (v instanceof Date ? v : v?.toDate?.() ?? null);

const contarPor = (itens, chave) => {
  const m = new Map();
  for (const i of itens) {
    const k = chave(i);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
};

/** `contratos` já normalizados (normalizeContracts). Mesma conta do Gerencial. */
export function vendasDoDia(contratos, janela) {
  const { rows } = salesOf(contratos, janela);
  return { total: rows.length, porUserId: contarPor(rows, (c) => c.consultantId) };
}

/** Como a Meta Diária: o ponto da experimental é de quem agendou, no dia em que agendou. */
export function experimentaisMarcadasNoDia(aulas, { start, end }) {
  const doDia = aulas.filter((a) => {
    const em = comoData(a.createdAt);
    return em && em >= start && em < end && a.status !== AULA_STATUS.CANCELLED;
  });
  return { total: doDia.length, porUserId: contarPor(doDia, (a) => a.consultantId) };
}

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Mesma conta do painel CRM. shortcut: `visitOutcomes` vazio, porque o registro de aulas acompanha o desfecho
 * desde os PRs #237 e #241; passar visitOutcomesByLead(interações) se o número divergir da tela.
 */
export function experimentaisDos7Dias(aulas, { fim, leadOf }) {
  const start = new Date(fim.getTime() - SETE_DIAS_MS);
  const a = appointmentsOf(aulas, { start, end: fim, leadOf, inScope: () => true, visitOutcomes: new Map() });
  const viraramAlunos = aulas.filter((x) => {
    const em = comoData(x.scheduledFor);
    return x.converted && x.status === AULA_STATUS.ATTENDED && em && em >= start && em < fim;
  }).length;
  return {
    marcadas: a.total,
    vieram: a.came,
    aguardando: a.pending,
    faltaram: a.missed,
    viraramAlunos,
    comparecimento: a.decided ? Math.round((a.came / a.decided) * 100) : null,
  };
}
