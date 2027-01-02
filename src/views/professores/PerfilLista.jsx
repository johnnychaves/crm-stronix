// As listas de pessoas dos perfis da Carreira: uma linha por pessoa, com o que
// importa à direita. A linha inteira abre a ficha.
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { CAIXA, FOCO } from '../financeiro/aparencia.js';
import { Foto } from '../financeiro/pecas.jsx';
import { Paginas } from './pecas.jsx';

export function Lista({ rotulo, listaRef, pe, children }) {
  return (
    <div ref={listaRef} data-assunto="neutro" className={cn(CAIXA, '@container scroll-mt-4 px-3 py-1.5')}>
      <ul aria-label={rotulo}>{children}</ul>
      <Paginas {...pe} className="border-t border-border px-2 pt-2 pb-1" />
    </div>
  );
}

// `marca` fica ao lado do nome, `sub` embaixo dele, `meio` numa coluna própria
// (embaixo do nome no estreito) e `fim` à direita.
export function LinhaDaPessoa({ lead, leadId, nome, marca, sub, meio, fim }) {
  return (
    <li className="border-b border-border last:border-b-0">
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-2xl px-2 py-3 text-[14px] leading-5 transition-colors hover:bg-foreground/[.04] motion-reduce:transition-none @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(150px,auto)]">
      <div className={cn('flex min-w-0 items-center gap-3', !meio && '@2xl:col-span-2')}>
        <span aria-hidden="true"><Foto lead={lead} nome={nome} className="size-9" /></span>
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <LeadLink leadId={leadId} draggable={false} className={cn('min-w-0 truncate rounded text-[15px] font-semibold after:absolute after:inset-0 after:rounded-2xl', FOCO)}>{nome}</LeadLink>
            {marca}
          </div>
          {sub && <p className="truncate text-muted-foreground">{sub}</p>}
        </div>
      </div>
      {meio && <div className="order-3 col-span-2 pl-12 text-muted-foreground tabular-nums @2xl:order-none @2xl:col-span-1 @2xl:pl-0">{meio}</div>}
      <div className="flex flex-col items-end gap-1 text-right tabular-nums">{fim}</div>
      </div>
    </li>
  );
}
