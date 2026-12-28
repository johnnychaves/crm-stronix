// Base de clientes a partir de stronix_contratos (coleção inteira, já em
// memória). Vigência por pessoa num instante, ponte do mês por transição de
// estado (fecha por construção), churn por saída definitiva, cancelamentos por
// motivo, matrículas e upgrades por vendedor. Importado de planilha entra na
// base, mas nunca conta como matrícula ou retorno. O trancamento e o
// cancelamento que a importação gravou também não contam. Os que o app grava
// depois num importado contam como os outros.

import { calendarDaysBetween, getSafeDateOrNull } from '../dates.js';
import { ehTeste } from '../clienteTeste.js';
// neverTookEffect: o contrato que nunca valeu, cancelado no instante do início
// ou antes dele, como a renovação de que o cliente desistiu. Não cobriu
// ninguém, então nos painéis não é sucessor, não é o contrato mais recente da
// pessoa, não é volta nem saída, e o cancelamento dele não conta como
// cancelamento. A venda do mês continua contando (gerencial/sales.js). A regra
// mora em contracts.js, a mesma da ficha e dos modais.
import {
  buildContractResume, isImportedContract, isImportCancel, isImportPause, neverTookEffect, pauseSuccessorStartOf, reconstructedPauseOf,
  recebidoPorTransferencia, saiuPorTransferencia
} from '../contracts.js';

const DAY_MS = 86400000;

// Pausas como intervalos [from, to), to = null na pausa em curso. Fontes, na
// ordem: o histórico gravado na reativação (pauseHistory); sem ele, a última
// reativação vira UM intervalo de pausedDaysTotal dias terminando em resumedAt
// (várias pausas antigas se juntam numa só, aproximação conhecida); e a pausa
// aberta de quem está trancado (ou foi cancelado trancado). A pausa gravada
// pela importação não tem data real e começa em startsAt, para não inventar
// trancamento no mês da importação. Quem diz se a pausa é dela é
// isImportPause (contracts.js), pelo dia em que o contrato foi gravado e, na
// pausa aberta, pela falta de motivo (a ficha sempre grava um). Ela sai marcada
// com fromImport: vale para o estado, mas não conta como trancamento
// (lockEventsInWindow).
function pausesOf(c, { startsAt, pausedAt }) {
  const out = [];
  const push = (from, to, fromImport) => {
    if (from) out.push(fromImport ? { from, to, fromImport: true } : { from, to });
  };
  if (Array.isArray(c.pauseHistory) && c.pauseHistory.length) {
    c.pauseHistory.forEach((p) => {
      const from = p?.fromImport ? startsAt : getSafeDateOrNull(p?.pausedAt);
      const to = getSafeDateOrNull(p?.resumedAt);
      if (from && to) push(from, to, p?.fromImport);
    });
  } else {
    const r = reconstructedPauseOf(c);
    if (r) push(r.fromImport ? startsAt : r.pausedAt, r.resumedAt, r.fromImport);
  }
  if (c.status === 'trancado' || (c.status === 'cancelado' && pausedAt)) {
    const fromImport = isImportPause(c, pausedAt);
    push(fromImport ? startsAt : (pausedAt || startsAt), null, fromImport);
  }
  return out;
}

export function normalizeContract(c) {
  const d = (v) => getSafeDateOrNull(v);
  const createdAt = d(c.createdAt);
  // Importado pode vir sem início: vale a criação.
  const startsAt = d(c.startsAt) || createdAt;
  const endsAt = d(c.endsAt);
  const originalEndsAt = d(c.originalEndsAt);
  const pausedAt = d(c.pausedAt);
  const resumedAt = d(c.resumedAt);
  const imported = isImportedContract(c);
  return {
    ...c,
    startsAt,
    endsAt,
    // Fim previsto: o dia em que o contrato ia vencer. A renovação que começa
    // antes do fim encurta o contrato para a véspera dela e guarda o fim de
    // antes em originalEndsAt. A cobertura (contractStateAt) segue endsAt; o
    // vencimento (coorte, marcos e sucessor, em renewal.js) segue este.
    originalEndsAt,
    plannedEndsAt: originalEndsAt || endsAt,
    createdAt,
    // Cancelado sem data (legado): trata como encerrado no fim, sem efeito na ponte.
    cancelledAt: d(c.cancelledAt) || (c.status === 'cancelado' ? endsAt : null),
    pausedAt,
    resumedAt,
    imported,
    // O cancelamento que a própria importação gravou não é cancelamento feito aqui.
    cancelFromImport: isImportCancel(c),
    // Transferência de contrato (transferencia.js): o que recebeu não é venda,
    // e o que passou todos os dias não é cancelamento nos motivos de saída.
    transferidoEntrada: recebidoPorTransferencia(c),
    transferidoSaida: saiuPorTransferencia(c),
    // Legado cancelado sem data: só encerra no fim (acima). As contagens de
    // cancelamento o ignoram; o churn não, porque o trancado sem data só sai por aí.
    cancelUndated: c.status === 'cancelado' && !d(c.cancelledAt),
    pauses: pausesOf(c, { startsAt, pausedAt }),
    personKey: c.leadId || `contrato:${c.id}`
  };
}

