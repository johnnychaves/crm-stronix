// O card do contrato em destaque na aba Contratos, no desenho B que o Johnny
// escolheu em 24/12/2026: o plano, o botão principal e os três pontinhos, a
// vigência com a barra e tudo do contrato embaixo, sem clicar. Serve o contrato
// em uso, o agendado, o trancado e o fechado (vencido ou cancelado sem
// próximo), que só oferece a matrícula nova. Os botões vêm do heroActionsOf
// (lib/contractsTab.js) e os textos, do lib/contratoNaFicha.js.
// Mockup: https://claude.ai/artifact/EzfAKu1K39Brn5NbpNb5Sa
import { CalendarX2, PauseCircle, Play, PlayCircle, RefreshCw, Ticket, UserPlus } from 'lucide-react';
import { CONTRACT_STATUS } from '../../../lib/contracts.js';
import { CONTRACT_ORIGIN, HISTORY_STATUS } from '../../../lib/contractHistory.js';
import { fmtDia, fraseDaVigencia, origemDoContrato } from '../../../lib/contratoNaFicha.js';
import { fmtBRL } from '../../../lib/format.js';
import { cn } from '../../../lib/utils.js';
import { BOTAO_CHEIO, BOTAO_GRANDE } from '../../../views/financeiro/estilos.js';
import { CARTAO_CONTRATO, CONTRACT_TONE, LINK_BTN, LINK_BTN_DANGER } from './tone.js';
import { AdicionaisLinhas, Dado, StatusChip } from './shared.jsx';
import { ContratoMenu } from './ContratoMenu.jsx';

const PRINCIPAL = cn(BOTAO_CHEIO, BOTAO_GRANDE, 'flex-1 px-5 text-[15px] shadow-sm disabled:opacity-50 sm:flex-none');
const LARANJA = 'bg-[#C2410C] hover:bg-[#9A3412]';
const VISITA = 'bg-teal-700 hover:bg-teal-800';

