// As peças de número que a aba NPS e a aba Aderência dividem.
import { cn } from '@/lib/utils';
import { CAIXA, NOTA, TITULO } from '../financeiro/aparencia.js';

export const Quadro = ({ id, rotulo, className, listaRef, children }) => (
  <section ref={listaRef} aria-label={rotulo} aria-labelledby={id} data-assunto="neutro" className={cn(CAIXA, 'min-w-0 px-5 py-5', className)}>{children}</section>
);

export const TituloDoQuadro = ({ id, qtd, children, selo }) => (
  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
    <h3 id={id} className={TITULO}>{children}{qtd != null && <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{qtd}</span>}</h3>
    {selo}
  </div>
);

// O número grande do período à esquerda e cada parte dele à direita.
// partes: [{ id, nome, valor, sub }]
export function NotaDoPeriodo({ rotulo, selo, valor, vazio, extra, frase, partes }) {
  return (
    <Quadro rotulo={rotulo} className="grid gap-x-10 gap-y-5 @3xl:grid-cols-2 @3xl:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2.5"><span className="text-[14px] text-muted-foreground">{rotulo}</span>{selo}</div>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
          {valor == null
            ? <span className="text-[22px] leading-9 font-semibold tracking-tight text-muted-foreground">{vazio}</span>
            : <span className="text-[34px] leading-10 font-semibold tracking-tight tabular-nums">{valor}</span>}
          {extra && <span className={NOTA}>{extra}</span>}
        </p>
        <p className={cn('mt-1', NOTA)}>{frase}</p>
      </div>
      <ul>
        {partes.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-b-0">
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium">{p.nome}</span>
              <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{p.sub}</span>
            </span>
            <span className={cn('shrink-0 tabular-nums', p.fraco ? 'text-[14px] text-muted-foreground' : 'text-[17px] font-semibold')}>{p.valor}</span>
          </li>
        ))}
      </ul>
    </Quadro>
  );
}
