// As peças que a tela de Mensagens divide: os canais com ícone e cor, o selo
// do tipo e as classes dos botões. O texto sempre diz o canal: a cor só reforça.
/* eslint-disable react-refresh/only-export-components */
import { Mail, MessageCircle, Smartphone } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { NOME_DO_CANAL, NOME_DO_TIPO } from '../../lib/mensagens/catalogo.js';

export const CARTAO = 'rounded-2xl border border-border bg-card';
export const BOTAO = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-55';
export const BOTAO_CHEIO = cn(BOTAO, 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
export const BOTAO_CONTORNO = cn(BOTAO, 'border border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45');
export const CAMPO = 'h-10 rounded-xl border border-border bg-card px-3 text-[14px] text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.03]';

export const ICONE_DO_CANAL = Object.freeze({ app: Smartphone, zap: MessageCircle, email: Mail });
const COR_DO_CANAL = Object.freeze({
  app: 'text-brand-700 bg-brand-50 ring-brand-100 dark:text-brand-300 dark:bg-brand-500/10 dark:ring-brand-500/20',
  zap: 'text-emerald-800 bg-emerald-50 ring-emerald-100 dark:text-emerald-300 dark:bg-emerald-500/10 dark:ring-emerald-500/20',
  email: 'text-amber-900 bg-amber-50 ring-amber-100 dark:text-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/20',
});

export function CanalPill({ canal, apagado = false }) {
  const Icone = ICONE_DO_CANAL[canal];
  return (
    <span className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold ring-1', COR_DO_CANAL[canal], apagado && 'opacity-45')}>
      <Icone className="size-3.5" aria-hidden="true" />{NOME_DO_CANAL[canal]}
    </span>
  );
}

export function Canais({ canais }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {canais.map((c) => <CanalPill key={c} canal={c} />)}
    </span>
  );
}

export function SeloDoTipo({ tipo }) {
  return (
    <span className={cn('rounded-md px-1.5 py-px text-[11px] font-semibold', tipo === 'servico'
      ? 'bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300'
      : 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300')}>{NOME_DO_TIPO[tipo]}</span>
  );
}
