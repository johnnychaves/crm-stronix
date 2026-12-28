import { useId, useState } from 'react';
import { Calendar, Check, CheckCircle2, X } from 'lucide-react';
import { CONTRACT_CANCEL_REASONS } from '../lib/contracts.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../lib/motivos.js';
import { whenFromPreset, whenInstant, whenProblem } from '../lib/whenPicker.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, MotivoField, NoteToggle, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { OutcomeCards } from '../components/dailygoal/popup/OutcomeCards.jsx';
import { WhenPicker } from '../components/dailygoal/popup/WhenPicker.jsx';
import { VARIANTES_DA_RENOVACAO, contextoDaRenovacao, gravarNaoRenova, gravarRenovacaoReagendada } from '../lib/desfechoDaMeta.js';

// Pop-up de desfecho da Renovação e dos Vencidos da Meta Diária, na família de
// pop-ups da Meta (components/dailygoal/popup). Fino de propósito: a regra
// (patches e a entrada na Meta) vive em src/lib/renewalGoal.js. Nunca muda
// status nem lifecycleStage: não renovar não é perda de funil.
//
// onDone(outcome) — outcome ∈ 'renovou' | 'nao_renova' | 'reagendar'. No
// 'renovou' o pop-up não grava nada: fecha, e quem chamou abre o ContractModal
// em mode='renovacao', que já zera os campos de renovação.

const OUTCOMES = {
  RENOVOU: 'renovou',
  NAO_RENOVA: 'nao_renova',
  REAGENDAR: 'reagendar'
};

const REASONS = CONTRACT_CANCEL_REASONS.map((r) => ({ id: r, label: r }));
// Na Gestão, a lista única (lib/motivos.js). Grava-se sempre o nome.
const REASONS_GESTAO = opcoesDe('renovar').map(({ label }) => ({ id: label, label }));

