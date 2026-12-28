import { useState, useRef, useEffect } from 'react';
import { ArrowUpRight, Ban, BookOpen, Building2, Calendar, Check, ChevronDown, Clock, Download, Phone, SlidersHorizontal, Timer, TrendingUp, Users } from 'lucide-react';
import { DAILY_GOAL_CATEGORIES, getLeadAppointmentDate } from '../lib/leads.js';
import { SEM_PROFESSOR, useCompromissos } from '../hooks/useCompromissos.js';
import { fmtApptDateLine, getApptAttendanceState, getApptFinalState, getSituacaoLabel, isApptSameDay } from '../lib/compromissos.js';
import { LIST_PAGE_SIZE } from '../lib/leadStatus.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL } from '../lib/professores.js';
import { getTrialPassNote } from '../lib/freePass.js';
import { cn } from '@/lib/utils';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Btn } from '../components/ui/Btn.jsx';
import { AppointmentExportModal } from '../modals/AppointmentExportModal.jsx';
import { ContactPhone } from '../components/profile/ContactPhone.jsx';

// Janela de confirmação rápida: da hora marcada até 15min depois. Fora dela o
// atalho continua clicável (sempre editável — decisão do Johnny), só perde o
// destaque de "confirmar agora".
const CONFIRM_WINDOW_MS = 15 * 60 * 1000;

// ==========================================
// APPOINTMENT TRACKING VIEW (AULAS EXPERIMENTAIS / VISITAS)
// ==========================================
// Tela SOMENTE LEITURA: lista os leads agendados para um tipo de
// compromisso ('aula_experimental' ou 'visita'), mostrando data marcada,
// situação e finalização. NADA é criado aqui — o cadastro e o
// acompanhamento continuam pela Linha do Tempo (LeadDetailsModal) e pela
// Meta Diária. Clicar numa linha apenas abre o perfil do lead p/ consulta.
// Os dados já chegam escopados por consultor (regra do Firestore): admin
// vê todos, consultor vê só os seus.
//
// Aulas (4a) e Visitas (5a) do handoff "Modernização de telas" compartilham
// o MESMO componente; a 4ª coluna é a única diferença estrutural (Passe
// livre nas aulas, Situação nas visitas).

// Nota do passe livre (só Aulas): getTrialPassNote/isPassActive vivem em
// lib/freePass.js (extraído daqui — reusado pela aba "Em andamento" e pelo
// relatório exportável, sem duplicar a conta de dias).

// Quadrado de situação (12×12): verde compareceu · vermelho no-show ·
// amarelo agendado/aguardando (inclui remarcou/cancelou — o tooltip detalha).
const attSquareClass = (attKey) =>
  attKey === 'attended' ? 'bg-emerald-600'
    : attKey === 'no_show' ? 'bg-rose-600'
      : attKey === 'rescheduled' ? 'bg-brand-600'
        : 'bg-amber-500';

