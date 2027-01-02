import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { fmtBRL, lerValorMensal } from '../lib/format.js';
import { digitarReais } from '../lib/digitarReais.js';
import { cn } from '../lib/utils.js';

// A oferta do adicional de modalidade sob o plano (spec 2026-11-30-adicional-de-
// modalidade, proposta C). O estado mora no modal que o usa, porque a prévia, o
// rodapé e a gravação o leem: aqui só se desenha.
// `itens`: { id, nome, tabela, valor, aviso } com `valor` texto (o campo do valor
// por mês) quando o adicional está incluído e null quando ainda é só a oferta.
// `comMascara`: o valor por mês é digitado com a máscara de reais (a gaveta de lançamento).
// `jaIncluidos`: nomes das modalidades que o plano já traz.
// Foco: ao incluir, vai para o campo do valor; ao tirar, para o botão da oferta que
// volta e, sem ele, para `fallbackSelector` (o plano escolhido no modal).
const mesesTexto = (n) => (n === 1 ? '1 mês' : `${n} meses`);

export function AdicionalBloco({ itens = [], jaIncluidos = [], meses = 0, fallbackSelector = null, animar = false, comMascara = false, onIncluir, onValor, onTirar }) {
  const raiz = useRef(null);
  const foco = useRef(null);
  // Sem lista de dependências de propósito: roda depois de cada renderização e só age quando um clique pediu o foco.
  useEffect(() => {
    const pedido = foco.current;
    if (!pedido) return;
    foco.current = null;
    const doBloco = [...(raiz.current?.querySelectorAll(pedido.tipo === 'campo' ? '[data-adicional-campo]' : '[data-adicional-incluir]') || [])]
      .find((el) => (pedido.tipo === 'campo' ? el.dataset.adicionalCampo : el.dataset.adicionalIncluir) === pedido.id);
    (doBloco || (pedido.tipo === 'botao' && fallbackSelector ? document.querySelector(fallbackSelector) : null))?.focus();
  });
  if (!itens.length && !jaIncluidos.length) return null;
  return (
    <div ref={raiz} data-slot="adicional-bloco" className="mt-2.5 flex flex-col gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3">
      {jaIncluidos.map((nome) => (
        <p key={nome} className="text-[12.5px] text-muted-foreground">{nome} já está incluída neste plano.</p>
      ))}
      {itens.map((item) => {
        if (item.valor == null) {
          return (
            <button
              key={item.id}
              type="button"
              data-adicional-incluir={item.id}
              onClick={() => { foco.current = { tipo: 'campo', id: item.id }; onIncluir(item.id); }}
              className="inline-flex min-h-9 w-fit max-w-full items-center gap-2 rounded-[18px] border-[1.5px] py-1.5 text-left border-dashed border-teal-500 px-3.5 text-[13px] font-semibold text-teal-800 transition hover:bg-teal-500/[0.07] focus-visible:outline-none focus-visible:anel-foco dark:text-teal-300"
            >
              <Plus size={14} aria-hidden="true" className="flex-none" />
              <span>Incluir {item.nome}, <span className="whitespace-nowrap">{fmtBRL(item.tabela)} por mês</span></span>
            </button>
          );
        }
        const valor = lerValorMensal(item.valor);
        const valido = valor != null;
        const erroId = `adicional-erro-${item.id}`;
        return (
          <div key={item.id} data-slot="adicional-incluido" className={animar ? 'pop' : undefined}>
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
                    data-adicional-campo={item.id}
                    aria-invalid={valido ? undefined : true}
                    aria-describedby={valido ? undefined : erroId}
                    onChange={(e) => onValor(item.id, comMascara ? digitarReais(e) : e.target.value)}
                    className="num h-[34px] w-[104px] rounded-[10px] border border-border bg-card pl-8 pr-2 text-[13.5px] font-semibold text-foreground outline-none focus-visible:anel-foco"
                  />
                </span>
              </label>
              <button
                type="button"
                onClick={() => { foco.current = { tipo: 'botao', id: item.id }; onTirar(item.id); }}
                aria-label={`Tirar ${item.nome}`}
                title={`Tirar ${item.nome}`}
                className="ml-auto grid size-7 place-items-center rounded-lg text-muted-foreground transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:anel-foco dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <p id={valido ? undefined : erroId} className={cn('num mt-1.5 pl-1 text-[12.5px]', valido ? 'text-muted-foreground' : 'font-medium text-amber-700 dark:text-amber-300')}>
              {valido
                ? `${fmtBRL(valor)} × ${mesesTexto(meses)} = ${fmtBRL(Math.round(valor * meses * 100) / 100)}`
                : 'Informe o valor por mês do adicional.'}
            </p>
            {item.aviso && <p className="mt-1 pl-1 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">{item.aviso}</p>}
          </div>
        );
      })}
    </div>
  );
}
