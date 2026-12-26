// A pílula do período da aba A receber: Hoje, Esta semana (padrão) e Este
// mês, que começam hoje, e o Período livre, de até 92 dias. A recusa do
// intervalo é a mesma do endereço (recusaDoIntervalo). O rascunho das datas é
// do balão, não da tela: só o Aplicar o leva ao endereço.
// A aba Vendas usa o mesmo balão, com os atalhos dela (`atalhos`), o rótulo "Vendido" e o
// dia de hoje como padrão (`padrao`: a pílula só acende fora dele).
import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover.jsx';
import { OptionList } from '../dashboard/DashFilterBar.jsx';
import { FilterButton } from '../relatorios/RelatoriosToolbar.jsx';
import { MAX_DIAS_INTERVALO, ddmm, recusaDoIntervalo } from '../../lib/financeiro/telaFinanceiro.js';
import { BOTAO_CHEIO } from './estilos.js';

const ATALHOS = [{ key: 'hoje', label: 'Hoje' }, { key: 'semana', label: 'Esta semana' }, { key: 'mes', label: 'Este mês' }];
const CAMPO = 'mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-[13px] outline-none focus-visible:anel-foco';

export function PeriodoAReceber({ janela, onPeriodo, onIntervalo, atalhos = ATALHOS, rotulo = 'Vence', padrao = 'semana' }) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState({ de: '', ate: '' });
  // Depois de um Aplicar recusado, o aviso aparece mesmo com as datas vazias.
  const [tentou, setTentou] = useState(false);
  const recusa = rascunho.de || rascunho.ate || tentou ? recusaDoIntervalo(rascunho.de, rascunho.ate) : null;
  const abrir = (v) => {
    setAberto(v);
    setTentou(false);
    if (v) setRascunho(janela.tipo === 'intervalo' ? { de: janela.de, ate: janela.ate } : { de: '', ate: '' });
  };
  const aplicar = (e) => {
    e.preventDefault();
    if (recusaDoIntervalo(rascunho.de, rascunho.ate)) { setTentou(true); return; }
    setAberto(false);
    onIntervalo(rascunho.de, rascunho.ate);
  };
  const texto = janela.tipo === 'intervalo' ? janela.rotulo : `${janela.rotulo}, ${ddmm(janela.de)}${janela.ate === janela.de ? '' : ` a ${ddmm(janela.ate)}`}`;
  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <FilterButton label={rotulo} icon={CalendarRange} active={janela.tipo !== padrao} text={texto} />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-72 rounded-[14px] border-border p-1.5 shadow-card-lg">
        <OptionList radio label="Período" value={janela.tipo} options={atalhos} onPick={(k) => { setAberto(false); onPeriodo(k); }} />
        <form onSubmit={aplicar} noValidate className="mt-1 border-t border-border px-1.5 pb-1 pt-2.5">
          <p className="text-[12px] font-semibold text-muted-foreground">Período, até {MAX_DIAS_INTERVALO} dias</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-[12px] font-medium">De
              <input type="date" value={rascunho.de} onChange={(e) => setRascunho((r) => ({ ...r, de: e.target.value }))} className={CAMPO} />
            </label>
            <label className="text-[12px] font-medium">Até
              <input type="date" value={rascunho.ate} onChange={(e) => setRascunho((r) => ({ ...r, ate: e.target.value }))} className={CAMPO} />
            </label>
          </div>
          <p role="status" className="mt-2 min-h-[18px] text-[12px] text-rose-700 dark:text-rose-300">{recusa || ''}</p>
          <button type="submit" className={cn(BOTAO_CHEIO, 'mt-1 w-full justify-center')}>Aplicar</button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
