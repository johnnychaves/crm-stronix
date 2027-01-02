// A aba Financeiro da ficha (spec 2026-11-29-financeiro-do-cliente, seção 4;
// mockup 2026-11-28-financeiro.html, tela 3, lista A; e spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"): os totais no alto, o
// botão Nova cobrança, uma tabela por contrato que tem títulos, do mais novo
// para o mais antigo, e as avulsas num bloco no fim. Receber na aberta e na
// vencida, Ver recebimento na paga e o menu ⋯ na aberta, com Trocar vencimento,
// Renegociar (só no contrato) e Cancelar parcela, cada um pela permissão do perfil. A conta mora
// em src/lib/financeiro/titulos.js, e o "vencido" é do dia de Brasília.
// Com a nota fiscal ligada alguma vez, a tabela ganha a coluna Nota fiscal e a
// que não saiu vira um aviso em cima (spec 2026-12-16-nota-fiscal-design).
import { useRef } from 'react';
import { AlertTriangle, CalendarClock, Link2, MoreHorizontal, Plus, Repeat, XCircle } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { getSafeDateOrNull } from '../../../lib/dates.js';
import { brl, ddmm, ddmmaaaa, emOrdem, nomeDaLinha, notaDe, plural } from '../../../lib/financeiro/abaDaFicha.js';
import { situacaoDoTitulo, totaisDoCliente } from '../../../lib/financeiro/titulos.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu.jsx';
import { seloDoLink } from '../../../lib/pay/link.js';
import { SeloDaNota } from '../../financeiro/SeloDaNota.jsx';
import { AppLink } from '../../nav/AppLink.jsx';
import { useLeadProfile } from '../../../contexts/LeadProfileContext.jsx';
import { FitDoAluno } from './FitDoAluno.jsx';
import { ehFit } from '../../../lib/financeiro/fit.js';
import { notasDoTitulo, pedeCadastro } from '../../../lib/notaFiscalMes.js';
import { useFinanceiroDaFicha } from '../../../hooks/useFinanceiroDaFicha.js';
import { JanelasDoFinanceiro } from './JanelasDoFinanceiro.jsx';

