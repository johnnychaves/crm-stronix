import { cn } from '@/lib/utils';
import { monthText } from '../../lib/operacional/month.js';
import { nomeDaMeta, valorTexto } from '../../lib/metas/metas.js';
import { nivelTexto } from '../../lib/metas/medir.js';
import { Anel } from '../../views/settings/metas/metasGraficos.jsx';
import { corDoAnel, pctTexto } from '../../views/settings/metas/metasVisual.js';
import { useSuasMetas } from '../../hooks/useSuasMetas.js';
// "Suas metas do mês", na lateral da Meta diária do consultor (spec
// 2026-11-29-comissao-no-contrato-e-metas, "O acompanhamento"): só a parte da
// pessoa em cada meta da academia em que ela está na divisão, com o anel e o
// percentual. Só com o Stronix 2.0 e só na Meta da própria pessoa (quem monta
// decide); sem meta para ela, o cartão não aparece. A medida é a mesma da tela
// Metas da academia (medirMetas). Com níveis (spec 2026-11-29-niveis-de-meta),
// a parte da pessoa diz o nível batido e o que falta para o próximo.

export function SuasMetasCard({ db, appUser, enabled = true, now }) {
  const {
    mes, planos, niveis, minhas,
  } = useSuasMetas({ db, appUser, enabled, now });

  if (!minhas.length) return null;
  return (
    <section aria-labelledby="meta-suas-metas" className="rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card">
      <div className="flex items-baseline justify-between gap-2.5">
        <h3 id="meta-suas-metas" className="font-display text-[14px] font-bold tracking-[-0.01em]">Suas metas do mês</h3>
        <span className="text-[12px] text-muted-foreground">{monthText(mes)}</span>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {minhas.map((m) => {
          const parte = m.parte;
          const emNiveis = m.trilha.length > 1;
          const ate = parte.proximo || parte.trilha[parte.trilha.length - 1];
          const bateu = emNiveis ? Boolean(parte.nivelBatido) : parte.todosBatidos;
          return (
            <li key={m.id} className="flex items-center gap-3">
              <Anel pct={parte.pctProximo} cor={corDoAnel({ ...parte, tipo: m.tipo }, niveis)} size={38} stroke={5}>
                <span className="num text-[9.5px] font-bold">{pctTexto(parte.pctProximo)}</span>
              </Anel>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{nomeDaMeta(m, planos)}</p>
                <p className={cn('num text-[12px]', bateu ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>
                  {emNiveis
                    ? nivelTexto(parte, m.tipo)
                    : <>{bateu ? 'Sua parte foi batida: ' : ''}{valorTexto(m.tipo, parte.feito)} de {valorTexto(m.tipo, ate?.alvo)}</>}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
