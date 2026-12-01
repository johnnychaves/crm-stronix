import { cn } from '../../lib/utils.js';
import { resumoDaPresenca } from '../../lib/presencaResumo.js';
import { RiscoPilula } from '../profile/RiscoPilula.jsx';

// Cores do texto por tom, com 4,5:1 nos dois temas (as mesmas da Meta).
const TOM_TEXTO = {
  ok: 'text-emerald-700 dark:text-emerald-300',
  warn: 'text-amber-800 dark:text-amber-300',
  late: 'text-rose-700 dark:text-rose-300',
};
const TOM_SELO = { ok: 'bg-emerald-500/10', warn: 'bg-amber-500/15', late: 'bg-rose-500/10' };

// A faixa do bloco Agora: "Última presença Ontem às 18:40 · 11 vezes nos
// últimos 30 dias" e os 30 tracinhos (mockup B, 01/12/2026). Com `risco` (o
// lead.risco, na Meta do consultor), a pílula do risco de abandono vem antes,
// mesmo sem presença (o aluno novo que não veio nenhuma vez).
export function PresencaFaixa({ lead, hojeDia, freepass = false, risco = null, className }) {
  const r = resumoDaPresenca(lead, hojeDia);
  if (!r && !risco) return null;
  return (
    <div className={cn('mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl bg-muted px-3.5 py-2.5 text-[13.5px] text-slate-700 dark:text-slate-200', className)}>
      {risco && <RiscoPilula risco={risco} clienteSince={lead?.clienteSince} hojeDia={hojeDia} />}
      {r && (
        <>
          <span>Última presença <b className={cn('num font-bold', TOM_TEXTO[r.tom])}>{r.longo}</b></span>
          <span aria-hidden="true">·</span>
          <span><b className="num font-bold text-foreground">{r.vezesTexto}</b> nos últimos 30 dias{freepass ? ', no freepass' : ''}</span>
          <span data-slot="presenca-tracos" aria-hidden="true" className="ml-auto flex items-end gap-0.5 max-[560px]:ml-0 max-[560px]:basis-full">
            {r.marcas.map((veio, i) => (
              <i key={i} className={cn('h-3.5 w-[5px] rounded-sm', veio ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-white/10', i === 29 && 'ring-1 ring-inset ring-brand-600')} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

// O selo da fila "Depois": "● veio ontem", sempre com texto.
export function PresencaSelo({ lead, hojeDia }) {
  const r = resumoDaPresenca(lead, hojeDia);
  if (!r) return null;
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold', TOM_TEXTO[r.tom], TOM_SELO[r.tom])}>
      <span aria-hidden="true">●</span>{r.curto}
    </span>
  );
}
