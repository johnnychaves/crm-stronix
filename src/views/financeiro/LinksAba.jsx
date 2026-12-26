// A aba Links da tela Financeiro (STRONIX Pay, etapa 1): as parcelas com link
// de pagamento criado nos últimos 30 dias, em quatro grupos (linksDaTela, em
// src/lib/pay/link.js). "A conferir" é o pagamento que não virou baixa sozinho
// (a parcela já estava paga, foi cancelada ou o valor não bateu); quem confere
// devolve pela aba Pagamentos (só o gestor) ou dá a baixa à mão. Só desenha: a leitura é
// da casca (useTitulosComLink).
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { acaoDoTitulo, brl, ddmm, descricaoDoTitulo, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { DIAS_DA_ABA_LINKS, NOME_DA_FORMA, diaDoExpiraEm, linksDaTela } from '../../lib/pay/link.js';
import { BOTAO_PEQUENO, CARTAO } from './estilos.js';

const GRUPOS = [
  { id: 'conferir', titulo: 'A conferir', nota: 'O aluno pagou, mas a parcela não ficou paga sozinha. O gestor devolve pela aba Pagamentos.', tom: 'text-rose-700 dark:text-rose-300' },
  { id: 'ativos', titulo: 'Esperando o pagamento', nota: null, tom: '' },
  { id: 'pagos', titulo: 'Pagos pelo link', nota: 'A parcela ficou paga sozinha, com comprovante.', tom: 'text-emerald-700 dark:text-emerald-300' },
  { id: 'vencidos', titulo: 'Venceram sem pagamento', nota: 'A parcela continua em aberto. Mande um link novo se precisar.', tom: 'text-muted-foreground' },
];

function detalhe(grupo, t) {
  const l = t.pagamentoLink || {};
  const formas = (l.formas || []).map((f, i) => { const n = NOME_DA_FORMA[f] || f; return i ? n.charAt(0).toLowerCase() + n.slice(1) : n; }).join(' ou ');
  if (grupo === 'ativos') return `Vale até ${ddmm(diaDoExpiraEm(l.expiraEm))} · ${formas}`;
  if (grupo === 'vencidos') return `Venceu em ${ddmm(diaDoExpiraEm(l.expiraEm))}`;
  if (grupo === 'pagos') return `Pago em ${ddmm(l.pedido?.data) || '—'}${l.pedido?.forma ? ` · ${l.pedido.forma}` : ''}`;
  return l.conferir || 'Confira na aba Pagamentos.';
}

export function LinksAba({ titulos, erro = false, hoje, leadsById, contratosById, podeLink = false, onAcao }) {
  const toast = useToast();
  const grupos = titulos ? linksDaTela(titulos, hoje) : null;
  const total = grupos ? GRUPOS.reduce((n, g) => n + grupos[g.id].length, 0) : 0;
  const copiar = async (url) => {
    try { await navigator.clipboard.writeText(url); toast.success('Link copiado.'); } catch { toast.error('Não deu para copiar. Abra o link e copie pelo navegador.'); }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted-foreground">Links de pagamento criados nos últimos {DIAS_DA_ABA_LINKS} dias.</p>
      {erro && <p className="px-1 py-6 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler os links. Recarregue a página.</p>}
      {!erro && !grupos && <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando os links…</p>}
      {grupos && total === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">
          Nenhum link nos últimos {DIAS_DA_ABA_LINKS} dias. Gere um pelo ⋯ de uma parcela, em "Link para pagar".
        </div>
      )}
      {grupos && GRUPOS.filter((g) => grupos[g.id].length > 0).map((g) => (
        <section key={g.id} aria-labelledby={`links-${g.id}`} className={cn(CARTAO, 'overflow-hidden')}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-3">
            <h3 id={`links-${g.id}`} className={cn('text-[14px] font-semibold', g.tom)}>
              {g.titulo} <span className="num font-normal text-muted-foreground">· {plural(grupos[g.id].length, 'parcela', 'parcelas')}</span>
            </h3>
            {g.nota && <p className="text-[12.5px] text-muted-foreground">{g.nota}</p>}
          </div>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[640px] table-fixed border-collapse text-[13.5px]">
              <caption className="sr-only">{g.titulo}</caption>
              <colgroup><col className="w-[30%]" /><col /><col className="w-[120px]" /><col className="w-[150px]" /></colgroup>
              <thead className="sr-only"><tr><th scope="col">Cliente</th><th scope="col">Situação</th><th scope="col">Valor</th><th scope="col">Ações</th></tr></thead>
              <tbody>
                {grupos[g.id].map((t, i) => {
                  const nome = leadsById.get(t.leadId)?.name || 'Cliente';
                  return (
                    <tr key={t.id} className={cn(i > 0 && 'border-t border-border')}>
                      <td className="px-5 py-2.5">
                        <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                        <div className="text-[12.5px] text-muted-foreground">{descricaoDoTitulo(t, contratosById)}</div>
                      </td>
                      <td className={cn('px-2.5 py-2.5 text-[12.5px]', g.id === 'conferir' ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{detalhe(g.id, t)}</td>
                      <td className="num px-2.5 py-2.5 text-right font-semibold">{brl(t.pagamentoLink?.valorCentavos ?? t.valorCentavos)}</td>
                      <td className="px-5 py-2.5 text-right">
                        {g.id === 'ativos' && t.pagamentoLink?.url && (
                          <button type="button" onClick={() => copiar(t.pagamentoLink.url)} className={BOTAO_PEQUENO}>
                            Copiar link<span className="sr-only"> de {nome}</span>
                          </button>
                        )}
                        {g.id === 'vencidos' && podeLink && (
                          <button type="button" onClick={() => onAcao(acaoDoTitulo('link', t))} className={BOTAO_PEQUENO}>
                            Link novo<span className="sr-only"> para {nome}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
