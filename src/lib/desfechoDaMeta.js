// Os desfechos da Meta diária para o contato, a renovação e o contrato vencido:
// os textos e a gravação, divididos pelos pop-ups do Stronilead
// (ContactOutcomeModal e RenewalOutcomeModal) e pelas janelas da STRONIX Gestão
// (views/meta/JanelasDaMeta.jsx). As regras (patches) moram em contactGoal.js e
// renewalGoal.js. Nunca toca status nem funil. Cada gravação devolve o aviso
// que a tela mostra.
import { contactDone, contactReschedule, followUpChannelOf } from './contactGoal.js';
import { overdueDaysOf } from './dailyGoal.js';
import { getSafeDateOrNull } from './dates.js';
import { expiredLabel } from './expiredGoal.js';
import { formatHourLabel } from './format.js';
import { logInteraction, logInteractions } from './interactions.js';
import { DAILY_GOAL_CATEGORIES, DAILY_GOAL_CATEGORY_LABEL, goalOwnerFields } from './leads.js';
import { renewalDecline, renewalReschedule } from './renewalGoal.js';
import { dayRefText } from './whenPicker.js';

const dataEHora = (at) => `${at.toLocaleDateString('pt-BR')} às ${formatHourLabel(at)}`;

// A linha de contexto sob o nome: o atraso, a hora do contato de hoje ou o
// cadastro do lead novo.
export function contextoDoContato(lead, categorySlug, now) {
  if (categorySlug === DAILY_GOAL_CATEGORIES.ATRASADO) {
    if (!lead?.nextFollowUp) return 'Sem próximo passo desde o cadastro';
    const days = overdueDaysOf(lead, now);
    return `Atrasado, ${days} ${days === 1 ? 'dia' : 'dias'}`;
  }
  if (categorySlug === DAILY_GOAL_CATEGORIES.NOVO_24H) {
    const created = getSafeDateOrNull(lead?.createdAt);
    return created ? `Lead novo, cadastrado ${dayRefText(created, now)}` : 'Lead novo';
  }
  const next = getSafeDateOrNull(lead?.nextFollowUp);
  return next ? `${followUpChannelOf(lead).type} marcada para ${dayRefText(next, now)}` : DAILY_GOAL_CATEGORY_LABEL[categorySlug] || 'Contato';
}

export async function gravarDesfechoDoContato({ db, lead, appUser, categorySlug, at = null, motivo = '' }) {
  const categoryLabel = DAILY_GOAL_CATEGORY_LABEL[categorySlug] || 'Contato';
  if (!at) {
    // Conclui e limpa o próximo contato num único write (o patch junto da
    // marca). A marca guarda quem tem o contato agora (goalOwnerFields),
    // que pode ser o colega que o recebeu, e o crédito fica com essa pessoa
    // mesmo depois que o próximo contato é limpo ou passa para outra.
    await logInteraction(db, lead, appUser, {
      text: `✅ ${categoryLabel} — Meta Diária concluída (contato feito).`,
      type: 'daily_goal_done',
      dailyGoalCategory: categorySlug,
      ...goalOwnerFields(lead, categorySlug)
    }, contactDone());
    return 'Contato concluído.';
  }
  // Agenda o próximo toque preservando o canal, conta como reaquecimento
  // (volumeKind) e registra o motivo.
  const patch = contactReschedule(lead, at);
  const { volumeKind } = followUpChannelOf(lead);
  const dateFmt = dataEHora(at);
  // A nota do motivo, a marca e o patch num batch só (logInteractions).
  await logInteractions(db, lead, appUser, [{
    text: `Motivo do reagendamento: ${motivo.trim()} — próximo contato em ${dateFmt}.`,
    type: 'note'
  }, {
    text: `✅ ${categoryLabel} — Meta Diária concluída (contato reagendado para ${dateFmt}).`,
    type: 'daily_goal_done',
    dailyGoalCategory: categorySlug,
    ...goalOwnerFields(lead, categorySlug),
    volumeKind,
    rescheduledFor: at
  }], patch);
  return `Contato reagendado para ${dateFmt}.`;
}

