// A aba Links da tela Financeiro (STRONIX Pay, etapa 1): as parcelas com link
// de pagamento criado nos últimos 30 dias, em quatro grupos (linksDaTela, em
// src/lib/pay/link.js). "A conferir" é o pagamento que não virou baixa sozinho
// (a parcela já estava paga, foi cancelada ou o valor não bateu); quem confere
// devolve pela aba Pagamentos (só o gestor) ou dá a baixa à mão. Só desenha: a leitura é
// da casca (useTitulosComLink).
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { Button } from '../../components/gestao/button.jsx';
import { acaoDoTitulo, brl, ddmm, descricaoDoTitulo, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { DIAS_DA_ABA_LINKS, NOME_DA_FORMA, diaDoExpiraEm, linksDaTela } from '../../lib/pay/link.js';
import { DINHEIRO, LINHA_DA_TABELA, NO_CELULAR, SO_LARGO, TD } from './aparencia.js';
import { Aviso, Bloco, Pessoa, Tabela, Vazio } from './pecas.jsx';

const GRUPOS = [
  { id: 'conferir', titulo: 'A conferir', nota: 'O aluno pagou, mas a parcela não ficou paga sozinha. O gestor devolve pela aba Pagamentos.', assunto: 'grave' },
  { id: 'ativos', titulo: 'Esperando o pagamento', nota: 'O aluno ainda não pagou.', assunto: 'atencao' },
  { id: 'pagos', titulo: 'Pagos pelo link', nota: 'A parcela ficou paga sozinha, com comprovante.', assunto: 'tranquilo' },
  { id: 'vencidos', titulo: 'Venceram sem pagamento', nota: 'A parcela continua em aberto. Mande um link novo se precisar.', assunto: 'neutro' },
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
    <div className="flex flex-col gap-8">
      <p className="text-[15px] text-muted-foreground">Links de pagamento criados nos últimos {DIAS_DA_ABA_LINKS} dias.</p>
      {erro && <Aviso erro>Não deu para ler os links. Recarregue a página.</Aviso>}
      {!erro && !grupos && <Aviso>Carregando os links…</Aviso>}
      {grupos && total === 0 && <Vazio>Nenhum link nos últimos {DIAS_DA_ABA_LINKS} dias. Gere um pelo ⋯ de uma parcela, em "Link para pagar".</Vazio>}
      {grupos && GRUPOS.filter((g) => grupos[g.id].length > 0).map((g) => (
        <div key={g.id} data-assunto={g.assunto}>
          <Bloco
            id={`links-${g.id}`}
            titulo={<span className="inline-flex items-center gap-2"><i aria-hidden="true" className="size-2.5 rounded-full bg-assunto" />{g.titulo}</span>}
            nota={g.nota}
            acao={<span className="text-[14px] text-muted-foreground tabular-nums">{plural(grupos[g.id].length, 'parcela', 'parcelas')}</span>}
          >
            <div className="mt-1.5 border-t border-border"><Tabela legenda={g.titulo} minimo="table-fixed">
              <colgroup><col className="@3xl:w-[38%]" /><col className={SO_LARGO} /><col className="w-[96px] @3xl:w-[120px]" /><col className="w-[120px] @3xl:w-[130px]" /></colgroup>
              <thead className="sr-only"><tr><th scope="col">Cliente</th><th scope="col" className={SO_LARGO}>Situação</th><th scope="col">Valor</th><th scope="col">Ações</th></tr></thead>
              <tbody>
                {grupos[g.id].map((t) => {
                  const lead = leadsById.get(t.leadId);
                  const nome = lead?.name || 'Cliente';
                  return (
                    <tr key={t.id} className={LINHA_DA_TABELA}>
                      <td className={TD}><Pessoa lead={lead} leadId={t.leadId} nome={nome}>{descricaoDoTitulo(t, contratosById)}<span className={cn(NO_CELULAR, g.id === 'conferir' && 'text-assunto-texto')}>{detalhe(g.id, t)}</span></Pessoa></td>
                      <td className={cn(TD, SO_LARGO, g.id === 'conferir' ? 'text-assunto-texto' : 'text-muted-foreground')}>{detalhe(g.id, t)}</td>
                      <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold')}>{brl(t.pagamentoLink?.valorCentavos ?? t.valorCentavos)}</td>
                      <td className={cn(TD, 'text-right')}>
                        {g.id === 'ativos' && t.pagamentoLink?.url && <Button variant="secondary" onClick={() => copiar(t.pagamentoLink.url)}>Copiar link<span className="sr-only"> de {nome}</span></Button>}
                        {g.id === 'vencidos' && podeLink && <Button variant="secondary" onClick={() => onAcao(acaoDoTitulo('link', t))}>Link novo<span className="sr-only"> para {nome}</span></Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Tabela></div>
          </Bloco>
        </div>
      ))}
    </div>
  );
}
