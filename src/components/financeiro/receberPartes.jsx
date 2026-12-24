// As peças pequenas da tela Receber: o campo com rótulo, a linha do bloco de
// dinheiro, a data que se lê como texto e a linha do resumo.
import { CalendarDays } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { ddmmaaaa, somaDias } from '../../lib/financeiro/receberTela.js';

export function Campo({ id, rotulo, opcional = false, children, dica, className }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-muted-foreground">
        {rotulo}{opcional && <span className="font-normal"> (opcional)</span>}
      </label>
      {children}
      {dica}
    </div>
  );
}

// Uma linha do bloco do valor: o nome à esquerda e o controle à direita.
export function LinhaDoValor({ id, rotulo, apoio, children }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2">
      <span className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[15px]">{rotulo}</label>
        {apoio && <span className="num block text-[13px] text-muted-foreground">{apoio}</span>}
      </span>
      {children}
    </div>
  );
}

// A data como texto ("Hoje", "Ontem", "20/12/2026"). O campo de data de verdade
// fica por cima, transparente, e o clique em qualquer ponto abre o calendário.
export function DiaCampo({ id, valor, onChange, hoje, min, max }) {
  const texto = !valor ? 'Escolher' : valor === hoje ? 'Hoje' : valor === somaDias(hoje, -1) ? 'Ontem' : ddmmaaaa(valor);
  return (
    <span className="relative inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-muted px-3 text-[15px] font-semibold text-foreground transition focus-within:anel-foco hover:bg-slate-200/70 dark:bg-white/10 dark:hover:bg-white/15">
      <span className="num" aria-hidden="true">{texto}</span>
      <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
      <input
        id={id}
        type="date"
        value={valor}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0 dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
      />
    </span>
  );
}

export function LinhaDoResumo({ nome, valor, className }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4', className)}>
      <dt className="text-muted-foreground">{nome}</dt>
      <dd className="num text-right font-medium text-foreground">{valor}</dd>
    </div>
  );
}
