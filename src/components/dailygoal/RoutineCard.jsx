import { Check, ListChecks, MessageSquare, Repeat } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NOTE_MAX, hhmmOf, stateText } from '../../lib/rotinas.js';
import { CHECK_TONE, META_TONE, SEG_TONE } from '../rotinas/routineTones.js';
import { FEITA, useRotinaDeHoje } from '../../hooks/useRotinaDeHoje.js';

// Cartão "Rotina de hoje" da Meta diária (spec
// docs/superpowers/specs/2026-10-06-rotinas-dos-consultores-design.md, mockup
// 2026-10-06-rotina-na-meta-diaria.html, opção A). Fica fora da conta da Meta:
// não entra na porcentagem do dia, na fila do Foco nem no dia batido.


function Needle({ now }) {
  return (
    <li aria-hidden="true" className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2.5 px-2 py-0.5">
      <span className="num rounded-[5px] bg-brand-600 py-[3px] text-center text-[11px] font-semibold text-white">
        {hhmmOf(now.getHours() * 60 + now.getMinutes())}
      </span>
      <span className="relative h-0.5 rounded bg-brand-600">
        <span className="absolute -top-[3px] left-[7px] size-2 rounded-full bg-brand-600" />
        <span className="absolute -top-4 right-0 text-[10px] font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">agora</span>
      </span>
    </li>
  );
}

function RoutineRow({ row, now, busy, editing, draft, onDraft, onToggle, onUndo, onSave, onClose }) {
  const { task, mark, doneAt, state } = row;
  const done = FEITA.has(state);
  return (
    <li className={cn('grid grid-cols-[44px_22px_minmax(0,1fr)] items-start gap-x-2.5 rounded-xl px-2 py-2', state === 'now' && 'bg-brand-600/[0.07]')}>
      <span
        className={cn(
          'num flex h-[22px] items-center justify-end text-[12.5px] font-semibold',
          state === 'now' ? 'text-brand-600 dark:text-brand-300' : state === 'late' ? 'text-rose-600 dark:text-rose-300' : 'text-muted-foreground',
        )}
      >
        {task.time ?? <Repeat size={13} />}
      </span>
      {/* Botão de alternar: o nome fica fixo e o aria-pressed diz se a tarefa
          conta como feita, o mesmo estado do círculo. */}
      {/* aria-disabled, e não disabled, enquanto grava: o botão desligado tirava o foco do teclado. */}
      <button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => { if (!busy) onToggle(row); }}
        aria-pressed={done}
        aria-label={`Feita: ${task.title}`}
        className={cn('relative z-10 grid size-[22px] place-items-center rounded-full border-2 transition aria-disabled:opacity-60', CHECK_TONE[state])}
      >
        {done && <Check size={12} strokeWidth={3.2} />}
      </button>
      <div className="min-w-0">
        <p className={cn('text-[13px] font-medium leading-snug', done && 'text-muted-foreground')}>{task.title}</p>
        <p className={cn('mt-0.5 text-[11.5px]', META_TONE[state])}>{stateText(task, state, doneAt ?? now, now)}</p>
        {task.how && !done && <p className="mt-0.5 text-[11.5px] text-muted-foreground">{task.how}</p>}
        {editing ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <input
              autoFocus
              value={draft}
              maxLength={NOTE_MAX}
              placeholder="Observação (opcional)"
              aria-label={`Observação sobre ${task.title}`}
              onChange={(e) => onDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSave(mark.id);
                if (e.key === 'Escape') onClose(mark.id);
              }}
              className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-card px-2.5 text-[12.5px] placeholder:text-muted-foreground"
            />
            <button type="button" onClick={() => onSave(mark.id)} className="h-8 rounded-lg bg-foreground px-3 text-[12px] font-medium text-background">
              Salvar
            </button>
            <button
              type="button"
              aria-disabled={busy || undefined}
              onClick={() => { if (!busy) onUndo(row); }}
              className="px-1 text-[11.5px] text-muted-foreground underline underline-offset-2 aria-disabled:opacity-60"
            >
              Desfazer
            </button>
          </div>
        ) : mark?.note ? (
          <p className="mt-1.5 inline-flex items-start gap-1.5 rounded-md bg-muted px-2 py-1 text-[11.5px]">
            <MessageSquare size={12} className="mt-0.5 shrink-0 text-muted-foreground" />
            {mark.note}
          </p>
        ) : null}
      </div>
    </li>
  );
}

export function RoutineCard({ db, appUser, enabled, now, metaWeekdays }) {
  const rotina = useRotinaDeHoje({ db, appUser, enabled, now, metaWeekdays });
  if (!rotina) return null;
  const {
    rows, doneCount, timed, free, needleAt, busy, editing, draft, setDraft, toggle, undo, saveNote, closeEditorOf,
  } = rotina;

  const rowEl = (row) => (
    <RoutineRow
      key={row.task.id}
      row={row}
      now={now}
      busy={busy.has(row.task.id)}
      editing={!!row.mark && editing?.markId === row.mark.id}
      draft={draft}
      onDraft={setDraft}
      onToggle={toggle}
      onUndo={undo}
      onSave={saveNote}
      onClose={closeEditorOf}
    />
  );

  return (
    <section aria-label="Rotina de hoje" className="rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-600/10 text-brand-600 dark:text-brand-300">
          <ListChecks size={13} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13.5px] font-semibold">Rotina de hoje</h3>
          <p className="truncate text-[11px] text-muted-foreground">Montada pelo gestor. Não conta na sua meta.</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num text-[12px] text-muted-foreground">
            <b className="text-[15px] font-semibold text-foreground">{doneCount}</b> de {rows.length}
          </p>
          <div className="mt-1 flex justify-end gap-[3px]" aria-hidden="true">
            {rows.map((r) => <span key={r.task.id} className={cn('h-1 w-2.5 rounded-sm', SEG_TONE[r.state])} />)}
          </div>
        </div>
      </div>

      {timed.length > 0 && (
        <ol className="relative p-2">
          <span aria-hidden="true" className="absolute bottom-6 left-[80px] top-6 w-0.5 rounded bg-border" />
          {timed.flatMap((row, i) => (i === needleAt ? [<Needle key="agora" now={now} />, rowEl(row)] : [rowEl(row)]))}
          {needleAt === -1 && <Needle now={now} />}
        </ol>
      )}

      {free.length > 0 && (
        <div className="mx-2.5 border-t border-dashed border-border pb-1 pt-2">
          <p className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Sem horário</p>
          <ol className="p-1">{free.map(rowEl)}</ol>
        </div>
      )}
    </section>
  );
}
