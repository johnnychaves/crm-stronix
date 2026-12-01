import { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { fmtBRL } from '../../lib/format.js';
import { planModalityNames } from '../../lib/planos.js';
import { searchPlans } from '../../lib/renewal.js';
import { cn } from '../../lib/utils.js';
import { Chip } from './partesDoModal.jsx';

// O passo Plano da gaveta de lançamento: só o campo "Buscar plano", sem nenhum plano
// à vista nem marcado. Clicar ou focar o campo abre os mais vendidos; digitar filtra o
// catálogo ativo inteiro. Escolher um plano fecha a lista e mostra o cartão dele.
// É um combobox (padrão ARIA de lista): o foco fica sempre no campo, e a opção da vez
// é dita pelo aria-activedescendant. Esc e clique fora fecham a lista sem escolher.
// `controleRef` é uma ref da gaveta: ela diz se a lista está aberta, para o Esc e o
// clique no fundo (que o Radix trataria como fechar a gaveta) só fecharem a lista.
// `ignorarFocoRef` deixa a gaveta focar o campo ao abrir sem abrir a lista.
const meses = (n) => (Number(n) === 1 ? '1 mês' : `${Number(n) || 0} meses`);
const porMes = (p) => (Number(p.durationMonths) > 0 ? `${fmtBRL(Number(p.value) / Number(p.durationMonths))} por mês` : '');

export function PassoPlano({ ativos, top, plano, modalities, inputRef, ignorarFocoRef, controleRef, onEscolher, adicional = null }) {
  const id = useId();
  const listaId = `${id}-lista`;
  const raiz = useRef(null);
  const trocarRef = useRef(null);
  const focarCartao = useRef(false);
  const [q, setQ] = useState('');
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const [trocando, setTrocando] = useState(false);
  const buscando = !plano || trocando;
  const filtrando = Boolean(q.trim());
  const lista = filtrando ? searchPlans(ativos, q) : top;
  const indice = ativo < lista.length ? ativo : -1;

  useEffect(() => {
    controleRef.current = { aberta, fechar: () => setAberta(false) };
    return () => { controleRef.current = { aberta: false, fechar: () => {} }; };
  }, [controleRef, aberta]);

  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => { if (!raiz.current?.contains(e.target)) setAberta(false); };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberta]);

  useEffect(() => { if (trocando) inputRef.current?.focus(); }, [trocando, inputRef]);
  // Depois de escolher, o campo some e o foco vai para o "Trocar plano": nunca cai no body.
  // Sem lista de dependências de propósito: só age quando a escolha pediu o foco.
  useEffect(() => {
    if (!focarCartao.current || buscando) return;
    focarCartao.current = false;
    trocarRef.current?.focus();
  });

  const escolher = (p) => {
    focarCartao.current = true;
    setAberta(false); setQ(''); setAtivo(-1); setTrocando(false);
    onEscolher(p.id);
  };
  const abrir = () => setAberta(true);
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberta) { abrir(); return; }
      if (!lista.length) return;
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      setAtivo(indice < 0 ? (passo > 0 ? 0 : lista.length - 1) : (indice + passo + lista.length) % lista.length);
    } else if (e.key === 'Enter' && aberta && indice >= 0) {
      e.preventDefault();
      escolher(lista[indice]);
    }
  };
  const opcaoId = (p) => `${id}-op-${p.id}`;
  const nomes = plano ? planModalityNames(plano, modalities) : [];

  return (
    <div ref={raiz} className="@container">
      {buscando && (
        <div>
          <div className="relative">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-[13px] text-slate-400 dark:text-slate-500" />
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded={aberta}
              aria-controls={listaId}
              aria-autocomplete="list"
              aria-activedescendant={aberta && indice >= 0 ? opcaoId(lista[indice]) : undefined}
              aria-label="Buscar plano"
              placeholder="Buscar plano"
              autoComplete="off"
              value={q}
              onChange={(e) => { setQ(e.target.value); setAtivo(-1); setAberta(true); }}
              onFocus={() => { if (ignorarFocoRef.current) return; abrir(); }}
              onClick={abrir}
              onKeyDown={onKeyDown}
              className="h-11 w-full rounded-xl border border-border bg-white pl-10 pr-3 text-[14px] outline-none transition placeholder:text-slate-500 dark:bg-white/[0.03] dark:placeholder:text-slate-400 focus-visible:anel-foco"
            />
          </div>
          {aberta && (
            <div className="step-reveal mt-2 overflow-hidden rounded-xl border border-border bg-white dark:bg-ink-800">
              <div aria-live="polite" className="border-b border-border px-3.5 py-2 text-[12px] font-medium text-slate-500 dark:text-slate-400">
                {filtrando ? `${lista.length} ${lista.length === 1 ? 'plano' : 'planos'} no catálogo ativo` : 'Mais vendidos'}
              </div>
              <div id={listaId} role="listbox" aria-label="Planos" className="max-h-[232px] divide-y divide-border overflow-y-auto">
                {lista.length === 0 ? (
                  <div className="px-3.5 py-4 text-[13px] text-slate-500 dark:text-slate-400">Nenhum plano ativo com esse nome.</div>
                ) : lista.map((p, i) => (
                  <div
                    key={p.id}
                    id={opcaoId(p)}
                    role="option"
                    aria-selected={p.id === plano?.id}
                    // O clique não tira o foco do campo: o foco só sai dele quando a lista fecha.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => escolher(p)}
                    className={cn(
                      'flex min-h-14 cursor-pointer items-center justify-between gap-3 px-3.5 py-2 transition',
                      i === indice ? 'bg-brand-50 dark:bg-brand-500/15' : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span title={p.name} className="truncate text-[13.5px] font-semibold">{p.name}</span>
                        {!filtrando && <Chip tone="success" className="flex-none @max-md:hidden">Mais vendido</Chip>}
                      </span>
                      <span className="num block text-[12px] text-slate-500 dark:text-slate-400">{meses(p.durationMonths)}{porMes(p) ? `, ${porMes(p)}` : ''}</span>
                    </span>
                    <span className="num flex-none font-display text-[15px] font-bold">{fmtBRL(p.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {plano && (
        <div data-slot="plano-cartao" aria-label="Plano escolhido" role="group" className={cn('pop rounded-xl border-[1.5px] border-brand-600 bg-brand-50 px-3.5 py-3 dark:border-brand-500 dark:bg-brand-500/15', buscando && 'mt-2.5')}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-brand-700 dark:text-brand-300">{plano.name}</div>
              <div className="num text-[12.5px] text-slate-600 dark:text-slate-300">{meses(plano.durationMonths)}{porMes(plano) ? `, ${porMes(plano)}` : ''}</div>
            </div>
            <span className="num flex-none font-display text-[16px] font-bold text-brand-700 dark:text-brand-300">{fmtBRL(plano.value)}</span>
          </div>
          {nomes.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {nomes.map((n) => <Chip key={n} tone="slate">{n}</Chip>)}
            </div>
          )}
          {adicional}
          {!trocando && (
            <button
              ref={trocarRef}
              data-trocar-plano
              type="button"
              onClick={() => { setTrocando(true); setAberta(true); }}
              className="mt-2.5 text-[12.5px] font-semibold text-brand-700 underline-offset-2 hover:underline dark:text-brand-300 focus-visible:outline-none focus-visible:anel-foco rounded"
            >Trocar plano</button>
          )}
        </div>
      )}
    </div>
  );
}
