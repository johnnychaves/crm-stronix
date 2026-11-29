// A lista das metas do mês, à esquerda do painel (proposta B do mockup
// 2026-11-29-metas-da-academia-v2): um anel por meta, o nome e quanto falta.
// Cada linha é um botão que escolhe a meta do painel.
import { cn } from '@/lib/utils';
import { nomeDaMeta } from '../../../lib/metas/metas.js';
import { faltaTexto } from '../../../lib/metas/medir.js';
import { Anel } from './metasGraficos.jsx';
import { COR_BATIDA, COR_DA_META, pctTexto } from './metasVisual.js';

export function MetasLista({ medidas, escolhida, onEscolher, planos }) {
  return (
    <ul aria-label="Metas do mês" className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-2 shadow-card">
      {medidas.map((m) => {
        const ativa = m.id === escolhida;
        return (
          <li key={m.id}>
            <button
              type="button"
              aria-pressed={ativa}
              onClick={() => onEscolher(m.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition outline-none hover:bg-muted focus-visible:anel-foco',
                ativa && 'bg-brand-50 hover:bg-brand-50 dark:bg-brand-500/15 dark:hover:bg-brand-500/15'
              )}
            >
              <Anel pct={m.pct} cor={m.batida ? COR_BATIDA : COR_DA_META[m.tipo]}>
                <span className="num text-[10.5px] font-bold">{pctTexto(m.pct)}</span>
              </Anel>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{nomeDaMeta(m, planos)}</span>
                <span className={cn('block text-[12px]', m.batida ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>
                  {faltaTexto(m)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
