// Os mesmos nomes do settingsBits.jsx e dos painéis do SettingsCard.jsx, com as
// peças do visual novo. As seções que só a STRONIX Gestão tem (contratos,
// metas, comissões, carreira, perfis e modelos) usam estes; as que o Stronilead
// também abre continuam nos de lá.
import { Info, Plus } from 'lucide-react';
import { useAssunto } from '../../components/layout/cascaDaGestao.js';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from '../../components/gestao/dialog.jsx';
import { AoLadoDoTitulo } from './pecas.jsx';

const VARIANTES = { primary: 'default', secondary: 'outline', soft: 'secondary', danger: 'destructive', dashed: 'outline', ghost: 'ghost' };

export function SettingsBtn({ kind = 'secondary', size = 34, icon, children, className = '', ...props }) {
  return (
    <Button
      type="button"
      variant={VARIANTES[kind] || 'outline'}
      size={size >= 36 ? 'lg' : 'default'}
      className={className}
      {...props}
    >
      {icon}
      {children}
    </Button>
  );
}

export function SettingsAddBtn({ label = 'Adicionar', ...props }) {
  return (
    <Button type="button" variant="secondary" size="icon-lg" aria-label={label} title={label} {...props}>
      <Plus aria-hidden="true" />
    </Button>
  );
}

export function RowAction({ icon, title, kind = 'edit', ...props }) {
  return (
    <Button
      type="button" variant="ghost" size="icon-lg" title={title} aria-label={title}
      className={cn('shrink-0 text-muted-foreground', kind === 'danger' && 'hover:text-grave-texto')}
      {...props}
    >
      {icon}
    </Button>
  );
}

export function PanelNote({ children }) {
  return (
    <p className="flex items-start gap-2 pt-3 text-[14px] leading-snug text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function EmptyState({ children }) {
  return <div className="px-5 py-14 text-center text-[15px] text-muted-foreground">{children}</div>;
}

// O bloco de uma página: título, frase e a ação à direita, sem cartão.
export function SettingsPanel({ title, hint, action, children, className = '', bodyClassName = '' }) {
  return (
    <section className={cn('min-w-0', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            {title && <h2 className="text-[17px] font-semibold tracking-[-.01em]">{title}</h2>}
            {hint && <p className="max-w-[62ch] text-[14px] leading-snug text-muted-foreground">{hint}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cn('mt-2', bodyClassName)}>{children}</div>
    </section>
  );
}

// O título é da casca das Configurações: daqui só saem as ações, para o lado dele.
export function SettingsSectionHeader({ children }) {
  return children ? <AoLadoDoTitulo>{children}</AoLadoDoTitulo> : null;
}

export function FormDialog({
  open, onOpenChange, title, description, children,
  onSubmit, submitLabel = 'Salvar', submitting = false, submitDisabled = false, footerLeft, size = 'md'
}) {
  const assunto = useAssunto();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-assunto={assunto} className={cn('gap-5', size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <DialogHeader>
          <DialogTitle className="pr-8 text-[20px] font-bold tracking-[-.02em]">{title}</DialogTitle>
          {description && <DialogDescription className="text-[15px]">{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); onSubmit?.(e); }} className="flex flex-col gap-4">
          {children}
          <DialogFooter className="items-center pt-1">
            {footerLeft && <div className="sm:mr-auto">{footerLeft}</div>}
            <Button type="button" variant="secondary" size="lg" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" size="lg" disabled={submitting || submitDisabled}>{submitting ? 'Salvando…' : submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DialogField({ label, hint, children, className = '' }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-[14px] font-medium">{label}</span>
      {children}
      {hint && <span className="text-[13px] leading-snug text-muted-foreground">{hint}</span>}
    </label>
  );
}
