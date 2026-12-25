// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"; a taxa e o líquido, spec 2026-12-01-financeiro-c, Parte 3): a barra e as linhas
// por forma, o total, quanto cada pessoa recebeu e a lista dos recebimentos.
// O dia anda pelas setas e nunca passa de hoje. O CaixaResumo é o cartão que
// a aba Cobrar mostra ao lado da fila, compacto. Só relatório: não há
// fechamento nem trava do dia.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, ddmmaaaa, descricaoDoTitulo, plural, somarDias } from '../../lib/financeiro/telaFinanceiro.js';
import { totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';
import { ehFit } from '../../lib/financeiro/fit.js';
import { taxaRegistrada } from '../../lib/financeiro/taxa.js';
import { ehCartao } from '../../lib/financeiro/recebimento.js';
import { CARTAO, COR_DA_FORMA, SETA } from './estilos.js';

const hora = (t) => getSafeDateOrNull(t.recebimento?.registradoEm)?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) || '';

export function CaixaResumo({ caixa, erro = false, titulo = 'Caixa do dia', compacto = false, acoes = null }) {
  return (
    <section aria-label={titulo} className={cn(CARTAO, 'p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-[15px] font-bold">{titulo}</h3>
        {acoes}
      </div>
      {caixa == null && erro && <p className="mt-3 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler o caixa. Recarregue a página.</p>}
      {caixa == null && !erro && <p className="mt-3 text-[13px] text-muted-foreground">Carregando o caixa…</p>}
      {caixa && caixa.totalCentavos === 0 && <p className="mt-3 text-[13px] text-muted-foreground">Nenhum recebimento neste dia.</p>}
      {caixa && caixa.totalCentavos > 0 && (
        <>
          <div aria-hidden="true" className="mt-3 flex h-2 overflow-hidden rounded-full bg-muted">
            {caixa.porForma.map((f) => (
              <i key={f.forma} className={cn('block h-full', COR_DA_FORMA[f.forma] || 'bg-slate-400')} style={{ width: `${(f.totalCentavos / caixa.totalCentavos) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-col">
            {caixa.porForma.map((f) => (
              <li key={f.forma} className="flex flex-col py-1.5 text-[13px]">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><span aria-hidden="true" className={cn('size-2 flex-none rounded-full', COR_DA_FORMA[f.forma] || 'bg-slate-400')} />{f.forma}</span>
                  <span className="num font-semibold">{brl(f.totalCentavos)}</span>
                </span>
                {!compacto && f.taxaCentavos > 0 && (
                  <small className="num ml-4 text-[12px] text-muted-foreground">Taxa {brl(f.taxaCentavos)} · líquido {brl(f.liquidoCentavos)}</small>
                )}
              </li>
            ))}
            <li className="mt-1 flex justify-between border-t border-border pt-2 text-[13.5px] font-semibold">
              <span>Total</span><span className="num">{brl(caixa.totalCentavos)}</span>
            </li>
            {caixa.taxaCentavos > 0 && (
              <>
                <li className="flex justify-between pt-1 text-[13px] text-muted-foreground">
                  <span>Taxas do cartão</span><span className="num">{brl(caixa.taxaCentavos)}</span>
                </li>
                {/* Com recebimento sem taxa registrada no dia, o líquido não desconta a taxa dele. */}
                <li data-slot="liquido" className="flex flex-col pt-1">
                  <span className="flex justify-between text-[13.5px] font-semibold">
                    <span>{caixa.semTaxa > 0 ? 'Líquido (parcial)' : 'Líquido'}</span><span className="num">{brl(caixa.liquidoCentavos)}</span>
                  </span>
                  {caixa.semTaxa > 0 && <small className="text-[12px] text-muted-foreground">{caixa.semTaxa} sem taxa registrada</small>}
                </li>
              </>
            )}
          </ul>
          <p className={cn('mt-2 text-[12.5px] text-muted-foreground', compacto && 'line-clamp-2')}>
            {plural(caixa.recebimentos.length, 'recebimento', 'recebimentos')}
            {caixa.porPessoa.map((p) => ` · ${p.porNome || 'Sem nome'} ${brl(p.totalCentavos)}`).join('')}
            {caixa.semTaxa > 0 && caixa.taxaCentavos === 0 ? ` · ${caixa.semTaxa} sem taxa registrada` : ''}
          </p>
        </>
      )}
    </section>
  );
}

// Na conferência com a maquininha: a bandeira, o código de autorização e o
// NSU embaixo da forma. Sem os dois, o aviso de que faltam (completa na ficha).
function CodigosDoCartao({ r }) {
  if (!ehCartao(r?.forma)) return null;
  const partes = [r.bandeira, r.autorizacao && `Aut. ${r.autorizacao}`, r.nsu && `NSU ${r.nsu}`].filter(Boolean);
  const falta = !r.autorizacao || !r.nsu;
  return (
    <small data-slot="codigos-cartao" className="mt-0.5 block text-[12px] text-muted-foreground">
      {partes.length > 0 && <span className="num">{partes.join(' · ')}</span>}
      {falta && (
        <span className="block text-amber-700 dark:text-amber-300">
          {!r.autorizacao && !r.nsu ? 'Sem autorização e NSU' : !r.autorizacao ? 'Sem autorização' : 'Sem NSU'}
        </span>
      )}
    </small>
  );
}

export function CaixaAba({ caixa, erro = false, dia, hoje, onDia, leadsById, contratosById }) {
  const ehHoje = dia >= hoje;
  const setas = (
    <div className="flex h-[38px] items-center gap-0.5 rounded-xl border border-border bg-card p-[3px]">
      <button type="button" aria-label="Dia anterior" onClick={() => onDia(somarDias(dia, -1))} className={SETA}>
        <ChevronLeft size={15} aria-hidden="true" />
      </button>
      <span className="num px-2 text-[13px] font-semibold">{ddmmaaaa(dia)}{ehHoje ? ' · hoje' : ''}</span>
      {/* aria-disabled, e não disabled: o foco não cai no body quando a seta trava. */}
      <button type="button" aria-label="Próximo dia" aria-disabled={ehHoje} onClick={() => { if (!ehHoje) onDia(somarDias(dia, 1)); }} className={SETA}>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <CaixaResumo caixa={caixa} erro={erro} titulo="Caixa do dia" acoes={setas} />
      {caixa && caixa.recebimentos.length > 0 && (
        <section className={cn(CARTAO, 'overflow-hidden')}>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
              <caption className="sr-only">Recebimentos de {ddmmaaaa(dia)}</caption>
              <thead>
                <tr className="text-left text-[12px] text-muted-foreground">
                  <th scope="col" className="border-b border-border px-5 py-2 font-semibold">Hora</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Cliente</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Parcela</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Forma</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 text-right font-semibold">Valor</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 text-right font-semibold">Taxa</th>
                  <th scope="col" className="border-b border-border px-5 py-2 font-semibold">Recebeu</th>
                </tr>
              </thead>
              <tbody>
                {caixa.recebimentos.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-b-0">
                    <td className="num px-5 py-2.5 text-muted-foreground">{hora(t)}</td>
                    <td className="px-2.5 py-2.5">
                      <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{leadsById.get(t.leadId)?.name || 'Cliente'}</LeadLink>
                    </td>
                    <td className="px-2.5 py-2.5 text-muted-foreground">{descricaoDoTitulo(t, contratosById)}</td>
                    <td className="px-2.5 py-2.5">
                      {t.recebimento?.forma}
                      {!ehFit(t) && <CodigosDoCartao r={t.recebimento} />}
                    </td>
                    <td className="num px-2.5 py-2.5 text-right font-semibold">{brl(totalRecebidoCentavos(t.recebimento))}</td>
                    <td className="num px-2.5 py-2.5 text-right text-muted-foreground">
                      {taxaRegistrada(t.recebimento) ? brl(t.recebimento.taxaCentavos) : <span data-slot="sem-taxa" className="text-[12px]">sem taxa registrada</span>}
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">{t.recebimento?.porNome || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