// Os dois funis de cliente usam o mesmo pop-up: os três desfechos são iguais,
// muda o vocabulário. 'renovacao' cobra antes de vencer; 'vencido' cobra
// depois (ver src/lib/expiredGoal.js).
export const VARIANTES_DA_RENOVACAO = {
  renovacao: {
    title: 'Renovação de contrato',
    question: 'Qual o desfecho desta renovação?',
    category: DAILY_GOAL_CATEGORIES.RENOVACAO,
    categoryLabel: 'Renovação',
    ends: 'vence',
    okLabel: 'Renovou',
    noLabel: 'Não vai renovar',
    okFooter: 'Renovar',
    okHint: 'Ao confirmar, abrimos o fluxo de nova matrícula com os dados do cliente.',
    noDoneText: '✅ Renovação — Meta Diária concluída (não vai renovar).',
    noToast: 'Perda de renovação registrada. O cliente continua ativo e só sai desta cobrança.'
  },
  vencido: {
    title: 'Contrato vencido',
    question: 'Qual o desfecho deste contrato vencido?',
    category: DAILY_GOAL_CATEGORIES.VENCIDO,
    categoryLabel: 'Contrato vencido',
    ends: 'venceu',
    okLabel: 'Reativou',
    noLabel: 'Não vai voltar',
    okFooter: 'Reativar',
    okHint: 'Ao confirmar, abrimos o fluxo de matrícula para reativar este cliente.',
    noDoneText: '✅ Contrato vencido — Meta Diária concluída (não vai voltar).',
    noToast: 'Registrado. Este cliente sai da cobrança de vencidos.'
  }
};

// O plano, o fim do contrato e o marco (ou há quanto tempo venceu).
export function contextoDaRenovacao(lead, variant, activeCheckpoint, now) {
  const v = VARIANTES_DA_RENOVACAO[variant] || VARIANTES_DA_RENOVACAO.renovacao;
  const endsAt = getSafeDateOrNull(lead?.currentContractEndsAt);
  return {
    texto: [lead?.currentPlanName || 'Sem plano', endsAt && `${v.ends} em ${endsAt.toLocaleDateString('pt-BR')}`].filter(Boolean).join(' · '),
    marco: variant === 'vencido' ? (endsAt ? expiredLabel(lead, now) : null) : (activeCheckpoint != null ? `Marco de ${activeCheckpoint} dias` : null),
  };
}

export async function gravarNaoRenova({ db, lead, appUser, variant, activeCheckpoint, reason, note = '' }) {
  const v = VARIANTES_DA_RENOVACAO[variant] || VARIANTES_DA_RENOVACAO.renovacao;
  const patch = renewalDecline(lead, activeCheckpoint, { reason });
  const obs = note.trim();
  // A nota do motivo, a marca e o patch num batch só (logInteractions).
  await logInteractions(db, lead, appUser, [{
    text: `Motivo da perda de renovação: ${reason}.${obs ? ` ${obs}` : ''}`,
    type: 'note',
    renewalOutcome: 'declined',
    renewalDeclineReason: reason
  }, {
    text: v.noDoneText,
    type: 'daily_goal_done',
    dailyGoalCategory: v.category
  }], patch);
  return v.noToast;
}

export async function gravarRenovacaoReagendada({ db, lead, appUser, variant, activeCheckpoint, at, motivo }) {
  const v = VARIANTES_DA_RENOVACAO[variant] || VARIANTES_DA_RENOVACAO.renovacao;
  // Reagendar: o marco atual conta como tratado e o contato vira um
  // próximo contato na data escolhida, que aparece em Contatos. Volta a
  // Renovações só no próximo marco (ver src/lib/renewalGoal.js).
  const patch = renewalReschedule(lead, at, activeCheckpoint);
  const dateFmt = dataEHora(at);
  await logInteractions(db, lead, appUser, [{
    text: `Motivo do reagendamento: ${motivo.trim()} — próximo contato em ${dateFmt}.`,
    type: 'note'
  }, {
    text: `✅ ${v.categoryLabel} — Meta Diária concluída (contato reagendado para ${dateFmt}).`,
    type: 'daily_goal_done',
    dailyGoalCategory: v.category
  }], patch);
  return `Contato reagendado para ${dateFmt}. Agora aparece em Contatos.`;
}