function AppointmentTrackingView({ usersList, db, appointmentType }) {
  const {
    isAula, sellers, professores, contratos, setParams, dayTab, range, respFilter, profFilter,
    draftStart, setDraftStart, draftEnd, setDraftEnd, rangeErr, setRangeErr, applyRange, clearRange,
    filtered, visibleRows, visibleCount, setVisibleCount, dayTabs, hasActiveFilters, rangeLabel, filterSummary, pickDayTab, toggleResp,
  } = useCompromissos({ usersList, db, appointmentType });

  // SOMENTE CONSULTA (decisão do Johnny, 2026-07-30). O atalho de presença que
  // existia aqui saiu: marcar comparecimento passou a ser exclusividade da Meta
  // Diária, onde ficam as regras (promoção de fase, exceção de cliente, pergunta
  // de remarcar quem não veio). Ter dois lugares gravando o mesmo desfecho com
  // regras diferentes era a fonte de incoerência entre as telas. Esta lista
  // continua mostrando a situação de cada compromisso, só não deixa mudá-la.

  // Rótulos que mudam entre Aulas (4a) e Visitas (5a).
  const col1Label = isAula ? 'Aluno' : 'Visitante';
  const col4Label = isAula ? 'Passe livre' : 'Situação';
  const EmptyIcon = isAula ? BookOpen : Building2;
  const emptyTitle = isAula ? 'Nenhuma aula experimental por aqui' : 'Nenhuma visita por aqui';
  const emptySub = isAula
    ? 'As aulas agendadas pela Linha do Tempo e Meta Diária aparecem aqui.'
    : 'As visitas agendadas pela Linha do Tempo e Meta Diária aparecem aqui.';

  const [rangeOpen, setRangeOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Popovers fecham em clique fora / Esc (mesmo padrão do Kanban).
  const rangeWrapRef = useRef(null);
  const filterWrapRef = useRef(null);
  useEffect(() => {
    if (!rangeOpen && !filterOpen) return;
    const onPointerDown = (e) => {
      if (rangeWrapRef.current?.contains(e.target)) return;
      if (filterWrapRef.current?.contains(e.target)) return;
      setRangeOpen(false);
      setFilterOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setRangeOpen(false);
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [rangeOpen, filterOpen]);

  return (
    <>
      {/* Full-bleed: mesmo padrão do Kanban — header de página colado no
          header global e conteúdo de borda a borda sobre paper-50. */}
      <div className="-m-4 md:-m-8 h-[calc(100vh-4rem)] flex flex-col animate-fade-in">
        {/* Header da página: atalhos de dia + período + resumo + filtro */}
        <div className="h-16 shrink-0 relative z-20 bg-white dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-800 flex items-center gap-3 md:gap-5 px-4 md:px-7">
          <div className="h-full flex items-stretch gap-0.5">
            {dayTabs.map(t => {
              const active = !range && dayTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickDayTab(t.id)}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'h-full px-3 inline-flex items-center gap-[7px] text-[13px] font-semibold whitespace-nowrap transition-colors',
                    active
                      ? 'text-brand-700 dark:text-brand-300 shadow-[inset_0_-2px_0_var(--color-brand-600)]'
                      : 'text-gray-500 hover:text-gray-700 dark:text-neutral-400 dark:hover:text-neutral-200'
                  )}
                >
                  {t.label}
                  <span
                    className={cn(
                      'text-[10.5px] font-bold px-1.5 py-px rounded-md tabular-nums',
                      active
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400'
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Período personalizado (pílula premium + popover) */}
          <div ref={rangeWrapRef} className="relative flex items-center ml-1 shrink-0">
            <button
              type="button"
              onClick={() => setRangeOpen(o => !o)}
              aria-haspopup="dialog"
              aria-expanded={rangeOpen}
              className={cn(
                'h-[34px] px-3.5 rounded-full border text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-shadow duration-200',
                range
                  ? 'bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white border-transparent shadow-[0_4px_14px_-4px_rgba(43,89,255,.5)]'
                  : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 text-gray-600 dark:text-neutral-300 shadow-sm hover:border-brand-200 dark:hover:border-brand-500/40'
              )}
            >
              <Calendar className="size-[13px]" />
              {rangeLabel}
              <ChevronDown className="size-3" strokeWidth={2.2} />
            </button>

            {rangeOpen && (
              <div className="absolute left-0 top-11 w-[288px] rounded-2xl bg-white dark:bg-ink-800 border border-slate-200 dark:border-ink-700 shadow-[0_24px_56px_-12px_rgba(14,26,64,.28)] overflow-hidden z-30">
                <div className="px-4 py-3.5 flex items-center gap-[11px] bg-[linear-gradient(135deg,#F5F8FF,#EAF0FF)] dark:bg-none dark:bg-white/[0.04] border-b border-[#E3EBFF] dark:border-white/10">
                  <span className="size-8 rounded-[10px] shrink-0 grid place-items-center bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white shadow-[0_4px_10px_-2px_rgba(43,89,255,.45)]">
                    <Calendar className="size-[15px]" />
                  </span>
                  <div>
                    <div className="text-[13px] font-bold text-ink-900 dark:text-white">Período personalizado</div>
                    <div className="mt-px text-[11px] text-slate-500 dark:text-neutral-400">Selecione até 30 dias</div>
                  </div>
                </div>
                <div className="px-4 pt-3.5 pb-4">
                  <div className="flex gap-2">
                    <label className="flex-1 flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[.06em] text-gray-400 dark:text-neutral-500">Início</span>
                      <input
                        type="date"
                        value={draftStart}
                        max={draftEnd || undefined}
                        onChange={(e) => { setDraftStart(e.target.value); setRangeErr(''); }}
                        className="h-[34px] rounded-[9px] border border-slate-200 dark:border-neutral-700 bg-paper-50 dark:bg-neutral-800 outline-none text-[12px] px-2 text-gray-900 dark:text-white focus:border-brand-500"
                      />
                    </label>
                    <label className="flex-1 flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[.06em] text-gray-400 dark:text-neutral-500">Fim</span>
                      <input
                        type="date"
                        value={draftEnd}
                        min={draftStart || undefined}
                        onChange={(e) => { setDraftEnd(e.target.value); setRangeErr(''); }}
                        className="h-[34px] rounded-[9px] border border-slate-200 dark:border-neutral-700 bg-paper-50 dark:bg-neutral-800 outline-none text-[12px] px-2 text-gray-900 dark:text-white focus:border-brand-500"
                      />
                    </label>
                  </div>
                  {rangeErr && (
                    <div className="mt-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400">{rangeErr}</div>
                  )}
                  <div className="mt-3 flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={clearRange}
                      className="h-[34px] px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-600 dark:text-neutral-300 text-[12px] font-semibold transition-colors"
                    >
                      Limpar
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (applyRange()) setRangeOpen(false); }}
                      className="h-[34px] px-[18px] rounded-full bg-[linear-gradient(135deg,#2B59FF,#1C3FC4)] text-white text-[12px] font-bold shadow-[0_4px_14px_-4px_rgba(43,89,255,.5)] hover:shadow-[0_6px_18px_-4px_rgba(43,89,255,.65)] transition-shadow"
                    >
                      Aplicar período
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex-1" />

          <div className="hidden md:block text-[11.5px] text-slate-500 dark:text-neutral-400 whitespace-nowrap tabular-nums shrink-0">
            <span className="font-semibold text-gray-700 dark:text-neutral-200">{filterSummary}</span>
          </div>

          {/* Filtros (Responsável e, nas Aulas, Professor): toda a equipe usa, como o gestor. */}
          <div ref={filterWrapRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setFilterOpen(o => !o)}
              title="Filtros"
              aria-haspopup="dialog"
              aria-expanded={filterOpen}
              className={cn(
                'relative size-[38px] rounded-[11px] border grid place-items-center transition-colors',
                hasActiveFilters
                  ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-500/15 dark:border-brand-500/30 dark:text-brand-300'
                  : 'bg-paper-50 border-slate-200 text-gray-600 hover:border-brand-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-brand-500/40'
              )}
            >
              <SlidersHorizontal className="size-[17px]" />
              {hasActiveFilters && (
                <span className="absolute -top-[5px] -right-[5px] min-w-4 h-4 px-1 rounded-full bg-accent-500 text-white text-[9.5px] font-bold grid place-items-center ring-2 ring-white dark:ring-neutral-900 tabular-nums">
                  {respFilter.length + (isAula ? profFilter.length : 0)}
                </span>
              )}
            </button>

            {filterOpen && (
              <div className="absolute right-0 top-[46px] w-[264px] rounded-[14px] bg-white dark:bg-ink-800 border border-slate-200 dark:border-ink-700 shadow-[0_16px_40px_-8px_rgba(14,26,64,.22)] overflow-hidden z-30">
                <div className="px-3.5 pt-3 pb-2.5 flex items-center justify-between border-b border-slate-100 dark:border-white/10">
                  <span className="text-[12.5px] font-bold text-gray-900 dark:text-white">Filtros</span>
                  <button
                    type="button"
                    onClick={() => setParams({ resp: [], prof: [] })}
                    className="text-[11.5px] font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300 transition-colors"
                  >
                    Limpar
                  </button>
                </div>
                <div className="pt-2.5 px-2 pb-3">
                  <div className="px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500">
                    Responsável
                  </div>
                  <button
                    type="button"
                    onClick={() => setParams({ resp: [] })}
                    className={cn(
                      'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                      respFilter.length === 0 ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                    )}
                  >
                    <span className="size-6 rounded-full grid place-items-center bg-paper-100 text-slate-500 dark:bg-neutral-800 dark:text-neutral-400 shrink-0">
                      <Users className="size-[13px]" />
                    </span>
                    <span className={cn('flex-1 text-[12.5px] text-gray-900 dark:text-white truncate', respFilter.length === 0 ? 'font-bold' : 'font-medium')}>
                      Toda a equipe
                    </span>
                    {respFilter.length === 0 && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                  </button>
                  {sellers.map(u => {
                    const selected = respFilter.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleResp(u.id)}
                        className={cn(
                          'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                          selected ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                        )}
                      >
                        <Avatar name={u.name} size={24} />
                        <span className={cn('flex-1 text-[12.5px] text-gray-900 dark:text-white truncate', selected ? 'font-bold' : 'font-medium')}>
                          {u.name}
                        </span>
                        {selected && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>

                {isAula && (
                  <div className="pt-2.5 px-2 pb-1 border-t border-slate-100 dark:border-white/10 mt-1">
                    <div className="px-1.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500">
                      Professor
                    </div>
                    {(professores || []).map((p) => {
                      const selected = profFilter.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setParams((v) => {
                            const atual = v.prof || SEM_PROFESSOR;
                            return { prof: atual.includes(p.id) ? atual.filter(x => x !== p.id) : [...atual, p.id] };
                          })}
                          className={cn(
                            'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                            selected ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                          )}
                        >
                          <span className="flex-1 text-[12.5px] text-gray-900 dark:text-white truncate">{p.nome}</span>
                          {selected && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setParams((v) => {
                        const atual = v.prof || SEM_PROFESSOR;
                        return { prof: atual.includes(SOLO_TRAINING) ? atual.filter(x => x !== SOLO_TRAINING) : [...atual, SOLO_TRAINING] };
                      })}
                      className={cn(
                        'w-full flex items-center gap-[9px] px-2 py-[7px] rounded-[9px] text-left transition-colors',
                        profFilter.includes(SOLO_TRAINING) ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
                      )}
                    >
                      <span className="flex-1 text-[12.5px] text-gray-900 dark:text-white truncate">{SOLO_TRAINING_LABEL}</span>
                      {profFilter.includes(SOLO_TRAINING) && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Exportar (PDF + CSV) — filtros próprios no modal, não usa o
              recorte da tela (aba de dia / range / filtro de responsável). */}
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            title="Exportar relatório"
            className="size-[38px] rounded-[11px] border grid place-items-center transition-colors bg-paper-50 border-slate-200 text-gray-600 hover:border-brand-200 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-brand-500/40 shrink-0"
          >
            <Download className="size-[17px]" />
          </button>
        </div>

        {/* Conteúdo: tabela em card + legenda */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 md:px-7 pt-5 pb-7">
          <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,.06)]">
            <div className={cn('hidden md:grid px-5 py-3 border-b border-slate-100 dark:border-neutral-800 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500', isAula ? 'md:grid-cols-[1.5fr_0.95fr_1fr_1fr_1.3fr_0.85fr]' : 'md:grid-cols-[1.5fr_0.95fr_1fr_1.3fr_0.85fr]')}>
              <span>{col1Label}</span><span>Objetivo</span><span>Data marcada</span>{isAula && <span>Professor</span>}<span>{col4Label}</span><span className="text-center">Finalizou</span>
            </div>

            {filtered.length === 0 ? (
              <div className="py-16 text-center grid place-items-center gap-2">
                <EmptyIcon className="size-[22px] opacity-40 text-slate-400" />
                <p className="text-[14px] font-semibold text-gray-700 dark:text-neutral-200">{emptyTitle}</p>
                <p className="text-[12.5px] text-slate-400 dark:text-neutral-500">{emptySub}</p>
              </div>
            ) : (
              visibleRows.map(l => {
                const d = getLeadAppointmentDate(l);
                const att = getApptAttendanceState(l);
                const fin = getApptFinalState(l, contratos);
                const pass = isAula ? getTrialPassNote(l) : null;
                const isToday = isApptSameDay(d);
                const isPending = att.key === 'pending';
                const consultantFirst = (l.consultantName || '').trim().split(/\s+/)[0] || '';
                const sitLabel = getSituacaoLabel(att.key);
                const sitTitle = att.key === 'pending' ? 'Agendado · aguardando desfecho' : sitLabel;
                return (
                  <LeadLink
                    key={l.id}
                    leadId={l.id}
                    draggable={false}
                    className={cn(
                      'grid grid-cols-1 gap-2 md:gap-0 md:items-center px-5 py-3 border-b border-slate-100 dark:border-neutral-800 last:border-b-0 cursor-pointer bg-white dark:bg-neutral-900 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors outline-none focus-visible:bg-slate-50 dark:focus-visible:bg-white/[0.03] focus-visible:ring-inset focus-visible:anel-foco',
                      isAula ? 'md:grid-cols-[1.5fr_0.95fr_1fr_1fr_1.3fr_0.85fr]' : 'md:grid-cols-[1.5fr_0.95fr_1fr_1.3fr_0.85fr]'
                    )}
                  >
                    {/* Aluno / Visitante */}
                    <div className="flex items-center gap-[11px] min-w-0">
                      <Avatar name={l.name} size={32} />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">{l.name}</div>
                        <div className="mt-px flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-neutral-400 tabular-nums">
                          <span className="inline-flex items-center gap-1"><Phone className="size-[11px]" /> <ContactPhone lead={l} /></span>
                          {consultantFirst && (
                            <>
                              <span className="size-1 rounded-full bg-slate-300 dark:bg-white/20" />
                              <span className="text-[11px] text-brand-600 dark:text-brand-300">@{consultantFirst}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Objetivo (dor/necessidade do cadastro) */}
                    <div className="min-w-0 md:pr-3">
                      <span className="block text-[12.5px] font-medium text-gray-700 dark:text-neutral-300 truncate" title={l.dor || ''}>
                        {l.dor || '—'}
                      </span>
                    </div>

                    {/* Data marcada */}
                    <div
                      className={cn(
                        'inline-flex items-center gap-1.5 text-[12.5px] tabular-nums whitespace-nowrap',
                        isPending
                          ? 'font-medium text-amber-700 dark:text-amber-400'
                          : isToday
                            ? 'font-bold text-brand-700 dark:text-brand-300'
                            : 'font-medium text-gray-700 dark:text-neutral-300'
                      )}
                    >
                      <Calendar className="size-[13px] shrink-0" />
                      {fmtApptDateLine(d)}
                    </div>

                    {/* Professor (só Aulas) */}
                    {isAula && (
                      <div className="min-w-0 text-[12.5px] font-medium text-gray-700 dark:text-neutral-300 truncate">
                        {l.appointmentSoloTraining ? SOLO_TRAINING_LABEL : (l.appointmentProfessorName || '—')}
                      </div>
                    )}

                    {/* 4ª coluna: Passe livre (Aulas) ou Situação (Visitas) */}
                    {isAula ? (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span title={att.label} className={cn('size-3 rounded shrink-0', attSquareClass(att.key))} />
                          <span className="text-[12.5px] font-semibold text-gray-700 dark:text-neutral-200 truncate">
                            {l.appointmentModality || '—'}
                          </span>
                        </div>
                        {pass && (
                          <div className={cn('mt-[3px] inline-flex items-center gap-[5px] text-[11px] tabular-nums', pass.cls)}>
                            <Timer className="size-[11px] shrink-0" />
                            {pass.text}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span title={sitTitle} className={cn('size-3 rounded shrink-0', attSquareClass(att.key))} />
                          <span className="text-[12.5px] font-semibold text-gray-700 dark:text-neutral-200 truncate">{sitLabel}</span>
                        </div>
                      </div>
                    )}

                    {/* Finalizou */}
                    <div className="md:text-center">
                      {fin.tone === 'emerald' ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-600 text-white whitespace-nowrap shadow-[0_1px_2px_rgba(5,150,105,.35)]">
                          <TrendingUp className="size-[11px]" strokeWidth={2.4} />
                          {fin.label}
                        </span>
                      ) : fin.tone === 'brand' ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold px-2.5 py-1 rounded-full bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300 whitespace-nowrap">
                          <ArrowUpRight className="size-[11px]" strokeWidth={2.4} />
                          {fin.label}
                        </span>
                      ) : fin.tone === 'rose' ? (
                        <span
                          title={fin.reason || 'Perdido'}
                          className="inline-flex items-center gap-[5px] text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 whitespace-nowrap"
                        >
                          <Ban className="size-[11px]" strokeWidth={2.2} />
                          Perdido
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-medium text-slate-400 dark:text-neutral-500 whitespace-nowrap">
                          <Clock className="size-[11px]" strokeWidth={2.2} />
                          Em andamento
                        </span>
                      )}
                    </div>
                  </LeadLink>
                );
              })
            )}
          </div>

          {/* Legenda dos quadrados de situação */}
          <div className="mt-3 flex items-center gap-4 px-1 text-[11px] text-slate-400 dark:text-neutral-500">
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-emerald-600" /> compareceu</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-rose-600" /> não compareceu</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-brand-600" /> remarcado</span>
            <span className="inline-flex items-center gap-[5px]"><span className="size-3 rounded bg-amber-500" /> agendado</span>
          </div>

          {filtered.length > visibleCount && (
            <div className="flex justify-center pt-4">
              <Btn kind="soft" onClick={() => setVisibleCount(c => c + LIST_PAGE_SIZE)}>
                Carregar mais ({visibleRows.length} de {filtered.length})
              </Btn>
            </div>
          )}
        </div>
      </div>

      {exportOpen && (
        <AppointmentExportModal
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          db={db}
          appointmentType={appointmentType}
          isAula={isAula}
          usersList={sellers}
        />
      )}
    </>
  );
}
export { AppointmentTrackingView };
