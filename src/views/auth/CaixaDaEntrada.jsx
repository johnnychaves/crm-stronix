import { SurgeMark, StronileadWordmark } from '../../components/brand/SurgeMark.jsx';
import { telaDaStronix } from '../../lib/marca.js';
import { cn } from '@/lib/utils';
import { EntradaStronix } from './EntradaStronix.jsx';

// O cartão das telas de entrada que não são o login: o convite e os avisos de
// acesso. Na STRONIX não há cartão, e a moldura é a da entrada dela.
export function CaixaDaEntrada({ academia, centro = false, className, children }) {
  if (telaDaStronix(academia)) return <EntradaStronix><div className={cn(centro && 'text-center')}>{children}</div></EntradaStronix>;
  return (
    <main className={cn('min-h-screen bg-paper-50 dark:bg-ink-950 flex flex-col items-center justify-center p-6', centro && 'text-center')}>
      <div className={cn('w-full max-w-md rounded-3xl border border-gray-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.03] shadow-card-lg p-8', className)}>
        <div className={cn('mb-6 flex items-center', centro ? 'justify-center gap-2' : 'gap-2.5')}>
          <SurgeMark size={centro ? 26 : 24} />
          <StronileadWordmark className={cn('text-gray-900 dark:text-white', centro ? 'text-[18px]' : 'text-[17px]')} />
        </div>
        {children}
      </div>
    </main>
  );
}
