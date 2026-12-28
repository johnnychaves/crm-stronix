// O mês no Contas a pagar: o que entrou, já sem a taxa do cartão, menos as contas
// pagas. É a soma do Caixa do dia no mês inteiro. Só entra a despesa que alguém
// lançou, e por isso o nome é "Saldo das contas lançadas", e não lucro.
import { useMemo } from 'react';
import { Scale } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { brl, plural, reaisComSinal } from '../../../lib/financeiro/telaFinanceiro.js';
import { caixaDoDia } from '../../../lib/financeiro/cobranca.js';
import { saidasDoDia, saldoDoDia } from '../../../lib/contasPagar/caixa.js';
import { nomeDoMes } from '../../../lib/contasPagar/contas.js';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import { CAIXA } from '../aparencia.js';
import { Icone } from '../pecas.jsx';

const Linha = ({ nome, children }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 text-[15px]">
    <dt className="text-muted-foreground">{nome}</dt>
    <dd className="font-semibold whitespace-nowrap tabular-nums">{children}</dd>
  </div>
);

export function MesEmResumo({ db, mes, pagas, active }) {
  const titulos = useTitulosPagosDoMes({ db, mes, active });
  const entrou = useMemo(() => (titulos ? caixaDoDia(titulos) : null), [titulos]);
  const saiu = useMemo(() => (pagas ? saidasDoDia(pagas) : null), [pagas]);
  const saldo = entrou && saiu ? saldoDoDia(entrou, saiu) : null;
  // Sem uma das pontas, um traço: nunca zero.
  return (
    <section aria-label="O mês em resumo" data-assunto="neutro" className={cn(CAIXA, 'px-5 py-4')}>
      <h3 className="flex items-center gap-3 text-[14px] leading-5 font-medium text-muted-foreground"><Icone de={Scale} assunto="ciano" /><span className="first-letter:uppercase">{nomeDoMes(mes)} em resumo</span></h3>
      <dl className="mt-1">
        <Linha nome="Entrou, já sem a taxa do cartão">{entrou ? brl(entrou.liquidoCentavos) : '—'}</Linha>
        <Linha nome="Saiu em contas pagas">{saiu ? brl(saiu.totalCentavos) : '—'}</Linha>
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-foreground/10 pt-2.5">
          <dt className="text-[15px] font-semibold">Saldo das contas lançadas</dt>
          <dd className={cn('text-[22px] font-semibold tracking-tight whitespace-nowrap tabular-nums', saldo?.totalCentavos < 0 && 'text-grave-texto')}>{saldo ? reaisComSinal(saldo.totalCentavos) : '—'}</dd>
        </div>
      </dl>
      <p className="mt-1.5 text-[13px] leading-[18px] text-muted-foreground">
        Não é o lucro nem o saldo do banco: só contam as despesas lançadas aqui.
        {saldo?.parcial && ` Falta a taxa de ${plural(entrou.semTaxa, 'recebimento', 'recebimentos')}.`}
      </p>
    </section>
  );
}
