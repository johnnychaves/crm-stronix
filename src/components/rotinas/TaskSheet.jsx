import { Info } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { useTarefaDaRotina } from '../../hooks/useTarefaDaRotina.js';
import { ROUTINE_ON_TIME_MINUTES, TASK_HOW_MAX, TASK_TITLE_MAX } from '../../lib/rotinas.js';
import { DayChips, FieldError, Segmented } from './FormBits.jsx';

// Painel Nova tarefa / Editar tarefa. O pai monta com key nova a cada
// abertura, então o formulário sempre começa do que está gravado.
// onCloseAutoFocus vai direto para o SheetContent: é o pai quem sabe para onde
// o foco volta. onTaskRemoved avisa que a tarefa saiu do modelo (excluída
// aqui ou em outra aba), porque aí o botão Editar dela some junto.
export function TaskSheet({ open, onOpenChange, onCloseAutoFocus, onTaskRemoved, db, appUser, model, followers, task }) {
  const {
    form, set, errors, saving, titleErrorId, editing,
    whoSees, save, togglePause, remove, toggleDay,
  } = useTarefaDaRotina({ onOpenChange, onTaskRemoved, db, appUser, model, followers, task });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-[460px]">
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-[19px]">{editing ? 'Editar tarefa' : 'Nova tarefa'}</SheetTitle>
          <SheetDescription>No modelo {model.name}. {whoSees}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-semibold">Nome da tarefa</span>
            <Input
              autoFocus
              value={form.title}
              maxLength={TASK_TITLE_MAX}
              placeholder="Ex.: Conferir a agenda do dia na recepção"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? titleErrorId : undefined}
              onChange={(e) => set({ title: e.target.value })}
            />
            <FieldError id={titleErrorId}>{errors.title}</FieldError>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-semibold">Como fazer <span className="font-normal text-muted-foreground">(opcional)</span></span>
            <textarea
              value={form.how}
              maxLength={TASK_HOW_MAX}
              rows={3}
              placeholder="O que o consultor precisa saber para fazer do jeito certo."
              onChange={(e) => set({ how: e.target.value })}
              className="min-h-[70px] resize-y rounded-md border border-border bg-card px-3 py-2 text-[13.5px] placeholder:text-muted-foreground"
            />
            <FieldError>{errors.how}</FieldError>
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-[12.5px] font-semibold">Em que dias</span>
            <Segmented
              label="Em que dias"
              value={form.daysMode}
              onChange={(v) => set({ daysMode: v })}
              options={[{ value: 'all', label: 'Todos os dias de trabalho' }, { value: 'week', label: 'Dias da semana' }]}
            />
            {form.daysMode === 'week'
              ? <DayChips days={form.days} onToggle={toggleDay} />
              : <p className="text-[11.5px] text-muted-foreground">Os dias da Meta da academia, definidos em Configurações.</p>}
            <FieldError>{errors.days}</FieldError>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[12.5px] font-semibold">Horário</span>
            <Segmented
              label="Horário"
              value={form.timeMode}
              onChange={(v) => set({ timeMode: v })}
              options={[{ value: 'time', label: 'Com horário' }, { value: 'none', label: 'Sem horário' }]}
            />
            {form.timeMode === 'time' ? (
              <>
                <Input type="time" value={form.time} aria-label="Horário da tarefa" onChange={(e) => set({ time: e.target.value })} className="w-[120px] font-display font-semibold" />
                <p className="text-[11.5px] text-muted-foreground">Até {ROUTINE_ON_TIME_MINUTES} minutos depois do horário ela aparece como "agora". Depois disso, como atrasada.</p>
              </>
            ) : (
              <p className="text-[11.5px] text-muted-foreground">Vale até o fim do dia.</p>
            )}
            <FieldError>{errors.time}</FieldError>
          </div>

          {editing && (
            <p className="flex gap-2 rounded-[10px] bg-brand-600/[0.08] px-3 py-2.5 text-[12px]">
              <Info size={15} className="mt-px shrink-0 text-brand-600" />
              A mudança vale a partir de hoje. Os dias anteriores continuam como estavam no histórico.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border px-5 py-3.5">
          {editing && (
            <div className="flex gap-1">
              <button type="button" disabled={saving} onClick={togglePause} className="h-[34px] rounded-[9px] border border-border bg-card px-3 text-[12.5px] font-medium">
                {form.active ? 'Pausar tarefa' : 'Reativar tarefa'}
              </button>
              <button type="button" disabled={saving} onClick={remove} className="h-[34px] rounded-[9px] px-3 text-[12.5px] font-medium text-rose-600 dark:text-rose-300">
                Excluir tarefa
              </button>
            </div>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className="h-[38px] rounded-[10px] border border-border bg-card px-3.5 text-[13px] font-medium">
              Cancelar
            </button>
            <button type="button" disabled={saving} onClick={save} className="h-[38px] rounded-[10px] bg-brand-600 px-3.5 text-[13px] font-semibold text-white disabled:opacity-60">
              {editing ? 'Salvar alterações' : 'Criar tarefa'}
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
