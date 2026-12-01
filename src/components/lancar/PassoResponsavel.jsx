import { useId } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

// O passo "Responsável pela venda" da gaveta de lançamento, só do gestor (spec
// 2026-11-29-responsavel-pela-venda; regra em src/lib/vendaResponsavel.js). A venda conta na
// meta do dono do lead, que vem marcado. O gestor pode escolher outra pessoa, com motivo:
// a venda muda de dono, o lead não. O estado mora na gaveta.
export function PassoResponsavel({ opcoes, valor, troca, motivo, aviso, onEscolher, onMotivo }) {
  const id = useId();
  return (
    <div className="@container flex flex-col gap-3">
      <select
        aria-label="Responsável pela venda"
        value={valor}
        onChange={(e) => onEscolher(e.target.value)}
        className="h-11 w-full rounded-xl border border-border bg-white px-3 text-[14px] outline-none focus-visible:anel-foco dark:bg-white/[0.04]"
      >
        {opcoes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
      {aviso && (
        <div className={troca
          ? 'flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200'
          : 'flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] leading-snug text-slate-600 dark:bg-white/[0.04] dark:text-slate-300'}
        >
          {troca ? <AlertTriangle size={15} className="mt-px flex-none" aria-hidden="true" /> : <Info size={15} className="mt-px flex-none" aria-hidden="true" />}
          <span>{aviso}</span>
        </div>
      )}
      {troca && (
        <label htmlFor={`${id}-motivo`} className="flex flex-col gap-1 text-[12.5px] font-medium text-muted-foreground">
          Motivo da troca
          <input
            id={`${id}-motivo`}
            value={motivo}
            onChange={(e) => onMotivo(e.target.value)}
            aria-required="true"
            maxLength={200}
            autoComplete="off"
            className="h-11 rounded-xl border border-border bg-white px-3 text-[14px] font-normal text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.04]"
          />
        </label>
      )}
    </div>
  );
}
