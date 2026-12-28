// Tela Gerencial (Visão geral · Gerencial): o dinheiro vendido no mês, o que a
// carteira vale por mês, o que está para sair e quem vende. Visual e textos:
// handoff v2 do Claude Design (docs/superpowers/specs/handoff-gerencial/). O
// estado e as contas moram no useGerencial, que a tela da STRONIX Gestão também
// usa.
import { TooltipProvider } from '../../components/ui/tooltip.jsx';
import { useGerencial } from '../../hooks/useGerencial.js';
import { GerencialToolbar } from './GerencialToolbar.jsx';
import { GerencialDashboard } from './GerencialDashboard.jsx';

export function DashboardGerencialView(props) {
  const { barra, painel } = useGerencial(props);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="-m-4 md:-m-8 font-sans">
        <GerencialToolbar title="Gerencial" {...barra} />
        <GerencialDashboard {...painel} />
      </div>
    </TooltipProvider>
  );
}
