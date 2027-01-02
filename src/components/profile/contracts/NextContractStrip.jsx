// A faixa do próximo contrato: só quando existe um contrato que ainda não
// começou e outro em uso. O plano e, numa frase, quando começa, até quando,
// valor e média, o encaixe com o contrato em uso (joinTextOf), o Ativar agora e
// os três pontinhos com Corrigir, Assinatura e Cancelar renovação. O último
// vira "Cancelar contrato" quando a renovação não pode ser desfeita, porque o
// contrato renovado foi cancelado (isRenewalNotStarted, decidido pela aba).
// Quem só lê fica com o selo da assinatura, que também abre a janela.
import { Play } from 'lucide-react';
import { calendarDaysBetween, getSafeDateOrNull } from '../../../lib/dates.js';
import { fmtBRL } from '../../../lib/format.js';
import { cn } from '../../../lib/utils.js';
import { BOTAO_CONTORNO, BOTAO_GRANDE } from '../../../views/financeiro/estilos.js';
import { CARTAO_CONTRATO } from './tone.js';
import { ContratoMenu } from './ContratoMenu.jsx';
import { StatusChip } from './shared.jsx';
import { SeloAssinatura } from './SeloAssinatura.jsx';
import { CONTRACT_STATUS } from '../../../lib/contracts.js';

const fmtDia = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const FORTE = 'font-semibold text-foreground';

export function NextContractStrip({ next, facts, joinText, now, canUndo, isReadOnly, loading, onActivate, onEditContract, onContractAction, pode = {}, assinatura = null }) {
  const start = getSafeDateOrNull(next.startsAt);
  const end = getSafeDateOrNull(next.endsAt);
  const daysToStart = start ? Math.max(0, calendarDaysBetween(now, start) || 0) : 0;
  const menu = [
    pode.corrigir !== false && { id: 'corrigir', onSelect: () => onEditContract(next) },
    assinatura && { id: 'assinatura', onSelect: assinatura.onAbrir },
    pode.cancelar !== false && { id: 'cancelar', rotulo: canUndo ? 'Cancelar renovação' : null, onSelect: () => onContractAction('cancelar', next) },
  ].filter(Boolean);
  // Quebra pela largura da faixa (@container), como o card: abaixo de 672 px os
  // botões descem para uma linha embaixo da frase.
  return (
    <section data-slot="proximo-contrato" className={cn(CARTAO_CONTRATO, '@container p-5 sm:px-7 sm:py-6')}>
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-center @2xl:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h3 className="min-w-0 font-display text-[20px] font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">{facts.planName || 'Plano'}</h3>
            <StatusChip status={CONTRACT_STATUS.AGENDADO} texto="Próximo" />
            <SeloAssinatura assinatura={assinatura} />
          </div>
          <p className="num mt-1.5 text-pretty text-[14.5px] leading-[1.5] text-muted-foreground">
            Começa em <b className={FORTE}>{fmtDia(start)}</b>{`, daqui a ${dias(daysToStart)}.`} {`Vai até ${fmtDia(end)}.`}{' '}
            <b className={FORTE}>{facts.value != null ? fmtBRL(facts.value) : '—'}</b>
            {facts.monthly != null ? `, ${fmtBRL(facts.monthly)} por mês.` : '.'}
          </p>
          {joinText && <p className="mt-0.5 text-[13.5px] text-muted-foreground">{joinText.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'))}</p>}
        </div>
        {!isReadOnly && (
          <div className="flex flex-none items-center gap-2">
            {pode.corrigir !== false && <button type="button" onClick={() => onActivate(next)} disabled={loading} className={cn(BOTAO_CONTORNO, BOTAO_GRANDE, 'flex-1 disabled:opacity-50 @2xl:flex-none')}><Play size={16} aria-hidden="true" />Ativar agora</button>}
            <ContratoMenu itens={menu} rotulo="Mais ações do próximo contrato" disabled={loading} />
          </div>
        )}
      </div>
    </section>
  );
}
