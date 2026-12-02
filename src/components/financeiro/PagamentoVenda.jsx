// O corpo da parte Pagamento da venda (spec 2026-11-29-financeiro-do-cliente,
// seção 2, mockup 2026-11-28-financeiro.html, tela 1). O ContractModal desenha
// o título da seção e a chave Parcelar, guarda o estado e grava. A conta mora
// em src/lib/financeiro/pagamentoVenda.js e titulos.js.
import { useId, useState } from 'react';
import { cn } from '../../lib/utils.js';
import { fmtBRL, lerValorMensal, valorToInput } from '../../lib/format.js';
import { fromDateInputValue } from '../../lib/dates.js';
import { editarParcela, refazerParcelas } from '../../lib/financeiro/pagamentoVenda.js';

const CAMPO = 'num h-9 w-full rounded-[10px] border border-border bg-card px-2.5 text-[13px] outline-none focus:border-brand-400 focus-visible:anel-foco transition';
const brl = (centavos) => fmtBRL(centavos / 100);
const ddmmaaaa = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR') || '';

// O valor de uma parcela: o rascunho mora no campo e grava no blur ou no Enter.
// A key de quem desenha leva o valor, então o rascunho volta quando o valor
// muda por fora (a entrada redistribui as outras). O valor que não vale (mais
// de duas casas, como "1,234", ou lixo) volta ao de antes com o aviso embaixo,
// em vez de virar outro valor em silêncio.
function ValorCampo({ centavos, rotulo, onValor }) {
  const [texto, setTexto] = useState(valorToInput(centavos / 100));
  const [aviso, setAviso] = useState('');
  const avisoId = useId();
  const gravar = () => {
    const v = lerValorMensal(texto);
    if (v == null) {
      if (texto.trim() && texto !== valorToInput(centavos / 100)) setAviso('Valor não aceito: use reais com no máximo duas casas depois da vírgula.');
      setTexto(valorToInput(centavos / 100));
      return;
    }
    setAviso('');
    const novo = Math.round(v * 100);
    if (novo !== centavos) onValor(novo);
  };
  return (
    <>
      <input
        value={texto}
        inputMode="decimal"
        autoComplete="off"
        aria-label={`Valor da parcela ${rotulo}`}
        aria-describedby={aviso ? avisoId : undefined}
        onChange={(e) => { setAviso(''); setTexto(e.target.value); }}
        onBlur={gravar}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); gravar(); } }}
        className={CAMPO}
      />
      {aviso && <p id={avisoId} role="alert" className="mt-1 text-[12px] text-rose-700 dark:text-rose-300">{aviso}</p>}
    </>
  );
}

export function PagamentoVenda({ derivado, estado, onEstado, totalCentavos, inicio, limite }) {
  if (!derivado.titulos.length && !derivado.parcelar) {
    return <p className="text-[13px] text-muted-foreground">Sem valor a receber, a venda não gera título.</p>;
  }
  if (!derivado.parcelar) {
    return (
      <div>
        <p className="text-[13.5px]">Um título de <b className="num font-semibold">{brl(totalCentavos)}</b>, vencendo em <span className="num">{ddmmaaaa(inicio)}</span>, o início do contrato.</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">{derivado.podeParcelar ? 'Sem parcelar, o recebimento é do valor inteiro.' : 'Este contrato é só à vista.'}</p>
      </div>
    );
  }
  const editar = (i, patch) => onEstado(editarParcela(estado, derivado, i, patch));
  const { soma } = derivado;
  const opcoes = Array.from({ length: Math.max(0, limite - 1) }, (_, i) => i + 2);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Em quantas vezes</span>
          <select value={derivado.vezes} onChange={(e) => onEstado(refazerParcelas(estado, { vezes: Number(e.target.value) }))} className={CAMPO}>
            {opcoes.map((n) => <option key={n} value={n}>{n} parcelas</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Primeiro vencimento</span>
          <input type="date" value={derivado.primeiro} onChange={(e) => onEstado(refazerParcelas(estado, { primeiro: e.target.value || null }))} className={CAMPO} />
        </label>
      </div>
      <p className="rounded-[9px] bg-brand-50 px-3 py-2 text-[12.5px] text-slate-700 dark:bg-brand-500/10 dark:text-slate-300">
        Este contrato parcela em até {limite}x. As parcelas seguintes vencem todo mês no mesmo dia, e num mês mais curto vencem no último dia.
      </p>
      <div className="max-h-[300px] overflow-y-auto overscroll-y-contain">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-muted-foreground">
              <th scope="col" className="border-b border-border px-1.5 py-1.5 font-semibold">Parcela</th>
              <th scope="col" className="border-b border-border px-1.5 py-1.5 font-semibold">Vencimento</th>
              <th scope="col" className="border-b border-border px-1.5 py-1.5 font-semibold">Valor</th>
            </tr>
          </thead>
          <tbody>
            {derivado.titulos.map((t, i) => (
              <tr key={i} className="border-b border-border last:border-b-0">
                <td className="whitespace-nowrap px-1.5 py-1.5 font-medium">{t.rotulo}</td>
                <td className="px-1.5 py-1.5">
                  <input type="date" value={t.vencimento} aria-label={`Vencimento da parcela ${t.rotulo}`} onChange={(e) => editar(i, { vencimento: e.target.value })} className={CAMPO} />
                </td>
                <td className="px-1.5 py-1.5">
                  <ValorCampo key={`${derivado.chave}-${i}-${t.valorCentavos}`} centavos={t.valorCentavos} rotulo={t.rotulo} onValor={(v) => editar(i, { valorCentavos: v })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
        <span className="text-muted-foreground">Soma das parcelas</span>
        <span>
          <b className="num font-semibold">{brl(soma.soma)}</b>
          {' · '}
          <span className={cn('font-semibold', soma.bate ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
            {soma.bate ? 'bate com o contrato' : soma.diferenca < 0 ? `faltam ${brl(-soma.diferenca)}` : `passa ${brl(soma.diferenca)}`}
          </span>
        </span>
      </div>
    </div>
  );
}
