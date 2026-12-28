// Tela OPERACIONAL (Visão geral · Operacional): o trabalho feito e a saúde da
// base de clientes, por mês de competência, igual para todos os perfis, com
// comparativo e filtro de pessoa. Desenho do mockup D, "Duas metas"
// (docs/superpowers/specs/mockups/2026-10-15-operacional-d-duas-metas.html):
// as duas metas por pessoa no topo e as faixas abaixo, no padrão do CRM e do
// Gerencial. O estado e as contas moram no
// useOperacional, que a tela da STRONIX Gestão também usa.

import { CircleAlert } from 'lucide-react';
import { TooltipProvider } from '../../components/ui/tooltip.jsx';
import { useOperacional } from '../../hooks/useOperacional.js';
import { cn } from '../../lib/utils.js';
import { OperacionalToolbar } from './OperacionalToolbar.jsx';
import { OperacionalDashboard } from './OperacionalDashboard.jsx';

// Aviso sob o cabeçalho, quando algum número da tela não é o completo (mês
// que não carregou, meta só da própria pessoa).
function Notice({ children }) {
  return (
    <p role="status" className="flex items-center gap-1.5 px-4 pt-1 text-[12px] text-amber-700 md:px-8 dark:text-amber-300">
      <CircleAlert size={13} strokeWidth={2.2} className="flex-none" />
      {children}
    </p>
  );
}

function DashboardOperacionalView(props) {
  const { barra, avisos, loading, painel } = useOperacional(props);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="-m-4 md:-m-8 font-sans">
        <OperacionalToolbar title="Operacional" {...barra} />
        {avisos.map((texto) => <Notice key={texto}>{texto}</Notice>)}
        <div className="relative">
          {loading && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-brand-100 dark:bg-brand-500/25" aria-hidden="true">
              <span className="block h-full w-2/5 bg-brand-600 motion-safe:animate-pulse" />
            </div>
          )}
          <div className={cn('transition-opacity', loading && 'opacity-35')} aria-busy={loading}>
            <OperacionalDashboard {...painel} />
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

export { DashboardOperacionalView };
