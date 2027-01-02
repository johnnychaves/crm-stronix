// Tela CRM (Visão geral · CRM): o funil de leads por mês de competência, do
// cadastro até a matrícula, igual para todos os perfis, com comparativo,
// filtro de pessoa e filtro de funil. Visual e textos: handoff do Claude
// Design (docs/superpowers/specs/handoff-crm/). O estado e as contas
// moram no usePainelCrm, que a tela da STRONIX Gestão também usa.

import { CircleAlert } from 'lucide-react';
import { TooltipProvider } from '../../components/ui/tooltip.jsx';
import { usePainelCrm } from '../../hooks/usePainelCrm.js';
import { cn } from '../../lib/utils.js';
import { CrmToolbar } from './CrmToolbar.jsx';
import { CrmDashboard } from './CrmDashboard.jsx';

// Aviso sob a barra, quando algum mês não carregou (mesmo do Operacional).
function Notice({ children }) {
  return (
    <p role="status" className="flex items-center gap-1.5 px-4 md:px-8 pt-3 text-[12px] text-amber-700 dark:text-amber-300">
      <CircleAlert size={13} strokeWidth={2.2} className="flex-none" />
      {children}
    </p>
  );
}

export function DashboardCrmView(props) {
  const { barra, avisos, loading, painel } = usePainelCrm(props);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="-m-4 md:-m-8 font-sans">
        <CrmToolbar title="CRM" {...barra} />
        {avisos.map((texto) => <Notice key={texto}>{texto}</Notice>)}
        <div className="relative">
          {loading && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-brand-100 dark:bg-brand-500/25" aria-hidden="true">
              <span className="block h-full w-2/5 bg-brand-600 motion-safe:animate-pulse" />
            </div>
          )}
          <div className={cn('transition-opacity', loading && 'opacity-35')} aria-busy={loading}>
            <CrmDashboard {...painel} />
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
