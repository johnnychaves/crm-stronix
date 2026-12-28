import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ACTIONS, can } from '../lib/acesso.js';
import {
  PROBLEMA_ORDEM, adicionaisAoTrocarPlano, linhasDaCobranca, resumoDasParcelas, chaveDoLancamento, faltaParaContinuar, limiteDeParcelas, maisVendidos, parcelasDoLancamento,
  passosDe, textoDoValorMensal, valoresDoLancamento, valorPorMes,
} from '../lib/lancarContrato.js';
import { lerReais } from '../lib/financeiro/recebimento.js';
import { toDateInputValue } from '../lib/dates.js';
import { fmtBRL } from '../lib/format.js';
import { fmtDate, inicioDoLancamento } from '../lib/lancarInicio.js';
import { DISCOUNT_MODES, plansWithSales } from '../lib/renewal.js';
import { commitMatricula } from '../lib/contractsWrites.js';
import { parcelasNoCartao, regraDeComissao, regraDeRecorrencia, regraDeTrancamento } from '../lib/contratosRegras.js';
import { payLigado } from '../lib/pay/link.js';
import { regraDeAgenda } from '../lib/agenda/regra.js';
import { avisoDaTroca, avisoDaVenda, donoDoLead, responsavelDaVenda, vendedoresParaResponsavel } from '../lib/vendaResponsavel.js';
import { useGravarLancamento } from '../hooks/useGravarLancamento.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { cn } from '../lib/utils.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../components/ui/sheet.jsx';
import { Announcer } from '../components/lancar/partesDoModal.jsx';
import { PassoInicio } from '../components/lancar/PassoInicio.jsx';
import { AdicionalBloco } from './AdicionalBloco.jsx';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';
import { CartaoDoAlunoModal } from './CartaoDoAlunoModal.jsx';
import { PassoLinha } from '../components/lancar/PassoLinha.jsx';
import { PassoParcelas } from '../components/lancar/PassoParcelas.jsx';
import { PassoCobranca } from '../components/lancar/PassoCobranca.jsx';
import { PassoAssinatura } from '../components/lancar/PassoAssinatura.jsx';
import { CamposObrigatorios } from '../components/cadastro/CamposObrigatorios.jsx';
import { problemaDasPerguntas } from '../lib/cadastroObrigatorio.js';
import { passoDosDados, patchDosDados, previaComDados } from '../lib/dadosDaMatricula.js';
import { chamarAssinatura, usePreviaDaAssinatura } from '../hooks/useAssinatura.js';
import {
  canaisPadrao, faltaDoPassoAssinatura, pedidosDoPasso, regraDeAssinatura, resumoDoPassoAssinatura, textoDoEnvio,
} from '../lib/contratoModelos/assinatura.js';
import { PassoResponsavel } from '../components/lancar/PassoResponsavel.jsx';
import { PassoPlano } from '../components/lancar/PassoPlano.jsx';
import { PassoValor } from '../components/lancar/PassoValor.jsx';
import { ResumoRodape } from '../components/lancar/ResumoRodape.jsx';

// A gaveta de lançar contrato (matrícula e renovação), do Stronix 2.0: abre pela
// direita, em passos, no desenho do Novo lead: Plano, Dados do aluno (só com o que falta do
// Cadastro obrigatório), Início, Valor, Responsável (só do
// gestor) e Parcelas. Quem a abre é o LancarContrato (src/modals/LancarContrato.jsx), que
// escolhe entre ela e o ContractModal pelo módulo.
//
// Props: as mesmas do ContractModal, para as telas trocarem um pelo outro sem mexer
// no chamador: `lead`, `appUser`, `mode` ('matricula' ou 'renovacao'),
// `currentContract`, `renewedFromId`, `onClose`, `db`, `usersList` e `onDone({ stale })`.
// Plano e contratos vêm de useGeneralConfig.
const TITULOS = { plano: 'Plano', dados: 'Dados do aluno', inicio: 'Início', valor: 'Valor e desconto', responsavel: 'Responsável pela venda', parcelas: 'Parcelas', cobranca: 'Cobrança no cartão', assinatura: 'Contrato para assinar' };
const DICAS = { plano: 'Busque o plano do contrato.', dados: 'O que ainda falta no cadastro. Fica salvo na ficha.', inicio: 'Quando o contrato começa a valer.', valor: 'Confira o valor e, se foi combinado, dê um desconto.', responsavel: 'A venda conta na meta de quem é responsável. O lead não muda de dono.', parcelas: 'Divida o valor em títulos. O recebimento é a tela seguinte.', cobranca: 'O aluno cadastra o cartão pelo celular dele. Ninguém digita o número aqui.', assinatura: 'O aluno recebe o link e assina pelo celular.' };
const FRASE_CURTA_INICIO = 'Veja o aviso da vigência.'; // a do confirmBlockOf
const DATAS_VAZIAS = { chave: '', datas: {} };