// initialOutcome: o desfecho que abre escolhido. O Reagendar do card abre com
// 'reagendar'; sem ele, abre em "Renovou" (ou "Reativou").
function RenewalOutcomeModal({ onClose, lead, appUser, db, activeCheckpoint, variant = 'renovacao', initialOutcome = null, onDone }) {
  const v = VARIANTES_DA_RENOVACAO[variant] || VARIANTES_DA_RENOVACAO.renovacao;
  const toast = useToast();
  const reasonsId = useId();
  const gestao = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  // O instante da montagem: o render segue puro, e o envio confere de novo no
  // relógio, para nunca agendar um contato no passado.
  const [nowMs] = useState(() => Date.now());
  const [outcome, setOutcome] = useState(Object.values(OUTCOMES).includes(initialOutcome) ? initialOutcome : OUTCOMES.RENOVOU);
  // O motivo do reagendamento é obrigatório. O da perda sai de uma lista fixa
  // (o mesmo vocabulário do cancelamento de contrato), com observação à parte.
  const [motivo, setMotivo] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  // Amanhã às 09:00, o mesmo horário que o assistente de agendamento sugere.
  const [when, setWhen] = useState(() => whenFromPreset('amanha', '09:00', new Date(nowMs)));
  const [submitting, setSubmitting] = useState(false);

  const motivoTrimmed = motivo.trim();
  const { texto: context, marco } = contextoDaRenovacao(lead, variant, activeCheckpoint, new Date(nowMs));
  const chip = marco ? { text: marco, ...(variant === 'vencido' && { muted: true }) } : null;

  const pedeFrase = gestao && faltaFrase(reason, '');
  const hint = outcome === OUTCOMES.NAO_RENOVA ? (!reason ? 'Escolha o motivo da perda.' : pedeFrase && !note.trim() ? OUTRO_PEDE_FRASE : '')
    : outcome !== OUTCOMES.REAGENDAR ? ''
      : whenProblem(when, nowMs, { fromTomorrow: true }) ? 'Escolha um dia a partir de amanhã.'
        : !motivoTrimmed ? 'Escreva o motivo do reagendamento.' : '';

  const cards = [
    { id: OUTCOMES.RENOVOU, label: v.okLabel, desc: 'Abre a nova matrícula com os dados dele.', Icon: Check, tone: 'ok' },
    { id: OUTCOMES.NAO_RENOVA, label: v.noLabel, desc: 'Continua cliente. Sai desta cobrança.', Icon: X, tone: 'no' },
    { id: OUTCOMES.REAGENDAR, label: 'Reagendar contato', desc: 'Volta à sua Meta em outra data.', Icon: Calendar, tone: 'later' }
  ];
  const footerLabel = { [OUTCOMES.RENOVOU]: v.okFooter, [OUTCOMES.NAO_RENOVA]: 'Registrar perda', [OUTCOMES.REAGENDAR]: 'Reagendar' };

  const handleConfirm = async () => {
    if (hint || submitting) return;
    const at = outcome === OUTCOMES.REAGENDAR ? whenInstant(when) : null;
    if (outcome === OUTCOMES.REAGENDAR && whenProblem(when, Date.now(), { fromTomorrow: true })) {
      toast.warning('Escolha um dia a partir de amanhã.');
      return;
    }

    if (outcome === OUTCOMES.RENOVOU) {
      // Não grava nada aqui: quem chamou abre o ContractModal (mode='renovacao'),
      // que grava o contrato e zera os campos de renovação num único batch.
      onDone && onDone(OUTCOMES.RENOVOU);
      return;
    }

    setSubmitting(true);
    try {
      const dados = { db, lead, appUser, variant, activeCheckpoint };
      toast.success(outcome === OUTCOMES.NAO_RENOVA
        ? await gravarNaoRenova({ ...dados, reason, note })
        : await gravarRenovacaoReagendada({ ...dados, at, motivo }));
      onDone && onDone(outcome);
    } catch (err) {
      console.error('RenewalOutcomeModal', err);
      toast.error('Não foi possível salvar o desfecho. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PopupShell
      title={v.title}
      lead={lead}
      context={context}
      chip={chip}
      busy={submitting}
      onClose={onClose}
      hint={hint}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={() => onClose && onClose()} disabled={submitting}>Cancelar</PopupButton>
          <PopupButton kind={outcome === OUTCOMES.NAO_RENOVA ? 'danger' : 'primary'} onClick={handleConfirm} disabled={Boolean(hint) || submitting}>
            {submitting ? 'Salvando...' : footerLabel[outcome]}
          </PopupButton>
        </>
      )}
    >
      <OutcomeCards question={v.question} options={cards} value={outcome} onChange={setOutcome} />
      {outcome === OUTCOMES.RENOVOU && <PopupNote tone="ok" icon={CheckCircle2}>{v.okHint}</PopupNote>}
      {outcome === OUTCOMES.NAO_RENOVA && (
        <>
          <div>
            <PopupLabel id={reasonsId}>{gestao ? MOMENTOS.renovar.pergunta : 'Motivo da perda'}</PopupLabel>
            <ChoiceChips options={gestao ? REASONS_GESTAO : REASONS} value={reason} onChange={setReason} labelledBy={reasonsId} />
          </div>
          <NoteToggle placeholder={pedeFrase ? 'Ex.: mudou o turno do trabalho' : 'O que ele disse, se ajudar'} pede={outcome === OUTCOMES.NAO_RENOVA && pedeFrase ? OUTRO_PEDE_FRASE : ''} value={note} onChange={setNote} />
          <PopupNote>Continua cliente. Não vai para a Perda do funil.</PopupNote>
        </>
      )}
      {outcome === OUTCOMES.REAGENDAR && (
        <>
          <WhenPicker value={when} onChange={setWhen} who="O contato" nowMs={nowMs} fromTomorrow />
          <MotivoField value={motivo} onChange={setMotivo} />
        </>
      )}
    </PopupShell>
  );
}

export { RenewalOutcomeModal };