export function ContractHeroCard({
  lead, hero, status, hasNext, closed = false, countdown, facts, vigencia, missed, actions, isReadOnly, loading, aviso = null, marcado = null, podeDesmarcar = true, encerra = null, podeDesfazerFim = true,
  modalidades = null, pagamento = null, trancamento = null, assinatura = null, freepassesLoading = false,
  onRenew, onEditContract, onContractAction, onActivate, onEnroll = null, onLaunchFreepass = null
}) {
  const transferido = status === CONTRACT_STATUS.CANCELADO && Boolean(hero?.transferidoPara);
  const tone = CONTRACT_TONE[transferido ? HISTORY_STATUS.TRANSFERIDO : status] || CONTRACT_TONE[CONTRACT_STATUS.ATIVO];
  const pct = vigencia?.elapsedPct ?? 0;
  const { frase, apoio } = fraseDaVigencia({ contrato: hero, status, facts, countdown, pct });
  const closedBy = facts.closedBy || lead.consultantName;
  const origem = origemDoContrato(facts.origin);
  const recebido = facts.origin?.kind === CONTRACT_ORIGIN.TRANSFERENCIA;
  const fimRotulo = status === CONTRACT_STATUS.VENCIDO ? 'Venceu' : status === CONTRACT_STATUS.CANCELADO ? 'Iria até' : 'Vence';
  // Sem botão principal, os pontinhos ficam ao lado do nome também no celular.
  const temBotao = closed || Boolean(actions.primary);
  const menu = [
    ...actions.actions.map((a) => ({ id: a, onSelect: a === 'corrigir' ? () => onEditContract(hero) : () => onContractAction(a, hero) })),
    ...(assinatura ? [{ id: 'assinatura', onSelect: assinatura.onAbrir }] : []),
  ];

  // As colunas quebram pela largura do card (@container), não da tela: na
  // ficha, o menu e o recuo comem 136 px.
  return (
    <section className={cn(CARTAO_CONTRATO, '@container overflow-hidden')}>
      <div className="p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className={cn('min-w-0', !temBotao && 'flex-1 basis-0')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h3 className="min-w-0 font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] [overflow-wrap:anywhere]">{facts.planName || 'Plano'}</h3>
              {/* Com próximo, o selo diz "Em uso", em verde, seja qual for a situação de hoje. */}
              <StatusChip status={hasNext ? HISTORY_STATUS.EM_USO : transferido ? HISTORY_STATUS.TRANSFERIDO : status} />
            </div>
            <p className="num mt-1 text-[14.5px] text-muted-foreground">{`${facts.months ? `${facts.months === 1 ? '1 mês' : `${facts.months} meses`}, ` : ''}contrato ${facts.shortId}`}</p>
            <AdicionaisLinhas adicionais={facts.adicionais} className="mt-1" />
          </div>
          {!isReadOnly && (
            <div className={cn('flex flex-wrap items-center gap-2', temBotao && 'w-full sm:w-auto')}>
              {closed ? (
                <>
                  {onLaunchFreepass && <button type="button" onClick={onLaunchFreepass} disabled={loading || freepassesLoading} className={cn(PRINCIPAL, VISITA)}><Ticket size={17} aria-hidden="true" />Lançar freepass</button>}
                  {onEnroll && <button type="button" onClick={onEnroll} disabled={loading} className={cn(PRINCIPAL, LARANJA)}><UserPlus size={17} aria-hidden="true" />Nova matrícula</button>}
                </>
              ) : (
                <>
                  {actions.primary === 'renovar' && <button type="button" onClick={onRenew} disabled={loading} className={PRINCIPAL}><RefreshCw size={17} aria-hidden="true" />Renovar contrato</button>}
                  {actions.primary === 'reativar' && <button type="button" onClick={() => onContractAction('reativar', hero)} disabled={loading} className={PRINCIPAL}><PlayCircle size={17} aria-hidden="true" />{hero?.voltaDia ? 'Reativar agora' : 'Reativar contrato'}</button>}
                  {actions.primary === 'ativar' && <button type="button" onClick={() => onActivate(hero)} disabled={loading} className={PRINCIPAL}><Play size={16} aria-hidden="true" />Ativar agora</button>}
                  <ContratoMenu itens={menu} disabled={loading} />
                </>
              )}
            </div>
          )}
        </div>

        <div className="mt-6">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <p className="num font-display text-[34px] font-semibold leading-tight tracking-[-0.035em]">{frase}</p>
            {apoio && <p className="num text-[14.5px] text-muted-foreground">{apoio}</p>}
          </div>
          {/* O que resta de trancamento está nos dados; aqui, só quando passou do limite. */}
          {aviso?.alerta && <p className="num mt-1 text-[14px] font-medium text-amber-700 dark:text-amber-300">{aviso.texto}</p>}
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.08]" aria-hidden="true">
            <div className={cn('h-full rounded-full', tone.fill)} style={{ width: `${pct}%` }} />
          </div>
          <div className="num mt-2 flex flex-wrap justify-between gap-x-4 text-[13.5px] text-muted-foreground">
            <span>Início <b className="font-semibold text-foreground">{fmtDia(facts.start)}</b></span>
            <span>{fimRotulo} <b className="font-semibold text-foreground">{fmtDia(hero.endsAt)}</b></span>
          </div>
        </div>

        <dl className="mt-7 grid grid-cols-1 gap-x-6 gap-y-6 border-t border-border pt-6 @xs:grid-cols-2 @3xl:grid-cols-4">
          <Dado rotulo="Valor do contrato" apoio={facts.monthly != null ? `${fmtBRL(facts.monthly)} por mês` : null}>{recebido ? 'Sem valor' : facts.value != null ? fmtBRL(facts.value) : '—'}</Dado>
          <Dado rotulo="Desconto" apoio={facts.discount > 0.005 ? [facts.discountReason, facts.listValue > 0 && `tabela ${fmtBRL(facts.listValue)}`].filter(Boolean).join(', ') : null}>{facts.discount > 0.005 ? fmtBRL(facts.discount) : 'Sem desconto'}</Dado>
          {pagamento && <Dado rotulo="Pagamento" apoio={pagamento.apoio} alerta={pagamento.alerta}>{pagamento.texto}</Dado>}
          {assinatura && (
            <Dado rotulo="Assinatura" alerta={assinatura.selo?.tom !== 'ok'} apoio={assinatura.selo?.mudou ? 'o contrato mudou depois' : assinatura.selo?.pendenteNovo ? 'versão nova esperando' : null}>
              <button type="button" onClick={assinatura.onAbrir} className="rounded text-left text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-[#9FBCFF]">{assinatura.selo?.texto || 'Não enviado'}</button>
            </Dado>
          )}
          {modalidades && <Dado rotulo="Modalidades" apoio={modalidades.semana}>{modalidades.nomes}</Dado>}
          {trancamento && <Dado rotulo="Trancamento" apoio={trancamento.apoio}>{trancamento.texto}</Dado>}
          <Dado rotulo="Origem" apoio={origem.apoio}>{origem.texto}</Dado>
          <Dado rotulo="Fechado por" apoio={facts.closedAt ? `em ${fmtDia(facts.closedAt)}` : null}>{closedBy || 'Não informado'}</Dado>
        </dl>
      </div>

      {/* O trancamento marcado para uma data futura (spec 2026-12-04-trancamento). */}
      {marcado && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-yellow-500/10 px-5 py-3 sm:px-7">
          <PauseCircle size={16} className="flex-none text-yellow-800 dark:text-yellow-300" aria-hidden="true" />
          <span className="num min-w-0 flex-1 text-[14px] text-yellow-900 dark:text-yellow-200">{marcado.texto}</span>
          {!isReadOnly && podeDesmarcar && (
            <button type="button" onClick={() => onContractAction('desmarcar', hero)} disabled={loading} className={LINK_BTN_DANGER}>Desmarcar</button>
          )}
        </div>
      )}
      {/* O encerramento programado do contrato recorrente (EncerrarRecorrenteModal). */}
      {encerra && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-amber-500/10 px-5 py-3 sm:px-7">
          <CalendarX2 size={16} className="flex-none text-amber-800 dark:text-amber-300" aria-hidden="true" />
          <span className="num min-w-0 flex-1 text-[14px] text-amber-900 dark:text-amber-200">{encerra}</span>
          {!isReadOnly && podeDesfazerFim && (
            <button type="button" onClick={() => onContractAction('desfazerSaida', hero)} disabled={loading} className={LINK_BTN}>Desfazer</button>
          )}
        </div>
      )}
      {(missed || closed) && (
        <p className={cn('border-t border-border bg-slate-50 px-5 py-3 text-[14px] dark:bg-white/[0.03] sm:px-7', missed ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')}>
          {missed || (transferido ? 'Os dias que restavam foram para outra pessoa.' : status === CONTRACT_STATUS.CANCELADO ? `Interrompido a ${pct}% da vigência.` : 'O cliente conta como inativo até renovar.')}
        </p>
      )}
    </section>
  );
}
