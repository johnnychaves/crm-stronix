// As peças das réguas de leads que a lista e o editor dividem: o ícone e a
// cor de cada régua e de cada tipo de etapa. O texto sempre diz o tipo: a cor
// só reforça.
/* eslint-disable react-refresh/only-export-components */
import { CalendarX2, Hourglass, MessageCircle, Phone, Ticket, UserPlus } from 'lucide-react';
import { cn } from '../../lib/utils.js';

export const LOOK_DA_REGUA = Object.freeze({
  faltou: { Icone: CalendarX2, tom: 'bg-rose-50 text-rose-700 ring-rose-100 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/20' },
  veio: { Icone: Hourglass, tom: 'bg-amber-50 text-amber-800 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/20' },
  cadastro: { Icone: UserPlus, tom: 'bg-brand-50 text-brand-700 ring-brand-100 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/20' },
});

export const LOOK_DA_ETAPA = Object.freeze({
  zap: { Icone: MessageCircle, nome: 'WhatsApp', tom: 'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20' },
  tarefa: { Icone: Phone, nome: 'Ligação', tom: 'bg-violet-50 text-violet-700 ring-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20' },
  passe: { Icone: Ticket, nome: 'Passe livre', tom: 'bg-orange-50 text-orange-700 ring-orange-100 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/20' },
});

export function IconeDaRegua({ id, className }) {
  const look = LOOK_DA_REGUA[id] || LOOK_DA_REGUA.cadastro;
  const { Icone } = look;
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl ring-1', look.tom, className)} aria-hidden="true">
      <Icone className="size-[18px]" />
    </span>
  );
}

export function IconeDaEtapa({ tipo, pequeno = false }) {
  const look = LOOK_DA_ETAPA[tipo] || LOOK_DA_ETAPA.zap;
  const { Icone } = look;
  return (
    <span className={cn('relative grid shrink-0 place-items-center rounded-full ring-1', pequeno ? 'size-7' : 'size-8', look.tom)} aria-hidden="true">
      <Icone className={pequeno ? 'size-3.5' : 'size-4'} />
    </span>
  );
}

export function PilulaDaEtapa({ tipo }) {
  const look = LOOK_DA_ETAPA[tipo] || LOOK_DA_ETAPA.zap;
  const { Icone } = look;
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold ring-1', look.tom)}>
      <Icone className="size-3.5" aria-hidden="true" />{tipo === 'tarefa' ? 'Meta diária' : look.nome}
    </span>
  );
}
