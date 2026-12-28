// Os campos que as janelas da ficha dividem: o número grande com R$ ou %, a data,
// a escolha em segmentos e em pílulas, e o texto livre.
import { useId } from 'react';
import { CalendarDays } from 'lucide-react';
import { digitarReais } from '../../lib/digitarReais.js';
import { ddmmaaaa, somaDias } from '../../lib/financeiro/receberTela.js';
import { cn } from '../../lib/utils.js';

// O campo tem a largura do número: um texto invisível por baixo mede por ele. Em reais, o
// `onMudar` já recebe o texto com a máscara, e o cursor fica onde estava (digitarReais).
export function NumeroGrande({ id, nome, visivel = false, porcento = false, valor, onMudar, className, ...resto }) {
  return (
    <label className={cn('flex flex-col items-center py-1 text-center', className)}>
      <span className={visivel ? 'text-[14px] text-muted-foreground' : 'sr-only'}>{nome}</span>
      <span className="mt-1 flex max-w-full cursor-text items-baseline justify-center gap-1.5 rounded-2xl px-3 has-focus-visible:anel-foco">
        {!porcento && <span aria-hidden="true" className="text-[20px] font-semibold text-muted-foreground">R$</span>}
        <span className="inline-grid text-[36px] leading-[44px] font-bold tracking-tight tabular-nums sm:text-[40px] sm:leading-[48px]">
          <span aria-hidden="true" className="invisible col-start-1 row-start-1 px-px whitespace-pre">{valor || (porcento ? '0' : '0,00')}</span>
          <input
            id={id}
            inputMode={porcento ? 'decimal' : 'numeric'}
            size={1}
            autoComplete="off"
            value={valor}
            placeholder={porcento ? '0' : '0,00'}
            onChange={(e) => onMudar(porcento ? e.target.value : digitarReais(e))}
            onFocus={(e) => e.target.select()}
            className="col-start-1 row-start-1 w-0 min-w-full bg-transparent px-px text-center outline-none placeholder:text-foreground/25"
            {...resto}
          />
        </span>
        {porcento && <span aria-hidden="true" className="text-[26px] font-semibold text-muted-foreground">%</span>}
      </span>
    </label>
  );
}

// Uma escolha entre poucas, lado a lado. `itens` é [[id, nome, falado]].
export const Segmento = ({ nome, itens, valor, onMudar }) => (
  <div role="group" aria-label={nome} className="flex rounded-[14px] bg-foreground/[.07] p-[3px] dark:bg-foreground/[.12]">
    {itens.map(([id, texto, falado]) => (
      <button
        key={id}
        type="button"
        aria-pressed={valor === id}
        aria-label={falado}
        onClick={() => onMudar(id)}
        className={cn(
          'flex min-h-9 flex-1 items-center justify-center rounded-[11px] px-2 text-center text-[14px] leading-[17px] outline-none transition-colors focus-visible:anel-foco pointer-coarse:min-h-11',
          valor === id ? 'bg-background font-semibold shadow-sm dark:bg-foreground/25' : 'text-muted-foreground',
        )}
      >{texto}</button>
    ))}
  </div>
);

// Uma escolha entre várias palavras curtas, que quebram de linha. O item é o texto ou
// [valor, texto, falado]; com `valor` em lista, dá para marcar mais de uma.
export const Pilulas = ({ nome, itens, valor, onMudar, className }) => (
  <div role="group" aria-label={nome} className={cn('flex flex-wrap gap-2', className)}>
    {itens.map((item) => (Array.isArray(item) ? item : [item, item])).map(([id, texto, falado]) => ({ id, texto, falado, ligada: Array.isArray(valor) ? valor.includes(id) : valor === id })).map(({ id, texto, falado, ligada }) => (
      <button
        key={id}
        type="button"
        aria-pressed={ligada}
        aria-label={falado}
        onClick={() => onMudar(id)}
        className={cn(
          'inline-flex min-h-9 items-center rounded-full px-3.5 text-[14px] outline-none transition-colors focus-visible:anel-foco pointer-coarse:min-h-11',
          ligada ? 'bg-marca/14 dark:bg-foreground/[.12] font-semibold text-marca-texto ring-[1.5px] ring-marca ring-inset' : 'bg-foreground/[.06] hover:bg-foreground/10 dark:bg-foreground/[.11]',
        )}
      >{texto}</button>
    ))}
  </div>
);

// A data em palavras, com o calendário do aparelho por cima.
export function DiaDaJanela({ id, nome, valor, onMudar, hoje, min, max, descrito, className }) {
  const texto = !valor ? 'Escolher' : valor === hoje ? 'Hoje' : valor === somaDias(hoje, -1) ? 'Ontem' : ddmmaaaa(valor);
  return (
    <span className={cn('relative inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-foreground/[.07] px-3.5 text-[15px] font-semibold tabular-nums focus-within:anel-foco hover:bg-foreground/10 dark:bg-foreground/[.12] pointer-coarse:h-11', className)}>
      <span aria-hidden="true">{texto}</span>
      <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
      <input
        id={id}
        type="date"
        aria-label={nome}
        aria-describedby={descrito}
        value={valor}
        min={min}
        max={max}
        onChange={(e) => onMudar(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
      />
    </span>
  );
}

export function CampoDaJanela({ id: dado, nome, nota, notaCor, className, Como = 'input', ...resto }) {
  const proprio = useId();
  const id = dado || proprio;
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="block px-1 pb-1.5 text-[14px] font-semibold">{nome}</label>
      <Como
        id={id}
        autoComplete="off"
        aria-describedby={nota ? `${id}-nota` : undefined}
        className={cn('w-full rounded-[14px] bg-muted px-4 text-[16px] outline-none placeholder:text-muted-foreground focus-visible:anel-foco dark:[color-scheme:dark]', Como === 'textarea' ? 'min-h-[76px] resize-none py-3 leading-6' : 'h-12')}
        {...resto}
      />
      {nota && <p id={`${id}-nota`} data-assunto={notaCor} className={cn('px-1 pt-1.5 text-[13px] leading-[18px]', notaCor ? 'font-medium text-assunto-texto' : 'text-muted-foreground')}>{nota}</p>}
    </div>
  );
}

// Um valor curto numa linha da janela: em reais, com o R$ à vista e a máscara aplicada, ou
// um número só (`prefixo` null).
export const CampoNaLinha = ({ nome, nota, valor, onMudar, prefixo = 'R$', placeholder = '0,00', ...resto }) => (
  <label className="flex min-h-13 items-center justify-between gap-4 px-4 py-2 text-[15px]">
    <span className="min-w-0">
      {nome}
      {nota && <span className="block text-[13px] leading-[18px] text-muted-foreground">{nota}</span>}
    </span>
    <span className={cn('flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-foreground/[.07] px-3.5 has-focus-visible:anel-foco dark:bg-foreground/[.12] pointer-coarse:h-11', prefixo ? 'w-[136px]' : 'w-[88px]')}>
      {prefixo && <span aria-hidden="true" className="text-muted-foreground">{prefixo}</span>}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={valor}
        onChange={(e) => onMudar(prefixo ? digitarReais(e) : e.target.value)}
        className="w-0 min-w-0 flex-1 bg-transparent text-right text-[16px] font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground"
        {...resto}
      />
    </span>
  </label>
);