// Início do sucessor que encerra a pausa aberta (começada em `from`): a
// renovação ligada (renewedFromId) ou outro contrato da pessoa que começa
// depois deste, o que começar primeiro. O da pessoa que já corria quando a
// pausa começou é paralelo, não sucessor. O que nunca valeu não conta. A regra
// mora em contracts.js (pauseSuccessorStartOf), a mesma da aba Contratos; aqui
// só entram os candidatos do índice.
function successorStartOf(c, from, index) {
  return pauseSuccessorStartOf(c, from, [...(index.byRenewedFrom.get(c.id) || []), ...(index.byPerson.get(c.personKey) || [])]);
}

// A lista inteira normalizada, e é por aqui que ela entra no Operacional. Dois
// ajustes, nesta ordem, que só leem os outros contratos da pessoa: a pausa
// aberta que um sucessor encerrou (closeOpenPause) e as horas sem contrato
// entre o fim e a renovação ligada que encosta nele (closeSeam). Devolve
// objetos novos e não muta a lista recebida. Recebe os docs crus, como chegam
// do Firestore, e não é idempotente: passar de novo a lista já normalizada
// andaria outra vez o fim do trancado e tomaria o fim ajustado por fim previsto.
export function normalizeContracts(rawList) {
  // O contrato do cliente de teste (clienteTeste.js) não entra em conta nenhuma.
  const list = (rawList || []).filter((c) => !ehTeste(c)).map(normalizeContract);
  const index = indexContracts(list);
  return list.map((c) => closeSeam(closeOpenPause(c, index), index));
}

// Quem renova ainda trancado ganha contrato novo, e o velho segue gravado como
// trancado, porque reativar pela ficha só alcança o contrato atual. Sem fechar
// essa pausa, a pessoa voltava a ficar trancada para sempre quando o novo
// acabasse. Ela fecha no início do sucessor, como se o contrato fosse reativado
// nesse dia: o fim anda pelos dias parados (a conta de buildContractResume, sem
// gravar nada), e o fim previsto anda junto.
function closeOpenPause(c, index) {
  const open = c.pauses.find((p) => p.to == null);
  const at = open ? successorStartOf(c, open.from, index) : null;
  // Cancelado ainda parado antes de o sucessor começar: quem encerra é o cancelamento.
  if (!at || (c.cancelledAt && c.cancelledAt <= at)) return c;
  // Renovação ligada que começa antes da pausa: a pausa não chegou a valer.
  const to = at < open.from ? open.from : at;
  const walk = (end) => buildContractResume({ contract: { ...c, endsAt: end }, resumedAt: to }).newEndsAt;
  // Encurtado por uma renovação (originalEndsAt): o fim já é a véspera dela, e
  // andar pelos dias parados o faria valer junto com ela. Só o fim previsto anda.
  const endsAt = c.originalEndsAt ? c.endsAt : walk(c.endsAt);
  return {
    ...c,
    endsAt,
    plannedEndsAt: c.originalEndsAt ? walk(c.plannedEndsAt) : endsAt,
    pauses: c.pauses.map((p) => (p === open ? { ...p, to } : p))
  };
}

// Renovação ligada que começa logo depois do fim: a emendada (no dia seguinte,
// na mesma hora) e a que encurtou este contrato (fim na véspera dela, na mesma
// hora). Entre um e outro sobrava até um dia do calendário sem contrato vigente
// (pode passar de 24 horas, com início à meia-noite), e na virada do mês a ponte
// contava um "venceu" e, no mês seguinte, um "voltou". O fim encosta no início
// da renovação; o fim previsto não muda. Intervalo de 2 dias do calendário ou
// mais é intervalo de verdade e fica. A renovação que nunca valeu não conta, e
// o contrato cancelado antes de ela começar termina no cancelamento.
function closeSeam(c, index) {
  if (!c.endsAt) return c;
  let at = null;
  (index.byRenewedFrom.get(c.id) || []).forEach((o) => {
    if (o === c || !o.startsAt || neverTookEffect(o)) return;
    if (o.startsAt <= c.endsAt || calendarDaysBetween(c.endsAt, o.startsAt) > 1) return;
    if (!at || o.startsAt < at) at = o.startsAt;
  });
  if (!at || (c.cancelledAt && c.cancelledAt <= at)) return c;
  return { ...c, endsAt: at };
}

