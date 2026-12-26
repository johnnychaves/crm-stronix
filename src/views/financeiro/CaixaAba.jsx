// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"; a taxa e o líquido, spec 2026-12-01-financeiro-c, Parte 3): a barra e as linhas
// por forma, o total, quanto cada pessoa recebeu e a lista dos recebimentos.
// O dia anda pelas setas e nunca passa de hoje. O CaixaResumo é o cartão que
// a aba Cobrar mostra ao lado da fila, compacto. Só relatório: não há
// fechamento nem trava do dia.
// Quem vê o Contas a pagar vê também o que saiu, o saldo e as duas pontas na
// mesma lista (`saidas`); para os outros a aba é só dos recebimentos.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, ddmmaaaa, descricaoDoTitulo, plural, reaisComSinal, somarDias } from '../../lib/financeiro/telaFinanceiro.js';
import { totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';
import { ehFit } from '../../lib/financeiro/fit.js';
import { taxaRegistrada } from '../../lib/financeiro/taxa.js';
import { ehCartao } from '../../lib/financeiro/recebimento.js';
import { rotuloDaParcela, saiuDaConta } from '../../lib/contasPagar/contas.js';
import { movimentosDoDia, saldoDoDia } from '../../lib/contasPagar/caixa.js';
import { CARTAO, COR_DA_FORMA, SETA } from './estilos.js';

const hora = (quando) => getSafeDateOrNull(quando)?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) || '';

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

const PONTO = 'size-2 flex-none rounded-full';

function LinhasPorForma({ linhas }) {
  return linhas.map((f) => (
    <li key={f.forma} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
      <span className="flex items-center gap-2"><span aria-hidden="true" className={cn(PONTO, COR_DA_FORMA[f.forma] || 'bg-slate-400')} />{f.forma}</span>
      <span className="num font-semibold">{reaisComSinal(f.totalCentavos)}</span>
    </li>
  ));
}

function CartaoDoCaixa({ titulo, children }) {
  return (
    <section aria-label={titulo} className={cn(CARTAO, 'p-5')}>
      <h3 className="font-display text-[15px] font-bold">{titulo}</h3>
      {children}
    </section>
  );
}

