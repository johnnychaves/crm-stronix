// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas; mockup
// desenho A): os três números, a barra "De onde veio" por tipo e a lista
// agrupada por dia. Só desenha: a conta é a de vendasDoPeriodo (vendas.js),
// feita pela FinanceiroView. A cor de cada tipo só reforça; o texto diz o tipo.
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { PERIODOS_VENDAS, PERIODO_DAS_VENDAS, TIPOS_VENDA } from '../../lib/financeiro/vendas.js';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { PeriodoAReceber } from './PeriodoAReceber.jsx';
import { CARTAO } from './estilos.js';

const COR = Object.freeze({ nova: 'bg-brand-600', renovacao: 'bg-emerald-600', upgrade: 'bg-violet-500', retorno: 'bg-amber-500', avulsa: 'bg-slate-500', fit: 'bg-teal-500' });
const PILULA = Object.freeze({
  nova: 'bg-brand-600/10 text-brand-700 dark:text-brand-300',
  renovacao: 'bg-emerald-600/10 text-emerald-800 dark:text-emerald-300',
  upgrade: 'bg-violet-500/12 text-violet-800 dark:text-violet-300',
  retorno: 'bg-amber-500/15 text-amber-900 dark:text-amber-200',
  avulsa: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
  fit: 'bg-teal-500/12 text-teal-800 dark:text-teal-300',
});
const ROTULO_ATALHO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
const ATALHOS = PERIODOS_VENDAS.map((key) => ({ key, label: ROTULO_ATALHO[key] }));
const ROTULO_TIPO = Object.freeze(Object.fromEntries(TIPOS_VENDA.map((t) => [t.tipo, t.rotulo])));
const iniciais = (nome) => (nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

function Numero({ titulo, valor, linha }) {
  return (
    <div>
      <p className="text-[12.5px] text-muted-foreground">{titulo}</p>
      <p className="num mt-1 font-display text-[26px] font-bold leading-tight">{valor}</p>
      <p className="text-[12.5px] text-muted-foreground">{linha}</p>
    </div>
  );
}

export function VendasAba({ vendas, erro = false, janela, onPeriodo, onIntervalo, leadsById }) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodoAReceber janela={janela} onPeriodo={onPeriodo} onIntervalo={onIntervalo} atalhos={ATALHOS} rotulo="Vendido" padrao={PERIODO_DAS_VENDAS} />
      </div>
      {erro && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          Não deu para ler as avulsas e os pagamentos. Recarregue a página.
        </p>
      )}
      {vendas == null && <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as vendas…</p>}
      {vendas && (
        <>
          <section aria-label="Números do período" className={cn(CARTAO, 'grid grid-cols-1 gap-4 p-5', vendas.fit.qtd > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3')}>
            <Numero
              titulo="Vendido no período"
              valor={brl(vendas.total.centavos)}
              linha={vendas.canceladosCentavos > 0
                ? `${plural(vendas.total.qtd, 'venda', 'vendas')} · ${brl(vendas.canceladosCentavos)} cancelados depois`
                : plural(vendas.total.qtd, 'venda', 'vendas')}
            />
            <Numero titulo="Contratos" valor={brl(vendas.contratos.centavos)} linha={plural(vendas.contratos.qtd, 'venda de plano', 'vendas de plano')} />
            <Numero titulo="Avulsas" valor={brl(vendas.avulsas.centavos)} linha={plural(vendas.avulsas.qtd, 'cobrança lançada', 'cobranças lançadas')} />
            {vendas.fit.qtd > 0 && (
              <Numero titulo={<><MarcaDoFit className="mr-1.5 h-3 align-[-1px]" />STRONIX Fit</>} valor={brl(vendas.fit.centavos)} linha={plural(vendas.fit.qtd, 'mensalidade paga', 'mensalidades pagas')} />
            )}
          </section>

          {vendas.dias.length === 0 && (
            <p className={cn(CARTAO, 'px-6 py-10 text-center text-[13.5px] text-muted-foreground')}>{janela.tipo === 'hoje' ? 'Nada vendido hoje ainda.' : 'Nada vendido neste período.'}</p>
          )}

          {vendas.dias.length > 0 && (
            <>
              <section aria-label="De onde veio" className={cn(CARTAO, 'p-5')}>
                <h3 className="font-display text-[15px] font-bold">De onde veio</h3>
                <div aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted">
                  {vendas.porTipo.map((t) => (
                    <i key={t.tipo} className={cn('block h-full', COR[t.tipo])} style={{ width: `${vendas.total.centavos ? (t.centavos / vendas.total.centavos) * 100 : 0}%` }} />
                  ))}
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
                  {vendas.porTipo.map((t) => (
                    <li key={t.tipo} className="flex items-center gap-1.5">
                      <span aria-hidden="true" className={cn('size-2 flex-none rounded-full', COR[t.tipo])} />
                      {t.rotulo} <b className="num">{brl(t.centavos)}</b> · {t.qtd}
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-label="Vendas por dia" className={cn(CARTAO, 'px-2 pb-2')}>
                {vendas.dias.map((d) => (
                  <div key={d.dia}>
                    <h3 className="flex justify-between px-3 pb-2 pt-4 font-display text-[13px] font-bold text-muted-foreground">
                      <span>{d.rotulo}</span><span className="num font-sans font-semibold">{brl(d.centavos)}</span>
                    </h3>
                    <div className="overflow-x-auto overscroll-x-contain">
                      <table className="w-full min-w-[640px] table-fixed border-collapse text-[13.5px]">
                        {/* Larguras fixas: cada dia é uma tabela, e sem elas as colunas de um dia não se alinham com as do outro. */}
                        <colgroup><col /><col className="w-[150px]" /><col className="w-[170px]" /><col className="w-[140px]" /><col className="w-[130px]" /></colgroup>
                        <thead>
                          <tr className="text-left text-[12px] text-muted-foreground">
                            <th className="px-3 py-2 font-semibold">Cliente</th>
                            <th className="px-3 py-2 font-semibold">Tipo</th>
                            <th className="px-3 py-2 font-semibold">Vendeu</th>
                            <th className="px-3 py-2 font-semibold">Pagamento</th>
                            <th className="px-3 py-2 text-right font-semibold">Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.vendas.map((v) => {
                            const nome = leadsById?.get(v.leadId)?.name || v.nome || 'Cliente';
                            return (
                              <tr key={v.id} className={cn('border-t border-border', v.cancelada && 'text-muted-foreground')}>
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{iniciais(nome)}</span>
                                    <div className="min-w-0">
                                      {v.leadId
                                        ? <LeadLink leadId={v.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                                        : <span className="font-semibold">{nome}</span>}
                                      <small className="block truncate text-[12px] text-muted-foreground">{v.detalhe}</small>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', PILULA[v.tipo])}>{v.tipo === 'fit' && <MarcaDoFit className="mr-1.5 h-3" />}{ROTULO_TIPO[v.tipo]}</span>
                                </td>
                                <td className="truncate px-3 py-2.5" title={v.vendeu || undefined}>{v.vendeu || '—'}</td>
                                <td className="truncate px-3 py-2.5 text-muted-foreground">{v.cancelada ? 'Cancelada depois' : v.pagamento}</td>
                                <td className={cn('num px-3 py-2.5 text-right font-semibold', v.cancelada && 'line-through')}>{brl(v.centavos)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </section>
              <p className="px-1 text-[12.5px] text-muted-foreground">A venda cancelada depois continua no dia em que foi vendida e soma no total, como no Gerencial.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