// O estado único da gaveta: o plano, o início, o desconto e os adicionais, o responsável e as
// parcelas. `dirty` (fechar pede confirmação) olha o que a pessoa já escolheu.
// `datasEditadas` guarda a chave do lançamento (chaveDoLancamento) junto das datas: se a
// chave de agora for outra, no render se trata como `{}`, sem effect que acerte depois.
// `adicionaisTirados`: ids que a pessoa tirou, para a renovação não repô-los ao trocar de
// plano (o `tirados` do ContractModal).
const ESTADO_INICIAL = {
  planoId: '',
  dados: {}, // o respondido no passo Dados do aluno, por cima do cadastro gravado
  inicioModo: null, // null = o padrão (emendar, se houver o que emendar; senão hoje)
  inicioData: null, // null = o padrão do campo "Outra data"
  descontoLigado: false, descontoModo: null, descontoValor: '', motivo: null, adicionais: {},
  responsavelId: null, motivoTroca: '',
  adicionaisTirados: [],
  adicionaisAntes: {}, // o valor por mês de antes de isentar, para o desfazer da chave
  parcelas: { jeito: 'avista', vezes: 2, entradaTexto: '', datasEditadas: DATAS_VAZIAS },
  // O contrato para assinar: `canais` null é o padrão do cadastro (canaisPadrao).
  assinatura: { mandar: true, canais: null, dados: {} },
};

const BTN_PRIMARIO =
  'h-11 px-5 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[.98] '
  + 'bg-brand-600 text-white hover:bg-brand-700 shadow-[0_10px_24px_-8px_rgba(43,89,255,.7)] '
  + 'focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background '
  + 'disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:shadow-none aria-disabled:cursor-wait';

const BTN_SECUNDARIO =
  'h-11 px-5 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[.98] '
  + 'border border-border bg-white text-slate-800 hover:border-slate-300 dark:bg-white/[0.04] dark:text-slate-100 '
  + 'focus-visible:anel-foco disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:cursor-wait';

