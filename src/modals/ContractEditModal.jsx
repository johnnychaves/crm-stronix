import { useMemo, useState } from 'react';
import { Calendar, DollarSign, Pencil } from 'lucide-react';
import { buildContractEdit, correctionMovesStart, correctionNeedsReason, editListValueOf, planPartOf, renewalStartProblem } from '../lib/contracts.js';
import { adicionalLinha, adicionaisDoContrato, adicionaisOferecidos } from '../lib/adicionais.js';
import { planModalityIds } from '../lib/planos.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import { calendarDaysBetween, fromDateInputValue, getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { fmtBRL, lerValorMensal, parseValorBRL, valorToInput } from '../lib/format.js';
import { DISCOUNT_REASONS } from '../lib/renewal.js';
import { cn } from '../lib/utils.js';
import { fraseDaCorrecao, mudaAlgo, parcelasDaCorrecao } from '../lib/financeiro/correcao.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Field, StyledInput, StyledSelect } from '../components/ui/Field.jsx';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog.jsx';
import { AdicionalBloco } from './AdicionalBloco.jsx';

// Correção de um contrato já gravado. Existe porque errar o valor ou a data
// era irreversível: a única saída era cancelar e refazer, o que sujava a
// corrente do histórico e contava uma renovação a mais.
//
// NÃO é renovação nem matrícula: não cria contrato, não mexe nos marcos de
// renovação e não recarimba a conversão. Só conserta o registro. O desconto é
// recalculado junto, e valor abaixo da tabela pede o motivo, como na matrícula.