export const hasOpenPause = (c) => (c.pauses || []).some((p) => p.to == null);

// 'vigente' | 'trancado' | null no instante t. Trancado não vence: na pausa em
// curso vale 'trancado' mesmo depois de endsAt, que anda quando reativar.
export function contractStateAt(c, t) {
  if (!c.startsAt || t < c.startsAt) return null;
  if (c.cancelledAt && c.cancelledAt <= t) return null;
  const pauses = c.pauses;
  // Caminho comum, contrato que nunca parou: só a vigência decide.
  if (!pauses?.length) return c.endsAt && t < c.endsAt ? 'vigente' : null;
  if (pauses.some((p) => p.to == null && p.from <= t)) return 'trancado';
  if (!c.endsAt || t >= c.endsAt) return null;
  return pauses.some((p) => p.to != null && p.from <= t && t < p.to) ? 'trancado' : 'vigente';
}

// Estado de cada pessoa no instante t: vigente vence trancado.
export function personStatesAt(contracts, t) {
  const map = new Map();
  (contracts || []).forEach((c) => {
    const s = contractStateAt(c, t);
    if (!s) return;
    if (s === 'vigente' || !map.has(c.personKey)) map.set(c.personKey, s);
  });
  return map;
}

const vigentSet = (states) => new Set([...states].filter(([, s]) => s === 'vigente').map(([k]) => k));

export const countActiveAt = (contracts, t) => vigentSet(personStatesAt(contracts, t)).size;

const lockedIn = (states) => [...states.values()].filter((s) => s === 'trancado').length;

export const countLockedAt = (contracts, t) => lockedIn(personStatesAt(contracts, t));

const firstMoment = (c) => c.createdAt || c.startsAt;

const NO_CONTRACTS = Object.freeze([]);
const indexCache = new WeakMap();

// Contratos por pessoa (em ordem de início) e renovações por contrato de
// origem, montados uma vez por array. A lista vem do estado do React e é
// tratada como imutável: array novo, índice novo.
export function indexContracts(contracts) {
  const list = contracts || NO_CONTRACTS;
  const cached = indexCache.get(list);
  if (cached) return cached;
  const byPerson = new Map();
  const byRenewedFrom = new Map();
  const push = (m, k, c) => {
    const arr = m.get(k);
    if (arr) arr.push(c); else m.set(k, [c]);
  };
  list.forEach((c) => {
    push(byPerson, c.personKey, c);
    if (c.renewedFromId) push(byRenewedFrom, c.renewedFromId, c);
  });
  byPerson.forEach((arr) => arr.sort((a, b) => (a.startsAt?.getTime() ?? 0) - (b.startsAt?.getTime() ?? 0)));
  const index = { byPerson, byRenewedFrom };
  indexCache.set(list, index);
  return index;
}

// Trancaram e destrancaram no mês: pessoas com uma pausa que começou, ou que
// terminou, dentro da janela. Conta a pausa do contrato e não a saída da base,
// porque contrato paralelo é permitido: quem tranca um de dois contratos segue
// na base pelo outro (a ponte não muda), mas trancou. A pausa da importação não
// é trancamento feito aqui; a reativação dela é. A pausa fechada no início do
// sucessor (normalizeContracts) conta como destrancamento. Contrato que nunca
// valeu (neverTookEffect) fica de fora.
function lockEventsInWindow(contracts, { start, end }) {
  const locked = new Set();
  const unlocked = new Set();
  const inWindow = (t) => t && t >= start && t < end;
  (contracts || []).forEach((c) => {
    if (neverTookEffect(c)) return;
    (c.pauses || []).forEach((p) => {
      if (!p.fromImport && inWindow(p.from)) locked.add(c.personKey);
      if (p.to && p.to > p.from && inWindow(p.to)) unlocked.add(c.personKey);
    });
  });
  return { trancaram: locked.size, destrancaram: unlocked.size };
}

