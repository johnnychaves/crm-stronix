import { useMemo, useRef, useState } from 'react';
import { CONTRACT_STATUS, buildContractEdit, correctionMovesStart, correctionNeedsReason, deriveContractStatus, editListValueOf, planPartOf, renewalStartProblem } from '../lib/contracts.js';
import { adicionalLinha, adicionaisDoContrato, adicionaisOferecidos } from '../lib/adicionais.js';
import { planModalityIds } from '../lib/planos.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { commitContractPatch } from '../lib/contractsWrites.js';
import { calendarDaysBetween, fromDateInputValue, getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { fraseDaCorrecao, mudaAlgo, parcelasDaCorrecao } from '../lib/financeiro/correcao.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { faixaDoEncerramento } from '../lib/pay/recorrencia.js';
import {
  diasDaValidade, diferencaTexto, fimComDias, montarValidade, primeiraValidade, problemaDaValidade, problemaParaMudarValidade, ultimaValidade,
} from '../lib/transferencia.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { lerValorMensal, parseValorBRL, valorToInput } from '../lib/format.js';

// Correção de um contrato já gravado. Existe porque errar o valor ou a data
// era irreversível: a única saída era cancelar e refazer, o que sujava a
// corrente do histórico e contava uma renovação a mais.
//
// NÃO é renovação nem matrícula: não cria contrato, não mexe nos marcos de
// renovação e não recarimba a conversão. Só conserta o registro. O desconto é
// recalculado junto, e valor abaixo da tabela pede o motivo, como na matrícula.
//
// As regras são uma só para as duas janelas: a do Stronilead
// (ContractEditModal) e a da Gestão (CorrigirGestao).
// A validade (o mês bônus) também muda aqui, só na Gestão e para quem tem a
// permissão (Johnny, 28/12/2026: "Coloca em corrigir contrato mesmo"). Ela anda
// o fim por cima da correção, e as parcelas não mudam por causa dela.
// `campo` é como o valor aparece no campo (a Gestão mostra já formatado), e
// `onErro` recebe a frase da gravação que não foi.
export function useCorrigirContrato({ lead, appUser, db, contract, titulos = null, titulosCarregando = false, titulosErro = false, campo = valorToInput, onErro, onDone }) {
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
  const [value, setValue] = useState(() => campo(planPartOf(contract)));
  // Os adicionais incluídos: id -> o texto do campo "Valor por mês". Começam com os do contrato.
  const [adicionaisSel, setAdicionaisSel] = useState(() => Object.fromEntries(
    (stronix2 ? adicionaisDoContrato(contract) : []).map((l) => [l.id, campo(l.valorMensal)])
  ));
  const [startStr, setStartStr] = useState(toDateInputValue(getSafeDateOrNull(contract?.startsAt) || new Date()));
  const [reason, setReason] = useState(contract?.discountReason || null);
  const [submitting, setSubmitting] = useState(false);
  const enviando = useRef(false);
  const [vencNova, setVencNova] = useState(() => hojeEmBrasilia());
  const [atalho, setAtalho] = useState(null);
  const [dataValidade, setDataValidade] = useState('');
  const [motivoValidade, setMotivoValidade] = useState(null);
  const [obsValidade, setObsValidade] = useState('');
  // Como a janela abriu: sem mexer no plano, no valor nem no início, mudar a
  // validade grava só a validade.
  const dadosDaCorrecao = JSON.stringify([planId, value, startStr, adicionaisSel, reason]);
  const [comoAbriu] = useState(dadosDaCorrecao);
  const mexeuNaCorrecao = dadosDaCorrecao !== comoAbriu;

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
  const fimAtual = getSafeDateOrNull(contract?.endsAt);
  // Com o encerramento do recorrente programado, o fim já está decidido.
  const podeValidade = stronix2 && can(appUser, ACTIONS.CONTRATO_DAR_DIAS) && !faixaDoEncerramento(contract)
    && !problemaParaMudarValidade({ contrato: contract, lead });
  // No vencido só a validade muda: é ela que faz o contrato voltar a valer.
  const soValidade = podeValidade && deriveContractStatus(contract) === CONTRACT_STATUS.VENCIDO;
  // A validade anda a partir do contrato já corrigido.
  const corrigido = mexeuNaCorrecao && preview ? { ...contract, ...preview.contractPatch } : contract;
  const diasMudados = podeValidade ? diasDaValidade(corrigido, { atalho, data: dataValidade }) : null;
  const validadeMexida = Boolean(diasMudados);
  const gravaCorrecao = mexeuNaCorrecao || !validadeMexida;
  const problemaValidade = validadeMexida
    ? problemaDaValidade({ contrato: corrigido, lead, dias: diasMudados, motivo: motivoValidade })
    : null;
  const novoFim = validadeMexida ? fimComDias(corrigido, diasMudados)
    // Com a data à mostra, o fim só anda se alguém mexer: refazer a conta à toa mudaria
    // sozinho o fim do contrato importado.
    : podeValidade && !mexeuNaCorrecao ? fimAtual : getSafeDateOrNull(preview?.contractPatch?.endsAt);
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
    setValue(campo(id === contract?.planId ? planPartOf(contract) : p.value));
  };

  // O atalho e a data se revezam, e tocar outra vez no atalho ligado o desliga.
  const mudarAtalho = (id) => { setDataValidade(''); setAtalho((a) => (a === id ? null : id)); };
  const mudarDataValidade = (v) => { setAtalho(null); setDataValidade(v); };

  // O que falta ou impede, na ordem em que se resolve.
  const problemaCorrecao = !plan ? 'Selecione um plano.'
    : !startsAt ? 'Informe a data de início.'
      : !Number.isFinite(numericValue) || numericValue < 0 ? 'Informe um valor válido.'
        : needsReason && !reason ? (hasDiscount ? 'Escolha o motivo do desconto.' : 'Escolha o motivo do preço do adicional.')
          : adicionalInvalido ? 'Informe o valor por mês do adicional.'
            : startProblem || rodape
              || (correcao?.criar && !/^\d{4}-\d{2}-\d{2}$/.test(vencNova) ? 'Informe o vencimento da parcela nova.' : null)
              || (correcao?.criar && vencNova < hoje ? 'O vencimento da parcela nova não pode ser antes de hoje.' : null);

  const incluirAdicional = (id) => setAdicionaisSel((a) => ({ ...a, [id]: campo(itensAdicional.find((x) => x.id === id)?.tabela) }));
  const mudarAdicional = (id, texto) => setAdicionaisSel((a) => ({ ...a, [id]: texto }));
  const tirarAdicional = (id) => setAdicionaisSel((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== id)));

  const problema = (gravaCorrecao && !soValidade ? problemaCorrecao : null) || problemaValidade
    || (soValidade && !validadeMexida ? 'Escolha a nova data.' : null)
    || (podeValidade && !mexeuNaCorrecao && !validadeMexida ? 'Nada mudou ainda.' : null);

  const confirmar = async () => {
    if (problema || enviando.current) return;
    enviando.current = true;
    setSubmitting(true);
    try {
      const validade = validadeMexida
        ? montarValidade({ contrato: corrigido, lead, dias: diasMudados, motivo: motivoValidade, obs: obsValidade, appUser })
        : null;
      if (!gravaCorrecao) {
        await commitContractPatch({
          db,
          lead,
          appUser,
          contractId: contract.id,
          contractPatch: validade.contractPatch,
          leadPatch: validade.leadPatch,
          interactionText: validade.interactionText,
          linkedContractId: null,
          linkedContractPatch: null,
          registro: { acao: 'darDias', contract, motivo: validade.motivoDoRegistro, parcelas: [] }
        });
        toast.success(`O contrato agora vai até ${validade.contractPatch.endsAt.toLocaleDateString('pt-BR')}.`);
        onDone && onDone();
        return;
      }
      const built = buildContractEdit({ contract, plan, value: numericValue, startsAt, discountReason, previous, lead, adicionais: lista });
      // O fim novo do contrato anterior vai no mesmo batch. O id gravado é o do
      // contrato recebido; o do resumo do lead só vale sem contrato (legado).
      const frases = [
        built.interactionText,
        correcao ? fraseDaCorrecao(correcao, { vencimento: vencNova }) : '',
        validade?.interactionText
      ];
      await commitContractPatch({
        db,
        lead,
        appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: { ...built.contractPatch, ...validade?.contractPatch },
        leadPatch: { ...built.leadPatch, ...validade?.leadPatch },
        interactionText: frases.filter(Boolean).join(' '),
        linkedContractId: built.previousPatch ? previous.id : null,
        linkedContractPatch: built.previousPatch || null,
        titulosCorrigidos: correcao?.atualizar || [],
        titulosCanceladosPorCorrecao: (correcao?.cancelar || []).map((t) => t.id),
        tituloNovo: correcao?.criar
          ? { contratoId, leadId: lead.id, valorCentavos: correcao.criar.valorCentavos, ordem: correcao.criar.ordem, vencimento: vencNova }
          : null,
        registro: { acao: 'corrigir', contract: contract || null, linkedContract: previous || null, motivo: [discountReason, validade?.motivoDoRegistro].filter(Boolean).join(' · ') || null, parcelas: correcao?.cancelar || [] }
      });
      toast.success('Contrato corrigido.');
      onDone && onDone();
    } catch (e) {
      // A correção que baixa as parcelas em aberto é desconto: só quem tem a permissão (contractsWrites.js).
      if (e?.code === 'desconto') {
        onErro(e.message);
        return;
      }
      if (e?.code === 'permission-denied' && mudaAlgo(correcao)) {
        onErro('As parcelas mudaram. Feche e abra de novo.');
        return;
      }
      console.error('Erro ao corrigir contrato:', e);
      onErro('Não foi possível salvar. Tente novamente.');
    } finally {
      enviando.current = false;
      setSubmitting(false);
    }
  };

  return {
    adicionalInvalido, anteriorFim, anteriorVolta, confirmar, contratoId, correcao, fimAtual, fimMudou, hasDiscount, hoje, incluirAdicional, itensAdicional,
    linhasAdicional, listValue, meses, mostraParcelas, mudarAdicional, novoFim, numericValue, onChangePlan, options, pausedDaysTotal, pedeMotivo, plan, planId,
    planoAceito: (id) => novos.some((a) => a.id === id) || noContrato.some((l) => l.id === id && planoAceita(l)), preview, previous, problema, reason, rodape,
    setReason, setStartStr, setValue, setVencNova, startProblem, startStr, submitting, tirarAdicional, value, vencNova,
    gravaCorrecao, soValidade,
    // null para quem não muda a validade deste contrato.
    validade: podeValidade ? {
      atalho, mudarAtalho, mudarData: mudarDataValidade, mexida: validadeMexida, problema: problemaValidade,
      motivo: motivoValidade, setMotivo: setMotivoValidade, obs: obsValidade, setObs: setObsValidade,
      min: toDateInputValue(primeiraValidade(corrigido)), max: toDateInputValue(ultimaValidade(corrigido)),
      diferenca: validadeMexida ? diferencaTexto(calendarDaysBetween(fimAtual, novoFim)) : '',
      trancado: deriveContractStatus(contract) === CONTRACT_STATUS.TRANCADO,
    } : null,
  };
}
