// Os textos e as contas pequenas das faixas do CRM. As duas telas os usam: os
// cards do Stronilead (src/views/dashboard) e a CrmGestao, na STRONIX Gestão.
import { fmtNum } from '../format.js';
import { pct } from './stats.js';
import { fmtDuration, plural } from './format.js';

export const SAFRA_HELP = 'Safra é a turma de leads cadastrados no mês, acompanhada até hoje. Cada passo é cumulativo e sobre a mesma turma, então a conta nunca passa de 100%. Um lead que agendou, faltou e matriculou depois conta em agendou e em matriculou, não em compareceu.';

// O caminho da turma do mês: cada passo com a queda até o seguinte.
export function passosDaSafra(cohort) {
  const leads = cohort?.leads || 0;
  if (!leads) return [];
  return [
    { name: 'Cadastraram', count: leads, width: 100, hint: `${pct(cohort.sched, leads)}% dos cadastros agendaram` },
    { name: 'Agendaram', count: cohort.sched, width: pct(cohort.sched, leads), hint: `${pct(cohort.came, cohort.sched) ?? 0}% dos agendados compareceram` },
    { name: 'Compareceram', count: cohort.came, width: pct(cohort.came, leads), hint: `${pct(cohort.cameEnrolled ?? 0, cohort.came) ?? 0}% de quem veio matriculou` },
    { name: 'Matricularam', count: cohort.enrolled, width: pct(cohort.enrolled, leads), hint: null, green: true }
  ];
}

export const STUCK_HELP = 'Para cada etapa, os leads que entraram nela neste mês: os que avançaram para a próxima, os que foram perdidos e os que ainda estão lá, parados. O gargalo é a etapa em que menos leads avançam. "Agora" é quantos leads estão nela neste momento, de qualquer mês.';

// O que o gargalo diz depois do nome da etapa, numa string só.
export function bottleneckSentence(bn, nowIn) {
  const parts = [`Só ${bn.advancePct}% dos leads avançam daqui, ${plural(bn.lost, 'foi perdido', 'foram perdidos')} e ${plural(bn.stuck, 'segue parado', 'seguem parados')}.`];
  if (bn.medianMin != null && nowIn != null) parts.push(`Os leads ficam em média ${fmtDuration(bn.medianMin)} nessa etapa e hoje há ${fmtNum(nowIn)} deles lá dentro.`);
  else if (bn.medianMin != null) parts.push(`Os leads ficam em média ${fmtDuration(bn.medianMin)} nessa etapa.`);
  else if (nowIn != null) parts.push(`Hoje há ${fmtNum(nowIn)} deles lá dentro.`);
  return parts.join(' ');
}

export const dicaDaEtapa = (r, stuck) => `${r.name}: ${plural(r.entered, 'entrou', 'entraram')}, ${plural(r.advanced, 'avançou', 'avançaram')}, ${plural(r.lost, 'se perdeu', 'se perderam')}, ${plural(stuck, 'segue parado', 'seguem parados')} na etapa.`;

export const dicaDoCanal = (r) => `${r.name}: ${fmtNum(r.leads)} ${r.leads === 1 ? 'lead novo' : 'leads novos'}, ${fmtNum(r.enrolled)} ${r.enrolled === 1 ? 'matriculou' : 'matricularam'}${r.conv == null ? '' : ` (${r.conv}%)`}`;

export const PESSOAS_LEITURA = 'Conversão da safra: dos leads que a pessoa captou no mês, quantos já matricularam. Nunca passa de 100%, e é diferente de matrículas, que conta o que ela fechou no mês vindo de qualquer safra.';
export const OUTROS_FRASE = 'fora da equipe ou sem responsável';

export const pctText = (v) => (v == null ? '—' : `${v}%`);
export const numText = (v) => (v == null ? '—' : fmtNum(v));
export const leadsText = (v) => (v == null ? '—' : plural(v, 'lead', 'leads'));

export const valuesOf = (m) => ({
  leads: m?.leads ?? null,
  appts: m?.appts?.total ?? null,
  attend: m?.appts?.rate ?? null,
  enroll: m?.enroll ?? null,
  conv: m?.cohort?.conv ?? null,
  fc: m?.firstContact?.median ?? null
});

