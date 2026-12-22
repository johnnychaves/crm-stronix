import { useId } from 'react';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group.jsx';
import { cn } from '../../lib/utils.js';
import { fmtBRL } from '../../lib/format.js';

// A pergunta das notas fiscais no cancelamento do contrato: o plano pago no
// cartão tem uma nota marcada para cada repasse que ainda vem. Devolvendo o que
// falta, elas param; sem devolver, seguem saindo com o dinheiro. Quem não pode
// parar nota só fica sabendo. `valor` é true, false ou null (sem resposta).
export function DevolucaoNoCartao({ notas, valor, onChange, podeParar, disabled = false }) {
  const id = useId();
  const uma = notas.length === 1;
  const total = fmtBRL(notas.reduce((s, n) => s + (Number(n.valorCentavos) || 0), 0) / 100);
  const quantas = uma ? '1 nota fiscal marcada' : `${notas.length} notas fiscais marcadas`;

  if (!podeParar) {
    return (
      <p className="rounded-[10px] border border-border px-3 py-2.5 text-[12.5px] leading-[1.5] text-slate-600 dark:text-slate-300">
        Este plano foi pago no cartão e ainda tem {quantas}, {total}. {uma ? 'Ela continua saindo' : 'Elas continuam saindo'} depois do cancelamento. Se a academia devolver o dinheiro, peça ao gestor para parar {uma ? 'a nota' : 'as notas'}.
      </p>
    );
  }

  const opcoes = [
    ['sim', 'Sim, vou devolver', uma
      ? 'Essa nota não sai mais. As que já saíram continuam valendo.'
      : `As ${notas.length} notas não saem mais. As que já saíram continuam valendo.`],
    ['nao', 'Não vou devolver', uma
      ? 'A nota sai no dia em que o dinheiro cair da maquininha.'
      : 'As notas seguem saindo todo mês, junto com o dinheiro da maquininha.'],
  ];
  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <h3 id={`${id}-t`} className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100">Você vai devolver o que falta no cartão?</h3>
        <p className="mt-0.5 text-[12.5px] leading-[1.5] text-slate-600 dark:text-slate-300">
          Este plano ainda tem {quantas}, {total}.
        </p>
      </div>
      <RadioGroup
        aria-labelledby={`${id}-t`}
        value={valor === null ? '' : valor ? 'sim' : 'nao'}
        onValueChange={(v) => onChange(v === 'sim')}
        disabled={disabled}
        className="gap-2"
      >
        {opcoes.map(([v, titulo, texto]) => (
          <label
            key={v}
            className={cn(
              'flex cursor-pointer items-start gap-2.5 rounded-[10px] border px-3 py-2.5 transition-colors',
              (valor === true && v === 'sim') || (valor === false && v === 'nao')
                ? 'border-brand-600 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15'
                : 'border-border hover:border-brand-200 dark:hover:border-brand-500/45',
            )}
          >
            <RadioGroupItem value={v} aria-labelledby={`${id}-${v}`} aria-describedby={`${id}-${v}-d`} className="mt-0.5 border-slate-400 dark:border-slate-500" />
            <span className="text-[12.5px] leading-[1.5]">
              <span id={`${id}-${v}`} className="block font-semibold text-slate-800 dark:text-slate-100">{titulo}</span>
              <span id={`${id}-${v}-d`} className="text-slate-600 dark:text-slate-300">{texto}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {valor === true && (
        <p className="text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300">
          O sistema só para {uma ? 'a nota' : 'as notas'}. A devolução do dinheiro você faz na maquininha.
        </p>
      )}
    </div>
  );
}
