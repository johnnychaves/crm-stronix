// Venda e Perda no pé do quadro enquanto um cartão é arrastado, para fechar ou
// perder sem rolar até a ponta. Fora da leitura de tela: no teclado e no toque,
// as duas estão no "…" do cartão.
import { Ban, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const ALVOS = [
  { nome: 'Perda', especial: 'loss', texto: 'perde', Icone: Ban, cor: 'bg-[#d70015] text-white' },
  { nome: 'Venda', especial: 'win', texto: 'vende', Icone: Check, cor: 'bg-[#1d7a38] text-white' },
];

export function SaidasDoQuadro({ visivel, saida, sobre, onColumnDragOver, onColumnDragLeave, onDropLead }) {
  return (
    <div
      aria-hidden="true"
      data-no-pan="true"
      className={cn(
        'absolute inset-x-0 bottom-6 z-40 flex justify-center gap-3 px-4 transition-[opacity,transform] duration-200 motion-reduce:transition-none',
        visivel ? 'opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
      )}
    >
      {ALVOS.map(({ nome, especial, texto, Icone, cor }) => (
        <div
          key={nome}
          onDragOver={(e) => { e.preventDefault(); onColumnDragOver(nome); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onColumnDragLeave(nome); }}
          onDrop={(e) => onDropLead(e, nome, especial)}
          className={cn(
            'flex h-[72px] w-64 items-center justify-center gap-2.5 rounded-3xl bg-popover text-[15px] font-semibold shadow-xl ring-1 ring-foreground/10 transition-transform *:pointer-events-none motion-reduce:transition-none',
            visivel && sobre === nome && cn('scale-[1.04] ring-0', cor)
          )}
        >
          <Icone className="size-5" strokeWidth={2} />
          {saida[texto]}
        </div>
      ))}
    </div>
  );
}
