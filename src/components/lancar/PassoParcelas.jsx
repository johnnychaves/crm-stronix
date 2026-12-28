import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';
import { digitarReais } from '../../lib/digitarReais.js';
import { fmtBRL } from '../../lib/format.js';
import { PROBLEMA_ORDEM } from '../../lib/lancarContrato.js';
import { cn } from '../../lib/utils.js';
import { radioKeyDown, tabStopId } from './radioTeclado.js';

// O passo Parcelas da gaveta de lançamento: só ORGANIZA o valor do contrato em títulos
// (à vista, entrada mais parcelado, parcelado), com a data de cada um editável. Não
// escolhe forma de pagamento e não recebe nada: o recebimento é a tela seguinte. O estado
// e as contas (parcelasDoLancamento) moram na gaveta; aqui só se desenha.
// `parc`: { parcelas: [{ rotulo, valorCentavos, vencimento, editada }], problema }.
const JEITOS = [
  { id: 'avista', label: 'À vista', hint: 'Um título só' },
  { id: 'entrada', label: 'Entrada + parcelado', hint: 'Entrada e o resto em parcelas' },
  { id: 'parcelado', label: 'Parcelado', hint: 'Parcelas iguais' },
];

export function PassoParcelas({ jeito, vezes, entradaTexto, limite, totalCentavos, parc, algumaEditada, onJeito, onVezes, onEntrada, onData, onPadrao }) {
  const id = useId();
  if (!(totalCentavos > 0)) {
    return (
      <div data-slot="parcelas-passo">
        <p className="text-[13.5px] font-semibold">Nada a receber.</p>
        <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">O contrato sai sem valor, então não há títulos. O recebimento é a tela seguinte.</p>
      </div>
    );
  }
  // Plano só à vista (limite 1) não parcela: sobra o À vista.
  const opcoes = JEITOS.filter((j) => j.id === 'avista' || limite >= 2);
  const ids = opcoes.map((o) => o.id);
  const minimo = jeito === 'entrada' ? 1 : 2;
  const soma = parc.parcelas.reduce((s, p) => s + p.valorCentavos, 0);
  const problemaDoValor = jeito === 'entrada' && !parc.parcelas.length ? parc.problema : null;
  const erroId = `${id}-erro`;
  return (
    <div data-slot="parcelas-passo" className="@container flex flex-col gap-3.5">
      <div
        role="radiogroup"
        aria-label="Como o cliente vai pagar"
        onKeyDown={radioKeyDown(ids, onJeito)}
        className={cn('grid gap-2', opcoes.length === 3 ? 'grid-cols-1 @md:grid-cols-3' : opcoes.length === 2 ? 'grid-cols-1 @sm:grid-cols-2' : 'grid-cols-1')}
      >
        {opcoes.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={o.id === jeito}
            tabIndex={o.id === tabStopId(ids, jeito) ? 0 : -1}
            onClick={(e) => { e.currentTarget.focus(); onJeito(o.id); }}
            className={cn(
              'flex min-w-0 flex-col rounded-xl border-[1.5px] px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:anel-foco',
              o.id === jeito
                ? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15'
                : 'border-border bg-card hover:border-brand-200 dark:hover:border-brand-500/45'
            )}
          >
            <span className={cn('text-[13.5px] font-semibold leading-snug', o.id === jeito && 'text-brand-700 dark:text-brand-300')}>{o.label}</span>
            <span className="text-[12px] leading-snug text-slate-500 dark:text-slate-400">{o.hint}</span>
          </button>
        ))}
      </div>

      {jeito === 'entrada' && (
        <div>
          <span className="block text-[13px] font-semibold">Valor da entrada <span id={`${id}-dica`} className="font-normal text-slate-500 dark:text-slate-400">Cobrada no início do contrato.</span></span>
          <div className="relative mt-1.5">
            <span aria-hidden="true" className="num absolute left-3.5 top-[15px] text-[14px] font-semibold text-slate-500 dark:text-slate-400">R$</span>
            <input
              data-slot="entrada-campo"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={entradaTexto}
              aria-label="Valor da entrada"
              aria-describedby={problemaDoValor ? `${id}-dica ${erroId}` : `${id}-dica`}
              placeholder="0,00"
              onChange={(e) => onEntrada(digitarReais(e))}
              className="num h-12 w-full rounded-xl border-[1.5px] border-brand-200 bg-white pl-11 pr-3 font-display text-[20px] font-bold outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-brand-600 focus-visible:anel-foco dark:border-brand-500/45 dark:bg-white/[0.04] dark:focus:border-brand-400"
            />
          </div>
          {problemaDoValor && <p id={erroId} className="mt-1.5 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">{problemaDoValor}</p>}
        </div>
      )}

      {jeito !== 'avista' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-[13px] font-semibold">{jeito === 'entrada' ? 'Restante em' : 'Parcelar em'}</span>
          <span role="group" aria-label="Número de parcelas" className="inline-flex items-center gap-1 rounded-full bg-slate-100 p-[3px] dark:bg-white/[0.06]">
            <button
              type="button" aria-label="Menos uma parcela" disabled={vezes <= minimo} onClick={() => onVezes(vezes - 1)}
              className="grid size-8 place-items-center rounded-full transition hover:bg-white disabled:opacity-40 dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:anel-foco"
            ><Minus size={14} aria-hidden="true" /></button>
            <b className="num min-w-9 text-center text-[14px]">{vezes}x</b>
            <button
              type="button" aria-label="Mais uma parcela" disabled={vezes >= limite} onClick={() => onVezes(vezes + 1)}
              className="grid size-8 place-items-center rounded-full transition hover:bg-white disabled:opacity-40 dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:anel-foco"
            ><Plus size={14} aria-hidden="true" /></button>
          </span>
          <span className="text-[12.5px] text-slate-500 dark:text-slate-400">Até {limite}x neste plano</span>
        </div>
      )}

      {parc.parcelas.length > 0 && (
        <div className="recebe-entra">
          <div className="@container divide-y divide-border rounded-xl border border-border">
            {parc.parcelas.map((p, i) => (
              <div key={i} data-slot="parcela-linha" data-editada={p.editada ? '' : undefined} className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3.5 py-2 @md:grid-cols-[6rem_minmax(0,1fr)_7.5rem]', p.editada && 'bg-amber-50/70 dark:bg-amber-500/[0.07]')}>
                <span data-slot="parcela-rotulo" className="order-1 whitespace-nowrap text-[13.5px] font-semibold">{p.rotulo}</span>
                <label className="order-3 col-span-2 flex items-center gap-1.5 text-[12px] @md:order-2 @md:col-span-1 text-slate-500 dark:text-slate-400">
                  vence
                  <input
                    type="date"
                    value={p.vencimento}
                    min={i > 0 ? parc.parcelas[i - 1].vencimento || undefined : undefined}
                    aria-label={`Vencimento de ${p.rotulo}`}
                    onChange={(e) => onData(i, e.target.value)}
                    className={cn('num h-9 rounded-lg border bg-white px-2 text-[13px] text-foreground outline-none focus-visible:anel-foco dark:bg-white/[0.03] dark:[color-scheme:dark]', p.editada ? 'border-amber-400 dark:border-amber-500/60' : 'border-border')}
                  />
                </label>
                <span data-slot="parcela-valor" className="num order-2 whitespace-nowrap text-right text-[14px] font-bold tabular-nums @md:order-3">{fmtBRL(p.valorCentavos / 100)}</span>
              </div>
            ))}
          </div>
          <p className="num mt-2 flex justify-between gap-3 text-[12.5px] text-slate-500 dark:text-slate-400"><span>Soma dos títulos: {fmtBRL(soma / 100)}</span></p>
        </div>
      )}

      {/* Região viva só do aviso das datas: existe desde o começo, para o leitor de tela o ler quando aparece. */}
      <p role="status" className={cn('text-[12.5px] font-medium text-amber-700 dark:text-amber-300', parc.problema !== PROBLEMA_ORDEM && 'sr-only')}>{parc.problema === PROBLEMA_ORDEM ? PROBLEMA_ORDEM : ''}</p>
      {algumaEditada ? (
        <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Datas alteradas à mão. <button type="button" onClick={onPadrao} className="font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300 focus-visible:outline-none focus-visible:anel-foco rounded">Voltar às datas padrão</button></p>
      ) : parc.parcelas.length > 0 ? (
        <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Mude a data de um título para mudar o vencimento dele.</p>
      ) : null}
    </div>
  );
}
