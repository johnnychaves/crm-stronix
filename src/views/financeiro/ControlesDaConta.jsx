// O mês, o Atualizar e o Exportar do cabeçalho do STRONIX Pay, nas abas da conta
// da Stripe. A conta não é ao vivo: o Atualizar diz a hora da última leitura.
import { ChevronLeft, ChevronRight, Download, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { PRIMEIRO_MES, diaDoInstante, somarMes } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { BOTAO_CONTORNO, SETA } from './estilos.js';

const horaDe = (iso) => new Date(Date.parse(iso) - 3 * 3600000).toISOString().slice(11, 16);

// Só o mês: é o cabeçalho inteiro da aba STRONIX Fit.
export function MesDoPay({ mes, hoje, onMes }) {
  const noComeco = mes <= PRIMEIRO_MES;
  const noFim = mes >= hoje.slice(0, 7);
  return (
    <div className="flex h-[38px] items-center gap-0.5 rounded-xl border border-border bg-card p-[3px]">
      <button type="button" aria-label="Mês anterior" aria-disabled={noComeco} onClick={() => { if (!noComeco) onMes(somarMes(mes, -1)); }} className={SETA}><ChevronLeft size={15} aria-hidden="true" /></button>
      <span aria-live="polite" className="min-w-[124px] px-1 text-center text-[13px] font-semibold">{nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())} de {mes.slice(0, 4)}</span>
      <button type="button" aria-label="Próximo mês" aria-disabled={noFim} onClick={() => { if (!noFim) onMes(somarMes(mes, 1)); }} className={SETA}><ChevronRight size={15} aria-hidden="true" /></button>
    </div>
  );
}

export function ControlesDaConta({ mes, hoje, onMes, conta, carregando, onAtualizar, onExportar }) {
  const lidoHoje = conta && diaDoInstante(Date.parse(conta.lidoEm) / 1000) === hoje;
  return (
    <>
      <MesDoPay mes={mes} hoje={hoje} onMes={onMes} />
      <button type="button" aria-disabled={carregando} onClick={() => { if (!carregando) onAtualizar(); }} className={cn(BOTAO_CONTORNO, 'aria-disabled:opacity-70')} title={conta ? `Lido na Stripe às ${horaDe(conta.lidoEm)}` : undefined}>
        <RefreshCw size={14} aria-hidden="true" className={cn(carregando && 'animate-spin motion-reduce:animate-none')} />
        {carregando ? 'Lendo a Stripe' : lidoHoje ? `Atualizado às ${horaDe(conta.lidoEm)}` : 'Atualizar'}
      </button>
      {conta && (conta.pagamentos.length > 0 || conta.movimentos.length > 0) && (
        <button type="button" onClick={onExportar} className={BOTAO_CONTORNO}><Download size={14} aria-hidden="true" /> Exportar</button>
      )}
    </>
  );
}
