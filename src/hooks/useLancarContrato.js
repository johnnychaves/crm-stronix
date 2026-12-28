// As regras da janela de lançar contrato (matrícula e renovação) da STRONIX Gestão: o
// plano, o início, o desconto e os adicionais, o responsável, as parcelas, o contrato
// para assinar, o que falta em cada parte e a gravação. O desenho é do
// LancarContratoGaveta (src/modals).
import { useMemo, useState } from 'react';
import { ACTIONS, can } from '../lib/acesso.js';
import {
  adicionaisAoTrocarPlano, chaveDoLancamento, datasPadrao, faltaParaContinuar, limiteDeParcelas, maisVendidos, maskPercentual,
  parcelasDoLancamento, passosDe, textoDoValorMensal, valoresDoLancamento,
} from '../lib/lancarContrato.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { toDateInputValue } from '../lib/dates.js';
import { fmtDate, inicioDoLancamento } from '../lib/lancarInicio.js';
import { DISCOUNT_MODES, plansWithSales } from '../lib/renewal.js';
import { commitMatricula } from '../lib/contractsWrites.js';
import { parcelasNoCartao, regraDeComissao, regraDeRecorrencia, regraDeTrancamento } from '../lib/contratosRegras.js';
import { payLigado } from '../lib/pay/link.js';
import { regraDeAgenda } from '../lib/agenda/regra.js';
import { avisoDaVenda, donoDoLead, responsavelDaVenda, vendedoresParaResponsavel } from '../lib/vendaResponsavel.js';
import { canaisPadrao, faltaDoPassoAssinatura, pedidosDoPasso, regraDeAssinatura, textoDoEnvio } from '../lib/contratoModelos/assinatura.js';
import { passoDosDados, patchDosDados, previaComDados } from '../lib/dadosDaMatricula.js';
import { problemaDasPerguntas } from '../lib/cadastroObrigatorio.js';
import { useGravarLancamento } from './useGravarLancamento.js';
import { chamarAssinatura, usePreviaDaAssinatura } from './useAssinatura.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';

const DATAS_VAZIAS = { chave: '', datas: {} };

// O estado único da janela: o plano, o início, o desconto e os adicionais, o responsável e as
// parcelas. `dirty` (fechar pede confirmação) olha o que a pessoa já escolheu.
// `datasEditadas` guarda a chave do lançamento (chaveDoLancamento) junto das datas: se a
// chave de agora for outra, no render se trata como `{}`, sem effect que acerte depois.
// `adicionaisTirados`: ids que a pessoa tirou, para a renovação não repô-los ao trocar de
// plano (o `tirados` do ContractModal).
const ESTADO_INICIAL = {
  planoId: '',
  inicioModo: null, // null = o padrão (emendar, se houver o que emendar; senão hoje)
  inicioData: null, // null = o padrão do campo "Outra data"
  descontoLigado: false, descontoModo: null, descontoValor: '', motivo: null, adicionais: {},
  responsavelId: null, motivoTroca: '',
  dados: {}, // o que foi respondido no passo Dados do aluno
  adicionaisTirados: [],
  adicionaisAntes: {}, // o valor por mês de antes de isentar, para o desfazer da chave
  parcelas: { jeito: 'avista', vezes: 2, entradaTexto: '', datasEditadas: DATAS_VAZIAS },
  // O contrato para assinar: `canais` null é o padrão do cadastro (canaisPadrao).
  assinatura: { mandar: true, canais: null, dados: {} },
};

