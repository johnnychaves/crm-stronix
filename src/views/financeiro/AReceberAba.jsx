// Os títulos em aberto do período, agrupados por dia de vencimento
// (agruparPorVencimento, do PR 1), com o total de cada dia (spec 2026-12-01,
// "Aba A receber"). Cada linha: cliente, contrato ou descrição, quem vendeu,
// valor, Receber e o menu ⋯. A casca manda os grupos já cortados nas
// primeiras 50 parcelas (cortarGrupos), e o "Mostrar mais" pede outras 50 e
// leva o foco à primeira linha nova.
import { useEffect, useRef } from 'react';
import { cn } from '../../lib/utils.js';
import { acoesDoFinanceiro } from '../../lib/financeiro/permissoes.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { LIMITE_LISTA, acaoDoTitulo, brl, descricaoDoTitulo, donoDoTitulo, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { PeriodoAReceber } from './PeriodoAReceber.jsx';
import { MenuDaParcela } from './MenuDaParcela.jsx';
import { payLigado } from '../../lib/pay/link.js';
import { BOTAO_CONTORNO, BOTAO_PEQUENO, CARTAO } from './estilos.js';

export function AReceberAba({ titulos, grupos, ocultos = 0, onMais, erro = false, janela, onPeriodo, onIntervalo, leadsById, contratosById, appUser, onAcao }) {
  const pode = acoesDoFinanceiro(appUser);
  const lista = useRef(null);
  const focar = useRef(null);
  const visiveis = (grupos || []).reduce((n, g) => n + g.titulos.length, 0);
  useEffect(() => {
    const n = focar.current;
    if (n == null || visiveis <= n) return;
    focar.current = null;
    lista.current?.querySelector(`[data-linha="${n}"] a, [data-linha="${n}"] button`)?.focus();
  }, [visiveis]);
  let linha = 0;
  const total = (titulos || []).reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodoAReceber janela={janela} onPeriodo={onPeriodo} onIntervalo={onIntervalo} />
        {titulos && <p className="num text-[13px] text-muted-foreground">{plural(titulos.length, 'parcela', 'parcelas')}, {brl(total)}</p>}
      </div>
      {erro && <p className="px-1 py-6 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler as parcelas. Recarregue a página.</p>}
      {!erro && grupos == null && <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as parcelas…</p>}
      {grupos && grupos.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nada vence neste período.</div>
      )}
      {grupos && grupos.length > 0 && (
        <section ref={lista} className={cn(CARTAO, 'overflow-hidden')}>
          {grupos.map((g) => (
            <div key={g.dia}>
              <h3 className="flex items-baseline justify-between bg-muted/60 px-5 py-2 text-[12.5px] font-semibold text-muted-foreground">
                <span>{g.rotulo}</span><span className="num">{brl(g.totalCentavos)}</span>
              </h3>
              <div className="overflow-x-auto overscroll-x-contain">
                <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
                  <caption className="sr-only">Parcelas com vencimento em {g.rotulo}</caption>
                  <thead className="sr-only">
                    <tr><th scope="col">Cliente</th><th scope="col">Quem vendeu</th><th scope="col">Valor</th><th scope="col">Ações</th></tr>
                  </thead>
                  <tbody>
                    {g.titulos.map((t) => {
                      const nome = leadsById.get(t.leadId)?.name || 'Cliente';
                      const n = linha++;
                      return (
                        <tr key={t.id} data-linha={n} className="border-t border-border">
                          <td className="px-5 py-2.5">
                            <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                            <div className="text-[12.5px] text-muted-foreground">{descricaoDoTitulo(t, contratosById)}</div>
                          </td>
                          <td className="px-2.5 py-2.5 text-muted-foreground">{donoDoTitulo(t, contratosById).nome || '—'}</td>
                          <td className="num px-2.5 py-2.5 text-right font-semibold">{brl(t.valorCentavos)}</td>
                          <td className="px-5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {pode.receber && (
                                <button type="button" onClick={() => onAcao(acaoDoTitulo('receber', t))} className={BOTAO_PEQUENO}>
                                  Receber<span className="sr-only"> {t.contratoId ? `a parcela ${t.rotulo}` : t.descricao ? `a cobrança ${t.descricao}` : 'a cobrança avulsa'} de {nome}</span>
                                </button>
                              )}
                              <MenuDaParcela titulo={t} nome={nome} pode={pode} podeLink={pode.receber && payLigado(appUser)} onAcao={(tipo) => onAcao(acaoDoTitulo(tipo, t))} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {ocultos > 0 && (
            <div className="border-t border-border px-5 py-3">
              <button type="button" onClick={() => { focar.current = visiveis; onMais?.(); }} className={BOTAO_CONTORNO}>
                Mostrar mais {Math.min(ocultos, LIMITE_LISTA)}<span className="sr-only"> de {plural(ocultos, 'parcela', 'parcelas')} que faltam</span>
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
