import { useId } from 'react';
import { Info } from 'lucide-react';
import { DISCOUNT_MODES, DISCOUNT_REASONS } from '../../lib/renewal.js';
import { fmtBRL } from '../../lib/format.js';
import { digitarReais } from '../../lib/digitarReais.js';
import { maskPercentual, valorPorMes } from '../../lib/lancarContrato.js';
import { cn } from '../../lib/utils.js';
import { Switch } from '../ui/switch.jsx';

// O passo Valor e desconto da gaveta de lançamento. O estado mora na gaveta: aqui só se
// desenha. O cartão escuro mostra o valor do contrato e a conta. "Dar desconto" começa
// desligada (o cliente paga a tabela) e, desligada, não há mais nada; ligada, abre os três
// jeitos e um campo grande com a máscara de reais. O motivo só existe quando é obrigatório
// (desconto no plano ou preço de adicional fora da tabela). O desconto vale só para o
// plano. O valor final é o total do contrato, com os adicionais dentro. O adicional se isenta
// na chave dele, com ou sem desconto no plano; cobrar menos é no passo Plano (valor por mês).
const pctTexto = (v) => `${(Math.round((v.discountValue / v.listValue) * 1000) / 10).toLocaleString('pt-BR')}%`;

export function PassoValor({ v, ligado, modo, valor, motivo, avisoResponsavel = '', onLigar, onModo, onValor, onMotivo, onIsentar }) {
  const id = useId();
  const resultadoId = `${id}-res`;
  const porcentagem = modo === DISCOUNT_MODES.PERCENT;
  const comAdicional = v.linhas.some((l) => l.total > 0);
  const final = modo === DISCOUNT_MODES.FINAL;
  // No valor final, a régua é a do contrato inteiro; nos outros, a do plano.
  const [cheio, pagar] = final ? [v.semDesconto, v.total] : [v.listValue, v.finalValue];
  const rotuloCampo = porcentagem ? 'Porcentagem de desconto' : modo === DISCOUNT_MODES.REAIS ? 'Desconto em reais' : 'Valor final do contrato';
  const pago = cheio > 0 ? Math.max(0, Math.min(100, (pagar / cheio) * 100)) : 100;
  const resultado = v.hasDiscount
    ? `− ${fmtBRL(v.discountValue)} (${pctTexto(v)}), o plano fica em ${fmtBRL(v.finalValue)}`
    : v.foraDoFinal || 'Digite e a conta atualiza na hora.';
  const tipos = [
    { id: DISCOUNT_MODES.PERCENT, label: '%', nome: '% de desconto' },
    { id: DISCOUNT_MODES.REAIS, label: 'R$', nome: 'R$ de desconto' },
    { id: DISCOUNT_MODES.FINAL, label: 'Valor final' },
  ];

  return (
    <div className="@container flex flex-col gap-3.5">
      <div data-slot="valor-cartao" className="rounded-2xl bg-slate-900 p-4 text-white dark:bg-ink-800 dark:ring-1 dark:ring-white/10">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[12px] font-medium text-slate-300">Valor do contrato</span>
            <span className="num block font-display text-[28px] font-bold leading-tight tracking-tight">{fmtBRL(v.total)}</span>
          </div>
          <span className="num flex-none pb-1 text-[12.5px] text-slate-300">{fmtBRL(valorPorMes({ total: v.total, meses: v.meses }))} por mês</span>
        </div>
        <dl className="mt-3 flex flex-col gap-1 border-t border-white/15 pt-2.5 text-[13px]">
          <div className="flex justify-between gap-3"><dt className="text-slate-300">Plano</dt><dd className="num font-semibold">{fmtBRL(v.listValue)}</dd></div>
          {v.linhas.map((l) => (
            <div key={l.id} className="flex justify-between gap-3">
              <dt className="min-w-0 text-slate-300">Adicional, {l.nome}, {l.meses} meses</dt>
              <dd className="num flex-none font-semibold">{l.valorMensal === 0 ? 'Isento' : fmtBRL(l.total)}{l.valorMensal !== l.valorMensalTabela && <em className="ml-1.5 text-[12px] font-normal not-italic text-slate-300">tabela {fmtBRL(l.totalTabela)}</em>}</dd>
            </div>
          ))}
          {v.hasDiscount && (
            <div className="flex justify-between gap-3"><dt className="text-slate-300">Desconto no plano</dt><dd className="num font-semibold text-emerald-300">− {fmtBRL(v.discountValue)}</dd></div>
          )}
        </dl>
      </div>

      {/* Quem vende o lead de outra pessoa: a venda vai para a meta do dono (só o consultor vê aqui). */}
      {avisoResponsavel && (
        <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] leading-snug text-slate-600 dark:bg-white/[0.04] dark:text-slate-300">
          <Info size={15} className="mt-px flex-none" aria-hidden="true" />
          <span>{avisoResponsavel}</span>
        </p>
      )}

      {v.linhas.filter((l) => l.valorMensalTabela > 0).map((l) => {
        const isento = l.valorMensal === 0;
        return (
          <div key={l.id} data-slot="isentar" className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3">
            <div className="min-w-0">
              <span className="block text-[14px] font-semibold">Isentar {l.nome}</span>
              <span className="num block text-[12.5px] text-slate-500 dark:text-slate-400">{isento ? 'O cliente não paga o adicional.' : `O cliente paga ${fmtBRL(l.total)} de adicional.`}</span>
            </div>
            <Switch checked={isento} onCheckedChange={(sim) => onIsentar(l.id, sim)} aria-label={`Isentar ${l.nome}`} />
          </div>
        );
      })}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3.5 py-3">
        <div className="min-w-0">
          <span className="block text-[14px] font-semibold">Dar desconto</span>
          <span className="block text-[12.5px] text-slate-500 dark:text-slate-400">{!ligado ? 'O cliente paga a tabela.' : final && comAdicional ? 'O valor final já inclui o adicional.' : 'Vale só para o plano.'}</span>
        </div>
        <Switch checked={ligado} onCheckedChange={onLigar} aria-label="Dar desconto" />
      </div>

      {ligado && (
        <div className="step-reveal flex flex-col gap-3 rounded-xl border border-border px-3.5 py-3.5">
          <div role="group" aria-label="Tipo de desconto" className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-full bg-slate-100 p-[3px] dark:bg-white/[0.06]">
            {tipos.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={modo === t.id}
                aria-label={t.nome}
                onClick={() => onModo(t.id)}
                className={cn(
                  'h-8 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition focus-visible:outline-none focus-visible:anel-foco',
                  modo === t.id
                    ? 'bg-card text-brand-700 shadow-card ring-1 ring-inset ring-brand-600 dark:bg-white/[0.14] dark:text-brand-300 dark:ring-brand-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                )}
              >{t.label}</button>
            ))}
          </div>
          <div data-slot="desconto-campo" className="relative">
            <span aria-hidden="true" className="num absolute left-3.5 top-[15px] text-[14px] font-semibold text-slate-500 dark:text-slate-400">{porcentagem ? '%' : 'R$'}</span>
            <input
              type="text"
              inputMode={porcentagem ? 'decimal' : 'numeric'}
              autoComplete="off"
              value={valor}
              aria-label={rotuloCampo}
              aria-describedby={resultadoId}
              placeholder={porcentagem ? '0' : '0,00'}
              onChange={(e) => onValor(porcentagem ? maskPercentual(e.target.value, valor) : digitarReais(e))}
              className="num h-12 w-full rounded-xl border-[1.5px] border-brand-200 bg-white pl-11 pr-3 font-display text-[20px] font-bold outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-brand-600 focus-visible:anel-foco dark:border-brand-500/45 dark:bg-white/[0.04] dark:focus:border-brand-400"
            />
          </div>
          <p id={resultadoId} data-slot="desconto-resultado" className={cn('num text-[13px]', v.hasDiscount ? 'font-semibold text-emerald-700 dark:text-emerald-300' : v.foraDoFinal ? 'font-semibold text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400')}>{resultado}</p>
          <div>
            <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
              <i className="block h-full rounded-full bg-brand-600" style={{ width: `${pago}%` }} />
            </div>
            <div className="num mt-1.5 flex justify-between gap-3 text-[12px] text-slate-500 dark:text-slate-400">
              <span>Cliente paga {fmtBRL(pagar)}{final ? '' : ' no plano'}</span>
              <span className="text-right">{final && comAdicional ? 'Sem desconto' : 'Tabela'} {fmtBRL(cheio)}</span>
            </div>
          </div>
        </div>
      )}

      {v.pedeMotivo && (
        <div className="step-reveal">
          <p className="mb-2 text-[13.5px] font-semibold">
            Por que esse valor?
            <span className="ml-1.5 text-[12.5px] font-semibold text-amber-700 dark:text-amber-300">
              {v.motivoDe === 'adicional' ? 'Obrigatório: o preço do adicional está fora da tabela.' : 'Obrigatório por causa do desconto.'}
            </span>
          </p>
          <div role="group" aria-label="Motivo do desconto ou do preço" className="flex flex-wrap gap-2">
            {DISCOUNT_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={r === motivo}
                onClick={() => onMotivo(r)}
                className={cn(
                  // O peso é o mesmo marcado e desmarcado: marcado mais largo mudaria a quebra de linha.
                  'h-[34px] rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap transition focus-visible:outline-none focus-visible:anel-foco',
                  r === motivo
                    ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                    : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/45'
                )}
              >{r}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