// Quem mudou de lado na ponte do mês, pessoa a pessoa: cada passo traz a pessoa
// (key) e o contrato que explica o passo. É a regra única da base: o Operacional
// conta daqui (computeBaseMovement), e o relatório Base de clientes lista daqui.
// A = vigentes no início, B = vigentes no fim efetivo.
export function baseMovementPeople(contracts, { start, end }) {
  const tEnd = new Date(end.getTime() - 1);
  const A = personStatesAt(contracts, start);
  const B = personStatesAt(contracts, tEnd);
  const vA = vigentSet(A);
  const vB = vigentSet(B);
  const people = indexContracts(contracts).byPerson;
  const steps = {
    entraram: [], voltaram: [], importados: [], recebidos: [], destrancaram: [],
    cancelaram: [], transferiram: [], venceram: [], trancaram: []
  };
  const put = (step, key, contract) => steps[step].push({ key, contract });

  vB.forEach((key) => {
    if (vA.has(key)) return;
    const list = people.get(key) || [];
    const vig = list.filter((c) => contractStateAt(c, tEnd) === 'vigente');
    // Com mais de um vigente, vale o feito no sistema.
    const current = vig.find((c) => !c.imported) || vig[0];
    if (A.get(key) === 'trancado') { put('destrancaram', key, current); return; }
    if (current?.imported) { put('importados', key, current); return; }
    if (current?.transferidoEntrada) { put('recebidos', key, current); return; }
    const hadBefore = list.some((c) => c !== current && c.startsAt && current?.startsAt && c.startsAt < current.startsAt);
    put(hadBefore ? 'voltaram' : 'entraram', key, current);
  });

  vA.forEach((key) => {
    if (vB.has(key)) return;
    const list = people.get(key) || [];
    if (B.get(key) === 'trancado') {
      put('trancaram', key, list.find((c) => contractStateAt(c, tEnd) === 'trancado'));
      return;
    }
    const inWin = (c) => c.cancelledAt && c.cancelledAt >= start && c.cancelledAt < end;
    const gone = list.find((c) => c.transferidoSaida && inWin(c));
    if (gone) { put('transferiram', key, gone); return; }
    // Desistir da renovação que nunca valeu não é cancelar: quem sai assim venceu.
    const cancelled = list.filter((c) => !c.cancelFromImport && !c.cancelUndated && !neverTookEffect(c) && inWin(c))
      .sort((a, b) => b.cancelledAt - a.cancelledAt)[0];
    if (cancelled) { put('cancelaram', key, cancelled); return; }
    // O contrato que venceu: dos que valeram e já acabaram, o de fim mais tarde.
    const over = list.filter((c) => !neverTookEffect(c) && c.startsAt && c.startsAt <= tEnd && c.endsAt)
      .sort((a, b) => b.endsAt - a.endsAt)[0];
    put('venceram', key, over || list[list.length - 1]);
  });

  return { startStates: A, endStates: B, startCount: vA.size, endCount: vB.size, steps };
}

// Ponte do mês. Quem muda de lado ganha um motivo, então início + passos = fim
// sempre. Quem entra por um contrato importado vai para "importados": não é
// matrícula nem retorno. O passo "trancamentos" é o saldo de quem saiu ou voltou
// da base por trancamento; trancaram e destrancaram, fora dos passos, vêm de
// lockEventsInWindow.
export function computeBaseMovement(contracts, { start, end }) {
  const { startCount, endCount, endStates, steps } = baseMovementPeople(contracts, { start, end });
  return {
    startCount,
    endCount,
    steps: {
      entraram: steps.entraram.length,
      voltaram: steps.voltaram.length,
      importados: steps.importados.length,
      recebidos: steps.recebidos.length,
      cancelaram: steps.cancelaram.length,
      transferiram: steps.transferiram.length,
      venceram: steps.venceram.length,
      trancamentos: steps.destrancaram.length - steps.trancaram.length
    },
    ...lockEventsInWindow(contracts, { start, end }),
    // Trancados no fim: o mesmo retrato de B, sem outra passada pela lista.
    locked: lockedIn(endStates)
  };
}