const SITUACAO = {
  aberto: { texto: 'Em aberto', classe: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300' },
  pago: { texto: 'Paga', classe: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  vencido: { texto: 'Vencida', classe: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  cancelado: { texto: 'Cancelada', classe: 'bg-slate-500/10 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300' },
};

const BOTAO = 'inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] font-semibold whitespace-nowrap transition outline-none focus-visible:anel-foco';
const BOTAO_CHEIO = cn(BOTAO, 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
const BOTAO_CONTORNO = cn(BOTAO, 'border border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45');
const BOTAO_FANTASMA = cn(BOTAO, 'text-muted-foreground hover:bg-muted hover:text-foreground');

function Total({ titulo, valor, linha, tom }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-[18px] py-4 shadow-card">
      <div className="text-[12.5px] text-muted-foreground">{titulo}</div>
      <div className={cn('num mt-1 font-display text-[26px] font-bold leading-tight', tom)}>{valor}</div>
      <div className="mt-0.5 text-[12.5px] text-muted-foreground">{linha}</div>
    </div>
  );
}

// O menu da linha em aberto, de quem vende. A janela abre depois de o menu
// fechar e devolver o foco ao botão (o MoreActionsMenu explica por quê).
function MenuDaParcela({ rotulo, pode, podeRenegociar, podeLink = false, onLink, onTrocar, onRenegociar, onCancelar }) {
  const depois = useRef(null);
  // Sem nenhuma ação liberada pelo perfil, o menu nem aparece.
  if (!podeLink && !pode.vencimento && !(podeRenegociar && pode.renegociar) && !pode.cancelar) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Mais ações da parcela ${rotulo}`}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco data-[state=open]:bg-muted"
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl"
        onCloseAutoFocus={() => {
          const run = depois.current;
          depois.current = null;
          if (run) setTimeout(run, 0);
        }}
      >
        {podeLink && (
          <DropdownMenuItem onSelect={() => { depois.current = onLink; }} className="cursor-pointer">
            <Link2 className="size-4" aria-hidden="true" /> Link para pagar
          </DropdownMenuItem>
        )}
        {pode.vencimento && (
          <DropdownMenuItem onSelect={() => { depois.current = onTrocar; }} className="cursor-pointer">
            <CalendarClock className="size-4" aria-hidden="true" /> Trocar vencimento
          </DropdownMenuItem>
        )}
        {podeRenegociar && pode.renegociar && (
          <DropdownMenuItem onSelect={() => { depois.current = onRenegociar; }} className="cursor-pointer">
            <Repeat className="size-4" aria-hidden="true" /> Renegociar
          </DropdownMenuItem>
        )}
        {pode.cancelar && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { depois.current = onCancelar; }} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">
              <XCircle className="size-4 text-rose-600 dark:text-rose-300" aria-hidden="true" /> Cancelar parcela
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TOM_DO_SELO = {
  azul: 'text-brand-700 dark:text-[#9FBCFF]',
  cinza: 'text-muted-foreground',
  vermelho: 'font-semibold text-rose-700 dark:text-rose-300',
};

// A nota da parcela paga: a situação dela ou, no cartão parcelado, quantas já
// saíram, que abre o Ver recebimento. A parcela sem nota fica com o traço.
function CelulaDaNota({ notas, hoje, nome, onPdf, onVer }) {
  if (!notas.length) return <span className="text-muted-foreground">—</span>;
  if (notas.length === 1) return <SeloDaNota nota={notas[0]} hoje={hoje} onAbrir={() => onPdf(notas[0])} />;
  const emitidas = notas.filter((n) => n.status === 'autorizada').length;
  return (
    <button type="button" onClick={onVer} className="num rounded-md text-[13px] font-semibold whitespace-nowrap text-brand-600 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
      {emitidas} de {notas[0].partes} notas<span className="sr-only"> emitidas da parcela {nome}, ver o recebimento</span>
    </button>
  );
}

// Um aviso por parcela paga cuja nota não saiu.
function NotaQueNaoSaiu({ nome, nota, ocupada, podeEmitir, onTentar }) {
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(nota.leadId);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-5 py-3.5 dark:border-amber-500/30 dark:bg-amber-500/10">
      <span className="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300"><AlertTriangle size={17} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-amber-900 dark:text-amber-200">A nota da parcela {nome}{nota.partes > 1 ? `, repasse ${nota.parte} de ${nota.partes},` : ''} não saiu</p>
        <p className="text-[12.5px] text-amber-900/80 dark:text-amber-200/80">{nota.erro?.mensagem || 'Tente de novo.'}</p>
      </div>
      {pedeCadastro(nota) && ficha && <AppLink to={`${ficha}/cadastro`} replace state={{ from: from ?? null }} className={BOTAO_CONTORNO}>Completar cadastro</AppLink>}
      {podeEmitir && <button type="button" aria-disabled={ocupada || undefined} onClick={() => { if (!ocupada) onTentar(); }} className={BOTAO_FANTASMA}>{ocupada ? 'Emitindo…' : 'Tentar de novo'}</button>}
    </div>
  );
}

function TabelaDeTitulos({ lista, hoje, comAcoes, pode, podeLink, primeiraColuna, registrar, abrir, notas, onPdf }) {
  const comNotas = notas != null;
  return (
    <div className="mt-2.5 overflow-x-auto overscroll-x-contain">
      <table className={cn('w-full border-collapse text-[13.5px]', comNotas ? 'min-w-[760px]' : 'min-w-[640px]')}>
        <thead>
          <tr className="text-left text-[12px] text-muted-foreground">
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">{primeiraColuna}</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Vencimento</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Valor</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Situação</th>
            {comNotas && <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Nota fiscal</th>}
            {comAcoes && <th scope="col" className="border-b border-border px-2.5 py-2"><span className="sr-only">Ação</span></th>}
          </tr>
        </thead>
        <tbody>
          {lista.map((t) => {
            const s = situacaoDoTitulo(t, hoje);
            const nota = notaDe(t, s, hoje);
            const devendo = s === 'aberto' || s === 'vencido';
            const nome = nomeDaLinha(t);
            const selo = seloDoLink(t.pagamentoLink, hoje);
            return (
              <tr key={t.id} data-situacao={s} className={cn('border-b border-border last:border-b-0', s === 'vencido' && 'bg-rose-500/[0.04]')}>
                <td className="px-2.5 py-[11px] font-medium">{nome}</td>
                <td className="num px-2.5 py-[11px]">{ddmmaaaa(t.vencimento)}</td>
                <td className="num px-2.5 py-[11px]">{brl(t.valorCentavos)}</td>
                <td className="px-2.5 py-[11px]">
                  <span className={cn('inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', SITUACAO[s].classe)}>
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                    {SITUACAO[s].texto}
                  </span>
                  {nota && <span className="ml-2 text-[12.5px] text-muted-foreground">{nota}</span>}
                  {selo && (
                    <span className={cn('mt-1 flex items-center gap-1 text-[12px]', TOM_DO_SELO[selo.tom])}>
                      <Link2 size={12} aria-hidden="true" />{selo.texto}
                    </span>
                  )}
                </td>
                {comNotas && (
                  <td className="px-2.5 py-[11px]">
                    <CelulaDaNota notas={s === 'pago' ? notasDoTitulo(notas, t.id) : []} hoje={hoje} nome={nome} onPdf={onPdf} onVer={() => abrir('ver', t.id)} />
                  </td>
                )}
                {comAcoes && (
                  <td className="px-2.5 py-[7px] text-right">
                    <div ref={registrar(t.id)} tabIndex={-1} data-acao-titulo={t.id} className="inline-flex items-center justify-end gap-1 rounded-lg outline-none">
                      {devendo && pode.receber && (
                        <button type="button" onClick={() => abrir('receber', t.id)} className={s === 'vencido' ? BOTAO_CHEIO : BOTAO_CONTORNO}>
                          Receber<span className="sr-only"> a parcela {nome}</span>
                        </button>
                      )}
                      {devendo && (
                        <MenuDaParcela
                          rotulo={nome}
                          pode={pode}
                          podeRenegociar={Boolean(t.contratoId)}
                          podeLink={podeLink}
                          onLink={() => abrir('link', t.id)}
                          onTrocar={() => abrir('trocar', t.id)}
                          onRenegociar={() => abrir('renegociar', t.id)}
                          onCancelar={() => abrir('cancelar', t.id)}
                        />
                      )}
                      {s === 'pago' && (
                        <button type="button" onClick={() => abrir('ver', t.id)} className={BOTAO_FANTASMA}>
                          Ver recebimento<span className="sr-only"> da parcela {nome}</span>
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// As regras moram no useFinanceiroDaFicha, que a STRONIX Gestão também usa.
export function FinanceiroTab({ erro = false, ...props }) {
  const financeiro = useFinanceiroDaFicha(props);
  const { titulos, hoje, pode, comAcoes, podeLink, contratoDe, abrir, registrar, novaRef, notas, abrirPdf, daNota, naoSairam, fit } = financeiro;

  if (erro) return <p role="alert" className="px-1 py-6 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler as parcelas. Recarregue a página.</p>;
  if (titulos == null) return <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as parcelas…</p>;

  const botaoNova = comAcoes && pode.cobranca && (
    <div className="flex justify-end">
      <button ref={novaRef} type="button" onClick={() => abrir('nova')} className={BOTAO_CONTORNO}>
        <Plus size={14} aria-hidden="true" className="mr-1" />Nova cobrança
      </button>
    </div>
  );
  // A key mantém a janela aberta quando a aba passa do aviso vazio para a tabela
  // (a primeira parcela chegando): sem ela, a janela era montada de novo e o
  // "Lançar e receber" perdia o Receber.
  // A key mantém a janela aberta quando a aba passa do aviso vazio para a tabela
  // (a primeira parcela chegando): sem ela, o "Lançar e receber" perdia o Receber.
  const janelas = <JanelasDoFinanceiro key="janelas" financeiro={financeiro} />;

  if (titulos.length === 0) {
    return (
      <div className="flex flex-col gap-3.5">
        {botaoNova}
        <FitDoAluno assinatura={fit.assinatura} casa={fit.casa} hoje={hoje} />
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">
          Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui.
        </div>
        {janelas}
      </div>
    );
  }

  const tot = totaisDoCliente(titulos, hoje);
  const porContrato = new Map();
  const avulsas = [];
  const doFit = [];
  for (const t of titulos) {
    if (ehFit(t)) { doFit.push(t); continue; }
    if (!t.contratoId) { avulsas.push(t); continue; }
    if (!porContrato.has(t.contratoId)) porContrato.set(t.contratoId, []);
    porContrato.get(t.contratoId).push(t);
  }
  const vendaDe = (id) => getSafeDateOrNull(contratoDe(id)?.createdAt) || getSafeDateOrNull(contratoDe(id)?.startsAt);
  const grupos = [...porContrato.entries()]
    .map(([id, lista]) => ({ id, contrato: contratoDe(id), venda: vendaDe(id), lista: lista.slice().sort(emOrdem) }))
    .sort((a, b) => (b.venda?.getTime() || 0) - (a.venda?.getTime() || 0));
  const tabela = { hoje, comAcoes, pode, podeLink, registrar, abrir, notas, onPdf: abrirPdf };

  return (
    <div className="flex flex-col gap-3.5">
      {botaoNova}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Total titulo="Em aberto" valor={brl(tot.aberto.centavos)} linha={plural(tot.aberto.qtd, 'parcela', 'parcelas')} />
        <Total
          titulo="Vencido"
          valor={brl(tot.vencido.centavos)}
          linha={tot.vencido.qtd ? `${plural(tot.vencido.qtd, 'parcela vencida', 'parcelas vencidas')}, desde ${ddmm(tot.vencido.desde)}` : 'Nada vencido'}
          tom={tot.vencido.qtd ? 'text-rose-700 dark:text-rose-300' : null}
        />
        <Total titulo="Pago" valor={brl(tot.pago.centavos)} linha={plural(tot.pago.qtd, 'parcela', 'parcelas')} tom="text-emerald-700 dark:text-emerald-300" />
      </div>

      {naoSairam.map(({ nome, nota }) => (
        <NotaQueNaoSaiu key={nota.id} nome={nome} nota={nota} ocupada={daNota.ocupadas.has(nota.id)} podeEmitir={pode.receber} onTentar={() => daNota.agir('tentar', nota)} />
      ))}

      {grupos.map((g) => {
        const parcelas = g.lista.filter((t) => !t.restanteDe).length;
        return (
          <section key={g.id} className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2.5">
              <h3 className="font-display text-[16px] font-bold leading-tight">
                {g.contrato?.planName || 'Contrato'}
                {g.contrato?.value != null ? ` · ${fmtBRL(g.contrato.value)} em ${plural(parcelas, 'parcela', 'parcelas')}` : ''}
              </h3>
              {g.venda && <span className="text-[12.5px] text-muted-foreground">Vendido em {g.venda.toLocaleDateString('pt-BR')}</span>}
            </div>
            <TabelaDeTitulos lista={g.lista} primeiraColuna="Parcela" {...tabela} />
          </section>
        );
      })}

      <FitDoAluno assinatura={fit.assinatura} casa={fit.casa} hoje={hoje} temPagamento={doFit.length > 0}>
        {doFit.length > 0 && <TabelaDeTitulos lista={doFit.slice().sort((a, b) => b.vencimento.localeCompare(a.vencimento))} primeiraColuna="Mensalidade" {...tabela} />}
      </FitDoAluno>

      {avulsas.length > 0 && (
        <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2.5">
            <h3 className="font-display text-[16px] font-bold leading-tight">Avulsas</h3>
            <span className="text-[12.5px] text-muted-foreground">Cobranças sem contrato</span>
          </div>
          <TabelaDeTitulos lista={avulsas.slice().sort(emOrdem)} primeiraColuna="Cobrança" {...tabela} />
        </section>
      )}

      {janelas}
    </div>
  );
}
