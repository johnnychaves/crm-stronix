import { useState } from 'react';
import { Calendar, Check } from 'lucide-react';
import { DAILY_GOAL_CATEGORIES } from '../lib/leads.js';
import { whenFromPreset, whenInstant, whenProblem } from '../lib/whenPicker.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { MotivoField, PopupButton, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { StronizapBadge } from '../components/brand/StronizapMark.jsx';
import { zapProofText } from '../lib/metaFocoTexts.js';
import { OutcomeCards } from '../components/dailygoal/popup/OutcomeCards.jsx';
import { WhenPicker } from '../components/dailygoal/popup/WhenPicker.jsx';
import { contextoDoContato, gravarDesfechoDoContato } from '../lib/desfechoDaMeta.js';

// Pop-up de desfecho da tarefa de contato da Meta Diária (contato de hoje,
// Atrasado e o Reagendar do Novo lead), na família de pop-ups da Meta
// (components/dailygoal/popup). Fino: a regra (patches) vive em
// src/lib/contactGoal.js, e aqui só se monta a tela e se grava. Nunca toca
// status nem funil.
//
// onDone(outcome) — outcome ∈ 'feito' | 'reagendar'.

const OUTCOMES = {
  FEITO: 'feito',
  REAGENDAR: 'reagendar'
};

const CARDS = [
  { id: OUTCOMES.FEITO, label: 'Contato feito', desc: 'Conclui a tarefa, sem novo contato.', Icon: Check, tone: 'ok' },
  { id: OUTCOMES.REAGENDAR, label: 'Reagendar', desc: 'Volta à sua Meta em outra data.', Icon: Calendar, tone: 'later' }
];

const FOOTER_LABEL = {
  [OUTCOMES.FEITO]: 'Concluir',
  [OUTCOMES.REAGENDAR]: 'Reagendar'
};

// initialOutcome: o desfecho que abre escolhido. O Reagendar do card abre com
// 'reagendar'; sem ele, abre em "Contato feito".
function ContactOutcomeModal({ onClose, lead, categorySlug = DAILY_GOAL_CATEGORIES.CONTATO_HOJE, initialOutcome = null, appUser, db, onDone }) {
  const toast = useToast();
  // O instante da montagem: o render segue puro, e o envio confere de novo no
  // relógio. O Reagendar só aceita a partir de amanhã (decisão do Johnny,
  // 21/10/2026, whenProblem com fromTomorrow): para mais tarde hoje, o contato
  // novo ficava com a marca de feito do dia e sumia da Meta.
  const [nowMs] = useState(() => Date.now());
  const [outcome, setOutcome] = useState(Object.values(OUTCOMES).includes(initialOutcome) ? initialOutcome : OUTCOMES.FEITO);
  const [motivo, setMotivo] = useState('');
  // Amanhã às 09:00, o mesmo horário que o assistente de agendamento sugere.
  const [when, setWhen] = useState(() => whenFromPreset('amanha', '09:00', new Date(nowMs)));
  const [submitting, setSubmitting] = useState(false);

  const motivoTrimmed = motivo.trim();
  const reagendar = outcome === OUTCOMES.REAGENDAR;
  // A prova do contato de hoje pelo Stronizap (zapProofToday, de
  // computeDailyGoalSlots), embaixo de quem é o lead. Só mostra: nada aqui
  // muda o que o pop-up grava.
  const prova = zapProofText(lead?.zapProofToday, appUser);
  const hint = !reagendar ? ''
    : whenProblem(when, nowMs, { fromTomorrow: true }) ? 'Escolha um dia a partir de amanhã.'
      : !motivoTrimmed ? 'Escreva o motivo do reagendamento.' : '';

  const handleConfirm = async () => {
    if (hint || submitting) return;
    const at = reagendar ? whenInstant(when) : null;
    if (reagendar && whenProblem(when, Date.now(), { fromTomorrow: true })) {
      toast.warning('Escolha um dia a partir de amanhã.');
      return;
    }
    setSubmitting(true);
    try {
      toast.success(await gravarDesfechoDoContato({ db, lead, appUser, categorySlug, at, motivo }));
      onDone && onDone(outcome);
    } catch (err) {
      console.error('ContactOutcomeModal', err);
      toast.error('Não foi possível salvar o desfecho. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PopupShell
      title="Concluir contato"
      lead={lead}
      context={contextoDoContato(lead, categorySlug, new Date(nowMs))}
      proof={prova ? (
        <PopupNote tone="ok" icon={Check}>
          {prova} <StronizapBadge className="ml-0.5 inline-grid align-[-4px]" />
        </PopupNote>
      ) : null}
      busy={submitting}
      onClose={onClose}
      hint={hint}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={() => onClose && onClose()} disabled={submitting}>Cancelar</PopupButton>
          <PopupButton onClick={handleConfirm} disabled={Boolean(hint) || submitting}>
            {submitting ? 'Salvando...' : FOOTER_LABEL[outcome]}
          </PopupButton>
        </>
      )}
    >
      <OutcomeCards question="O contato foi feito?" options={CARDS} value={outcome} onChange={setOutcome} />
      {reagendar && (
        <>
          <WhenPicker value={when} onChange={setWhen} who="O contato" nowMs={nowMs} fromTomorrow />
          <MotivoField value={motivo} onChange={setMotivo} />
        </>
      )}
    </PopupShell>
  );
}

export { ContactOutcomeModal };
