import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Avatar } from '../../ui/Avatar.jsx';
import { cn } from '../../../lib/utils.js';
import { RiscoPilula } from '../../profile/RiscoPilula.jsx';
import { motivoNaTela } from '../../../lib/faltosos/risco.js';
import { ehPendenteDeRisco, fraseDe } from '../../../lib/faltosos/metaProfessor.js';

// Como a fila "Depois" do consultor (FilaDepois, em foco/FocoParts.jsx): até 7
// linhas e "Mostrar as outras N", para a carteira inteira não virar uma lista
// sem fim embaixo do Agora.
export const FILA_MOSTRA = 7;

export function FilaFaltosos({ itens, leadsById, hojeDia, onPick, voltouId }) {
  const [todos, setTodos] = useState(false);
  if (!itens.length) return null;
  const mostrados = todos ? itens : itens.slice(0, FILA_MOSTRA);
  return (
    <section aria-label="Depois" className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-baseline justify-between px-[22px] pt-4 pb-2.5">
        <h3 className="font-display text-[15px] font-bold">Depois</h3>
        <span className="num text-[12.5px] text-muted-foreground">{itens.length}</span>
      </div>
      {mostrados.map((d) => {
        const lead = leadsById.get(d.id);
        const f = fraseDe(d, hojeDia);
        // Na tarefa de risco, o motivo e a pílula do nível (mockup, "Depois").
        const emRisco = ehPendenteDeRisco(d);
        const risco = emRisco ? lead?.risco || null : null;
        // A barrinha na cor do Agora: rosa no urgente e no risco alto, âmbar no resto.
        const forte = emRisco ? risco?.nivel === 'alto' : d.urgente;
        return (
          <button
            key={d.id}
            type="button"
            onClick={() => onPick(d.id)}
            className={cn('group grid w-full grid-cols-[4px_auto_minmax(0,1fr)_auto_16px] items-center gap-3.5 border-t border-border px-[22px] py-[11px] text-left transition hover:bg-muted/60 focus-visible:outline-none focus-visible:anel-foco focus-visible:ring-inset', d.id === voltouId && 'meta-voltou')}
          >
            <span aria-hidden="true" className={cn('h-8 w-1 rounded-full', forte ? 'bg-rose-500' : 'bg-amber-500')} />
            <Avatar name={lead?.name || ''} size={30} photoUrl={lead?.photoUrl} />
            <span className="min-w-0">
              <b className="block truncate text-[14px] font-semibold">{lead?.name || 'Aluno'}</b>
              {emRisco ? (
                <span className="text-[12.5px] text-muted-foreground">{(risco && motivoNaTela(risco, lead?.clienteSince, hojeDia)) || 'Em risco de abandono.'}</span>
              ) : (
              <span className={cn('text-[12.5px]', d.urgente ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>
                Não vem há <span className="num">{f.dias} dias</span>{f.termina && <>, contrato termina em <span className="num">{f.termina}</span></>}
              </span>
              )}
            </span>
            {risco ? <RiscoPilula risco={risco} clienteSince={lead?.clienteSince} hojeDia={hojeDia} lerMotivo={false} className="max-sm:hidden" /> : <span />}
            <ChevronRight size={16} aria-hidden="true" className="text-slate-300 transition group-hover:text-brand-600 dark:text-white/25" />
          </button>
        );
      })}
      {itens.length > FILA_MOSTRA && (
        <div className="flex justify-center border-t border-border p-3.5">
          <button type="button" onClick={() => setTodos((v) => !v)} className="h-9 rounded-lg border border-border px-3.5 text-[13px] font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:anel-foco">
            {todos ? 'Mostrar menos' : `Mostrar as outras ${itens.length - FILA_MOSTRA}`}
          </button>
        </div>
      )}
    </section>
  );
}
