// A pílula do risco de abandono (spec 2026-12-01-risco-de-abandono, seção 4):
// as 6 semanas em barrinhas, as 2 últimas na cor cheia do nível, e o texto
// "Risco alto · −67%" ou "Risco médio · aluno novo". O motivo vai no title e no
// nome lido. Com onClick é um botão (a ficha leva à aba Frequência); sem ele é
// um span, para caber dentro do link da linha de Clientes. O title termina com
// quando o risco foi medido. `lerMotivo` falso deixa o motivo só no title, para
// quem já escreve o motivo ao lado (a fila do professor) não ser lido duas vezes.
import { cn } from '@/lib/utils';
import { medidoTexto, motivoNaTela } from '../../lib/faltosos/risco.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';

const TOM = {
  alto: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  medio: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
};

const riscoTexto = (risco) => {
  const nivel = risco.nivel === 'alto' ? 'Risco alto' : 'Risco médio';
  return risco.tipo === 'novo' ? `${nivel} · aluno novo` : `${nivel} · −${risco.queda}%`;
};

export function RiscoPilula({ risco, onClick, className, clienteSince = null, hojeDia = null, lerMotivo = true }) {
  if (!risco || !TOM[risco.nivel]) return null;
  const hoje = hojeDia || hojeEmBrasilia();
  const medido = medidoTexto(risco.calculadoEm, hoje);
  const motivo = [motivoNaTela(risco, clienteSince, hoje), medido && `${medido}.`].filter(Boolean).join(' ');
  const semanas = Array.isArray(risco.semanas) ? risco.semanas.slice(-6) : [];
  const max = Math.max(1, ...semanas);
  const texto = riscoTexto(risco);
  const corpo = (
    <>
      <span aria-hidden="true" className="inline-flex h-3.5 items-end gap-0.5">
        {semanas.map((v, i) => (
          <i
            key={i}
            className={cn('block w-1 rounded-[2px] bg-current', i < semanas.length - 2 && 'opacity-40')}
            style={{ height: `${Math.max(2, Math.round((v / max) * 14))}px` }}
          />
        ))}
      </span>
      {texto}
    </>
  );
  const base = cn('inline-flex h-6 shrink-0 items-center gap-[7px] whitespace-nowrap rounded-full pl-2 pr-2.5 text-[12.5px] font-bold tabular-nums', TOM[risco.nivel], className);
  if (onClick) {
    return (
      <button
        type="button"
        data-slot="risco-pilula"
        title={motivo}
        aria-label={`${texto}. ${lerMotivo ? motivo : ''} Ver presenças.`.replace(/\s+/g, ' ')}
        onClick={onClick}
        className={cn(base, 'cursor-pointer hover:brightness-95 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background')}
      >
        {corpo}
      </button>
    );
  }
  return (
    <span data-slot="risco-pilula" title={motivo} className={base}>
      {corpo}
      {lerMotivo && motivo && <span className="sr-only">. {motivo}</span>}
    </span>
  );
}