export function useLancarContrato({
  lead: liveLead, appUser, mode = 'matricula', currentContract: liveCurrentContract = null, renewedFromId: liveRenewedFromId = null,
  db, usersList = [], onDone,
}) {
  const toast = useToast();
  const { planos: livePlanos, contratos: liveContratos, modalities, adicionais: catalogo, cadastro, professores, sources, dores } = useGeneralConfig();
  // O que vem de fora, congelado ao gravar, como no ContractModal: a escrita local chega às
  // listas antes do servidor confirmar, e o lead e os contratos de fora já mostrariam o
  // contrato novo (e "Este contrato já foi renovado") ao lado do "Gravando…". Se a gravação
  // falha, a janela volta a seguir os dados de agora.
  const [sent, setSent] = useState(null);
  const lead = sent ? sent.lead : liveLead;
  const currentContract = sent ? sent.currentContract : liveCurrentContract;
  const renewedFromId = sent ? sent.renewedFromId : liveRenewedFromId;
  const planos = sent ? sent.planos : livePlanos;
  const contratos = sent ? sent.contratos : liveContratos;
  const g = useGravarLancamento({ onDone, toast });
  const isRenewal = mode === 'renovacao';
  const gestor = can(appUser, ACTIONS.CONTRATO_RESPONSAVEL); // quem escolhe o responsável pela venda
  const [est, setEst] = useState(ESTADO_INICIAL);
  const set = (patch) => setEst((e) => ({ ...e, ...patch }));

  // Só planos ativos entram; os inativos seguem no histórico de contratos.
  const ativos = useMemo(
    () => plansWithSales((planos || []).filter((p) => p.active !== false).sort((a, b) => (a.order || 0) - (b.order || 0)), contratos),
    [planos, contratos]
  );
  const top = useMemo(() => maisVendidos(planos, contratos), [planos, contratos]);
  const plano = ativos.find((p) => p.id === est.planoId) || null;
  // O plano com recorrência é cobrado todo mês no cartão do aluno (STRONIX Pay).
  const regraRec = regraDeRecorrencia(plano);
  const recorrente = Boolean(regraRec);
  // O contrato para assinar: o passo existe quando o plano tem modelo.
  const temModelo = Boolean(regraDeAssinatura(plano).modeloId);
  // O que o Cadastro obrigatório pede e o cadastro ainda não tem. Sem nada a pedir, não há passo.
  const hojeIso = toDateInputValue(new Date());
  const dados = passoDosDados({ config: cadastro, lead, plano, modalities, professores, sources, dores, respostas: est.dados, hoje: hojeIso });
  const temDados = dados.ids.length > 0;
  const mudarDados = (patch) => setEst((e) => ({ ...e, dados: { ...e.dados, ...patch } }));
  const passos = passosDe({ gestor, assinatura: temModelo, recorrente, dados: temDados }); // o `responsavel` só existe para o gestor
  const previa = previaComDados(usePreviaDaAssinatura({ leadId: lead?.id, planoId: plano?.id, ativo: temModelo }), dados.ids, dados.form);
  const canaisAssin = est.assinatura.canais ?? canaisPadrao(previa);
  const mandarAssin = temModelo && est.assinatura.mandar;
  const mudarAssinatura = (patch) => setEst((e) => ({ ...e, assinatura: { ...e.assinatura, ...patch } }));

  // O dinheiro: plano com desconto mais os adicionais (src/lib/lancarContrato.js).
  const valores = valoresDoLancamento({ plano, catalogo, est });
  const agora = new Date();
  const inicio = inicioDoLancamento({
    lead, mode, currentContract, renewedFromId, contratos, plan: plano,
    modo: est.inicioModo, dataCustom: est.inicioData, appUser, agora, value: valores.finalValue, adicionais: valores.linhas,
  });
  const total = valores.total;

  // Mudar o que gera as parcelas (plano, valor, início, jeito, número, entrada) volta as
  // datas ao padrão. Além disso, a chave guarda a que gerou as datas editadas, e no render
  // elas só valem com a chave de agora (sem effect que acerte depois).
  const limpaDatas = (e) => ({ ...e, parcelas: { ...e.parcelas, datasEditadas: DATAS_VAZIAS } });
  const mudarInicio = (patch) => setEst((e) => limpaDatas({ ...e, ...patch }));
  const mudarParcelas = (patch) => setEst((e) => ({ ...e, parcelas: { ...e.parcelas, ...patch, datasEditadas: DATAS_VAZIAS } }));
  // Muda o valor (desconto ou adicional). O motivo só existe com desconto ou preço de
  // adicional fora da tabela: sem isso, solta o que estava escolhido.
  const atualizarValor = (patch) => setEst((e) => {
    const prox = limpaDatas({ ...e, ...patch });
    return valoresDoLancamento({ plano, catalogo, est: prox }).pedeMotivo ? prox : { ...prox, motivo: null };
  });
  // Trocar de plano zera o desconto (10% de outro valor não é o mesmo desconto) e acerta os adicionais.
  const escolherPlano = (planoId) => {
    if (planoId === est.planoId) return;
    const novo = ativos.find((p) => p.id === planoId) || null;
    setEst((e) => limpaDatas({
      ...e, planoId, descontoLigado: false, descontoModo: null, descontoValor: '', motivo: null,
      assinatura: { ...e.assinatura, canais: null },
      adicionais: adicionaisAoTrocarPlano({ plano: novo, catalogo, atuais: e.adicionais, contratoAnterior: inicio.currentDoc, tirados: e.adicionaisTirados, renovacao: isRenewal }),
    }));
  };
  const incluirAdicional = (id) => atualizarValor({
    adicionaisTirados: est.adicionaisTirados.filter((x) => x !== id),
    adicionais: { ...est.adicionais, [id]: textoDoValorMensal(valores.oferecidos.find((a) => a.id === id)?.valorMensal) },
  });
  const mudarAdicional = (id, texto) => atualizarValor({ adicionais: { ...est.adicionais, [id]: texto } });
  const tirarAdicional = (id) => atualizarValor({
    adicionaisTirados: [...new Set([...est.adicionaisTirados, id])],
    adicionais: Object.fromEntries(Object.entries(est.adicionais).filter(([k]) => k !== id)),
  });

  // Isentar é cobrar zero por mês; desligar a chave devolve o valor que estava (ou a tabela).
  const isentarAdicional = (id, isento) => atualizarValor({
    adicionaisAntes: { ...est.adicionaisAntes, [id]: isento ? est.adicionais[id] : undefined },
    adicionais: { ...est.adicionais, [id]: isento ? textoDoValorMensal(0)
      : est.adicionaisAntes[id] ?? textoDoValorMensal(valores.oferecidos.find((a) => a.id === id)?.valorMensal) },
  });

  // Trocar o jeito de dar o desconto não perde o que foi digitado: a conta só muda de lado.
  const mudarTipoDeDesconto = (modo) => {
    const v = valores;
    const texto = !v.hasDiscount ? ''
      : modo === DISCOUNT_MODES.PERCENT ? maskPercentual((v.discountValue / v.listValue * 100).toFixed(1).replace('.', ',').replace(',0', ''))
        : maskReais(String(Math.round((modo === DISCOUNT_MODES.FINAL ? v.total : v.discountValue) * 100)));
    atualizarValor({ descontoModo: modo, descontoValor: texto });
  };

  // ---- as parcelas: o que gera os títulos e as datas editadas ----
  // Com recorrência não há escolha: uma parcela por mês do plano, no dia do início.
  const limite = recorrente ? Math.max(valores.meses, 1) : limiteDeParcelas(plano);
  const jeito = limite < 2 ? 'avista' : recorrente ? 'parcelado' : est.parcelas.jeito;
  const minVezes = jeito === 'entrada' ? 1 : 2;
  const vezes = recorrente ? limite : Math.min(Math.max(Number(est.parcelas.vezes) || minVezes, minVezes), Math.max(limite, minVezes));
  const totalCentavos = Math.round(total * 100);
  const entradaCentavos = lerReais(est.parcelas.entradaTexto) || null;
  const inicioIso = inicio.startsAt ? toDateInputValue(inicio.startsAt) : '';
  const chaveDasParcelas = chaveDoLancamento({ jeito, totalCentavos, vezes, entradaCentavos, inicio: inicioIso });
  const datasAtuais = !recorrente && est.parcelas.datasEditadas.chave === chaveDasParcelas ? est.parcelas.datasEditadas.datas : {};
  const gerarParcelas = (datasEditadas) => {
    if (!(totalCentavos > 0)) return { parcelas: [], problema: null };
    if (!inicioIso) return { parcelas: [], problema: 'Escolha a data de início.' };
    if (jeito === 'entrada' && entradaCentavos == null) return { parcelas: [], problema: 'Informe o valor da entrada.' };
    return parcelasDoLancamento({ jeito, totalCentavos, vezes, entradaCentavos, inicio: inicioIso, datasEditadas, limite });
  };
  const parc = gerarParcelas(datasAtuais);
  const padrao = gerarParcelas({});
  // O updater lê as datas do estado mais novo (`e`), e não as da renderização.
  const mudarData = (i, valor) => setEst((e) => {
    const datas = { ...(e.parcelas.datasEditadas.chave === chaveDasParcelas ? e.parcelas.datasEditadas.datas : {}) };
    if (valor && valor === padrao.parcelas[i]?.vencimento) delete datas[i]; else datas[i] = valor;
    return { ...e, parcelas: { ...e.parcelas, datasEditadas: { chave: chaveDasParcelas, datas } } };
  });

  // O primeiro vencimento leva os outros junto, todo mês no mesmo dia.
  const mudarPrimeira = (valor) => setEst((e) => {
    const datas = {};
    if (!valor) datas[0] = valor;
    else datasPadrao(valor, padrao.parcelas.length).forEach((d, i) => { if (d !== padrao.parcelas[i].vencimento) datas[i] = d; });
    return { ...e, parcelas: { ...e.parcelas, datasEditadas: { chave: chaveDasParcelas, datas } } };
  });
  const voltarDatas = () => setEst(limpaDatas);

  // ---- o que falta em cada parte ----
  // O responsável pela venda: o dono do lead, ou quem o gestor escolher, com motivo.
  const dono = donoDoLead(lead, appUser);
  const venda = responsavelDaVenda({ lead, appUser, escolhidoId: gestor ? est.responsavelId : null, usersList, motivo: est.motivoTroca });
  const lista = vendedoresParaResponsavel(usersList);
  const opcoesResponsavel = dono.id && !lista.some((u) => u.id === dono.id) ? [{ id: dono.id, name: dono.name || 'Responsável pelo lead' }, ...lista] : lista;
  const avisoDoDono = avisoDaVenda({ lead, appUser });
  const estadoFalta = {
    responsavel: { troca: venda.troca, motivo: est.motivoTroca },
    plano,
    inicioProblema: inicio.startProblem || (inicio.startsAt ? null : 'Escolha a data de início.'),
    descontoLigado: est.descontoLigado, descontoValor: est.descontoValor, foraDoFinal: valores.foraDoFinal, adicionalInvalido: valores.adicionalInvalido,
    pedeMotivo: valores.pedeMotivo, motivoDe: valores.motivoDe, motivo: est.motivo, parcelas: parc,
    payDesligado: recorrente && !payLigado(appUser),
  };
  const faltaDe = (passo) => (passo === 'dados'
    ? problemaDasPerguntas(cadastro, 'cliente', dados.ids, dados.form, hojeIso)?.problema || null
    : passo === 'assinatura' ? faltaDoPassoAssinatura({ previa, mandar: mandarAssin, canais: canaisAssin, dados: est.assinatura.dados, hoje: hojeIso })
      : faltaParaContinuar({ passo, estado: estadoFalta }));
  // O que impede de gravar, em qualquer passo (a pessoa pode ter voltado e deixado algo errado).
  const problemaParaGravar = passos.map(faltaDe).find(Boolean) || null;
  // O que falta em cada passo da janela. No início, a frase longa do problema
  // fica no aviso, e aqui vai a curta. O último passo confere tudo, porque a pessoa pode
  // ter voltado e deixado algo errado.
  const faltaNoPasso = {
    plano: faltaDe('plano') || (valores.adicionalInvalido ? 'Informe o valor por mês do adicional.' : null),
    dados: faltaDe('dados'),
    valor: (inicio.startProblem ? 'Veja o aviso da vigência.' : faltaDe('inicio')) || faltaDe('valor') || (gestor ? faltaDe('responsavel') : null),
    pagamento: faltaDe(recorrente ? 'cobranca' : 'parcelas') || (temModelo ? faltaDe('assinatura') : null) || problemaParaGravar,
  };
  // Qualquer coisa escolhida conta: plano, desconto, adicional, parcelas ou responsável.
  const dirty = Boolean(est.planoId || Object.keys(est.dados).length || est.descontoLigado || Object.keys(est.adicionais).length || est.parcelas.jeito !== 'avista' || est.parcelas.entradaTexto || est.responsavelId);

  // ---- gravar ----
  // O texto do formulário: muda em qualquer escolha. O aviso de falha sai na primeira
  // mudança e não volta se a pessoa retornar ao mesmo estado (estado ajustado no render).
  const formKey = JSON.stringify(est);
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (formKey !== seenFormKey) {
    setSeenFormKey(formKey);
    g.limparErro();
  }
  const gravar = (receber) => {
    if (problemaParaGravar || !plano || !inicio.startsAt) return;
    const titulos = totalCentavos > 0
      ? parc.parcelas.map((p, i) => ({ ordem: i, rotulo: p.rotulo, valorCentavos: p.valorCentavos, vencimento: p.vencimento }))
      : [];
    if (!g.iniciar()) return;
    // Congela o que veio de fora enquanto grava.
    setSent({ lead, currentContract, renewedFromId, planos, contratos });
    // O contrato para assinar vai depois de a venda gravar, com o id do contrato.
    // Falha no envio não desfaz a venda: vira aviso, e a ficha manda de novo.
    // A janela não espera o envio (o e-mail e o Stronizap podem levar segundos):
    // a venda conclui na hora e o aviso do envio chega depois.
    const assin = mandarAssin && previa?.modelo ? {
      canais: { email: Boolean(canaisAssin.email), zap: Boolean(canaisAssin.zap) },
      dados: Object.fromEntries(pedidosDoPasso(previa).pedidos.map((k) => [k, est.assinatura.dados[k] || ''])),
    } : null;
    const mandarDepois = async (gravado) => {
      if (!assin || !gravado?.contractId) return gravado;
      try {
        const r = await chamarAssinatura('assinatura-enviar', { contratoId: gravado.contractId, ...assin });
        const aviso = textoDoEnvio(r);
        if (aviso.tom === 'ok') toast.success(aviso.texto); else toast.warning(aviso.texto);
      } catch (e) {
        toast.warning(`${e.message || 'Não deu para mandar o contrato para assinar.'} A venda foi gravada: mande pela opção Assinatura do contrato, na ficha.`);
      }
      return gravado;
    };
    g.concluir(commitMatricula({
      db,
      lead,
      appUser,
      plan: plano,
      value: valores.finalValue, // o plano com o desconto; os adicionais vão à parte
      startsAt: inicio.startsAt,
      mode,
      renewedFromId: inicio.renewFromId,
      previousContract: isRenewal ? inicio.currentDoc : null,
      contractExtra: {
        discountMode: valores.hasDiscount ? est.descontoModo || DISCOUNT_MODES.PERCENT : DISCOUNT_MODES.NENHUM,
        discountValue: valores.hasDiscount ? valores.discountValue : 0,
        discountReason: valores.pedeMotivo ? est.motivo : null,
        trancamentoRegra: regraDeTrancamento(plano),
        parcelasRegra: parcelasNoCartao(plano),
        comissaoRegra: regraDeComissao(plano),
        agendaRegra: regraDeAgenda(plano),
        // Sem nada a cobrar (100% de desconto), não há cartão.
        ...(recorrente && titulos.length ? { recorrenciaRegra: regraRec } : {}),
      },
      adicionais: valores.linhas,
      titulos,
      leadExtra: patchDosDados({ config: cadastro, lead, ids: dados.ids, form: dados.form, professores, modalidadeDoPlano: dados.modalidadeDoPlano }),
      responsavel: venda.responsavel,
      troca: venda.troca,
    }).then((gravado) => { void mandarDepois(gravado); return gravado; }), {
      receber,
      pedirCartao: recorrente,
      chaveForm: formKey,
      descongelar: () => setSent(null),
      sucesso: isRenewal ? 'Renovação registrada!' : 'Matrícula realizada!',
      contrato: { planName: plano.name, parcelasRegra: parcelasNoCartao(plano) },
    });
  };

  const headerSub = isRenewal && lead?.currentContractId
    ? `Contrato atual: ${lead?.currentPlanName || 'Contrato'}${inicio.refEnd ? `, ${inicio.refDaysLeft != null && inicio.refDaysLeft < 0 ? 'venceu' : 'vence'} em ${fmtDate(inicio.refEnd)}` : ''}`
    : null;

  return {
    lead, appUser, modalities, ativos, top, plano, est, set, valores, inicio, agora, total, totalCentavos, recorrente, regraRec, temModelo,
    previa, canaisAssin, mandarAssin, mudarAssinatura, gestor, isRenewal, mudarInicio, mudarParcelas, atualizarValor, mudarTipoDeDesconto,
    escolherPlano, incluirAdicional, mudarAdicional, tirarAdicional, isentarAdicional, limite, jeito, vezes, minVezes, entradaCentavos, parc, mudarData, mudarPrimeira, voltarDatas,
    algumaEditada: Object.keys(datasAtuais).length > 0, dono, venda, opcoesResponsavel, avisoDoDono, faltaNoPasso, problemaParaGravar, dirty,
    formKey, gravar, g, headerSub, hojeIso, temDados, dados, mudarDados,
  };
}
