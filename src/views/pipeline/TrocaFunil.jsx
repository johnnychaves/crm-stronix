// O nome do funil é o título do Pipeline da Gestão, e o clique abre a lista dos
// funis, separados em leads e clientes.
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { isClientFunnel } from '../../lib/crm/scope.js';

// Os funis de clientes não têm etapa contada no navegador (cada um carrega o
// próprio quadro só quando abre), então a lista diz o que cada um reúne.
const CLIENT_NOTES = {
  renewal: 'Contratos perto de vencer',
  expired: 'Contratos vencidos',
  upgrade: 'Clientes para um plano maior',
};
// Do cinza ao grafite, da primeira etapa à última.
const TONS = ['bg-foreground/20', 'bg-foreground/35', 'bg-foreground/50', 'bg-foreground/70', 'bg-foreground'];

function BarraDasEtapas({ partes }) {
  const passo = Math.max(1, partes.length - 1);
  return (
    <span aria-hidden="true" className="mt-2 flex h-1.5 gap-[2px] overflow-hidden rounded-full">
      {partes.map((p, i) => p.count > 0 && (
        <span key={p.name} style={{ flexGrow: p.count }} className={cn('basis-0', TONS[Math.round((i / passo) * 4)])} />
      ))}
    </span>
  );
}

// `totais`: Map id → total. Ausente ou null é "ainda não sei" (Renovações fora
// da aba), e aí não aparece número.
export function TrocaFunil({ funis, escolhido, totais, partesDe, onTroca }) {
  const [aberta, setAberta] = useState(false);
  const lista = funis || [];
  const atual = lista.find((f) => f.id === escolhido) || lista[0];
  const grupos = [
    ['Funis de leads', lista.filter((f) => !isClientFunnel(f))],
    ['Funis de clientes', lista.filter(isClientFunnel)],
  ].filter(([, itens]) => itens.length > 0);

  const notaDe = (f, partes, total) => {
    if (isClientFunnel(f)) return CLIENT_NOTES[f.systemKind] || 'Clientes';
    if (!total) return 'Nenhum lead em aberto';
    return `Mais cheia: ${partes.reduce((maior, p) => (p.count > maior.count ? p : maior), partes[0]).name}`;
  };

  return (
    <Popover open={aberta} onOpenChange={setAberta}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Funil ${atual?.name || 'Pipeline'}. Trocar de funil`}
          className="-mx-2 flex max-w-full items-center gap-2 rounded-xl px-2 text-left outline-none focus-visible:anel-foco"
        >
          <span className="truncate text-[clamp(28px,3vw,36px)] leading-[1.15] font-bold tracking-[-.025em]">{atual?.name || 'Pipeline'}</span>
          <ChevronDown aria-hidden="true" strokeWidth={2.2} className={cn('mt-1 size-6 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} />
        </button>
      </PopoverTrigger>
      {/* Lista de botões, sem papel de menu: aqui o Tab é que anda. */}
      <PopoverContent align="start" aria-label="Funis" className="max-h-[70dvh] w-[320px] max-w-[calc(100vw-32px)] gap-0 divide-y overflow-y-auto overscroll-y-contain p-0">
        {grupos.map(([titulo, itens]) => (
          <div key={titulo} role="group" aria-label={titulo} className="p-1.5">
            <p aria-hidden="true" className="px-2.5 pt-1.5 pb-1 text-[13px] text-muted-foreground">{titulo}</p>
            {itens.map((f) => {
              const ligado = f.id === atual?.id;
              const total = totais?.get(f.id);
              const partes = isClientFunnel(f) ? [] : (partesDe(f.id) || []);
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-current={ligado ? 'true' : undefined}
                  onClick={() => { setAberta(false); onTroca(f.id); }}
                  className={cn('block w-full rounded-xl px-2.5 py-2.5 text-left outline-none hover:bg-muted focus-visible:anel-foco', ligado && 'bg-secondary hover:bg-secondary')}
                >
                  <span className="flex items-baseline justify-between gap-3 text-[14px] font-semibold">
                    <span className="truncate">{f.name}</span>
                    {total != null && <span className="tabular-nums">{total}</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{notaDe(f, partes, total)}</span>
                  {partes.some((p) => p.count > 0) && <BarraDasEtapas partes={partes} />}
                </button>
              );
            })}
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
