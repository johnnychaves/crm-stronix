// Primitivos visuais compartilhados pelas telas Operacional e Gerencial do
// dashboard. Visual portado dos mockups v2 aprovados (Fase 2): cores do
// mockup mapeadas 1:1 nos tokens do app (ink-900/paper-50/brand-600/
// accent-500/success/danger) e dark mode resolvido pelos tokens semânticos.
// Toda a matemática vem de lib/dashboardMetrics.js — aqui é só apresentação.

import { ArrowRight, HelpCircle } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { fmtNum } from '../../lib/format.js';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip.jsx';
import { BREAKDOWN_PALETTE } from './dashTokens.js';

// "?" com tooltip (shadcn) — substitui o balão artesanal do dashboard antigo.
export function DashHelpTip({ text, label = 'O que isso significa?' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="inline-flex items-center justify-center size-4 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] focus:outline-none focus-visible:anel-foco transition cursor-help shrink-0"
        >
          <HelpCircle size={12} strokeWidth={2.2} />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 whitespace-normal text-[11.5px] leading-relaxed">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

// ---- Card de quebra (Motivos de perda · Canais · Aulas por modalidade) -----
// 3 cards IRMÃOS: header com badge, herói (líder em destaque), cápsula
// segmentada de 42px por proporção (líder rotulado por dentro quando ≥20%) e
// legenda ranqueada. Rodapé com leitura derivada + ação opcional.

// As três props do fim são opcionais e nasceram no Gerencial, onde a grandeza
// é dinheiro em vez de contagem. O padrão mantém o card como sempre foi:
//   format     formata a grandeza do herói e da legenda (o Gerencial passa o
//              fmtMoneyShort de dashTokens.js)
//   it.times   contagem de vendas do item, escrita como "11x" entre o rótulo e
//              o valor na legenda
//   leaderSub  troca o "X de Y · Z%" do herói, que no Gerencial é
//              "11 vendas · 34% do vendido"
// A porcentagem segue saindo de count ÷ total, que ali é valor ÷ valor.
export function BreakdownCard({ icon: Icon, title, sub, help, eyebrow, items, total, footText, ctaLabel, onCta, emptyText, format = (n) => n, leaderSub }) {
  const rows = (items || []).map((it, i) => ({
    ...it,
    pct: total > 0 ? Math.round((it.count / total) * 100) : 0,
    color: BREAKDOWN_PALETTE[i % BREAKDOWN_PALETTE.length]
  }));
  const leader = rows[0] || null;

  return (
    <section className="rounded-2xl border border-border bg-card shadow-card p-[18px] flex flex-col">
      <div className="flex items-center gap-2.5">
        <span className="size-7 rounded-lg bg-accent-50 dark:bg-accent-500/15 grid place-items-center shrink-0">
          {Icon && <Icon size={15} className="text-accent-500" strokeWidth={2.2} />}
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-display text-[15px] font-semibold leading-tight tracking-tight">{title}</div>
          <div className="text-[12px] text-slate-400 dark:text-slate-500 truncate num">{sub}</div>
        </div>
        {help && <DashHelpTip text={help} label={`Como ler "${title}"?`} />}
      </div>

      {leader ? (
        <>
          <div className="mt-4 font-display text-[10px] font-bold uppercase tracking-[0.11em] text-slate-400 dark:text-slate-500">{eyebrow}</div>
          <div className="flex items-center gap-2.5 mt-1.5">
            <span className="font-display text-[34px] font-bold leading-[0.9] tracking-tight text-accent-500 num shrink-0">{format(leader.count)}</span>
            <div className="min-w-0">
              <div className="font-display text-[15px] font-semibold leading-tight truncate">{leader.name}</div>
              <div className="text-[12px] text-slate-400 dark:text-slate-500 num">
                {leaderSub || <>{leader.count} de {total} · {leader.pct}%</>}
              </div>
            </div>
          </div>

          <div
            className="flex h-[42px] mt-3.5 rounded-xl overflow-hidden bg-slate-100 dark:bg-white/[0.06]"
            role="img"
            aria-label={`Participação: ${rows.map(r => `${r.name} ${r.pct}%`).join(', ')}`}
          >
            {rows.map((r) => (
              <div
                key={r.name}
                className={cn('h-full flex items-center px-2 min-w-[7px] border-l-2 border-white dark:border-ink-800 first:border-l-0', r.color)}
                style={{
                  width: `${r.pct}%`,
                  backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,.2), rgba(255,255,255,0) 60%)'
                }}
              >
                {r.pct >= 20 && (
                  <span className="font-display text-[11.5px] font-bold text-white num whitespace-nowrap">{r.pct}%</span>
                )}
              </div>
            ))}
          </div>

          <ul className="mt-3.5 space-y-2">
            {rows.map((r, i) => (
              <li key={r.name} className="flex items-center gap-2">
                <span className={cn('size-[9px] rounded-full shrink-0', r.color)} />
                <span className={cn('flex-1 min-w-0 truncate text-[13px]', i === 0 ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300')}>
                  {r.name}
                </span>
                {r.times != null && <span className="num text-[11.5px] text-slate-400 dark:text-slate-500">{`${fmtNum(r.times)}x`}</span>}
                <span className="font-display text-[13px] font-bold num">{format(r.count)}</span>
                <span className="font-display text-[12px] text-slate-400 dark:text-slate-500 num w-8 text-right">{r.pct}%</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="py-8 text-center text-[12.5px] text-slate-400 italic">{emptyText}</div>
      )}

      {(footText || (ctaLabel && onCta)) && leader && (
        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
          {footText && <div className="text-[12px] text-muted-foreground leading-snug">{footText}</div>}
          {ctaLabel && onCta && (
            <button
              type="button"
              onClick={onCta}
              className="inline-flex items-center gap-1.5 mt-2 font-display text-[12px] font-semibold text-accent-500 hover:text-accent-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 rounded-sm transition"
            >
              {ctaLabel}
              <ArrowRight size={14} strokeWidth={2.2} />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
