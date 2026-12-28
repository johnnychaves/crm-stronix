import { DAILY_GOAL_CATEGORIES, getAppointmentOutcomeMeta, getLeadAppointmentType, getLeadAppointmentDate } from '../lib/leads.js';
import { isMetaParticipant } from '../lib/acesso.js';
import { DG_CATEGORY_META, COLOR_TONES } from '../lib/dailyGoal.js';
import { frozenDayText } from '../lib/rotinasTela.js';
import { MetaFocoScreen } from '../components/dailygoal/foco/MetaFocoScreen.jsx';
import { RitmoCard, SideCard, SideSection } from '../components/dailygoal/foco/FocoParts.jsx';
import { AgendaHoje } from '../components/dailygoal/foco/AgendaHoje.jsx';
import { RoutineCard } from '../components/dailygoal/RoutineCard.jsx';
import { SuasMetasCard } from '../components/dailygoal/SuasMetasCard.jsx';
import { OutcomePopover } from '../components/dailygoal/OutcomePopover.jsx';
import { correctableOutcome } from '../lib/outcomeCorrection.js';
import { formatHourLabel } from '../lib/format.js';
import { contactOf } from '../lib/guardian.js';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { ContactPhone } from '../components/profile/ContactPhone.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { RenewalOutcomeModal } from '../modals/RenewalOutcomeModal.jsx';
import { ContactOutcomeModal } from '../modals/ContactOutcomeModal.jsx';
import { LancarContrato } from '../modals/LancarContrato.jsx';
import { RescheduleModal } from '../modals/RescheduleModal.jsx';
import { NextContactModal } from '../modals/NextContactModal.jsx';
import { BookOpen, Building2, Check, ChevronRight, MessageCircle, MessageSquare, Phone, RefreshCw } from 'lucide-react';
import { useMetaDiaria } from '../hooks/useMetaDiaria.js';

// DAILY GOAL VIEW — DESIGN PRIMITIVES
// ==========================================
// (metadados de categoria/cores e a lógica de slots moraram aqui; foram para
// src/lib/dailyGoal.js, que guarda a regra pura e testada)


