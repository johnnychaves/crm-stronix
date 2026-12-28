import { FileDown, Printer, Users, Check } from 'lucide-react';
import { REPORT_OUTCOME_OPTIONS } from '../lib/appointmentReport.js';
import { useExportarCompromissos } from '../hooks/useExportarCompromissos.js';
import { cn } from '../lib/utils.js';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog.jsx';
import { Field, StyledInput } from '../components/ui/Field.jsx';
import { Btn } from '../components/ui/Btn.jsx';

// ==========================================================================
// EXPORTAR RELATÓRIO (Visitas/Aulas) — PDF (impressão) + CSV. Filtros PRÓPRIOS
// deste modal (não usam o recorte da tela): Período, Responsável, Professor
// (só Aulas), Modalidade (só Aulas), Desfecho. Busca sua PRÓPRIA janela via
// appointmentsInWindowQuerySpec (mesmo índice #5 da tela, sem índice novo) —
// o período do relatório pode ser bem maior que o que a tela tem carregado.
// Regra de filtro/formatação mora em lib/appointmentReport.js (testado); aqui
// é só UI + fetch + acionar impressão/download.
// ==========================================================================

function ToggleRow({ label, selected, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2 px-2.5 py-[7px] rounded-[9px] text-left transition-colors',
        selected ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-paper-50 dark:hover:bg-white/5'
      )}
    >
      <span className={cn('flex-1 text-[12.5px] truncate text-gray-900 dark:text-white', selected ? 'font-bold' : 'font-medium')}>
        {label}
      </span>
      {selected && <Check className="size-3.5 text-brand-600 dark:text-brand-400 shrink-0" strokeWidth={2.6} />}
    </button>
  );
}

function MultiSelectGroup({ title, options, selected, onToggle }) {
  if (!options.length) return null;
  return (
    <div>
      <div className="px-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[.07em] text-gray-400 dark:text-neutral-500">
        {title}
      </div>
      <div className="max-h-[136px] overflow-y-auto thin-scroll rounded-[9px] border border-slate-100 dark:border-white/[0.06] p-1">
        {options.map((o) => (
          <ToggleRow key={o.value} label={o.label} selected={selected.includes(o.value)} onClick={() => onToggle(o.value)} />
        ))}
      </div>
    </div>
  );
}

function AppointmentExportModal({ open, onClose, db, appointmentType, isAula, usersList }) {
  const {
    draftStart, setDraftStart, draftEnd, setDraftEnd, busy,
    respIds, profIds, modalityNames, outcomes, setRespIds, setProfIds, setModalityNames, setOutcomes,
    toggle, respOptions, profOptions, modalityOptions, handlePrint, handleDownloadCsv,
  } = useExportarCompromissos({ db, appointmentType, isAula, usersList });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="z-[210] w-full sm:max-w-lg p-0 gap-0 overflow-hidden flex flex-col max-h-[90vh]" overlayClassName="z-[210]">
        <DialogHeader className="shrink-0 flex flex-row items-center gap-3 text-left px-6 py-4 border-b border-slate-100 dark:border-white/[0.06]">
          <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
            <FileDown size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-[17px] font-bold tracking-tight leading-tight font-display">Exportar relatório</DialogTitle>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate">{isAula ? 'Aulas experimentais' : 'Visitas'}</p>
          </div>
        </DialogHeader>

        <div className="px-6 py-5 overflow-y-auto thin-scroll space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="De" required>
              <StyledInput type="date" value={draftStart} max={draftEnd || undefined} onChange={(e) => setDraftStart(e.target.value)} />
            </Field>
            <Field label="Até" required>
              <StyledInput type="date" value={draftEnd} min={draftStart || undefined} onChange={(e) => setDraftEnd(e.target.value)} />
            </Field>
          </div>

          {/* Responsável: toda a equipe escolhe, como o gestor. O relatório
              traz os agendamentos da academia inteira para todo mundo. */}
          <MultiSelectGroup title="Responsável" options={respOptions} selected={respIds} onToggle={toggle(setRespIds)} />
          {respOptions.length === 0 && (
            <p className="text-[11.5px] text-slate-400 dark:text-slate-500 inline-flex items-center gap-1.5"><Users className="size-[13px]" /> Nenhum responsável cadastrado.</p>
          )}

          {isAula && (
            <MultiSelectGroup title="Professor" options={profOptions} selected={profIds} onToggle={toggle(setProfIds)} />
          )}

          {isAula && (
            <MultiSelectGroup title="Modalidade" options={modalityOptions} selected={modalityNames} onToggle={toggle(setModalityNames)} />
          )}

          <MultiSelectGroup title="Desfecho" options={REPORT_OUTCOME_OPTIONS} selected={outcomes} onToggle={toggle(setOutcomes)} />
        </div>

        <div className="shrink-0 px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 border-t border-slate-100 dark:border-white/[0.05]">
          <Btn kind="soft" size="md" onClick={onClose} disabled={Boolean(busy)}>Cancelar</Btn>
          <div className="flex-1" />
          <Btn kind="secondary" size="md" icon={<Printer size={14} />} onClick={handlePrint} disabled={Boolean(busy)}>
            {busy === 'print' ? 'Gerando…' : 'Imprimir / PDF'}
          </Btn>
          <Btn kind="brand" size="md" icon={<FileDown size={14} />} onClick={handleDownloadCsv} disabled={Boolean(busy)}>
            {busy === 'csv' ? 'Gerando…' : 'Baixar CSV'}
          </Btn>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { AppointmentExportModal };
