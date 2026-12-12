import { useEffect, useId, useState } from 'react';
import { BookOpen, Building2 } from 'lucide-react';
import { DAILY_GOAL_CATEGORIES } from '../lib/leads.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { dayRefText, hourOf, whenFromPreset, whenInstant, whenIsFuture } from '../lib/whenPicker.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorsForModality, professorNameById } from '../lib/professores.js';
import { cn } from '../lib/utils.js';
import { firstName } from '../lib/guardian.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { NoteToggle, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { WhenPicker } from '../components/dailygoal/popup/WhenPicker.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { RadioGroup, RadioGroupOption } from '../components/ui/radio-group.jsx';
import { metaFreepassChoice, readMetaFreepassData } from '../lib/freepassMetaWrites.js';
import { freepassChoiceText } from '../lib/visitante.js';
import { HorarioStep } from '../components/profile/HorarioStep.jsx';
import { WZ_TONES } from '../components/profile/wizardTones.js';
import { useRegistrosDosHorarios } from '../hooks/useRegistrosDosHorarios.js';
import { AULA_STATUS } from '../lib/aulas.js';
import { TIPOS_DE_HORARIO, horariosPara } from '../lib/agenda/horariosExp.js';

// Remarcar visita ou aula experimental, e o "Agendar próxima tentativa" que a
// Meta abre depois do Não compareceu (flow 'after_no_show'). Na família de
// pop-ups da Meta (components/dailygoal/popup). O que já vem do lead (tipo,
// modalidade, professor e aulas previstas) fica numa linha com "Alterar", e a
// observação atrás de "+ Adicionar observação". Quem grava é o handleReschedule
// da Meta, pelo onConfirm, com os mesmos argumentos de antes.
// Com o módulo Stronix 2.0 (freepassOn), a aula experimental não pede "Aulas
// previstas": quem diz quantas são é o freepass, e o pop-up mostra o que a aula
// faz com ele (metaFreepassChoice). Os freepass e os registros da pessoa são
// lidos uma vez ao abrir; a gravação relê antes de gravar.
// Com horários de aula experimental (da modalidade) ou de visita (da unidade do
// agendamento), o dia e a hora saem da lista, como no Agendar da ficha
// (HorarioStep), e a Meta grava a vaga no mesmo lote (handleReschedule).
// Fora da lista, só pela Agenda diária (decisão do Johnny, 10/12/2026).

const TYPES = [
  { id: 'visita', label: 'Visita' },
  { id: 'aula_experimental', label: 'Aula experimental' },
];

