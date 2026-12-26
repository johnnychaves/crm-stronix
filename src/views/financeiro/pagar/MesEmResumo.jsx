// O mês no Contas a pagar: o que entrou, já sem a taxa do cartão, menos as contas
// pagas. É a soma do Caixa do dia no mês inteiro. Só entra a despesa que alguém
// lançou, e por isso o nome é "Saldo das contas lançadas", e não lucro.
import { useMemo } from 'react';
import { cn } from '../../../lib/utils.js';
import { brl, plural, reaisComSinal } from '../../../lib/financeiro/telaFinanceiro.js';
import { caixaDoDia } from '../../../lib/financeiro/cobranca.js';
import { saidasDoDia, saldoDoDia } from '../../../lib/contasPagar/caixa.js';
import { nomeDoMes } from '../../../lib/contasPagar/contas.js';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import { CARTAO } from '../estilos.js';

const Linha = ({ nome, children }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13.5px]">
    <dt className="text-muted-foreground">{nome}</dt>
    <dd className="num font-semibold">{children}</dd>
  </div>
);

export function MesEmResumo({ db, mes, pagas, active }) {
  const titulos = useTitulosPagosDoMes({ db, mes, active });
  const entrou = useMemo(() => (titulos ? caixaDoDia(titulos) : null), [titulos]);
  const saiu = useMemo(() => (pagas ? saidasDoDia(pagas) : null), [pagas]);
  const saldo = entrou && saiu ? saldoDoDia(entrou, saiu) : null;
  // Sem uma das pontas, um traço: nunca zero.
  return (
    <section aria-label="O mês em resumo" className={cn(CARTAO, 'px-5 py-4')}>
      <h3 className="text-[15px] font-semibold first-letter:uppercase">{nomeDoMes(mes)} em resumo</h3>
      <dl className="mt-1">
        <Linha nome="Entrou, já sem a taxa do cartão">{entrou ? brl(entrou.liquidoCentavos) : '—'}</Linha>
        <Linha nome="Saiu em contas pagas">{saiu ? brl(saiu.totalCentavos) : '—'}</Linha>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-2.5">
          <dt className="text-[13.5px] font-semibold">Saldo das contas lançadas</dt>
          <dd className={cn('num font-display text-[20px] font-bold tracking-tight', saldo?.totalCentavos < 0 && 'text-rose-700 dark:text-rose-300')}>{saldo ? reaisComSinal(saldo.totalCentavos) : '—'}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[12.5px] text-muted-foreground">
        Não é o lucro nem o saldo do banco: só contam as despesas lançadas aqui.
        {saldo?.parcial && ` Falta a taxa de ${plural(entrou.semTaxa, 'recebimento', 'recebimentos')}.`}
      </p>
    </section>
  );
}