function ContractEditModal({ lead, appUser, db, contract, titulos = null, titulosCarregando = false, titulosErro = false, onClose, onDone }) {
  const toast = useToast();
  const { planos, contratos, adicionais: catalogoAdicionais } = useGeneralConfig();
  // Os adicionais de modalidade só existem com o Stronix 2.0.
  const stronix2 = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  // O contrato que esta renovação renova: corrigir o início pode mudar o fim
  // dele (buildContractEdit).
  const previous = contract?.renewedFromId
    ? (contratos || []).find(c => c.id === contract.renewedFromId) || null
    : null;

  // O plano do contrato pode ter saído do catálogo: ele continua na lista
  // para a correção não trocar o plano sem querer.
  const options = useMemo(() => {
    const ativos = (planos || [])
      .filter(p => p.active !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    if (contract?.planId && !ativos.some(p => p.id === contract.planId)) {
      return [...ativos, {
        id: contract.planId,
        name: `${contract.planName || 'Plano'} (fora do catálogo)`,
        value: editListValueOf(contract, { id: contract.planId }) || planPartOf(contract),
        durationMonths: contract.durationMonths,
        // Objeto sintético, sem a lista de adicionais aceitos: não dá para dizer que ele não aceita.
        foraDoCatalogo: true
      }];
    }
    return ativos;
  }, [planos, contract]);

  const [planId, setPlanId] = useState(contract?.planId || options[0]?.id || '');
  // O valor é o da parte do PLANO: o contrato grava o total, e o adicional se soma por dentro.
  const [value, setValue] = useState(valorToInput(planPartOf(contract)));
  // Os adicionais incluídos: id -> o texto do campo "Valor por mês". Começam com os do contrato.
  const [adicionaisSel, setAdicionaisSel] = useState(() => Object.fromEntries(
    (stronix2 ? adicionaisDoContrato(contract) : []).map((l) => [l.id, valorToInput(l.valorMensal)])
  ));
  const [startStr, setStartStr] = useState(toDateInputValue(getSafeDateOrNull(contract?.startsAt) || new Date()));
  const [reason, setReason] = useState(contract?.discountReason || null);
  const [submitting, setSubmitting] = useState(false);
  const [vencNova, setVencNova] = useState(() => hojeEmBrasilia());

  const plan = options.find(p => p.id === planId) || null;
  const startsAt = fromDateInputValue(startStr);
  const numericValue = parseValorBRL(value);
  // A tabela que vale na correção (editListValueOf): a do contrato quando o
  // plano não muda. Valor abaixo dela é desconto e pede motivo.
  const listValue = plan ? editListValueOf(contract, plan) : 0;
  const hasDiscount = listValue > 0 && Number.isFinite(numericValue) && listValue - numericValue > 0.005;

  // Os adicionais: os do contrato (com a tabela gravada) e os que o plano aceita e
  // ainda não estão nele. O que o plano não aceita fica marcado, com aviso: quem
  // tira é o consultor.
  const noContrato = stronix2 ? adicionaisDoContrato(contract) : [];
  const meses = Number(plan?.durationMonths) || Number(contract?.durationMonths) || 0;
  const aceitosDoPlano = new Set(Array.isArray(plan?.adicionaisAceitos) ? plan.adicionaisAceitos : []);
  const modalidadesDoPlano = new Set(planModalityIds(plan));
  // A modalidade do adicional já está no plano escolhido: cobraria a modalidade em dobro.
  const jaNoPlano = (l) => modalidadesDoPlano.has(l.modalidadeId);
  const planoAceita = (l) => aceitosDoPlano.has(l.id) && !modalidadesDoPlano.has(l.modalidadeId);
  const novos = stronix2 && plan
    ? adicionaisOferecidos({ plano: plan, catalogo: catalogoAdicionais }).filter((a) => !noContrato.some((l) => l.id === a.id))
    : [];
  const itensAdicional = [
    ...noContrato.filter((l) => adicionaisSel[l.id] != null || planoAceita(l)).map((l) => ({
      id: l.id, nome: l.nome, tabela: l.valorMensalTabela, valor: adicionaisSel[l.id] ?? null,
      aviso: adicionaisSel[l.id] == null ? null
        : jaNoPlano(l) ? `${l.nome} já está incluída neste plano. Tire o adicional para seguir.`
          : !planoAceita(l) && !plan?.foraDoCatalogo ? `Este plano não aceita ${l.nome}. Tire se ele não vale mais.` : null
    })),
    ...novos.map((a) => ({ id: a.id, nome: a.name, tabela: a.valorMensal, valor: adicionaisSel[a.id] ?? null }))
  ];
  const valorDoAdicional = (id) => lerValorMensal(adicionaisSel[id]);
  // O que impede o salvar, dito no rodapé: modalidade em dobro ou valor do adicional inválido.
  const bloqueio = itensAdicional.find((i) => i.valor != null && jaNoPlano(noContrato.find((l) => l.id === i.id) || {}))?.aviso
    || (itensAdicional.some((i) => i.valor != null && lerValorMensal(i.valor) == null) ? 'Informe o valor por mês do adicional.' : null);
  const adicionalInvalido = itensAdicional.some((i) => i.valor != null && valorDoAdicional(i.id) == null);
  // As linhas que o builder recebe: a cópia gravada (com a tabela da venda) ou a linha nova do catálogo.
  const linhasAdicional = itensAdicional.filter((i) => i.valor != null && valorDoAdicional(i.id) != null).map((i) => {
    const antigo = noContrato.find((l) => l.id === i.id);
    if (antigo) return { id: antigo.id, nome: antigo.nome, modalidadeId: antigo.modalidadeId, valorMensalTabela: antigo.valorMensalTabela, valorMensal: valorDoAdicional(i.id) };
    return adicionalLinha({ adicional: novos.find((a) => a.id === i.id), meses, valorMensal: valorDoAdicional(i.id) });
  });
  const lista = stronix2 ? linhasAdicional : undefined;
  // Preço de adicional trocado pede o motivo mesmo sem desconto no total.
  const precoMudou = stronix2 && correctionNeedsReason({ contract, plan, value: numericValue, hasDiscount: false, adicionais: linhasAdicional });
  const pedeMotivo = hasDiscount || precoMudou;
  const discountReason = pedeMotivo ? reason : null;
  const needsReason = correctionNeedsReason({ contract, plan, value: numericValue, hasDiscount, adicionais: lista });

  // A renovação começa no mínimo dois dias depois do início do contrato que ela
  // renova. A regra só confere um início novo (correctionMovesStart): corrigir
  // o valor ou o plano de uma renovação antiga, que começou colada no contrato
  // renovado, precisa passar. Sem o status: a trava do trancado é para renovar,
  // não para corrigir. E sem a dica de usar o Corrigir, que é esta tela
  // (correcting).
  const startProblem = previous && startsAt && correctionMovesStart(contract, startsAt)
    ? renewalStartProblem({ startsAt: previous.startsAt || previous.createdAt }, startsAt, { correcting: true })
    : null;
  // `lead` vai junto: o builder só grava o resumo do lead (currentContract*)
  // quando este é o último contrato.
  const preview = plan && startsAt
    ? buildContractEdit({ contract, plan, value: numericValue, startsAt, discountReason, previous, lead, adicionais: lista })
    : null;
  // O Corrigir refaz as parcelas em aberto quando o total muda (Financeiro B).
  const contratoId = contract?.id ?? lead?.currentContractId;
  const novoTotal = preview?.contractPatch?.value;
  // Contrato sem valor gravado (importado da Next Fit) não tem total antigo para
  // comparar: a conta jogaria o valor inteiro nas parcelas em aberto.
  const correcao = stronix2 && Number.isFinite(novoTotal) && Number(contract?.value) > 0
    ? parcelasDaCorrecao({
      titulos,
      contratoId,
      totalAntigoCentavos: Math.round((Number(contract?.value) || 0) * 100),
      totalNovoCentavos: Math.round(novoTotal * 100),
    })
    : null;
  const mostraParcelas = Boolean(correcao && (mudaAlgo(correcao) || correcao.pagoAMaisCentavos > 0));
  // Sem as parcelas carregadas, a correção gravaria o total novo sem refazê-las.
  const carregandoParcelas = stronix2 && titulosCarregando;
  const hoje = hojeEmBrasilia();
  // O que impede o salvar, dito no rodapé.
  // A leitura que falhou também segura (titulos fica null), com o aviso certo.
  const rodape = bloqueio || (carregandoParcelas ? (titulosErro ? 'Não deu para ler as parcelas. Recarregue a página.' : 'Carregando as parcelas…') : null);
  const novoFim = getSafeDateOrNull(preview?.contractPatch?.endsAt);
  const fimAtual = getSafeDateOrNull(contract?.endsAt);
  // O fim de antes ("era ...") só aparece quando o dia muda. O campo de data dá
  // a meia-noite, e o fim gravado pode ter hora: comparar o instante mostraria
  // a mesma data duas vezes.
  const fimMudou = Boolean(fimAtual && novoFim && calendarDaysBetween(fimAtual, novoFim) !== 0);
  const pausedDaysTotal = Number(contract?.pausedDaysTotal) || 0;
  // O que a correção faz com o fim do contrato anterior: encurta (a marca de
  // quem encurtou fica) ou devolve o fim original (a marca sai).
  const anteriorFim = getSafeDateOrNull(preview?.previousPatch?.endsAt);
  const anteriorVolta = Boolean(anteriorFim && !preview.previousPatch.shortenedById);

  const onChangePlan = (id) => {
    setPlanId(id);
    const p = options.find(x => x.id === id);
    if (!p) return;
    // Voltar ao plano do contrato devolve o valor gravado: o preço de hoje do
    // catálogo pode ter sido reajustado depois da venda.
    setValue(valorToInput(id === contract?.planId ? planPartOf(contract) : p.value));
  };

  const handleClose = (open) => { if (!open && !submitting) onClose && onClose(); };

  const handleConfirm = async () => {
    if (!plan) { toast.warning('Selecione um plano.'); return; }
    if (!startsAt) { toast.warning('Informe a data de início.'); return; }
    if (!Number.isFinite(numericValue) || numericValue < 0) { toast.warning('Informe um valor válido.'); return; }
    if (needsReason && !reason) { toast.warning(hasDiscount ? 'Escolha o motivo do desconto.' : 'Escolha o motivo do preço do adicional.'); return; }
    if (adicionalInvalido) { toast.warning('Informe o valor por mês do adicional.'); return; }
    if (startProblem) { toast.warning(startProblem); return; }
    if (rodape) { toast.warning(rodape); return; }
    if (correcao?.criar && !/^\d{4}-\d{2}-\d{2}$/.test(vencNova)) { toast.warning('Informe o vencimento da parcela nova.'); return; }
    if (correcao?.criar && vencNova < hoje) { toast.warning('O vencimento da parcela nova não pode ser antes de hoje.'); return; }

    setSubmitting(true);
    try {
      const built = buildContractEdit({ contract, plan, value: numericValue, startsAt, discountReason, previous, lead, adicionais: lista });
      // O fim novo do contrato anterior vai no mesmo batch. O id gravado é o do
      // contrato recebido; o do resumo do lead só vale sem contrato (legado).
      const frase = correcao ? fraseDaCorrecao(correcao, { vencimento: vencNova }) : '';
      await commitContractPatch({
        db,
        lead,
        appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: frase ? `${built.interactionText} ${frase}` : built.interactionText,
        linkedContractId: built.previousPatch ? previous.id : null,
        linkedContractPatch: built.previousPatch || null,
        titulosCorrigidos: correcao?.atualizar || [],
        titulosCanceladosPorCorrecao: (correcao?.cancelar || []).map((t) => t.id),
        tituloNovo: correcao?.criar
          ? { contratoId, leadId: lead.id, valorCentavos: correcao.criar.valorCentavos, ordem: correcao.criar.ordem, vencimento: vencNova }
          : null,
        registro: { acao: 'corrigir', contract: contract || null, linkedContract: previous || null, motivo: discountReason || null, parcelas: correcao?.cancelar || [] }
      });
      toast.success('Contrato corrigido.');
      onDone && onDone();
    } catch (e) {
      // A correção que baixa as parcelas em aberto é desconto: só quem tem a permissão (contractsWrites.js).
      if (e?.code === 'desconto') {
        toast.error(e.message);
        return;
      }
      if (e?.code === 'permission-denied' && mudaAlgo(correcao)) {
        toast.error('As parcelas mudaram. Feche e abra de novo.');
        return;
      }
      console.error('Erro ao corrigir contrato:', e);
      toast.error('Não foi possível salvar. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={handleClose}>
      <DialogContent
        overlayClassName="z-[210]"
        className="z-[210] max-w-[520px] gap-0 p-0 block overflow-hidden rounded-2xl border-border"
      >
        <div className="flex items-start gap-3.5 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-white/[0.06]">
          <span className="size-10 flex-none rounded-xl grid place-items-center bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
            <Pencil size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-[18px] font-bold tracking-tight">Corrigir contrato</DialogTitle>
            <div className="num text-[12.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {lead?.name || 'Cliente'} · #{String(contract?.id || lead?.currentContractId || '').slice(0, 8).toUpperCase()}
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-3.5">
          <Field label="Plano">
            <StyledSelect value={planId} onChange={e => onChangePlan(e.target.value)}>
              {options.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} · {fmtBRL(p.value)} · {Number(p.durationMonths) || 0}m
                </option>
              ))}
            </StyledSelect>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={linhasAdicional.length ? 'Valor do plano (R$)' : 'Valor (R$)'} hint={plan && listValue !== numericValue ? `${plan.id === contract?.planId && listValue !== Number(plan.value) ? 'Tabela na venda' : 'Tabela'}: ${fmtBRL(listValue)}` : undefined}>
              <StyledInput
                type="text"
                inputMode="decimal"
                icon={<DollarSign size={14} />}
                value={value}
                onChange={e => setValue(e.target.value)}
              />
            </Field>
            <Field label="Início">
              <StyledInput
                type="date"
                icon={<Calendar size={14} />}
                value={startStr}
                onChange={e => setStartStr(e.target.value)}
              />
            </Field>
          </div>

          <AdicionalBloco
            itens={itensAdicional}
            meses={meses}
            fallbackSelector='[role="dialog"] select'
            onIncluir={(id) => setAdicionaisSel((a) => ({ ...a, [id]: valorToInput(itensAdicional.find((x) => x.id === id)?.tabela) }))}
            onValor={(id, texto) => setAdicionaisSel((a) => ({ ...a, [id]: texto }))}
            onTirar={(id) => setAdicionaisSel((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== id)))}
          />

          {linhasAdicional.length > 0 && Number.isFinite(preview?.contractPatch?.value) && (
            <p data-slot="adicional-total" className="num text-[12.5px] text-muted-foreground">
              Plano {fmtBRL(numericValue)} + adicional {fmtBRL(preview.contractPatch.value - numericValue)} = total do contrato {fmtBRL(preview.contractPatch.value)}.
            </p>
          )}

          {pedeMotivo && (
            <Field label={hasDiscount ? 'Motivo do desconto' : 'Motivo do preço do adicional'}>
              <div className="flex flex-wrap gap-1.5">
                {DISCOUNT_REASONS.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      'h-[29px] px-[11px] rounded-lg border-[1.5px] text-[12px] font-semibold whitespace-nowrap transition',
                      r === reason
                        ? 'border-brand-600 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                        : 'border-border bg-card text-slate-600 dark:text-slate-300 hover:border-brand-200 dark:hover:border-brand-500/45'
                    )}
                  >{r}</button>
                ))}
              </div>
            </Field>
          )}

          {mostraParcelas && (
            <div data-slot="parcelas-correcao" className="rounded-[10px] border border-border px-3 py-2.5 flex flex-col gap-1.5">
              <p className="text-[12px] font-semibold text-foreground">Parcelas em aberto</p>
              {correcao.atualizar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-foreground">{fmtBRL(t.para / 100)}</b></span>
                </div>
              ))}
              {correcao.cancelar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-rose-700 dark:text-rose-300">Cancelada</b></span>
                </div>
              ))}
              {correcao.criar && (
                <div className="num flex items-center justify-between gap-3 text-[12px]">
                  <label className="flex items-center gap-2 text-muted-foreground">
                    Nova, vence em
                    <input
                      type="date"
                      aria-label="Vencimento da parcela nova"
                      value={vencNova}
                      min={hoje}
                      onChange={(e) => setVencNova(e.target.value)}
                      className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
                    />
                  </label>
                  <b className="text-foreground">{fmtBRL(correcao.criar.valorCentavos / 100)}</b>
                </div>
              )}
              {correcao.pagoAMaisCentavos > 0 && (
                <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-300 text-pretty">
                  O cliente já pagou {fmtBRL(correcao.pagoAMaisCentavos / 100)} a mais que o novo total. A devolução é feita por fora.
                </p>
              )}
            </div>
          )}

          {startProblem && (
            <p className="rounded-[10px] border border-rose-300/60 bg-rose-500/[0.07] dark:border-rose-500/40 dark:bg-rose-500/10 px-3 py-2.5 text-[12px] font-semibold text-rose-700 dark:text-rose-300 text-pretty">
              {startProblem}
            </p>
          )}

          <div className="rounded-[10px] bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5 text-[12px] leading-[1.5] text-slate-600 dark:text-slate-300 text-pretty">
            {novoFim ? (
              <>
                A vigência passa a terminar em <span className="num font-semibold text-slate-900 dark:text-white">{novoFim.toLocaleDateString('pt-BR')}</span>
                {fimMudou && (
                  <span className="num"> (era {fimAtual.toLocaleDateString('pt-BR')})</span>
                )}.
                {pausedDaysTotal > 0 && <> Os {pausedDaysTotal} dias já trancados seguem contados.</>}
                {anteriorFim && (
                  <>
                    {' '}O contrato anterior{previous?.planName ? ` (${previous.planName})` : ''} {anteriorVolta ? 'volta' : 'passa'} a terminar em <span className="num font-semibold text-slate-900 dark:text-white">{anteriorFim.toLocaleDateString('pt-BR')}</span>.
                  </>
                )}
                {' '}Isto corrige o registro. Não cria contrato novo nem mexe nos marcos de renovação.
              </>
            ) : 'Escolha plano e data de início para ver a nova vigência.'}
          </div>
        </div>

        <div data-slot="edit-footer" className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-slate-100 dark:border-white/[0.06]">
          {rodape && (
            <span role="status" className="mr-auto text-[12.5px] font-medium text-amber-700 dark:text-amber-300">{rodape}</span>
          )}
          <button
            type="button"
            onClick={() => onClose && onClose()}
            disabled={submitting}
            className="h-[38px] px-4 rounded-[10px] text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition disabled:opacity-50"
          >Voltar</button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || Boolean(rodape)}
            className="inline-flex items-center gap-2 h-[38px] px-4 rounded-[10px] bg-brand-600 hover:bg-brand-700 text-white text-[13px] font-semibold whitespace-nowrap transition disabled:opacity-50"
          >
            <Pencil size={14} />
            {submitting ? 'Salvando...' : 'Salvar correção'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { ContractEditModal };