export function RescheduleModal({ lead, categorySlug, currentDate, currentType, flow = 'manual', onConfirm, onClose, db = null, appUser = null, freepassOn = false }) {
  const isAfterNoShow = flow === 'after_no_show';
  const { modalities, trialClassOptions, professores, freepassTypes, units, horariosExperimental, horariosVisita } = useGeneralConfig();
  const toast = useToast();
  const typeLabelId = useId();
  const modalityId = useId();
  const qtyId = useId();
  const professorId = useId();

  // O instante da montagem: o render segue puro, e o envio confere de novo no
  // relógio. Até 17/10/2026 o campo aceitava o passado: um dia digitado errado
  // virava Atrasado e ainda fechava a tarefa de hoje.
  const [nowMs] = useState(() => Date.now());
  const apptAt = getSafeDateOrNull(currentDate);
  // Amanhã, no horário do agendamento.
  const [when, setWhen] = useState(() => whenFromPreset('amanha', apptAt ? hourOf(apptAt) : '09:00', new Date(nowMs)));
  const [apptType, setApptType] = useState(
    currentType === 'aula_experimental' || categorySlug === DAILY_GOAL_CATEGORIES.AULA_HOJE ? 'aula_experimental' : 'visita'
  );
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Aula experimental: modalidade, quantidade e professor, semeados do lead.
  const [modality, setModality] = useState(lead?.appointmentModality || '');
  const [qty, setQty] = useState(() => {
    const n = Number(lead?.trialClassesPlanned);
    return Number.isFinite(n) && n > 0 ? n : ((trialClassOptions && trialClassOptions[0]) || 1);
  });
  const [professorSel, setProfessorSel] = useState(
    lead?.appointmentSoloTraining ? SOLO_TRAINING : (lead?.appointmentProfessorId || '')
  );

  // A opção semeada do lead aparece na lista mesmo que tenha saído do catálogo.
  const baseQty = trialClassOptions && trialClassOptions.length ? trialClassOptions : [1];
  const qtyOptions = baseQty.includes(qty) ? baseQty : [...baseQty, qty].sort((a, b) => a - b);

  const isAula = apptType === 'aula_experimental';
  // null enquanto lê, { error } se a leitura falhou.
  const [fpData, setFpData] = useState(null);
  const leadId = lead?.id;
  useEffect(() => {
    if (!freepassOn || !db || !leadId) return undefined;
    let live = true;
    readMetaFreepassData(db, leadId)
      .then((data) => { if (live) setFpData(data); })
      .catch((err) => { console.error('readMetaFreepassData', err); if (live) setFpData({ error: true }); });
    return () => { live = false; };
  }, [freepassOn, db, leadId]);
  const typeText = isAula ? 'Aula experimental' : 'Visita';
  const professorText = professorSel === SOLO_TRAINING
    ? SOLO_TRAINING_LABEL
    : (professorSel ? professorNameById(professores, professorSel) || 'Professor' : 'sem professor');
  const now = new Date(nowMs);
  const context = isAfterNoShow
    ? (apptAt ? `Não compareceu ${dayRefText(apptAt, now)}` : 'Não compareceu')
    : (apptAt ? `${typeText} marcada para ${dayRefText(apptAt, now)}` : 'Sem horário marcado');
  // O mesmo nome que a gravação usa (aparado), para a linha não dizer outra coisa.
  const modalityName = modality.trim();
  // Os horários da modalidade (ou da unidade do agendamento). Com eles, o dia e
  // a hora saem da lista, e o horário escolhido vale só para o tipo e a
  // modalidade em que foi escolhido.
  const horarioTipo = isAula ? TIPOS_DE_HORARIO.AULA : TIPOS_DE_HORARIO.VISITA;
  // Valem para todas as academias (Johnny, 10/12/2026), com ou sem o Stronix 2.0.
  const horarios = horariosPara({
    horarios: isAula ? horariosExperimental : horariosVisita, tipo: horarioTipo,
    modalidade: modalityName, unidade: lead?.appointmentUnit || null, modalities, units,
  });
  const usaHorarios = horarios.length > 0;
  // Sem o Stronix 2.0, a quantidade é o passe livre do lead (trialClassesPlanned),
  // com ou sem horário: sem ela o lead perde o passe e o Visitante (code review
  // de 11/12/2026).
  const showQty = !freepassOn;
  const { registros, erro: erroDosRegistros } = useRegistrosDosHorarios({ db, enabled: usaHorarios });
  const ignorarIds = (registros || []).filter((r) => r.leadId === leadId && r.status === AULA_STATUS.AGENDADA).map((r) => r.id);
  const [slot, setSlot] = useState(null);
  const slotChave = `${horarioTipo}|${isAula ? modalityName : ''}`;
  const slotValido = slot && slot.chave === slotChave && horarios.some((h) => h.id === slot.horarioId) ? slot : null;
  const fpAt = usaHorarios ? (slotValido?.at || null) : whenInstant(when);
  const hint = usaHorarios
    ? (slotValido ? '' : 'Escolha um horário da lista.')
    : (whenIsFuture(when, nowMs) ? '' : 'Escolha um dia e horário futuros.');
  const fpChoice = freepassOn && isAula && fpData && !fpData.error
    ? metaFreepassChoice({
        lead, freepasses: fpData.freepasses, records: fpData.records, types: freepassTypes, modalities,
        modalidadeName: modalityName || null, appUser, at: fpAt, afterNoShow: isAfterNoShow, now,
      }).choice
    : null;
  const fpLine = !freepassOn || !isAula ? null
    : fpData === null ? { text: 'Conferindo o freepass…', tone: 'muted' }
      : fpData.error ? { text: 'Não deu para conferir o freepass. A remarcação confere de novo ao gravar.', tone: 'muted' }
        : { text: freepassChoiceText(fpChoice, modalityName || 'a modalidade'), tone: fpChoice.kind === 'avulsa' ? 'muted' : 'teal' };

  const handleConfirm = async () => {
    if (hint || submitting) return;
    const newDate = usaHorarios ? slotValido?.at : whenInstant(when);
    const horario = usaHorarios ? horarios.find((h) => h.id === slotValido?.horarioId) || null : null;
    if (usaHorarios && !horario) {
      toast.warning('Escolha um horário da lista.');
      return;
    }
    if (!(newDate && newDate.getTime() > Date.now())) {
      toast.warning('Escolha uma data e hora futuras.');
      return;
    }
    const finalQty = Number(qty) > 0 ? Math.floor(Number(qty)) : ((trialClassOptions && trialClassOptions[0]) || 1);
    const isSolo = professorSel === SOLO_TRAINING;
    const chosenProfessorId = isAula && !isSolo ? (professorSel || null) : null;
    const professorName = chosenProfessorId ? professorNameById(professores, chosenProfessorId) : null;
    setSubmitting(true);
    try {
      await onConfirm(newDate, note, apptType, isAula ? modalityName : null, isAula && showQty ? finalQty : null, chosenProfessorId, professorName, isAula && isSolo, horario);
    } finally {
      setSubmitting(false);
    }
  };

  const TypeIcon = isAula ? BookOpen : Building2;

  return (
    <PopupShell
      title={isAfterNoShow ? 'Agendar próxima tentativa' : `Remarcar ${isAula ? 'aula experimental' : 'visita'}`}
      lead={lead}
      context={context}
      busy={submitting}
      onClose={onClose}
      hint={hint}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={() => onClose && onClose()} disabled={submitting}>{isAfterNoShow ? 'Agora não' : 'Cancelar'}</PopupButton>
          <PopupButton onClick={handleConfirm} disabled={Boolean(hint) || submitting}>
            {submitting ? 'Salvando...' : (isAfterNoShow ? 'Agendar tentativa' : 'Remarcar')}
          </PopupButton>
        </>
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px]">
        <TypeIcon size={17} className="text-muted-foreground" aria-hidden="true" />
        <b className="font-semibold">{typeText}</b>
        {isAula && (
          <span className="text-muted-foreground">
            {modality || 'Sem modalidade'} · {professorText}{showQty && ` · ${qty} ${qty === 1 ? 'aula' : 'aulas'}`}
          </span>
        )}
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing((on) => !on)}
          className="ml-auto rounded-md text-[13px] font-semibold text-brand-700 hover:underline outline-none focus-visible:anel-foco dark:text-[#9FBCFF]"
        >
          {editing ? 'Pronto' : 'Alterar'}
        </button>
      </div>

      {editing && (
        <div className="grid gap-3">
          <div>
            <PopupLabel id={typeLabelId}>Tipo</PopupLabel>
            <RadioGroup value={apptType} onValueChange={setApptType} aria-labelledby={typeLabelId} className="flex gap-1 rounded-xl bg-muted p-[3px]">
              {TYPES.map((t) => (
                <RadioGroupOption
                  key={t.id}
                  value={t.id}
                  className={cn(
                    'h-[34px] flex-1 rounded-[9px] text-[13px] transition',
                    t.id === apptType ? 'bg-card font-semibold text-foreground shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t.label}
                </RadioGroupOption>
              ))}
            </RadioGroup>
          </div>
          {isAula && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <PopupLabel htmlFor={modalityId}>Modalidade</PopupLabel>
                <select
                  id={modalityId}
                  value={modality}
                  onChange={(e) => { setModality(e.target.value); setProfessorSel(''); }}
                  className={cn(POPUP_FIELD, 'w-full cursor-pointer')}
                >
                  <option value="">{(modalities || []).length ? 'Selecione' : 'Cadastre em Configurações'}</option>
                  {(modalities || []).map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
                </select>
              </div>
              {showQty && (
                <div>
                  <PopupLabel htmlFor={qtyId}>Aulas previstas</PopupLabel>
                  <select id={qtyId} value={qty} onChange={(e) => setQty(Number(e.target.value))} className={cn(POPUP_FIELD, 'num w-full cursor-pointer')}>
                    {qtyOptions.map((n) => <option key={n} value={n}>{n} {n === 1 ? 'aula' : 'aulas'}</option>)}
                  </select>
                </div>
              )}
              <div className={showQty ? 'col-span-2' : ''}>
                <PopupLabel htmlFor={professorId}>Professor</PopupLabel>
                <select id={professorId} value={professorSel} onChange={(e) => setProfessorSel(e.target.value)} className={cn(POPUP_FIELD, 'w-full cursor-pointer')}>
                  <option value="">Selecione</option>
                  {professorsForModality(professores, modalities, modality).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  <option value={SOLO_TRAINING}>{SOLO_TRAINING_LABEL}</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {fpLine && (
        <p
          data-slot="freepass-line"
          className={cn(
            'rounded-lg px-3 py-2.5 text-[12.5px] font-medium',
            fpLine.tone === 'teal'
              ? 'bg-teal-50 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {fpLine.text}
        </p>
      )}

      {usaHorarios ? (
        <div data-slot="horarios">
          <HorarioStep
            horarios={horarios} registros={registros} erro={erroDosRegistros} ignorarIds={ignorarIds}
            tipo={horarioTipo} modalities={modalities} units={units} valor={slotValido}
            onEscolher={(v) => setSlot({ ...v, chave: slotChave })}
            tone={isAula ? WZ_TONES.teal : WZ_TONES.brand} agora={now}
            rodape={isAula
              ? `Só aparecem os horários de aula experimental de ${modalityName}. Fora da lista, encaixe pela Agenda diária.`
              : `Só aparecem os horários de visita da unidade ${lead?.appointmentUnit}. Fora da lista, encaixe pela Agenda diária.`}
          />
        </div>
      ) : (
        <WhenPicker value={when} onChange={setWhen} who={firstName(lead?.name) || 'O lead'} nowMs={nowMs} autoFocus />
      )}
      <NoteToggle
        placeholder={isAfterNoShow ? 'Ex: combinar pela manhã, ligar antes' : 'Ex: lead pediu para remarcar por motivo de trabalho'}
        value={note}
        onChange={setNote}
      />
    </PopupShell>
  );
}
