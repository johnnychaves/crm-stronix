// A aba Financeiro da ficha (spec 2026-11-29-financeiro-do-cliente, seção 4;
// mockup 2026-11-28-financeiro.html, tela 3, lista A). No PR 1 é só de
// leitura: os totais no alto e uma tabela por contrato que tem títulos, do mais
// novo para o mais antigo. O Receber, o Ver recebimento e o Cancelar parcela
// são do PR 2. A conta mora em src/lib/financeiro/titulos.js, e o "vencido" é
// do dia de Brasília.
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { getSafeDateOrNull, fromDateInputValue } from '../../../lib/dates.js';
import { diasDeAtraso, hojeEmBrasilia, situacaoDoTitulo, totaisDoCliente } from '../../../lib/financeiro/titulos.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) || '';
const ddmmaaaa = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR') || '';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const SITUACAO = {
  aberto: { texto: 'Em aberto', classe: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300' },
  pago: { texto: 'Paga', classe: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  vencido: { texto: 'Vencida', classe: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  cancelado: { texto: 'Cancelada', classe: 'bg-slate-500/10 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300' },
};

function notaDe(t, situacao, hoje) {
  if (situacao === 'pago') {
    const r = t.recebimento || {};
    return [r.data ? `Paga em ${ddmm(r.data)}` : 'Paga', r.forma].filter(Boolean).join(' · ');
  }
  if (situacao === 'vencido') return `Venceu há ${plural(diasDeAtraso(t, hoje), 'dia', 'dias')}`;
  if (situacao === 'cancelado') {
    const em = getSafeDateOrNull(t.cancelamento?.em);
    return [em ? `Cancelada em ${em.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : null, t.cancelamento?.motivo].filter(Boolean).join(' · ');
  }
  return '';
}

function Total({ titulo, valor, linha, tom }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-[18px] py-4 shadow-card">
      <div className="text-[12.5px] text-muted-foreground">{titulo}</div>
      <div className={cn('num mt-1 font-display text-[26px] font-bold leading-tight', tom)}>{valor}</div>
      <div className="mt-0.5 text-[12.5px] text-muted-foreground">{linha}</div>
    </div>
  );
}

// `titulos` é null enquanto carrega. `contratos` são os contratos do lead
// (leadContracts), de onde saem o plano, o valor e a data da venda.
export function FinanceiroTab({ titulos, contratos, agora = new Date() }) {
  if (titulos == null) return <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as parcelas…</p>;
  if (titulos.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">
        Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui.
      </div>
    );
  }
  const hoje = hojeEmBrasilia(agora);
  const tot = totaisDoCliente(titulos, hoje);
  const porContrato = new Map();
  for (const t of titulos) {
    if (!porContrato.has(t.contratoId)) porContrato.set(t.contratoId, []);
    porContrato.get(t.contratoId).push(t);
  }
  const contratoDe = (id) => (contratos || []).find((c) => c.id === id) || null;
  const vendaDe = (id) => getSafeDateOrNull(contratoDe(id)?.createdAt) || getSafeDateOrNull(contratoDe(id)?.startsAt);
  const grupos = [...porContrato.entries()]
    .map(([id, lista]) => ({ id, contrato: contratoDe(id), venda: vendaDe(id), lista: lista.slice().sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.vencimento).localeCompare(String(b.vencimento))) }))
    .sort((a, b) => (b.venda?.getTime() || 0) - (a.venda?.getTime() || 0));

  return (
    <div className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Total titulo="Em aberto" valor={brl(tot.aberto.centavos)} linha={plural(tot.aberto.qtd, 'parcela', 'parcelas')} />
        <Total
          titulo="Vencido"
          valor={brl(tot.vencido.centavos)}
          linha={tot.vencido.qtd ? `${plural(tot.vencido.qtd, 'parcela vencida', 'parcelas vencidas')}, desde ${ddmm(tot.vencido.desde)}` : 'Nada vencido'}
          tom={tot.vencido.qtd ? 'text-rose-700 dark:text-rose-300' : null}
        />
        <Total titulo="Pago" valor={brl(tot.pago.centavos)} linha={plural(tot.pago.qtd, 'parcela', 'parcelas')} tom="text-emerald-700 dark:text-emerald-300" />
      </div>

      {grupos.map((g) => {
        const parcelas = g.lista.filter((t) => !t.restanteDe).length;
        return (
          <section key={g.id} className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2.5">
              <h3 className="font-display text-[16px] font-bold leading-tight">
                {g.contrato?.planName || 'Contrato'}
                {g.contrato?.value != null ? ` · ${fmtBRL(g.contrato.value)} em ${plural(parcelas, 'parcela', 'parcelas')}` : ''}
              </h3>
              {g.venda && <span className="text-[12.5px] text-muted-foreground">Vendido em {g.venda.toLocaleDateString('pt-BR')}</span>}
            </div>
            <div className="mt-2.5 overflow-x-auto overscroll-x-contain">
              <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12px] text-muted-foreground">
                    <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Parcela</th>
                    <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Vencimento</th>
                    <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Valor</th>
                    <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lista.map((t) => {
                    const s = situacaoDoTitulo(t, hoje);
                    const nota = notaDe(t, s, hoje);
                    return (
                      <tr key={t.id} data-situacao={s} className={cn('border-b border-border last:border-b-0', s === 'vencido' && 'bg-rose-500/[0.04]')}>
                        <td className="px-2.5 py-[11px] font-medium">{t.rotulo}</td>
                        <td className="num px-2.5 py-[11px]">{ddmmaaaa(t.vencimento)}</td>
                        <td className="num px-2.5 py-[11px]">{brl(t.valorCentavos)}</td>
                        <td className="px-2.5 py-[11px]">
                          <span className={cn('inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', SITUACAO[s].classe)}>
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                            {SITUACAO[s].texto}
                          </span>
                          {nota && <span className="ml-2 text-[12.5px] text-muted-foreground">{nota}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
