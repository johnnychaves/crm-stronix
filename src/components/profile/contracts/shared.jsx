// Componentes pequenos que a aba Contratos divide entre o card, a faixa do
// próximo e os contratos anteriores.
import { CONTRACT_STATUS, CONTRACT_STATUS_LABEL } from '../../../lib/contracts.js';
import { HISTORY_STATUS_LABEL } from '../../../lib/contractHistory.js';
import { adicionalTexto } from '../../../lib/adicionais.js';
import { cn } from '../../../lib/utils.js';
import { CONTRACT_TONE } from './tone.js';

// Um dado do contrato: o rótulo, o valor e, embaixo, o detalhe.
export function Dado({ rotulo, apoio, alerta = false, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13.5px] text-muted-foreground">{rotulo}</dt>
      <dd className="num mt-0.5 text-[15px] font-semibold [overflow-wrap:anywhere]">{children}</dd>
      {apoio && <dd className={cn('num text-[13px] [overflow-wrap:anywhere]', alerta ? 'font-medium text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>{typeof apoio === 'string' ? apoio.replaceAll('R$ ', 'R$\u00a0') : apoio}</dd>}
    </div>
  );
}

// Selo de situação, em pílula: o status do contrato ou o selo do Histórico (Em
// uso, Renovado), no tom da situação.
export function StatusChip({ status, texto, className }) {
  const tone = CONTRACT_TONE[status] || CONTRACT_TONE[CONTRACT_STATUS.VENCIDO];
  return (
    <span className={cn('inline-flex h-7 items-center rounded-full px-3 text-[13px] font-semibold whitespace-nowrap', tone.block, tone.fg, className)}>
      {texto || CONTRACT_STATUS_LABEL[status] || HISTORY_STATUS_LABEL[status]}
    </span>
  );
}

// "Adicional: Musculação, R$ 9,90 por mês", uma linha por adicional, embaixo do
// plano. Sem adicional, não desenha nada.
export function AdicionaisLinhas({ adicionais, className }) {
  if (!adicionais?.length) return null;
  return adicionais.map((l) => (
    <div key={l.id} className={cn('text-[13.5px] text-muted-foreground [overflow-wrap:anywhere]', className)}>
      {`Adicional: ${adicionalTexto(l)}`}
    </div>
  ));
}