function LancarContratoGaveta({
  lead: liveLead, appUser, db, mode = 'matricula', currentContract: liveCurrentContract = null, renewedFromId: liveRenewedFromId = null,
  // A equipe, para o gestor escolher o responsável pela venda.
  usersList = [], onClose, onDone,
}) {
  const toast = useToast();
  const { planos: livePlanos, contratos: liveContratos, modalities, adicionais: catalogo, cadastro, professores, sources, dores } = useGeneralConfig();
  // O que vem de fora, congelado ao gravar, como no ContractModal: a escrita local chega às
  // listas antes do servidor confirmar, e o lead e os contratos de fora já mostrariam o
  // contrato novo (e "Este contrato já foi renovado") ao lado do "Gravando…". Se a gravação
  // falha, a gaveta volta a seguir os dados de agora.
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
  const [passoAberto, setAberto] = useState('plano');
  const [feitos, setFeitos] = useState({});
  const [askDiscard, setAskDiscard] = useState(false);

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
  const hojeIso = toDateInputValue(new Date());
  // O que falta do Cadastro obrigatório, com o que já foi respondido aqui.
  const dados = passoDosDados({ config: cadastro, lead, plano, modalities, professores, sources, dores, respostas: est.dados, hoje: hojeIso });
  const passos = passosDe({ gestor, assinatura: temModelo, recorrente, dados: dados.ids.length > 0 }); // o `responsavel` só existe para o gestor
  const ultimoPasso = passos[passos.length - 1];
  // O passo aberto pode sumir (alguém completou o cadastro em outra aba): vale o próximo por fazer.
  const aberto = passoAberto === null || passos.includes(passoAberto) ? passoAberto : passos.find((p) => !feitos[p]) ?? null;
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
    // A modalidade e o professor seguem o plano: o passo dos dados se confere de novo.
    setFeitos((f) => ({ ...f, dados: false }));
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

  // ---- onde está cada passo e o que falta ----
  const estadoDe = (id) => (id === aberto ? 'aberto' : feitos[id] ? 'feito' : 'espera');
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
  const faltaDe = (passo) => {
    if (passo === 'dados') return problemaDasPerguntas(cadastro, 'cliente', dados.ids, dados.form, hojeIso)?.problema || null;
    if (passo === 'assinatura') return faltaDoPassoAssinatura({ previa, mandar: mandarAssin, canais: canaisAssin, dados: est.assinatura.dados, hoje: hojeIso });
    return faltaParaContinuar({ passo, estado: estadoFalta });
  };
  const falta = aberto ? faltaDe(aberto) : null;
  // O que impede de gravar, em qualquer passo (a pessoa pode ter voltado e deixado algo errado).
  const problemaParaGravar = passos.map(faltaDe).find(Boolean) || null;
  // No Início, a frase longa do problema fica na faixa; o rodapé diz só o curto, como o ContractModal.
  const faltaCurta = aberto === 'inicio' && inicio.startProblem ? FRASE_CURTA_INICIO : falta;
  const bloqueio = faltaCurta;
  const avancar = () => {
    if (bloqueio) return;
    const agoraFeitos = { ...feitos, [aberto]: true };
    setFeitos(agoraFeitos);
    setAberto(passos.find((p) => !agoraFeitos[p]) ?? null);
  };
  const resumoDe = (id) => {
    if (id === 'plano') return [plano?.name, ...valores.linhas.map((l) => l.nome)].join(' + ');
    if (id === 'dados') return 'Completos';
    if (id === 'inicio') return fmtDate(inicio.startsAt);
    if (id === 'assinatura') return resumoDoPassoAssinatura({ previa, mandar: mandarAssin, canais: canaisAssin, dados: est.assinatura.dados });
    if (id === 'parcelas' || id === 'cobranca') return resumoDasParcelas({ jeito, parcelas: parc.parcelas });
    if (id === 'responsavel') return venda.troca ? `${venda.responsavel.name}, no lugar de ${venda.troca.deNome}` : venda.responsavel.name;
    const desconto = valores.hasDiscount ? `− ${fmtBRL(valores.discountValue)}${est.motivo ? `, ${est.motivo.toLowerCase()}` : ''}` : 'Sem desconto';
    return valores.linhas.length ? `${desconto}, com ${valores.linhas.map((l) => l.nome).join(', ')}` : desconto;
  };

  // ---- foco: o campo de busca ao abrir, o cabeçalho do passo a cada troca ----
  const inputRef = useRef(null);
  const ignorarFocoRef = useRef(false);
  const controleLista = useRef({ aberta: false, fechar: () => {} });
  const corpoRef = useRef(null);
  const abertoAnterior = useRef(aberto);
  useEffect(() => {
    if (abertoAnterior.current === aberto) return;
    abertoAnterior.current = aberto;
    corpoRef.current?.querySelector('[data-passo-cabecalho]')?.focus();
  }, [aberto]);

  // ---- fechar: com plano escolhido pede confirmação ----
  const lastFocus = useRef(null);
  // Qualquer coisa escolhida conta: plano, desconto, adicional, parcelas ou responsável.
  const dirty = Boolean(est.planoId || Object.keys(est.dados).length || est.descontoLigado || Object.keys(est.adicionais).length || est.parcelas.jeito !== 'avista' || est.parcelas.entradaTexto || est.responsavelId);
  const dismissDiscard = () => {
    setAskDiscard(false);
    // O foco volta para onde estava, senão ele se perde com o aviso que some.
    setTimeout(() => lastFocus.current?.focus?.(), 0);
  };
  const requestClose = () => {
    if (g.enviando) return; // durante o envio Esc e clique fora não fecham; o X do cabeçalho sim
    if (askDiscard) { dismissDiscard(); return; }
    if (!dirty) { onClose && onClose(); return; }
    lastFocus.current = document.activeElement;
    setAskDiscard(true);
  };
  // Com a lista de planos aberta, Esc e clique no fundo só a fecham.
  const soFechaLista = (e) => {
    if (askDiscard || !controleLista.current.aberta) return;
    e.preventDefault();
    controleLista.current.fechar();
  };

  // ---- a gravação: os mesmos argumentos do ContractModal ----
  const formKey = JSON.stringify(est);
  // O aviso de falha sai na primeira mudança do formulário e não volta se a pessoa
  // retornar ao mesmo estado (estado ajustado no render, como o `seenFormKey` do ContractModal).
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
    // A gaveta não espera o envio (o e-mail e o Stronizap podem levar segundos):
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
      responsavel: venda.responsavel,
      troca: venda.troca,
      leadExtra: patchDosDados({ config: cadastro, lead, ids: dados.ids, form: dados.form, professores, modalidadeDoPlano: dados.modalidadeDoPlano }),
    }).then((gravado) => { void mandarDepois(gravado); return gravado; }), {
      receber,
      pedirCartao: recorrente,
      chaveForm: formKey,
      descongelar: () => setSent(null),
      sucesso: isRenewal ? 'Renovação registrada!' : 'Matrícula realizada!',
      contrato: { planName: plano.name, parcelasRegra: parcelasNoCartao(plano) },
    });
  };

  // A venda gravada pelo "Receber agora": o recebimento toma o lugar da gaveta, e o chamador
  // fecha quando ele fecha.
  if (g.recebimento) {
    return <ReceberTitulosModal db={db} lead={lead} appUser={appUser} titulo={g.recebimento.titulo} titulos={g.recebimento.titulos} contrato={g.recebimento.contrato} onClose={g.terminar} onDone={g.terminar} />;
  }

  // O plano com recorrência: a janela em que o aluno recebe o link do cartão.
  if (g.cartao) {
    return <CartaoDoAlunoModal lead={lead} appUser={appUser} contratoId={g.cartao.contratoId} titulos={g.cartao.titulos} plano={plano?.name} onClose={g.terminar} />;
  }

  const headerSub = isRenewal && lead?.currentContractId
    ? `Contrato atual: ${lead?.currentPlanName || 'Contrato'}${inicio.refEnd ? `, ${inicio.refDaysLeft != null && inicio.refDaysLeft < 0 ? 'venceu' : 'vence'} em ${fmtDate(inicio.refEnd)}` : ''}`
    : null;
  const textoRodape = g.enviando ? 'Gravando…' : bloqueio || (aberto === ultimoPasso ? problemaParaGravar || 'Pronto para lançar.' : 'Continue para o próximo passo.');
  // O que o leitor de tela ouve: a faixa do Início e, se for outra frase, o rodapé. Uma região só.
  // O aviso da ordem das datas tem a região viva dele, no passo: não repete aqui.
  const ordemJaDita = aberto === 'parcelas' && parc.problema === PROBLEMA_ORDEM;
  const anuncio = [aberto === 'inicio' ? inicio.startStatus.text : '', textoRodape !== inicio.startStatus.text && !ordemJaDita ? textoRodape : ''].filter(Boolean).join(' ');

  return (
    <Sheet open onOpenChange={(o) => { if (!o) requestClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          ignorarFocoRef.current = true;
          inputRef.current?.focus();
          ignorarFocoRef.current = false;
        }}
        onEscapeKeyDown={soFechaLista}
        onInteractOutside={soFechaLista}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] data-[state=open]:duration-300 dark:bg-ink-900 sm:max-w-[520px]"
      >
        <div inert={askDiscard} className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3 px-7 pt-6">
            <div className="min-w-0">
              <SheetTitle className="font-display text-[24px] font-bold leading-tight tracking-tight">{isRenewal ? 'Renovação' : 'Nova matrícula'}</SheetTitle>
              <SheetDescription className="mt-1 text-[13.5px] leading-snug text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-foreground">{lead?.name || 'Cliente'}</span>
                {headerSub && <span className="num block">{headerSub}</span>}
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={() => (g.enviando ? onClose && onClose() : requestClose())}
              aria-label="Fechar"
              className="-mr-2 grid size-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/[0.06] dark:hover:text-white focus-visible:outline-none focus-visible:anel-foco"
            ><X size={18} /></button>
          </div>

          <div ref={corpoRef} className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-7 pb-4 pt-6">
            {passos.map((id, i) => {
              const estado = estadoDe(id);
              // As duas saídas. Durante o envio ficam aria-disabled, e não disabled: o botão clicado
              // mantém o foco, e o clique é ignorado (a trava é do hook).
              const saidas = recorrente && totalCentavos > 0 ? (
                <div className="mt-4 flex justify-end">
                  <button type="button" disabled={Boolean(problemaParaGravar)} aria-disabled={g.enviando || undefined} onClick={() => gravar(false)} className={BTN_PRIMARIO}>Lançar e cadastrar o cartão</button>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap justify-end gap-2.5">
                  <button type="button" disabled={Boolean(problemaParaGravar)} aria-disabled={g.enviando || undefined} onClick={() => gravar(false)} className={BTN_SECUNDARIO}>Lançar e receber depois</button>
                  {totalCentavos > 0 && <button type="button" disabled={Boolean(problemaParaGravar)} aria-disabled={g.enviando || undefined} onClick={() => gravar(true)} className={BTN_PRIMARIO}>Receber agora</button>}
                </div>
              );
              const continuar = (
                <div className="mt-4 flex justify-end">
                  <button type="button" disabled={Boolean(bloqueio)} onClick={avancar} className={BTN_PRIMARIO}>{id === 'valor' && !recorrente ? 'Configurar parcelas' : 'Continuar'}</button>
                </div>
              );
              return (
                <PassoLinha
                  key={id}
                  n={i + 1}
                  titulo={TITULOS[id]}
                  dica={id === 'inicio' && inicio.endsAt ? `${DICAS.inicio} Termina em ${fmtDate(inicio.endsAt)}.` : DICAS[id]}
                  estado={estado}
                  travado={g.enviando && id !== ultimoPasso}
                  resumo={estado === 'feito' ? resumoDe(id) : ''}
                  onEditar={() => setAberto(id)}
                  ultimo={i === passos.length - 1}
                >
                  {id === 'plano' && (
                    <PassoPlano
                      ativos={ativos}
                      top={top}
                      plano={plano}
                      modalities={modalities}
                      inputRef={inputRef}
                      ignorarFocoRef={ignorarFocoRef}
                      controleRef={controleLista}
                      onEscolher={escolherPlano}
                      adicional={(
                        <AdicionalBloco
                          itens={valores.oferecidos.map((a) => ({ id: a.id, nome: a.name, tabela: a.valorMensal, valor: est.adicionais[a.id] ?? null }))}
                          jaIncluidos={valores.jaIncluidos}
                          meses={valores.meses}
                          fallbackSelector='[data-slot="plano-cartao"] [data-trocar-plano]'
                          animar
                          comMascara
                          onIncluir={incluirAdicional}
                          onValor={(id, texto) => atualizarValor({ adicionais: { ...est.adicionais, [id]: texto } })}
                          onTirar={tirarAdicional}
                        />
                      )}
                    />
                  )}
                  {id === 'dados' && (
                    <CamposObrigatorios
                      ids={dados.ids}
                      form={dados.form}
                      onChange={(patch) => setEst((e) => ({ ...e, dados: { ...e.dados, ...patch } }))}
                      hoje={hojeIso}
                      catalogos={dados.catalogos}
                    />
                  )}
                  {id === 'inicio' && (
                    <PassoInicio
                      inicio={inicio}
                      hoje={agora}
                      onModo={(inicioModo) => mudarInicio({ inicioModo })}
                      onData={(inicioData) => mudarInicio({ inicioData })}
                    />
                  )}
                  {id === 'valor' && (
                    <PassoValor
                      v={valores}
                      ligado={est.descontoLigado}
                      modo={est.descontoModo || 'percent'}
                      valor={est.descontoValor}
                      motivo={est.motivo}
                      avisoResponsavel={gestor ? '' : avisoDoDono}
                      onLigar={(ligado) => atualizarValor({ descontoLigado: ligado, descontoModo: ligado ? 'percent' : null, descontoValor: '', motivo: null })}
                      onModo={(descontoModo) => atualizarValor({ descontoModo, descontoValor: '' })}
                      onValor={(descontoValor) => atualizarValor({ descontoValor })}
                      onMotivo={(motivo) => set({ motivo })}
                      onIsentar={isentarAdicional}
                    />
                  )}
                  {id === 'responsavel' && (
                    <PassoResponsavel
                      opcoes={opcoesResponsavel}
                      valor={est.responsavelId ?? dono.id ?? ''}
                      troca={venda.troca}
                      motivo={est.motivoTroca}
                      aviso={venda.troca ? avisoDaTroca(venda.troca.deNome, venda.responsavel.name) : avisoDoDono}
                      onEscolher={(escolhido) => set(escolhido === dono.id ? { responsavelId: null, motivoTroca: '' } : { responsavelId: escolhido })}
                      onMotivo={(motivoTroca) => set({ motivoTroca })}
                    />
                  )}
                  {id === 'parcelas' && (
                    <div inert={g.enviando || undefined}>
                    <PassoParcelas
                      jeito={jeito}
                      vezes={vezes}
                      entradaTexto={est.parcelas.entradaTexto}
                      limite={limite}
                      totalCentavos={totalCentavos}
                      parc={parc}
                      algumaEditada={parc.parcelas.some((p) => p.editada)}
                      onJeito={(j) => mudarParcelas({ jeito: j })}
                      onVezes={(n) => mudarParcelas({ vezes: n })}
                      onEntrada={(texto) => mudarParcelas({ entradaTexto: texto })}
                      onData={mudarData}
                      onPadrao={() => setEst((e) => ({ ...e, parcelas: { ...e.parcelas, datasEditadas: DATAS_VAZIAS } }))}
                    />
                    </div>
                  )}
                  {id === 'cobranca' && <PassoCobranca linhas={linhasDaCobranca({ parcelas: parc.parcelas, hoje: hojeIso, meses: valores.meses, renova: regraRec?.renova })} />}
                  {id === 'assinatura' && (
                    <div inert={g.enviando || undefined}>
                      <PassoAssinatura
                        previa={previa}
                        mandar={est.assinatura.mandar}
                        canais={canaisAssin}
                        dados={est.assinatura.dados}
                        onMandar={(mandar) => mudarAssinatura({ mandar })}
                        onCanal={(canal, v) => mudarAssinatura({ canais: { ...canaisAssin, [canal]: v } })}
                        onDado={(k, v) => setEst((e) => ({ ...e, assinatura: { ...e.assinatura, dados: { ...e.assinatura.dados, [k]: v } } }))}
                      />
                    </div>
                  )}
                  {id === ultimoPasso ? saidas : continuar}
                </PassoLinha>
              );
            })}
          </div>

          <Announcer text={anuncio} />
          <ResumoRodape
            total={total}
            porMes={valorPorMes({ total, meses: valores.meses })}
            semPlano={!plano}
            texto={textoRodape}
            tom={bloqueio || (aberto === ultimoPasso && problemaParaGravar) ? 'falta' : 'ok'}
            erro={g.erroEm !== null && g.erroEm === formKey ? 'Não foi possível salvar. Tente novamente.' : ''}
          />
        </div>

        {askDiscard && (
          <div
            role="alertdialog"
            aria-labelledby="lancar-descartar-titulo"
            aria-describedby="lancar-descartar-texto"
            className="absolute inset-0 z-30 grid place-items-center bg-white/85 px-7 backdrop-blur-[2px] dark:bg-ink-900/85"
          >
            <div className="w-full rounded-2xl border border-border bg-white p-5 shadow-card-lg dark:bg-ink-800">
              <h3 id="lancar-descartar-titulo" className="font-display text-[18px] font-bold tracking-tight">Descartar este lançamento?</h3>
              <p id="lancar-descartar-texto" className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">O que você já escolheu vai ser perdido.</p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" autoFocus onClick={dismissDiscard} className={cn(BTN_PRIMARIO, 'h-10 px-4')}>Continuar lançando</button>
                <button
                  type="button"
                  onClick={() => onClose && onClose()}
                  className="h-10 rounded-xl px-4 text-[13.5px] font-semibold text-rose-600 transition hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-400 dark:hover:bg-rose-500/10"
                >Descartar</button>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export { LancarContratoGaveta };