// O aria-label do botão da linha troca todo o conteúdo visual pro leitor de
// tela, então precisa levar os números junto: só o nome deixaria a pessoa
// cega pra tabela sem saber o que está filtrando.
const count = (v, one, many) => (v == null ? `sem dado de ${many}` : plural(v, one, many));
export const rowLabel = (name, v) => `${name}: ${count(v.leads, 'lead', 'leads')}, ${count(v.appts, 'agendamento', 'agendamentos')}, comparecimento ${v.attend == null ? 'sem dado' : `${v.attend}%`}, ${count(v.enroll, 'matrícula', 'matrículas')}, conversão da safra ${v.conv == null ? 'sem dado' : `${v.conv}%`}, primeiro contato ${v.fc == null ? 'sem dado' : fmtDuration(v.fc)}. Filtrar a tela por essa pessoa.`;

export const mobileLine = (v) =>
  `${leadsText(v.leads)} · ${numText(v.appts)} agend. · compar. ${pctText(v.attend)} · ${numText(v.enroll)} matr. · 1º contato ${fmtDuration(v.fc)}`;

const withCounts = (p) => (p.mods || []).map((x) => `${x.name} ${fmtNum(x.count)}`).join(' · ');
// Sob o nome: com uma modalidade só, o nome dela (a contagem já está em
// Realizadas); com várias, a contagem de cada.
export function modalidadesDoProfessor(p) {
  const mods = p.mods || [];
  if (p.solo) return 'sem professor designado';
  if (mods.length === 0) return 'sem aula realizada';
  return mods.length === 1 ? mods[0].name : withCounts(p);
}
export const linhaDoProfessor = (p) => {
  const mods = withCounts(p);
  return `${plural(p.done, 'realizada', 'realizadas')} · ${plural(p.missed, 'falta', 'faltas')}${mods ? ` · ${mods}` : ''}`;
};
export const dicaDoProfessor = (p) => `${p.name}: ${plural(p.enrolled, 'matrícula', 'matrículas')} em ${plural(p.done, 'aula realizada', 'aulas realizadas')}${p.conv == null ? '' : ` (${p.conv}%)`}`;

export function leituraDosProfessores(done) {
  const smallBase = done > 0 && done < 30
    ? ` Com ${plural(done, 'aula', 'aulas')} no período, a diferença entre dois professores ainda cabe numa matrícula de sorte.`
    : '';
  return `Matrícula: matrículas ÷ aulas realizadas. A matrícula vai para o professor da última aula a que o lead compareceu. Treina sozinho é a linha de referência, fora do ranking: é a aula sem professor designado.${smallBase}`;
}

export const FC_HELP = 'Tempo corrido entre o cadastro do lead e a primeira interação registrada por alguém da equipe. A mediana entra com os leads sem contato há mais de um dia no fim da fila, então ela não fica bonita por esconder quem nunca foi atendido. Quem chegou há menos de um dia e ainda espera fica fora da mediana até o prazo passar.';
export const FC_READ = 'A mediana entra com os leads sem contato há mais de um dia no fim da fila, em vez de calcular só entre quem foi atendido. Lead que espera mais de um dia costuma já ter marcado em outra academia.';
export const FR_HELP = 'Quanto tempo a equipe leva para responder, no Stronizap, a primeira mensagem que o lead manda no dia. Conta só quando a resposta é de uma pessoa, no mesmo dia, e a IA não respondeu antes. Ficam de fora a segunda conversa do dia, a espera que passa da meia-noite e a resposta enviada pelo celular da academia, que não tem autor.';

export function daysRead(counts, total) {
  const fast = counts[0] + counts[1] + counts[2];
  if (total === 1) {
    return fast === 1 ? 'A única matrícula do mês fechou em até 7 dias.' : 'A única matrícula do mês levou mais de 7 dias.';
  }
  const lead = `${fmtNum(fast)} das ${fmtNum(total)} matrículas ${fast === 1 ? 'fechou' : 'fecharam'} em até 7 dias.`;
  return fast < total
    ? `${lead} O resto é acompanhamento longo, o tipo de lead que cai do radar quando ninguém marca o próximo contato.`
    : lead;
}

export const leituraDaCarteira = (funnelName) => (!funnelName
  ? 'Etapa de funis diferentes não soma, então em Todos os funis a carteira aparece por funil. Escolha um funil na barra de cima para ver a fila por etapa.'
  : `Leads abertos no funil ${funnelName} agora, de qualquer safra. Não é o mês: é a fila que existe neste instante.`);
