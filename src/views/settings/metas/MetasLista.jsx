// A lista das metas do mês, à esquerda do painel (proposta B do mockup
// 2026-11-29-metas-da-academia-v2): um anel por meta, o nome e quanto falta.
// Cada linha é um botão que escolhe a meta do painel. Com níveis (spec
// 2026-11-29-niveis-de-meta, seção 3), o anel mede o caminho até o próximo
// nível e o texto diz o nível batido e o que falta.
import { cn } from '@/lib/utils';
import { nomeDaMeta } from '../../../lib/metas/metas.js';
import { faltaTexto } from '../../../lib/metas/medir.js';
import { Anel } from './metasGraficos.jsx';
import { corDoAnel, pctTexto } from './metasVisual.js';

export function MetasLista({ medidas, escolhida, onEscolher, planos, niveis }) {
  return (
    <ul aria-label="Metas do mês" className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-2">
      {medidas.map((m) => {
        const ativa = m.id === escolhida;
        return (
          <li key={m.id}>
            <button
              type="button"
              aria-pressed={ativa}
              onClick={() => onEscolher(m.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition outline-none hover:bg-muted focus-visible:anel-foco',
                ativa && 'bg-muted hover:bg-muted'
              )}
            >
              <Anel pct={m.pctProximo} cor={corDoAnel(m, niveis)}>
                <span className="num text-[13px] font-bold">{pctTexto(m.pctProximo)}</span>
              </Anel>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{nomeDaMeta(m, planos)}</span>
                <span className={cn('block text-[13px]', m.nivelBatido ? 'font-semibold text-tranquilo-texto' : 'text-muted-foreground')}>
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
