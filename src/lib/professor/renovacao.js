// Renovação da carteira no ciclo: renovados ÷ contratos já decididos, pela
// conta do período inteiro, sem amostra mínima e sem recuo para anos
// anteriores. Entram os contratos da modalidade do professor com o fim
// previsto (plannedEndsAt) no ciclo e até o corte (asOf). A carteira vale no
// dia do vencimento (professorAt), e o contrato com troca de professor nos 90
// dias antes do vencimento sai da conta.
// Se renovou, quem diz é o renewalCohort do Operacional, a mesma régua do
// consultor (conferência de 22/12/2026): vale a renovação ligada ou o contrato
// novo feito até a tolerância da academia (`graceDays`), e quem ainda está na
// tolerância fica pendente, fora da taxa. É dele também que saem o cancelado
// antes do fim, o que nunca valeu e o trancado.
import { pct } from '../crm/stats.js';
import { getSafeDateOrNull } from '../dates.js';
import { renewalCohort } from '../operacional/renewal.js';
import { professorAt } from '../professorHistory.js';
import { carteiraAt, contratosDaModalidade, estadoEm } from './carteira.js';

const DAY_MS = 86400000;
export const DIAS_SEM_TROCA = 90;
// O desfecho do renewalCohort na palavra da carteira. 'wont' disse que não vai
// renovar; 'lapsed' passou da tolerância sem contrato novo.
const SITUACAO_DO_DESFECHO = { renew: 'renovou', wont: 'nao', lapsed: 'nao', pending: 'tolerancia' };

// Houve troca de professor nos 90 dias antes do vencimento: alguma entrada do
// histórico com a data em (vencimento − 90 dias, vencimento].
function trocouAntesDoFim(lead, vence) {
  const ate = vence.getTime();
  const desde = ate - DIAS_SEM_TROCA * DAY_MS;
  return (lead?.professorHistory || []).some((e) => {
    const t = getSafeDateOrNull(e?.since)?.getTime();
    return t != null && t > desde && t <= ate;
  });
}

// { venceram, renovados, pendentes, semProfessor, taxa, linhas: [{ contrato, lead, situacao }] },
// com situacao 'renovou', 'nao' ou 'tolerancia'. `venceram` são os decididos
// (renovou ou não), a base da taxa; os da tolerância vão em `pendentes`.
// `semProfessor` são os decididos da academia inteira cujo aluno não tinha
// professor no dia do vencimento: não contam para ninguém. Em 2026 eram 75 na
// STRONIX, quase todos de quem saiu, e sem dizer isso a taxa dos professores
// parecia perto de 100%.
// `periodo` é { inicio, fim }, com fim fora (src/lib/carreira/periodo.js).
export function renovacaoDoCiclo({ leads, contratos, planos, professor, periodo, graceDays = 0, asOf = new Date() }) {
  const leadsById = new Map((leads || []).map((l) => [l.id, l]));
  const daModalidade = new Set([...contratosDaModalidade(contratos, professor, planos).values()].flat());
  let semProfessor = 0;
  const linhas = renewalCohort(contratos, { start: periodo.inicio, end: periodo.fim, asOf, graceDays, leadsById })
    .flatMap(({ contract: c, outcome }) => {
      const lead = leadsById.get(c.leadId);
      if (!lead || c.plannedEndsAt > asOf) return [];
      const dono = professorAt(lead, c.plannedEndsAt);
      if (!dono && outcome !== 'pending') semProfessor += 1;
      if (dono !== professor?.id || !daModalidade.has(c) || trocouAntesDoFim(lead, c.plannedEndsAt)) return [];
      return [{ contrato: c, lead, situacao: SITUACAO_DO_DESFECHO[outcome] }];
    });
  const quantos = (situacao) => linhas.filter((l) => l.situacao === situacao).length;
  const renovados = quantos('renovou');
  const venceram = renovados + quantos('nao');
  return { venceram, renovados, pendentes: quantos('tolerancia'), semProfessor, taxa: pct(renovados, venceram), linhas };
}

const ORDEM_SITUACAO = { vencer: 0, tolerancia: 1, renovou: 2, nao: 3 };

// A aba Carteira do perfil: uma linha por aluno, com a situação no ciclo.
// Renovou, não renovou ou na tolerância: o aluno tem linha na renovação do
// ciclo, e vale a do vencimento mais recente. A vencer: sem linha de renovação, mas na carteira
// agora (carteiraAt em asOf), com o contrato em vigor de fim previsto mais
// distante. No período que já acabou não há "a vencer": entram só os alunos com
// contrato que venceu nele. `emDia` diz que quem não renovou está de volta na
// carteira, com outro contrato. Mora aqui, e não em carteira.js, porque usa a renovação, e este
// arquivo já importa carteira.js.
// [{ lead, contrato, situacao: 'vencer' | 'tolerancia' | 'renovou' | 'nao', vence, estado, emDia, semCpf }],
// a vencer primeiro (do vencimento mais perto), depois os da tolerância, os que
// renovaram e os que não renovaram (do mais recente).
export function carteiraDoCiclo({ leads, contratos, planos, professor, periodo, graceDays = 0, asOf = new Date() }) {
  const porLead = new Map();
  renovacaoDoCiclo({ leads, contratos, planos, professor, periodo, graceDays, asOf }).linhas.forEach((l) => {
    const atual = porLead.get(l.lead.id);
    if (!atual || l.contrato.plannedEndsAt > atual.vence) {
      porLead.set(l.lead.id, { lead: l.lead, contrato: l.contrato, situacao: l.situacao, vence: l.contrato.plannedEndsAt, estado: null, emDia: false });
    }
  });
  const daModalidade = contratosDaModalidade(contratos, professor, planos);
  carteiraAt({ leads, contratos, planos, professor, data: asOf }).forEach(({ lead, estado }) => {
    const doPeriodo = porLead.get(lead.id);
    if (doPeriodo) { doPeriodo.emDia = true; return; }
    if (periodo.fim <= asOf) return;
    const contrato = (daModalidade.get(lead.id) || [])
      .filter((c) => estadoEm([c], asOf))
      .reduce((a, c) => (!a || c.plannedEndsAt > a.plannedEndsAt ? c : a), null);
    porLead.set(lead.id, { lead, contrato, situacao: 'vencer', vence: contrato?.plannedEndsAt ?? null, estado, emDia: true });
  });
  return [...porLead.values()]
    .map((l) => ({ ...l, semCpf: !String(l.lead.cpfDigits || '').trim() }))
    .sort((a, b) => ORDEM_SITUACAO[a.situacao] - ORDEM_SITUACAO[b.situacao]
      || (a.situacao === 'vencer' ? a.vence - b.vence : b.vence - a.vence));
}
