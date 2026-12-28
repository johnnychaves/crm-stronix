// Um risco por dia, com hoje em laranja. O valor aparece ao passar o mouse ou
// tocar; o leitor de tela ouve os dias com movimento numa frase só.
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { fmtNum } from '../../../lib/format.js';
import { fmtScreenDate } from '../../../lib/relatorios/leads/base.js';

// Até dois meses de riscos cabem na largura; com um dia só não há o que comparar.
const MAX_DIAS = 62;

export function GraficoPorDia({ dias, um, varios, escreve, melhor, ano }) {
  const [em, setEm] = useState(null);
  if (dias.length < 2 || dias.length > MAX_DIAS || dias.every((d) => !d.count)) return null;
  const maior = Math.max(1, ...dias.map((d) => d.count));
  const valor = (n) => (escreve ? escreve(n) : `${fmtNum(n)} ${n === 1 ? um : varios}`);
  const nome = (d) => fmtScreenDate(d.date, ano);
  const muitos = dias.length > 10;
  const hoje = dias.findIndex((d) => d.today);
  const mostra = (d, i) => !muitos || d.today || ((d.date.getDate() === 1 || d.date.getDate() % 5 === 0) && (hoje < 0 || Math.abs(i - hoje) > 2));
  const ativo = em == null ? null : dias[em];
  const lugar = em == null ? 0 : ((em + 0.5) / dias.length) * 100;
  return (
    <figure className="relative min-w-0 pt-7" onPointerLeave={() => setEm(null)}>
      <span aria-hidden="true" className="absolute top-0 right-0 text-[13px] text-muted-foreground tabular-nums">{!ativo && `${melhor}: ${valor(maior)}`}</span>
      {ativo && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 z-10 rounded-full bg-primary px-2.5 py-0.5 text-[13px] whitespace-nowrap text-primary-foreground tabular-nums"
          style={{ left: `${lugar}%`, transform: `translateX(-${lugar}%)` }}
        >
          {`${nome(ativo)} · ${valor(ativo.count)}`}
        </span>
      )}
      <div role="img" aria-label={`Por dia: ${dias.filter((d) => d.count).map((d) => `${nome(d)}, ${valor(d.count)}`).join('; ')}`} className="flex h-[112px] items-end border-b">
        {dias.map((d, i) => (
          <span key={d.key} onPointerEnter={() => setEm(i)} onPointerDown={() => setEm(i)} className="flex h-full min-w-0 flex-1 items-end justify-center px-px">
            <i
              className={cn('block w-full max-w-[22px] rounded-t-[4px] transition-opacity motion-reduce:transition-none', d.today ? 'bg-marca' : 'bg-foreground', em != null && em !== i && 'opacity-35')}
              style={{ height: d.count ? `${Math.max(3, (d.count / maior) * 100)}%` : 0 }}
            />
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex text-[13px] text-muted-foreground tabular-nums">
        {dias.map((d, i) => (
          <span key={d.key} className={cn('flex min-w-0 flex-1 justify-center whitespace-nowrap', d.today && 'font-medium text-marca-texto')}>
            {mostra(d, i) && <span>{d.today ? 'hoje' : muitos ? d.date.getDate() : nome(d)}</span>}
          </span>
        ))}
      </div>
    </figure>
  );
}