const Recado = ({ ruim, children }) => <p className={cn('mt-3 text-[13px]', ruim ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{children}</p>;

function SaidasResumo({ saidas, erro }) {
  return (
    <CartaoDoCaixa titulo="Saídas">
      {!saidas && <Recado ruim={erro}>{erro ? 'Não deu para ler as contas pagas. Recarregue a página.' : 'Carregando as saídas…'}</Recado>}
      {saidas && !saidas.contas.length && <Recado>Nenhuma conta paga neste dia.</Recado>}
      {saidas?.contas.length > 0 && (
        <ul className="mt-3 flex flex-col">
          <LinhasPorForma linhas={saidas.porForma} />
          <li className="mt-1 flex justify-between border-t border-border pt-2 text-[13.5px] font-semibold"><span>Total</span><span className="num">{brl(saidas.totalCentavos)}</span></li>
        </ul>
      )}
    </CartaoDoCaixa>
  );
}

function SaldoResumo({ caixa, saidas, porque, erro }) {
  const saldo = caixa && saidas && !porque ? saldoDoDia(caixa, saidas) : null;
  return (
    <CartaoDoCaixa titulo="Saldo das contas lançadas">
      {porque && <Recado>{porque}</Recado>}
      {!porque && !saldo && <Recado>{erro ? 'Sem as duas pontas, não dá para dizer o saldo.' : 'Carregando o saldo…'}</Recado>}
      {saldo && (
        <>
          <p data-slot="saldo" className={cn('num mt-2 font-display text-[26px] font-bold tracking-tight', saldo.totalCentavos < 0 && 'text-rose-700 dark:text-rose-300')}>{reaisComSinal(saldo.totalCentavos)}</p>
          {saldo.porForma.length > 0 && <ul className="mt-2 flex flex-col"><LinhasPorForma linhas={saldo.porForma} /></ul>}
          <p className="mt-2 text-[12.5px] text-muted-foreground">
            O que entrou, já sem a taxa do cartão, menos as contas pagas. Não é o saldo do banco.
            {saldo.parcial && ` Falta a taxa de ${plural(caixa.semTaxa, 'recebimento', 'recebimentos')}.`}
          </p>
        </>
      )}
    </CartaoDoCaixa>
  );
}

const CELULA = 'px-2.5 py-2.5';

function LinhaDoRecebimento({ t, nome, contratosById, comSinal }) {
  return (
    <tr className="border-b border-border last:border-b-0">
      <td className="num px-5 py-2.5 text-muted-foreground">{hora(t.recebimento?.registradoEm)}</td>
      <td className={CELULA}>
        <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
      </td>
      <td className={cn(CELULA, 'text-muted-foreground')}>{descricaoDoTitulo(t, contratosById)}</td>
      <td className={CELULA}>
        {t.recebimento?.forma}
        {!ehFit(t) && <CodigosDoCartao r={t.recebimento} />}
      </td>
      <td className="num px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">{comSinal && '+ '}{brl(totalRecebidoCentavos(t.recebimento))}</td>
      <td className="num px-2.5 py-2.5 text-right text-muted-foreground">
        {taxaRegistrada(t.recebimento) ? brl(t.recebimento.taxaCentavos) : <span data-slot="sem-taxa" className="text-[12px]">sem taxa registrada</span>}
      </td>
      <td className="px-5 py-2.5 text-muted-foreground">{t.recebimento?.porNome || '—'}</td>
    </tr>
  );
}

function LinhaDaSaida({ conta }) {
  const parcela = rotuloDaParcela(conta);
  return (
    <tr data-slot="saida" className="border-b border-border last:border-b-0">
      <td className="num px-5 py-2.5 text-muted-foreground">{hora(conta.pagamento.registradoEm)}</td>
      <td className={cn(CELULA, 'font-semibold')}>{conta.fornecedorNome || conta.descricao}</td>
      <td className={cn(CELULA, 'text-muted-foreground')}>{[conta.fornecedorNome ? conta.descricao : 'Conta paga', parcela && `parcela ${parcela}`].filter(Boolean).join(' · ')}</td>
      <td className={CELULA}>{conta.pagamento.forma}</td>
      <td className="num px-2.5 py-2.5 text-right font-semibold whitespace-nowrap text-rose-700 dark:text-rose-300">− {brl(saiuDaConta(conta))}</td>
      <td className="px-2.5 py-2.5 text-right text-muted-foreground">—</td>
      <td className="px-5 py-2.5 text-muted-foreground">{conta.pagamento.porNome || '—'}</td>
    </tr>
  );
}

const TITULO = 'border-b border-border px-2.5 py-2 font-semibold';

// `saidas` é { resumo, erro } para quem vê o Contas a pagar; `porque` diz por que
// não há saldo, quando a pessoa não está vendo todos os recebimentos.
export function CaixaAba({ caixa, erro = false, dia, hoje, onDia, leadsById, contratosById, saidas = null, porque = '' }) {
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
  const movimentos = caixa ? movimentosDoDia(caixa, saidas?.resumo || { contas: [] }) : [];
  return (
    <div className="flex flex-col gap-4">
      {saidas ? (
        <>
          <div className="flex justify-end">{setas}</div>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
            <CaixaResumo caixa={caixa} erro={erro} titulo="Entradas" />
            <SaidasResumo saidas={saidas.resumo} erro={saidas.erro} />
            <SaldoResumo caixa={caixa} saidas={saidas.resumo} porque={porque} erro={erro || saidas.erro} />
          </div>
        </>
      ) : <CaixaResumo caixa={caixa} erro={erro} titulo="Caixa do dia" acoes={setas} />}
      {movimentos.length > 0 && (
        <section className={cn(CARTAO, 'overflow-hidden')}>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
              <caption className="sr-only">{saidas ? 'Entradas e saídas' : 'Recebimentos'} de {ddmmaaaa(dia)}</caption>
              <thead>
                <tr className="text-left text-[12px] text-muted-foreground">
                  <th scope="col" className={cn(TITULO, 'px-5')}>Hora</th>
                  <th scope="col" className={TITULO}>{saidas ? 'Quem' : 'Cliente'}</th>
                  <th scope="col" className={TITULO}>{saidas ? 'O quê' : 'Parcela'}</th>
                  <th scope="col" className={TITULO}>Forma</th>
                  <th scope="col" className={cn(TITULO, 'text-right')}>Valor</th>
                  <th scope="col" className={cn(TITULO, 'text-right')}>Taxa</th>
                  <th scope="col" className={cn(TITULO, 'px-5')}>{saidas ? 'Registrou' : 'Recebeu'}</th>
                </tr>
              </thead>
              <tbody>
                {movimentos.map((m) => (m.conta
                  ? <LinhaDaSaida key={m.id} conta={m.conta} />
                  : <LinhaDoRecebimento key={m.id} t={m.titulo} nome={leadsById.get(m.titulo.leadId)?.name || 'Cliente'} contratosById={contratosById} comSinal={Boolean(saidas)} />))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