function DgCategoryChip({ slug }) {
  const m = DG_CATEGORY_META[slug];
  if (!m) return null;
  const t = COLOR_TONES[m.color];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md whitespace-nowrap ${t.soft} ${t.text} ${t.darkSoft} ${t.darkText}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`}></span>
      {m.short}
    </span>
  );
}

// Tipo (ícone + label) do compromisso, usado no card "Amanhã".
function dgApptTypeMeta(lead) {
  const t = getLeadAppointmentType(lead); // 'visita' | 'aula_experimental' | null
  if (t === 'visita') return { Icon: Building2, label: 'Visita' };
  if (t === 'aula_experimental') return { Icon: BookOpen, label: 'Aula exp.' };
  const ft = String(lead?.nextFollowUpType || '');
  if (/liga/i.test(ft)) return { Icon: Phone, label: 'Ligação' };
  if (/mensagem|whats/i.test(ft)) return { Icon: MessageCircle, label: 'Mensagem' };
  return { Icon: MessageSquare, label: 'Contato' };
}

// Nomes dos dias da semana (0=dom..6=sáb), usados no seletor de dias da
// meta nas Configurações Gerais.
const DG_WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// `now`, `saving` e `onCorrect` ligam a correção do desfecho: sem onCorrect o
// card só mostra o texto, como antes. Sem hook, porque o metaLinks.test chama
// o componente como função.
export function DoneCard({ lead, now = null, saving = false, onReschedule, onCorrect }) {
  const firstDoneSlug = (lead.categorySlugs || []).find(s => lead.categoryStatus?.[s]);
  const outcomeMeta = lead.appointmentOutcome ? getAppointmentOutcomeMeta(lead.appointmentOutcome) : null;
  // O desfecho de outro dia fecha o Atrasado: a categoria do compromisso sai do
  // tipo do agendamento, para a correção e o Remarcar valerem também ali.
  const tarde = now && lead.categoryStatus?.[DAILY_GOAL_CATEGORIES.ATRASADO] && correctableOutcome(lead, now);
  const apptSlug = (lead.categorySlugs || []).find(
    s => s === DAILY_GOAL_CATEGORIES.VISITA_HOJE || s === DAILY_GOAL_CATEGORIES.AULA_HOJE
  ) || (tarde ? (getLeadAppointmentType(lead) === 'visita' ? DAILY_GOAL_CATEGORIES.VISITA_HOJE : DAILY_GOAL_CATEGORIES.AULA_HOJE) : undefined);
  const correctable = apptSlug && onCorrect && now ? correctableOutcome(lead, now) : null;
  // relative: base da camada do link esticado. Sem o onClick do container o
  // clique simples empilha uma entrada só no histórico.
  return (
    <div className="relative flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/60 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/[0.05] cursor-pointer hover:bg-white dark:hover:bg-white/[0.04] transition">
      <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 grid place-items-center pop">
        <Check size={13} />
      </div>
      <Avatar name={lead.name} size={28} photoUrl={lead.photoUrl || null} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {/* draggable={false}: a camada cobre o card inteiro, e sem isto o
              card vira um endereço arrastável. */}
          <LeadLink
            leadId={lead.id}
            stretched
            draggable={false}
            className="font-medium text-[13px] text-slate-800 dark:text-slate-100 line-through decoration-slate-400/60 truncate outline-none after:rounded-xl focus-visible:after:ring-inset focus-visible:after:anel-foco"
          >
            {lead.name}
          </LeadLink>
          {firstDoneSlug && <DgCategoryChip slug={firstDoneSlug} />}
        </div>
        {correctable ? (
          // relative z-10: por cima da camada do link esticado, igual ao Remarcar.
          <div className="mt-1">
            <OutcomePopover
              size="sm"
              outcome={correctable}
              saving={saving}
              className="relative z-10"
              title={`Desfecho de ${lead.name || 'lead sem nome'}`}
              onPick={(to) => onCorrect(lead, apptSlug, to)}
            />
          </div>
        ) : outcomeMeta ? (
          <div className="text-[11.5px] text-slate-500 dark:text-slate-400">{outcomeMeta.icon} {outcomeMeta.label}</div>
        ) : (
          <div className="text-[11.5px] text-slate-500 dark:text-slate-400">Concluído</div>
        )}
      </div>
      {apptSlug && onReschedule && (
        <button
          type="button"
          onClick={() => onReschedule(lead, apptSlug)}
          title="Remarcar agendamento"
          className="relative z-10 w-7 h-7 grid place-items-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition shrink-0"
        >
          <RefreshCw size={13} />
        </button>
      )}
      <ChevronRight size={16} className="text-slate-400" />
    </div>
  );
}

// Uma linha da prévia de amanhã. É link de verdade, como as outras entradas da
// ficha, e fica num componente próprio para o teste em node conseguir
// renderizá-la sem montar a Meta inteira. A âncora é a linha inteira, então
// draggable={false}, senão arrastar em qualquer ponto dela arrastaria o
// endereço da ficha para outra aba ou para um campo de texto.
export function TomorrowApptRow({ lead, when }) {
  const { Icon, label } = dgApptTypeMeta(lead);
  return (
    <LeadLink
      leadId={lead.id}
      draggable={false}
      className="w-full flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-white dark:bg-white/[0.03] hover:border-slate-300 dark:hover:border-white/10 transition outline-none focus-visible:ring-inset focus-visible:anel-foco"
    >
      <Avatar name={lead.name} size={38} photoUrl={lead.photoUrl || null} />
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">{lead.name}</div>
        <div className="text-[12px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1"><Icon size={12} /> {label}</span>
          {contactOf(lead).phone && (
            <>
              <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
              <ContactPhone lead={lead} showName />
            </>
          )}
        </div>
      </div>
      <span className="num text-[12.5px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">{formatHourLabel(when)}</span>
    </LeadLink>
  );
}

// ==========================================
// DAILY GOAL VIEW (META DIÁRIA)
// ==========================================

function DailyGoalView({ seletor = null, ...props }) {
  const { appUser, db, usersList, listenersActive = true, pronto = true } = props;
  const {
    meta, metaAuthUid, soOlhar, filter, setFilter, now, liveNow, rescheduleTarget, setRescheduleTarget, nextContactTarget, setNextContactTarget,
    renewalTarget, setRenewalTarget, matriculaTarget, setMatriculaTarget, contactTarget, setContactTarget, metaWeekdays, slaOverdueDays,
    renewalCheckpoints, freepassOn, historyRead, ritmoMes, processedLeads, esperas, savingAgendaId, dayAgenda, markAgendaPresence, totalSlots,
    doneSlots, progress, volume, volumeMonth, perfectDay, done, openOutcomePopup, handleRescheduleTask, handleOutcome, handleCorrectOutcome,
    concludeTask, commitNextContact, commitNoNextContact, handleReschedule, handleRenewalOutcomeDone, handleRenewalContractSaved, handleWhatsapp,
    handleStronizap, handleCall, tomorrowAppts, greeting, todayLabel, firstName, expectedHits, amanha,
  } = useMetaDiaria(props);

  const modals = (
    <>
      {rescheduleTarget && (
        <RescheduleModal
          lead={rescheduleTarget.lead}
          categorySlug={rescheduleTarget.categorySlug}
          currentDate={getLeadAppointmentDate(rescheduleTarget.lead)}
          currentType={getLeadAppointmentType(rescheduleTarget.lead)}
          flow={rescheduleTarget.flow || 'manual'}
          onConfirm={handleReschedule}
          onClose={() => setRescheduleTarget(null)}
          db={db}
          appUser={appUser}
          freepassOn={freepassOn}
        />
      )}

      {nextContactTarget && (
        <NextContactModal
          lead={nextContactTarget.lead}
          contextLabel={nextContactTarget.contextLabel}
          onPick={commitNextContact}
          onSkip={commitNoNextContact}
          onClose={() => setNextContactTarget(null)}
        />
      )}

      {renewalTarget && (
        <RenewalOutcomeModal
          lead={renewalTarget.lead}
          appUser={appUser}
          db={db}
          activeCheckpoint={renewalTarget.activeCheckpoint}
          variant={renewalTarget?.variant || 'renovacao'}
          initialOutcome={renewalTarget.initialOutcome}
          onDone={handleRenewalOutcomeDone}
          onClose={() => setRenewalTarget(null)}
        />
      )}

      {matriculaTarget && (
        <LancarContrato
          usersList={usersList}
          lead={matriculaTarget.lead}
          appUser={appUser}
          db={db}
          mode="renovacao"
          renewedFromId={matriculaTarget.lead.currentContractId || null}
          onClose={() => setMatriculaTarget(null)}
          // `stale`: o modal já foi fechado pelo X (gravação pendente sem internet) e pode ter sido reaberto; não fecha o de agora.
          // A marca do dia vale nos dois casos, porque o contrato foi salvo, e vai para o alvo deste modal.
          onDone={({ stale } = {}) => { if (!stale) setMatriculaTarget(null); handleRenewalContractSaved(matriculaTarget); }}
        />
      )}

      {contactTarget && (
        <ContactOutcomeModal
          lead={contactTarget.lead}
          categorySlug={contactTarget.categorySlug}
          initialOutcome={contactTarget.initialOutcome}
          appUser={appUser}
          db={db}
          onDone={() => setContactTarget(null)}
          onClose={() => setContactTarget(null)}
        />
      )}
    </>
  );

  const tomorrowRow = ({ lead, when }) => <TomorrowApptRow key={lead.id} lead={lead} when={when} />;
  return (
    <div className="animate-fade-in">
      <MetaFocoScreen
        strip={{
          greeting, firstName, todayLabel, now, totalSlots, doneSlots, progress, volume,
          live: listenersActive,
          extra: seletor,
          titulo: soOlhar ? `Meta diária de ${firstName}` : null,
          frozenDay: listenersActive ? '' : frozenDayText(now, liveNow),
          streak: ritmoMes.streak,
        }}
        processedLeads={processedLeads}
        esperas={esperas}
        now={now}
        sla={slaOverdueDays}
        renewalCheckpoints={renewalCheckpoints}
        meId={meta.id}
        somenteLeitura={soOlhar ? firstName : null}
        foco={filter}
        onFoco={setFilter}
        totalSlots={totalSlots}
        doneSlots={doneSlots}
        volume={volume}
        perfectDay={perfectDay}
        tomorrow={tomorrowAppts.length > 0 && (
          <div className="mt-6 border-t border-border pt-5">
            <h3 className="font-display text-[14px] font-bold">Amanhã, {amanha}</h3>
            {/* Até 4, como a lateral: a lista inteira está no "Amanhã" ao lado. */}
            <div className="mt-2.5 flex flex-col gap-2">{tomorrowAppts.slice(0, 4).map(tomorrowRow)}</div>
            {tomorrowAppts.length > 4 && <p className="mt-2 text-[12.5px] text-muted-foreground">E mais {tomorrowAppts.length - 4} no "Amanhã", ao lado.</p>}
          </div>
        )}
        carregando={!pronto}
        onOutcome={handleOutcome}
        onReschedule={(l, s) => setRescheduleTarget({ lead: l, categorySlug: s })}
        onPostpone={handleRescheduleTask}
        onOutcomePopup={openOutcomePopup}
        onConclude={concludeTask}
        onWhatsapp={handleWhatsapp}
        onStronizap={appUser?.tenantZap ? handleStronizap : null}
        onCall={handleCall}
        aside={(
          <>
            <AgendaHoje rows={dayAgenda.rows} now={now} savingId={savingAgendaId} onMark={soOlhar ? null : markAgendaPresence} />
            <RitmoCard ritmo={ritmoMes} expected={expectedHits} volumeMonth={volumeMonth} estado={historyRead.uid !== metaAuthUid ? 'carregando' : historyRead.erro ? 'erro' : 'ok'} />
            {freepassOn && !soOlhar && <SuasMetasCard db={db} appUser={appUser} enabled={listenersActive} now={now} />}
            {isMetaParticipant(appUser) && (
              <RoutineCard db={db} appUser={appUser} enabled={listenersActive} now={now} metaWeekdays={metaWeekdays} />
            )}
            <SideCard>
              <SideSection
                title={`Amanhã, ${amanha}`}
                note="Não conta na meta de hoje"
                items={tomorrowAppts}
                empty="Nada agendado para amanhã."
                renderItem={tomorrowRow}
              />
              <SideSection
                title="Feitos hoje"
                count={done.length}
                items={done}
                empty="Nenhuma tarefa concluída ainda."
                moreLabel="Ver todos"
                renderItem={(lead) => (
                  <DoneCard
                    key={lead.id}
                    lead={lead}
                    now={now}
                    saving={savingAgendaId === lead.id}
                    onReschedule={soOlhar ? undefined : (l, s) => setRescheduleTarget({ lead: l, categorySlug: s })}
                    onCorrect={soOlhar ? undefined : handleCorrectOutcome}
                  />
                )}
              />
            </SideCard>
          </>
        )}
      />
      {modals}
    </div>
  );
}
export { DailyGoalView, DG_WEEKDAY_NAMES };
