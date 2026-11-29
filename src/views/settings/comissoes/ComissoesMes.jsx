// A aba do mês de Comissões (spec 2026-11-29-comissoes, seção 3; mockup tela
// 3, ainda sem o Fechar): a conta de cada consultor no mês, com por venda, por
// meta e total, pelas regras de hoje. O mês mora no endereço (`mes`, o mesmo
// das Metas) e vai de 12 meses atrás até o mês atual. A conta é o
// calcularComissoes, com os contratos do App, as metas medidas do mês e, quando
// a comissão conta no recebimento ou há meta de receita, os títulos pagos.
import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { addMonthsToKey, monthText } from '../../../lib/operacional/month.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { medirMetas } from '../../../lib/metas/medir.js';
import { calcularComissoes } from '../../../lib/comissoes/calcular.js';
import { QUANDO } from '../../../lib/comissoes/regras.js';
import { fmtBRL } from '../../../lib/format.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useMetasDoMes } from '../../../hooks/useMetasDoMes.js';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import { EmptyState } from '../settingsBits.jsx';

const SETA = 'grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco disabled:opacity-40 disabled:hover:bg-transparent';
const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';
const TH = 'px-2.5 py-2 text-left text-[12px] font-semibold text-muted-foreground';
const TD = 'border-t border-border px-2.5 py-2.5';
const dinheiro = (c) => (c ? fmtBRL(c / 100) : '—');

export function ComissoesMes({ db, config, regras, usersList, mes, atual, onMes, agora, listenersActive = true }) {
  const { contratos } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);
  const { metas } = useMetasDoMes({ db, mes, active: listenersActive });
  const precisaTitulos = config?.quando === QUANDO.RECEBIMENTO || (metas || []).some((m) => m.tipo === 'receita');
  const titulos = useTitulosPagosDoMes({ db, mes, active: listenersActive && precisaTitulos });
  const carregando = !config || !regras || metas == null || (precisaTitulos && titulos == null);

  const linhas = useMemo(() => {
    if (carregando) return null;
    const medidas = medirMetas({ metas, mes, agora, contratos: normalizados, titulos: titulos || [] });
    const { pessoas } = calcularComissoes({ regras, config, contratos: normalizados, titulos: titulos || [], medidas, mes, agora });
    const nomeDe = (id) => (usersList || []).find((u) => u.id === id)?.name || 'Pessoa fora da equipe';
    // Quem vende e está ativo aparece mesmo sem comissão, e quem tem comissão
    // aparece mesmo fora da equipe de hoje.
    const ids = [...new Set([...pessoas.map((p) => p.userId), ...vendedoresDaDivisao(usersList).map((u) => u.id)])];
    return ids
      .map((id) => ({ ...(pessoas.find((p) => p.userId === id) || { userId: id, vendas: [], metas: [], porVenda: 0, porMeta: 0, total: 0 }), nome: nomeDe(id) }))
      .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [carregando, metas, mes, agora, normalizados, titulos, regras, config, usersList]);

  const soma = (campo) => (linhas || []).reduce((s, p) => s + p[campo], 0);
  const vendas = (linhas || []).reduce((s, p) => s + p.vendas.length, 0);
  const primeiro = addMonthsToKey(atual, -12);

  return (
    <div className="flex flex-col gap-4">
      <section className={cn(CARTAO, 'flex flex-wrap items-center justify-between gap-3 px-5 py-4')}>
        <div>
          <h3 className="font-display text-[18px] font-bold text-foreground">Comissões de {monthText(mes, { capitalized: false })}</h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">A conta de cada consultor pelas regras de hoje. Os valores mudam a cada venda até o mês fechar.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-amber-100 px-2.5 text-[12px] font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            Aberto
          </span>
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-[3px]">
            <button type="button" aria-label="Mês anterior" disabled={mes <= primeiro} onClick={() => onMes(addMonthsToKey(mes, -1))} className={SETA}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="num min-w-[120px] px-1 text-center text-[13px] font-semibold text-foreground">{monthText(mes)}</span>
            <button type="button" aria-label="Mês seguinte" disabled={mes >= atual} onClick={() => onMes(addMonthsToKey(mes, 1))} className={SETA}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      <section className={cn(CARTAO, 'overflow-x-auto overscroll-x-contain px-3 pb-2 pt-3')}>
        {linhas == null ? (
          <EmptyState>Fazendo a conta do mês…</EmptyState>
        ) : linhas.length === 0 ? (
          <EmptyState>Ninguém da equipe vende hoje.</EmptyState>
        ) : (
          <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
            <thead>
              <tr>
                <th className={TH} scope="col">Consultor</th>
                <th className={cn(TH, 'text-right')} scope="col">Vendas</th>
                <th className={cn(TH, 'text-right')} scope="col">Por venda</th>
                <th className={cn(TH, 'text-right')} scope="col">Por meta</th>
                <th className={cn(TH, 'text-right')} scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((p) => (
                <tr key={p.userId}>
                  <th scope="row" className={cn(TD, 'text-left font-semibold text-foreground')}>{p.nome}</th>
                  <td className={cn(TD, 'num text-right')}>{p.vendas.length || '—'}</td>
                  <td className={cn(TD, 'num text-right')}>{dinheiro(p.porVenda)}</td>
                  <td className={cn(TD, 'num text-right')}>{dinheiro(p.porMeta)}</td>
                  <td className={cn(TD, 'num text-right font-bold text-foreground')}>{dinheiro(p.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={cn(TD, 'text-left font-semibold text-muted-foreground')}>Equipe</th>
                <td className={cn(TD, 'num text-right text-muted-foreground')}>{vendas || '—'}</td>
                <td className={cn(TD, 'num text-right text-muted-foreground')}>{dinheiro(soma('porVenda'))}</td>
                <td className={cn(TD, 'num text-right text-muted-foreground')}>{dinheiro(soma('porMeta'))}</td>
                <td className={cn(TD, 'num text-right font-bold text-foreground')}>{dinheiro(soma('total'))}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
    </div>
  );
}
