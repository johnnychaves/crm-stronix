// A aba Notas fiscais do Financeiro (spec 2026-12-16-nota-fiscal-design): o
// mês em nota, o que precisa de alguém e a lista por dia. As contas são as de
// notaFiscalMes.js; quem lê, grava e fala com o emissor é a casca e o
// servidor. O dia de cada nota é o dia em que o dinheiro entra.
import { useRef } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Download, HandCoins, MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { LeadLink, AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx';
import { SeloDaNota } from '../../components/financeiro/SeloDaNota.jsx';
import { brl, ddmm, ddmmaaaa, plural } from '../../lib/financeiro/telaFinanceiro.js';
import {
  FILTROS_DAS_NOTAS, MESES_A_FRENTE, MESES_ATRAS, cancelamentoRecusado, detalheDaNota, janelaDoMes, mesDoDia, mesTexto, nomeDoMes, notasPorDia, pedeCadastro, precisamDeVoce, resumoDoMes, somarMeses,
} from '../../lib/notaFiscalMes.js';
import { BOTAO_CONTORNO, BOTAO_PEQUENO, CARTAO, SETA } from './estilos.js';

const NENHUMA = new Set();
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase();

const textoDoAndamento = ({ feitos, total }) => (total ? `Juntando ${feitos} de ${total}` : 'Juntando as notas');

const LISTRAS = 'bg-[repeating-linear-gradient(135deg,var(--color-brand-300)_0_3px,transparent_3px_6px)] ring-1 ring-inset ring-brand-300 dark:bg-[repeating-linear-gradient(135deg,var(--color-brand-500)_0_3px,transparent_3px_6px)] dark:ring-brand-500';
const PARTES = [
  { id: 'emitidas', rotulo: 'Já saíram', cor: 'bg-emerald-600 dark:bg-emerald-500' },
  { id: 'saindo', rotulo: 'Saindo agora', cor: 'bg-brand-600' },
  { id: 'voce', rotulo: 'Precisam de você', cor: 'bg-amber-500' },
  { id: 'agendadas', rotulo: 'Vão sair', cor: LISTRAS },
];

function OMes({ mes, mesAtual, onMes, resumo, semNota, onXmls, baixando }) {
  const noFim = mes >= somarMeses(mesAtual, MESES_A_FRENTE);
  const noComeco = mes <= somarMeses(mesAtual, -MESES_ATRAS);
  const { ate } = janelaDoMes(mes);
  const partes = PARTES.filter((p) => resumo[p.id].centavos > 0);
  return (
    <section aria-labelledby="notas-mes" className={cn(CARTAO, 'p-5')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="notas-mes" className="font-display text-[15px] font-bold">O mês em nota</h3>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-[38px] items-center gap-0.5 rounded-xl border border-border bg-card p-[3px]">
            <button type="button" aria-label="Mês anterior" aria-disabled={noComeco} onClick={() => { if (!noComeco) onMes(somarMeses(mes, -1)); }} className={SETA}><ChevronLeft size={15} aria-hidden="true" /></button>
            <span className="min-w-[132px] px-2 text-center text-[13px] font-semibold">{mesTexto(mes)}</span>
            <button type="button" aria-label="Próximo mês" aria-disabled={noFim} onClick={() => { if (!noFim) onMes(somarMeses(mes, 1)); }} className={SETA}><ChevronRight size={15} aria-hidden="true" /></button>
          </div>
          {resumo.emitidas.qtd + resumo.canceladas.qtd > 0 && (
            <button type="button" onClick={() => { if (!baixando) onXmls(); }} aria-disabled={Boolean(baixando)} className={cn(BOTAO_CONTORNO, 'aria-disabled:opacity-70')}>
              <Download size={14} aria-hidden="true" />{baixando ? textoDoAndamento(baixando) : 'Notas para o contador'}
            </button>
          )}
        </div>
      </div>

      <p className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="num font-display text-[30px] font-bold leading-none tracking-[-0.03em]">{brl(resumo.emitidas.centavos)}</span>
        <span className="text-[14px] text-muted-foreground">em {plural(resumo.emitidas.qtd, 'nota', 'notas')}, de {brl(resumo.totalCentavos)} que {mes < mesAtual ? 'entraram' : 'entram'} em {nomeDoMes(mes)}</span>
      </p>

      <div aria-hidden="true" className="mt-4 flex h-4 gap-[3px]">
        {partes.map((p) => (
          <i key={p.id} className={cn('block h-full min-w-[6px] rounded-[4px] first:rounded-l-full last:rounded-r-full', p.cor)} style={{ flex: `${resumo[p.id].centavos} 1 0px` }} />
        ))}
      </div>
      <ul className="mt-3.5 flex flex-wrap gap-x-7 gap-y-2.5">
        {partes.map((p) => (
          <li key={p.id} className="flex items-start gap-2 text-[13px]">
            <span aria-hidden="true" className={cn('mt-[5px] size-2.5 flex-none rounded-[3px]', p.cor)} />
            <span>
              <span className="block text-muted-foreground">{p.id === 'agendadas' && mes === mesAtual ? `Vão sair até ${ddmm(ate)}` : p.rotulo}</span>
              <span className="num font-semibold">{brl(resumo[p.id].centavos)}</span>
              <span className="text-muted-foreground"> em {resumo[p.id].qtd}</span>
            </span>
          </li>
        ))}
      </ul>
      {semNota.centavos > 0 && (
        <p className="mt-4 border-t border-border pt-3.5 text-[13px] leading-relaxed text-muted-foreground">
          Outros <b className="num font-semibold text-foreground">{brl(semNota.centavos)}</b> entraram sem nota pelo sistema: {semNota.partes.map((p) => `${p.rotulo.toLowerCase()} ${brl(p.centavos)}`).join(', ')}. Confira com o contador.
        </p>
      )}
    </section>
  );
}

function PrecisamDeVoce({ notas, mes, nomeDe, podeEmitir, podeCancelar, ocupadas, onAcao }) {
  const { leadHref, from } = useLeadProfile();
  if (!notas.length) return null;
  const esperam = notas.filter((n) => n.status === 'aguardando');
  const emLote = esperam.some((n) => ocupadas.has(n.id));
  return (
    <section aria-labelledby="notas-voce" className={cn(CARTAO, 'overflow-hidden')}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
        <h3 id="notas-voce" className="font-display text-[15px] font-bold">Precisam de você</h3>
        {podeEmitir && esperam.length > 1 && (
          <button type="button" aria-disabled={emLote || undefined} onClick={() => { if (!emLote) onAcao('emitir-todas', esperam); }} className={BOTAO_PEQUENO}>{emLote ? 'Emitindo…' : `Emitir as ${esperam.length} que esperam`}</button>
        )}
      </div>
      <ul>
        {notas.map((n) => {
          const erro = n.status === 'erro';
          const nome = nomeDe(n);
          const ficha = leadHref?.(n.leadId);
          const ocupada = ocupadas.has(n.id);
          // A de outro mês diz o dia: ela não está na lista de baixo.
          const deOutroMes = mesDoDia(n.emitirEm) !== mes;
          return (
            <li key={n.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-border px-5 py-3">
              <span aria-hidden="true" className={cn('grid size-[34px] flex-none place-items-center rounded-[10px]', erro ? 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300')}>
                {erro ? <AlertTriangle size={16} /> : <HandCoins size={16} />}
              </span>
              <div className="min-w-[220px] flex-1">
                <p className="text-[13.5px]"><LeadLink leadId={n.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink> <span className="text-muted-foreground">{detalheDaNota(n)}</span></p>
                <p className={cn('text-[12.5px]', erro ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>
                  {erro ? `${deOutroMes ? `A de ${ddmmaaaa(n.emitirEm)} não saiu.` : 'Não saiu.'} ${n.erro?.mensagem || 'Tente de novo.'}` : `Recebido em ${n.forma.toLowerCase()} no dia ${deOutroMes ? ddmmaaaa(n.emitirEm) : ddmm(n.emitirEm)}. Nessa forma, a nota só sai quando você emite.`}
                </p>
              </div>
              <span className="num text-[13.5px] font-semibold">{brl(n.valorCentavos)}</span>
              <div className="flex w-[320px] items-center justify-end gap-2 max-sm:w-full max-sm:justify-start">
                {erro && pedeCadastro(n) && ficha && <AppLink to={`${ficha}/cadastro`} state={{ from: from ?? null }} className={BOTAO_PEQUENO}>Completar cadastro</AppLink>}
                {podeEmitir && <button type="button" aria-disabled={ocupada || undefined} onClick={() => { if (!ocupada) onAcao(erro ? 'tentar' : 'emitir', n); }} className={cn(BOTAO_PEQUENO, 'border-transparent bg-brand-600 text-white hover:border-transparent hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:hover:border-transparent')}>
                  {ocupada ? 'Emitindo…' : erro ? 'Tentar de novo' : 'Emitir'}<span className="sr-only"> a nota de {nome}</span>
                </button>}
                <MenuDaNota nota={n} nome={nome} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// O item roda depois de o menu fechar e devolver o foco (ver MenuDaParcela).
function MenuDaNota({ nota, nome, podeCancelar, podeEmitir, onAcao }) {
  const depois = useRef(null);
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(nota.leadId);
  const quando = (tipo) => () => { depois.current = () => onAcao(tipo, nota); };
  const emitida = nota.status === 'autorizada';
  const temArquivo = emitida || nota.status === 'cancelada';
  const aindaNaoSaiu = ['agendada', 'aguardando', 'erro'].includes(nota.status);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`Mais ações da nota de ${nome}`} className="grid size-8 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:anel-foco data-[state=open]:bg-muted">
        <MoreHorizontal size={15} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end" sideOffset={6} className="w-52 rounded-xl border-border"
        onCloseAutoFocus={() => { const run = depois.current; depois.current = null; if (run) setTimeout(run, 0); }}
      >
        {temArquivo && <DropdownMenuItem onSelect={quando('pdf')} className="cursor-pointer">Abrir a nota (PDF)</DropdownMenuItem>}
        {temArquivo && <DropdownMenuItem onSelect={quando('xml')} className="cursor-pointer">Baixar o XML</DropdownMenuItem>}
        {emitida && podeEmitir && <DropdownMenuItem onSelect={quando('enviar')} className="cursor-pointer">Enviar ao aluno</DropdownMenuItem>}
        <DropdownMenuItem onSelect={quando('recebimento')} className="cursor-pointer">Ver o recebimento</DropdownMenuItem>
        {ficha && <DropdownMenuItem asChild className="cursor-pointer"><AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }}>Abrir ficha</AppLink></DropdownMenuItem>}
        {podeCancelar && (emitida || aindaNaoSaiu) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={quando('cancelar')} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">{emitida ? 'Cancelar nota' : 'Não emitir esta nota'}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Lista({ notas, filtro, onFiltro, resumo, hoje, nomeDe, podeCancelar, podeEmitir, onAcao }) {
  const dias = notasPorDia(notas, { filtro, hoje });
  const contagem = { todas: resumo.emitidas.qtd + resumo.saindo.qtd + resumo.canceladas.qtd, emitidas: resumo.emitidas.qtd, agendadas: resumo.agendadas.qtd, canceladas: resumo.canceladas.qtd };
  return (
    <section aria-label="Notas por dia" className={cn(CARTAO, 'px-2 pb-2')}>
      <div role="group" aria-label="Mostrar" className="flex flex-wrap gap-1.5 px-3 pb-1 pt-4">
        {FILTROS_DAS_NOTAS.map((f) => (
          <button
            key={f.id} type="button" aria-pressed={filtro === f.id} onClick={() => onFiltro(f.id)}
            className={cn('h-8 rounded-full border px-3 text-[13px] font-medium outline-none transition-colors focus-visible:anel-foco',
              filtro === f.id ? 'border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/45 dark:bg-brand-600/20 dark:text-[#9FBCFF]' : 'border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45')}
          >
            {f.label} <span className="num text-muted-foreground">{contagem[f.id]}</span>
          </button>
        ))}
      </div>
      {dias.length === 0 && <p className="px-3 py-8 text-center text-[13.5px] text-muted-foreground">Nenhuma nota aqui neste mês.</p>}
      {dias.map((d) => (
        <div key={d.dia}>
          <h3 className="flex justify-between px-3 pb-1.5 pt-4 font-display text-[13px] font-bold text-muted-foreground">
            <span>{d.rotulo}</span><span className="num pr-[44px] font-sans font-semibold">{brl(d.centavos)}</span>
          </h3>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-[13.5px]">
              <caption className="sr-only">Notas de {d.rotulo}</caption>
              <colgroup><col /><col className="w-[170px]" /><col className="w-[190px]" /><col className="w-[120px]" /><col className="w-[44px]" /></colgroup>
              <thead className="sr-only"><tr><th scope="col">Aluno</th><th scope="col">Forma</th><th scope="col">Nota</th><th scope="col">Valor</th><th scope="col">Ações</th></tr></thead>
              <tbody>
                {d.notas.map((n) => {
                  const nome = nomeDe(n);
                  const fora = n.status === 'cancelada' || n.status === 'dispensada';
                  const recusa = cancelamentoRecusado(n);
                  return (
                    <tr key={n.id} className={cn('border-t border-border', fora && 'text-muted-foreground')}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{iniciais(nome)}</span>
                          <div className="min-w-0">
                            <LeadLink leadId={n.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                            <small className="block truncate text-[12px] text-muted-foreground">{detalheDaNota(n)}</small>
                            {recusa && <small className="block text-[12px] text-rose-700 dark:text-rose-300">A prefeitura não aceitou cancelar: {recusa}</small>}
                          </div>
                        </div>
                      </td>
                      <td className="truncate px-3 py-2.5 text-muted-foreground">{n.forma}</td>
                      <td className="px-3 py-2.5"><SeloDaNota nota={n} hoje={hoje} onAbrir={() => onAcao('pdf', n)} /></td>
                      <td className={cn('num px-3 py-2.5 text-right font-semibold', fora && 'line-through')}>{brl(n.valorCentavos)}</td>
                      <td className="py-2.5 pr-2 text-right"><MenuDaNota nota={n} nome={nome} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}

// `pendentes` são as que precisam de alguém em qualquer mês; `notas`, as do mês.
export function NotasAba({ notas, pendentes, erro = false, semNota, mes, hoje, onMes, filtro, onFiltro, leadsById, podeCancelar, podeEmitir, ocupadas = NENHUMA, baixando = null, onAcao }) {
  if (erro) return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">Não deu para ler as notas. Recarregue a página.</p>;
  if (!notas) return <p className={cn(CARTAO, 'px-6 py-10 text-center text-[13.5px] text-muted-foreground')}>Carregando as notas…</p>;
  const resumo = resumoDoMes(notas, hoje);
  const nomeDe = (n) => leadsById?.get(n.leadId)?.name || n.nome || 'Cliente';
  return (
    <div className="flex flex-col gap-4">
      <OMes mes={mes} mesAtual={mesDoDia(hoje)} onMes={onMes} resumo={resumo} semNota={semNota} onXmls={() => onAcao('xmls', mes)} baixando={baixando} />
      <PrecisamDeVoce notas={precisamDeVoce(pendentes ?? notas, hoje)} mes={mes} nomeDe={nomeDe} podeEmitir={podeEmitir} podeCancelar={podeCancelar} ocupadas={ocupadas} onAcao={onAcao} />
      <Lista notas={notas} filtro={filtro} onFiltro={onFiltro} resumo={resumo} hoje={hoje} nomeDe={nomeDe} podeCancelar={podeCancelar} podeEmitir={podeEmitir} onAcao={onAcao} />
    </div>
  );
}
