import { cn } from '@/lib/utils';
import { Desenho } from './desenhos.jsx';
import { TITULO } from './estilos.js';

// O desenho do prêmio em miniatura, nas listas e na tabela.
export const Mini = ({ desenho, className }) => <Desenho nome={desenho} className={cn('h-11 w-[52px] flex-none rounded-xl', className)} />;

export function TituloDoCartao({ children, sub, acao }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-5">
      <div className="min-w-0">
        <h3 className={TITULO}>{children}</h3>
        {sub && <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">{sub}</p>}
      </div>
      {acao}
    </div>
  );
}

export const Vazio = ({ children }) => <p className="m-0 border-t border-border px-6 py-8 text-center text-[13.5px] text-muted-foreground">{children}</p>;
