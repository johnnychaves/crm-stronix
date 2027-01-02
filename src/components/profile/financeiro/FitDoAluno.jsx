// O STRONIX Fit na aba Financeiro da ficha (Johnny, 25/12/2026): a assinatura do
// aluno, que só o gestor vê, e as mensalidades pagas (`children`), que aparecem
// para quem já vê o Financeiro da ficha. Fora da STRONIX Academia não há
// mensalidade: o dinheiro não é da academia.
import { SeloDoFit } from '../../financeiro/SeloDoFit.jsx';
import { MarcaDoFit } from '../../financeiro/MarcaDoFit.jsx';
import { cobrancaDoFit, proximaDoFit } from '../../../lib/financeiro/fit.js';

export function FitDoAluno({ assinatura, casa = false, hoje, temPagamento = false, children = null }) {
  if (!assinatura && !temPagamento) return null;
  const proxima = proximaDoFit(assinatura);
  const linha = !assinatura || !casa ? '' : proxima ? `Próxima cobrança em ${proxima}` : cobrancaDoFit(assinatura, { hoje }).replace('—', '');
  return (
    <section aria-labelledby="ficha-fit" className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 id="ficha-fit" className="flex flex-wrap items-center gap-2 font-display text-[16px] font-bold leading-tight">
          <MarcaDoFit className="h-[18px]" />
          STRONIX Fit · R$ 39,90 por mês
          {assinatura && <SeloDoFit situacao={assinatura.situacao} casa={casa} />}
        </h3>
        {linha && <span className="text-[12.5px] text-muted-foreground">{linha}</span>}
      </div>
      {children}
      <p className="mt-3 text-[12.5px] text-muted-foreground">
        {temPagamento || casa ? 'Quem cobra é o aplicativo. O aluno cancela por lá.' : 'O aluno paga direto ao STRONIX Fit, pelo aplicativo. Esse valor não entra nas contas da academia.'}
      </p>
    </section>
  );
}