// Saída definitiva no mês: cancelamento sem outro contrato valendo nem já
// marcado para depois, ou fim da tolerância de um contrato vencido sem retorno.
// Trancado continua cliente: não vence, e quem tem outro contrato trancado não
// saiu. ÷ clientes no início, vigentes e trancados (activeAtStart, quando quem
// chama já contou), porque o trancado que cancela entra nas saídas.
const firstMomentOf = (c) => c.createdAt || c.startsAt;
export function computeChurn(contracts, { start, end, graceDays, activeAtStart = null }) {
  const graceMs = (Number(graceDays) || 0) * DAY_MS;
  const startMs = start.getTime();
  const endMs = end.getTime();
  const aliveAt = (list, t) => list.some((c) => contractStateAt(c, t) != null);
  let exits = 0;
  let inGraceOnly = 0;
  // Cliente no começo do mês é quem está coberto no início ou ainda na
  // tolerância de um contrato que venceu antes dele. Só ele pode sair, e é ele
  // que forma a base: numerador e denominador usam a mesma definição. Quem
  // entrou no mês, ou voltou depois de muito tempo, e saiu nele, não conta.
  const startStates = personStatesAt(contracts, start);
  const inGraceAtStart = (c) => !neverTookEffect(c) && c.endsAt && c.endsAt <= start
    && c.endsAt.getTime() + graceMs >= startMs && !(c.cancelledAt && c.cancelledAt < c.endsAt);
  indexContracts(contracts).byPerson.forEach((list, key) => {
    if (!startStates.has(key)) {
      if (!list.some(inGraceAtStart)) return;
      inGraceOnly += 1;
    }
    const hit = list.some((c) => {
      // O que nunca valeu não é saída, nem pelo cancelamento nem pelo fim.
      if (neverTookEffect(c)) return false;
      // Cancelado antes do fim, ou cancelado ainda parado: trancado não vence,
      // então a saída é o cancelamento, mesmo depois do fim antigo.
      if (c.cancelledAt && !c.cancelFromImport && ((c.endsAt && c.cancelledAt < c.endsAt) || hasOpenPause(c))) {
        if (c.cancelledAt < start || c.cancelledAt >= end || aliveAt(list, c.cancelledAt)) return false;
        // Renovação (ou outro contrato) já marcada quando cancelou e que começa
        // depois: a pessoa continua cliente por ela.
        const scheduled = list.some((o) => o !== c && !neverTookEffect(o) && o.startsAt && o.startsAt > c.cancelledAt
          && firstMomentOf(o) && firstMomentOf(o) <= c.cancelledAt);
        return !scheduled;
      }
      if (!c.endsAt || hasOpenPause(c)) return false;
      const xMs = c.endsAt.getTime() + graceMs;
      if (xMs < startMs || xMs >= endMs) return false;
      const x = new Date(xMs);
      // Volta: outro contrato da pessoa que começa entre o fim e a tolerância e
      // chegou a valer.
      const returned = list.some((o) => o !== c && !neverTookEffect(o) && o.startsAt && o.startsAt >= c.endsAt && o.startsAt <= x);
      return !returned && !aliveAt(list, x);
    });
    if (hit) exits += 1;
  });
  const base = activeAtStart ?? startStates.size + inGraceOnly;
  return { exits, base, pct: base > 0 ? Math.round((exits / base) * 1000) / 10 : null };
}

const sortItems = (map) => [...map].map(([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

// Cancelamentos do mês por motivo. O cancelamento da importação e o do contrato
// que nunca valeu (a renovação de que o cliente desistiu) ficam de fora.
export function cancellationsByReason(contracts, { start, end, nomeDoMotivo = (m) => m }) {
  const map = new Map();
  (contracts || []).forEach((c) => {
    if (c.cancelFromImport || c.transferidoSaida || c.cancelUndated || neverTookEffect(c) || !c.cancelledAt || c.cancelledAt < start || c.cancelledAt >= end) return;
    const name = nomeDoMotivo(c.cancelReason || 'Outro');
    map.set(name, (map.get(name) || 0) + 1);
  });
  const items = sortItems(map);
  return { total: items.reduce((s, r) => s + r.count, 0), items };
}

// Matrículas (primeiro contrato da pessoa) e upgrades do mês, por vendedor: o
// consultor gravado no contrato, o mesmo nome da comissão.
export function salesInWindow(contracts, { start, end }) {
  const people = indexContracts(contracts).byPerson;
  const entered = new Map();
  const upgrades = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  (contracts || []).forEach((c) => {
    const t = firstMoment(c);
    if (c.imported || c.transferidoEntrada || !t || t < start || t >= end) return;
    const seller = c.consultantId || 'sem-consultor';
    if (c.closedFromUpgrade) bump(upgrades, seller);
    if (!c.renewedFromId) {
      const earlier = (people.get(c.personKey) || []).some((o) => o !== c && firstMoment(o) && firstMoment(o) < t);
      if (!earlier) bump(entered, seller);
    }
  });
  return { entered, upgrades };
}
