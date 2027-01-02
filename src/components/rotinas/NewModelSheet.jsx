import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNovoModelo } from '../../hooks/useNovoModelo.js';
import { MODEL_NAME_MAX, modelOfUser } from '../../lib/rotinas.js';
import { FieldError, Segmented } from './FormBits.jsx';

// Painel Novo modelo. As regras moram no useNovoModelo.
// onCloseAutoFocus vai direto para o SheetContent: é o pai quem sabe para onde
// o foco volta.
export function NewModelSheet({ open, onOpenChange, onCloseAutoFocus, db, appUser, models, people, onCreated }) {
  const {
    name, setName, start, setStart, chosen, chooseCopy, followerIds, toggle,
    errors, saving, nameErrorId, copyErrorId, canCopy, save,
  } = useNovoModelo({ onOpenChange, db, appUser, models, onCreated });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-[460px]">
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-[19px]">Novo modelo</SheetTitle>
          <SheetDescription>Depois de criar, você põe as tarefas dentro dele.</SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-semibold">Nome do modelo</span>
            <Input
              autoFocus
              value={name}
              maxLength={MODEL_NAME_MAX}
              placeholder="Ex.: Consultor do fim de semana"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? nameErrorId : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            <FieldError id={nameErrorId}>{errors.name}</FieldError>
          </label>

          {canCopy && (
            <div className="flex flex-col gap-2">
              <span className="text-[12.5px] font-semibold">Começar</span>
              <Segmented
                label="Começar"
                value={start}
                onChange={setStart}
                options={[{ value: 'blank', label: 'Em branco' }, { value: 'copy', label: 'Cópia de um modelo' }]}
              />
              {start === 'copy' && (
                <>
                  <Select value={chosen ?? ''} onValueChange={chooseCopy}>
                    <SelectTrigger
                      aria-label="Modelo para copiar"
                      aria-invalid={Boolean(errors.copyFrom)}
                      aria-describedby={errors.copyFrom ? copyErrorId : undefined}
                      className="h-9 w-full"
                    >
                      <SelectValue placeholder="Escolha o modelo" />
                    </SelectTrigger>
                    <SelectContent>
                      {models.map((m) => (
                        <SelectItem key={m.id} value={m.id}>{m.name} ({(m.tasks || []).length} tarefas)</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError id={copyErrorId}>{errors.copyFrom}</FieldError>
                  <p className="text-[11.5px] text-muted-foreground">As tarefas são copiadas. Mudar a cópia não mexe no original.</p>
                </>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-[12.5px] font-semibold">Quem segue <span className="font-normal text-muted-foreground">(opcional, dá para escolher depois)</span></span>
            {people.length === 0 && <p className="text-[12.5px] text-muted-foreground">Nenhum consultor na equipe ainda.</p>}
            {people.map((p) => {
              const current = modelOfUser(models, p.id);
              return (
                <label key={p.id} className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-border px-3 py-2 text-[13px]">
                  <Checkbox checked={followerIds.includes(p.id)} onCheckedChange={(v) => toggle(p.id, v === true)} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-[11.5px] text-muted-foreground">{current ? `sai do ${current.name}` : 'sem modelo'}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3.5">
          <button type="button" onClick={() => onOpenChange(false)} className="h-[38px] rounded-[10px] border border-border bg-card px-3.5 text-[13px] font-medium">
            Cancelar
          </button>
          <button type="button" disabled={saving} onClick={save} className="h-[38px] rounded-[10px] bg-brand-600 px-3.5 text-[13px] font-semibold text-white disabled:opacity-60">
            Criar modelo
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
