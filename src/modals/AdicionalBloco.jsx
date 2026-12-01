import { Plus, X } from 'lucide-react';
import { fmtBRL, parseValorBRL } from '../lib/format.js';
import { cn } from '../lib/utils.js';

// A oferta do adicional de modalidade sob o plano (spec 2026-11-30-adicional-de-
// modalidade, proposta C). O estado mora no modal que o usa, porque a prévia, o
// rodapé e a gravação o leem: aqui só se desenha.
// `itens`: { id, nome, tabela, valor, aviso } com `valor` texto (o campo do valor
// por mês) quando o adicional está incluído e null quando ainda é só a oferta.
// `jaIncluidos`: nomes das modalidades que o plano já traz.
const mesesTexto = (n) => (n === 1 ? '1 mês' : `${n} meses`);

export function AdicionalBloco({ itens = [], jaIncluidos = [], meses = 0, onIncluir, onValor, onTirar }) {
  if (!itens.length && !jaIncluidos.length) return null;
  return (
    <div data-slot="adicional-bloco" className="mt-2.5 flex flex-col gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3">
      {jaIncluidos.map((nome) => (
        <p key={nome} className="text-[12.5px] text-muted-foreground">{nome} já está incluída neste plano.</p>
      ))}
      {itens.map((item) => {
        if (item.valor == null) {
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onIncluir(item.id)}
              className="inline-flex h-9 w-fit max-w-full items-center gap-2 rounded-full border-[1.5px] border-dashed border-teal-500 px-3.5 text-[13px] font-semibold text-teal-800 transition hover:bg-teal-500/[0.07] focus-visible:outline-none focus-visible:anel-foco dark:text-teal-300"
            >
              <Plus size={14} aria-hidden="true" className="flex-none" />
              <span className="truncate">Incluir {item.nome}, {fmtBRL(item.tabela)} por mês</span>
            </button>
          );
        }
        const valor = parseValorBRL(item.valor);
        const valido = valor != null && valor >= 0;
        return (
          <div key={item.id} data-slot="adicional-incluido">
            <div className="flex flex-wrap items-center gap-2.5 rounded-[14px] border-[1.5px] border-teal-500 bg-teal-500/[0.07] py-1.5 pl-3.5 pr-2">
              <span className="text-[13px] font-semibold text-teal-800 dark:text-teal-300">{item.nome}</span>
              <label className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                Valor por mês
                <span className="relative">
                  <span aria-hidden="true" className="num absolute left-2.5 top-[8px] text-[12.5px] font-semibold text-muted-foreground">R$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={item.valor}
                    aria-label={`Valor por mês, ${item.nome}`}
                    onChange={(e) => onValor(item.id, e.target.value)}
                    className="num h-[34px] w-[104px] rounded-[10px] border border-border bg-card pl-8 pr-2 text-[13.5px] font-semibold text-foreground outline-none focus-visible:anel-foco"
                  />
                </span>
              </label>
              <button
                type="button"
                onClick={() => onTirar(item.id)}
                aria-label={`Tirar ${item.nome}`}
                title={`Tirar ${item.nome}`}
                className="ml-auto grid size-7 place-items-center rounded-lg text-muted-foreground transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:anel-foco dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <p className={cn('num mt-1.5 pl-1 text-[12.5px]', valido ? 'text-muted-foreground' : 'font-medium text-amber-700 dark:text-amber-300')}>
              {valido
                ? `${fmtBRL(valor)} × ${mesesTexto(meses)} = ${fmtBRL(Math.round(valor * meses * 100) / 100)}`
                : 'Informe o valor por mês.'}
            </p>
            {item.aviso && <p className="mt-1 pl-1 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">{item.aviso}</p>}
          </div>
        );
      })}
    </div>
  );
}
