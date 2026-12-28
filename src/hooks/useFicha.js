import { useState, useMemo, useRef } from 'react';
import { collection, doc, deleteDoc, getDocs, updateDoc, writeBatch, query, where, serverTimestamp } from 'firebase/firestore';
import { appId, LEADS_PATH, INTERACTIONS_PATH, storage } from '../lib/firebase.js';
import { uploadLeadPhoto, deleteLeadPhoto } from '../lib/leadPhoto.js';
import { logInteraction } from '../lib/interactions.js';
import { useLeadTimeline } from './useLeadTimeline.js';
import { useLeadFreepasses } from './useLeadFreepasses.js';
import { useLeadAulas } from './useLeadAulas.js';
import { useRegistrosDosHorarios } from './useRegistrosDosHorarios.js';
import { conferirVaga } from '../lib/agenda/horariosExpWrites.js';
import { semEncaixe } from '../lib/agenda/encaixe.js';
import { TIPOS_DE_HORARIO, horariosPara } from '../lib/agenda/horariosExp.js';
import { useLeadTitulos } from './useLeadTitulos.js';
import { useFaltosoDoAluno } from './useFaltosoDoAluno.js';
import { usePresencasDoAluno } from './usePresencasDoAluno.js';
import { bloqueioDoCliente, vencidasPorCliente } from '../lib/bloqueioInadimplencia.js';
import { contratosDaAgenda } from '../lib/agenda/aluno.js';
import { faixaDe, mesAntes } from '../lib/faltosos/fichaPresencas.js';
import { hojeEmBrasilia, situacaoDoTitulo } from '../lib/financeiro/titulos.js';
import { FREEPASS_INTERACTION_TYPE, activeFreepassesOf, freepassSummaryPatch, freepassTagOf, launchCheck } from '../lib/visitante.js';
import { writeFreepassEnd, writeFreepassLaunch } from '../lib/freepassWrites.js';
import { reusablePendingAula, writeFreepassAulaMove } from '../lib/freepassAgendaWrites.js';
import { AULA_STATUS } from '../lib/aulas.js';
import { useReferrals } from './useReferrals.js';
import { withBucket } from '../lib/leadDerived.js';
import { planStageMove, planLoss, planUpgradeMove, planUpgradeDecline, stageMoveBlockMessage, withStageEntered, reactivationFunnels, REACTIVATED_NOTE } from '../lib/stageMove.js';
import { canEditLead, isLeadConverted } from '../lib/leads.js';
import { soDaAula, ACTIONS, can, donoFiltro, isSeller } from '../lib/acesso.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { motivoComFrase } from '../lib/motivos.js';
import { calendarDaysBetween, getSafeDateOrNull, toDateInputValue } from '../lib/dates.js';
import { contactOf, firstName as contactFirstName, stronizapHref, whatsappHref } from '../lib/guardian.js';
import { hasLiveContract } from '../lib/contracts.js';
import { isSystemFunnel } from '../lib/funnels.js';
import { planProfileNote } from '../lib/profileNote.js';
import { getReferralFunnel, getReferralEntryStage, buildReferralShareLink, buildReferralWhatsAppText, isReferralFunnel } from '../lib/referrals.js';
import { getUpgradeFunnel, upgradeStageIdOf } from '../lib/upgradeFunnel.js';
import { commitReferralLink, removeReferralLink } from '../lib/referralsWrites.js';
import { deriveLeadState, getTone } from '../lib/leadState.js';
import { passeVisitanteOf } from '../lib/freePass.js';
import { professorNameById } from '../lib/professores.js';
import { markConvertingAula } from '../lib/aulasWrites.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { lerPendenciasDaExclusao } from '../lib/exclusaoDoLeadLeitura.js';
import { escolhaDoFreepass, gravarAgendamento } from '../lib/agendamentoWrites.js';
import { EMPTY_DRAFTS } from '../lib/quickTexts.js';
import { lastRecordOf } from '../lib/lastRecord.js';
import { contratosNoCartao } from '../lib/pay/recorrentesTela.js';
import { seloDoCartao } from '../lib/pay/recorrencia.js';
import { emConversaDeCancelar } from '../lib/coordenacao.js';
import { saveCadastroSection } from '../lib/cadastroWrites.js';
import { useHeaderGone } from './useHeaderGone.js';
import { ageChip, clientSinceCell, contractCell, nextStepCell, stageCell, teamCell } from '../lib/profileBand.js';
import { upNextOf } from '../lib/upNext.js';
import { writeAppointmentOutcome } from '../lib/appointmentOutcome.js';
import { outcomeOptionsFor, schedulePresetOf } from '../lib/fichaOutcome.js';
import { saveContextField } from '../lib/contextWrites.js';
import { FICHA_TABS, canAccess, hrefFor } from '../lib/routes.js';
import { useLocation, useNavigate } from 'react-router';
import { groupTimeline, classifyInteraction, buildStageTransitions, matchesTimelineFilter, TIMELINE_FILTERS, TIMELINE_SYSTEM_KIND, originLastOnTies, isAppointmentReschedule, parseAppointment, groupZapSignalDays } from '../lib/timeline.js';
import { origemDosLinks } from '../lib/produto.js';

// Tudo o que a ficha sabe fazer, sem desenhar nada: leituras, travas, contas e
// gravações. As duas telas da ficha usam este hook (a do Stronilead, em
// LeadProfileView.jsx, e a da STRONIX Gestão, em views/ficha/FichaGestao.jsx),
// então uma regra muda nas duas. As janelas que ela abre ficam no
// FichaJanelas.jsx, também dividido.

// Quantos registros a linha do tempo desenha de cada vez.
const TIMELINE_MOSTRA = 50;
// Quantos dias de aulas experimentais e visitas o Agendar lê ao abrir.
const DIAS_DOS_HORARIOS = 60;

function useFicha({ lead, onTab, onDeleteStart, onDeleteFailed, listenersActive = true, appUser, statuses, usersList, db, funnels, tab, onBack, agendarEmJanela = false }) {
  // Timeline por query própria (G2): histórico COMPLETO do lead (índice #10),
  // ao vivo. Antes vinha do prop global filtrado por leadId — que pós-G2 é só o
  // mês corrente. A ficha remonta por lead (key), então o hook não reseta.
  const interactions = useLeadTimeline({ db, leadId: lead?.id, active: listenersActive });
  // Freepass só existe com o módulo Stronix 2.0 (faltosos); sem ele a ficha é a de antes.
  const freepassOn = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  // Threshold de vencimento do contexto (sem prop-drilling) p/ a seção Contrato.
  const { contractThresholdDays, contratos, planos, professores, renewalCheckpoints, freepassTypes, modalities, units, horariosExperimental, horariosVisita, financeiro, cadastro, sources: origens, dores } = useGeneralConfig();
  // Horários de aula experimental e de visita (src/lib/agenda/horariosExp.js):
  // valem para todas as academias (Johnny, 10/12/2026). Com algum horário
  // cadastrado, o Agendar aberto lê ao vivo os agendamentos dos próximos dias
  // para fechar o horário ocupado.
  const horariosOn = (horariosExperimental || []).length > 0 || (horariosVisita || []).length > 0;
  const freepasses = useLeadFreepasses({ db, leadId: lead?.id, active: listenersActive && freepassOn });
  // Os registros de aula da pessoa: o Agendar de aula move a aula pendente
  // (currentAulaId 'agendada'), e o freepass dela é o que a aula deixa
  // (freepassQueMove, em agendamentoWrites.js). Com os horários, os
  // agendamentos do próprio lead não ocupam o horário que ele remarca.
  const leadAulas = useLeadAulas({ db, leadId: lead?.id, active: listenersActive && (freepassOn || horariosOn) });
  const pendingAula = (lead?.currentAulaId && (leadAulas || []).find((r) => r.id === lead.currentAulaId && r.status === AULA_STATUS.AGENDADA)) || null;
  const toast = useToast();
  const isReadOnly = !canEditLead(appUser);
  // Linha do tempo COLABORATIVA: qualquer consultor do tenant pode escrever
  // notas/interações e agendar na timeline de QUALQUER lead (base compartilhada,
  // PR #101) — mesmo não sendo o responsável. Edição do cadastro, Venda/Perda,
  // contrato e reatribuição de responsável: além do isReadOnly, que barra quem
  // está sem vínculo de authUid (ver canEditLead), cada ação pergunta à lista de
  // permissões (can, de src/lib/acesso.js), excluir incluído (lead.excluir).
  const canTimeline = Boolean(appUser?.authUid);
  // O que o papel libera na ficha, pela lista única de src/lib/acesso.js. O
  // professor registra Anotação, WhatsApp, Ligação e Agendar e vê Contratos e
  // Indicações sem botão. O isReadOnly continua valendo para quem está sem
  // authUid, do jeito de antes.
  const canEditCadastro = !isReadOnly && can(appUser, ACTIONS.CADASTRO_EDITAR);
  const canMudarFase = can(appUser, ACTIONS.FICHA_MUDAR_FASE);
  // Marcar perda pede também a permissão dela, e trocar o consultor do lead, a
  // troca de responsável (perfis de acesso).
  const canPerda = canMudarFase && can(appUser, ACTIONS.LEAD_PERDA);
  const canTrocarResponsavel = can(appUser, ACTIONS.LEAD_RESPONSAVEL);
  const canContrato = can(appUser, ACTIONS.CONTRATO_EDITAR);
  // As ações de contrato, uma por permissão (perfis de acesso). Vender e
  // renovar continuam no canContrato.
  const podeContrato = {
    vender: canContrato,
    corrigir: can(appUser, ACTIONS.CONTRATO_CORRIGIR),
    trancar: can(appUser, ACTIONS.CONTRATO_TRANCAR),
    cancelar: can(appUser, ACTIONS.CONTRATO_CANCELAR),
    desfazerTrancamento: can(appUser, ACTIONS.CONTRATO_DESFAZER_TRANCAMENTO),
    // Transferir e Mudar validade (Registro geral, fase 2) só com o Stronix 2.0.
    transferir: freepassOn && can(appUser, ACTIONS.CONTRATO_TRANSFERIR),
    darDias: freepassOn && can(appUser, ACTIONS.CONTRATO_DAR_DIAS),
  };
  const algumaDeContrato = Object.values(podeContrato).some(Boolean);
  const canFreepass = freepassOn && can(appUser, ACTIONS.FREEPASS_LANCAR);
  // Financeiro do cliente (spec 2026-11-29-financeiro-do-cliente): a aba só
  // existe com o Stronix 2.0 e para quem vende.
  const financeiroOn = freepassOn && isSeller(appUser);
  const [freepassOpen, setFreepassOpen] = useState(false);
  const [freepassAEncerrar, setFreepassAEncerrar] = useState(null);
  const canIndicar = can(appUser, ACTIONS.INDICACAO_CADASTRAR);
  // Última trava dos handlers. O botão já some, mas a ação não pode passar
  // por outro caminho.
  const negarAcesso = () => toast.warning('Essa ação não está liberada para o seu acesso.');
  // useMemo: a lista de eventos é memoizada (TimelineEvent) e recebe os funis.
  const safeFunnels = useMemo(() => (Array.isArray(funnels) ? funnels : []), [funnels]);

  // Só estado de interface. Nada aqui copia campo do lead: ele chega ao vivo
  // (useProfileLead) e muda com a ficha aberta quando outra pessoa mexe nele,
  // então fase e funil são lidos direto do `lead`.
  // Pedido de abertura do Cadastro vindo do cabeçalho ("Fez 18 anos"): a seção
  // e o campo que a aba abre já em edição. A aba fica montada, e o `at` diz a
  // ela que o pedido é novo.
  const [cadastroRequest, setCadastroRequest] = useState(null);
  const [loading, setLoading] = useState(false);

  const [lossModalOpen, setLossModalOpen] = useState(false);
  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [matriculaOpen, setMatriculaOpen] = useState(false);
  // 'matricula' (nova/retroativa) | 'renovacao' — controla o modo do ContractModal.
  const [matriculaMode, setMatriculaMode] = useState('matricula');
  // Desfecho de um contrato da aba: { action: 'cancelar' | 'trancar' |
  // 'reativar', contractId }. Com renovação marcada, o contrato pode ser o em
  // uso, e não o último.
  const [contractAction, setContractAction] = useState(null);
  // O contrato a corrigir e o contrato a ativar agora, pelo id: o documento
  // vem vivo da coleção assinada (contractById), como antes.
  const [editingContractId, setEditingContractId] = useState(null);
  const [activatingId, setActivatingId] = useState(null);
  // O passo Freepass do Agendar: o que a aula da modalidade faz com o freepass
  // (visitante.js). Enquanto os freepass, ou o registro da aula pendente, não
  // chegaram, o passo espera. `freshId` (o "Agendar" do cartão do freepass)
  // cria uma aula a mais nesse freepass, sem remarcar a pendente: a escolha só
  // olha para ele, e outra modalidade não tem freepass.
  const freepassChoice = (modalidadeName, freshId = null) => escolhaDoFreepass(
    { lead, freepasses, leadAulas, freepassTypes, modalities, canLaunch: canFreepass }, modalidadeName, freshId,
  );

  // O compositor da Linha do tempo: aberto ou fechado, em que modo e o rascunho
  // de cada modo. Tudo mora na ficha porque a aba desmonta o compositor quando a
  // pessoa vai a Contratos e volta: o texto digitado não pode se perder na troca.
  // Desenho B (27/11/2026): o compositor fica sempre aberto. Fechar volta para a
  // Anotação, em vez de esconder a caixa.
  const [composer, setComposer] = useState({ open: true, mode: 'note' });
  const [composerDrafts, setComposerDrafts] = useState(EMPTY_DRAFTS);
  // O Remarcar de uma aula do freepass (o diálogo do cartão).
  const [aulaMove, setAulaMove] = useState(null);
  const [diasDosHorarios, setDiasDosHorarios] = useState(DIAS_DOS_HORARIOS);
  // O Agendar, o lançamento do freepass e o Remarcar de uma aula dele leem 60
  // dias: o freepass por aulas marca uma por semana.
  const { registros: registrosDosHorarios, erro: erroDosHorarios } = useRegistrosDosHorarios({
    db, enabled: listenersActive && horariosOn && ((composer.open && composer.mode === 'schedule') || freepassOpen || Boolean(aulaMove)),
    dias: diasDosHorarios,
  });
  // O Agendar da Gestão marca qualquer data: ao abrir um mês lá na frente, a
  // leitura cresce até o fim dele. Nunca encolhe com a ficha aberta.
  const lerHorariosAte = (dia) => setDiasDosHorarios((n) => Math.max(n, calendarDaysBetween(new Date(), dia) + 1));
  // Os agendamentos pendentes do próprio lead: o Agendar os move, então não ocupam o horário.
  const agendamentosDoLead = (leadAulas || []).filter((r) => r.status === AULA_STATUS.AGENDADA).map((r) => r.id);
  // Os horários de aula experimental de uma modalidade, para o "Marcar as aulas"
  // do lançamento e do Remarcar de uma aula do freepass (aulasPlan.js).
  const plannerDe = (modalidade) => {
    if (!horariosOn) return null;
    const hs = horariosPara({ horarios: horariosExperimental, tipo: TIPOS_DE_HORARIO.AULA, modalidade, modalities, units });
    return hs.length ? { horarios: hs, registros: registrosDosHorarios, erro: erroDosHorarios, ignorarIds: agendamentosDoLead, modalities, units } : null;
  };
  const wizardOpen = composer.mode === 'schedule' || composer.mode === 'status';
  // O Remarcar do "A seguir" abre o Agendar já no tipo do item, e `n` remonta o
  // assistente a cada Remarcar. O cartão do freepass abre também na modalidade
  // e, no "Agendar" da vaga livre, preso ao freepass (`freepassId`, o modo
  // 'new'). Abrir o compositor por outro caminho limpa tudo, para o próximo
  // Agendar nascer em branco.
  const [scheduleStart, setScheduleStart] = useState({ type: null, modalidade: null, freepassId: null, remarcar: false, n: 0 });
  const openComposer = (mode = 'note') => {
    setScheduleStart((s) => (s.type || s.freepassId || s.encaixe ? { ...s, type: null, modalidade: null, freepassId: null, encaixe: null, remarcar: false } : s));
    setComposer({ open: true, mode });
  };
  const closeComposer = () => setComposer({ open: true, mode: 'note' });

  // O encaixe fora da lista (encaixe.js, decisão do Johnny de 10/12/2026): o
  // "Encaixar pela Agenda diária" do Agendar leva o lead à Agenda, e a
  // confirmação de lá volta para cá com o state `encaixe` ({ tipo, modalidade,
  // unidade, at em ISO, aceitos }). O "Marcar pessoa" da gaveta do horário
  // chega pelo mesmo state, com `horarioId` (pedidoDoHorario). Cada volta (location.key) abre o Agendar
  // uma vez, já no encaixe; o ajuste é no render, sem effect.
  const location = useLocation();
  const navigate = useNavigate();
  const encaixeVolta = canTimeline && horariosOn && location.state?.encaixe && typeof location.state.encaixe.at === 'string' && !location.state.encaixe.leadId
    ? location.state.encaixe : null;
  const [encaixeVisto, setEncaixeVisto] = useState(null);
  if (encaixeVolta && encaixeVisto !== location.key) {
    setEncaixeVisto(location.key);
    const at = new Date(encaixeVolta.at);
    if (!Number.isNaN(at.getTime())) {
      setScheduleStart((st) => ({
        type: encaixeVolta.tipo === 'visita' ? 'visita' : 'aula',
        modalidade: typeof encaixeVolta.modalidade === 'string' ? encaixeVolta.modalidade : null,
        freepassId: null,
        encaixe: {
          at, aceitos: Array.isArray(encaixeVolta.aceitos) ? encaixeVolta.aceitos.filter((x) => typeof x === 'string') : [],
          unidade: typeof encaixeVolta.unidade === 'string' ? encaixeVolta.unidade : null,
          // O "Marcar pessoa" da gaveta do horário (pedidoDoHorario) manda o
          // horário da lista: o Agendar nasce nele, sem encaixe.
          horarioId: typeof encaixeVolta.horarioId === 'string' && encaixeVolta.horarioId ? encaixeVolta.horarioId : null,
        },
        n: st.n + 1,
      }));
      setComposer({ open: true, mode: 'schedule' });
    }
  }
  // O state da volta sai do histórico quando o Agendar grava ou é fechado, para
  // o F5 não abrir o encaixe de novo.
  const esquecerEncaixe = () => {
    if (!location.state?.encaixe) return;
    // A entrada de agora (caminho e query) com o state sem o encaixe.
    navigate(location, { replace: true, state: semEncaixe(location.state) });
  };
  const podeEncaixar = horariosOn && canAccess('agenda', appUser);
  const irEncaixar = ({ tipo, modalidade, unidade }) => {
    const destino = hrefFor(appUser?.tenantId, 'agenda');
    if (!destino) return;
    navigate(`${destino}?vista=exp`, {
      state: { encaixe: { leadId: lead.id, nome: lead.name || '', tipo, modalidade, unidade, ignorarIds: agendamentosDoLead } },
    });
  };
  // Quem grava fecha o compositor só se ele ainda está no modo que gravou: a
  // gravação lenta não fecha o compositor que a pessoa já levou a outro modo, e
  // o Reativar lead e o Marcar perda do cabeçalho, que passam pela mudança de
  // fase, só fecham o compositor que estava no Mudar fase.
  const closeComposerIn = (mode) => setComposer((c) => (c.mode === mode ? { open: true, mode: 'note' } : c));
  const composerRef = useRef(null);
  // Registro geral (Stronix 2.0): a gaveta do Mais ações e o botão que a abriu.
  const [registroAberto, setRegistroAberto] = useState(false);
  const maisAcoesRef = useRef(null);
  // O contrato do cartão aberto pelo Mais ações (STRONIX Pay).
  const [cartaoId, setCartaoId] = useState(null);
  // O professor nunca lê o registro (a regra recusa), mesmo com a permissão marcada no perfil.
  // O Registro geral vale em toda academia (Johnny, 11/12/2026); sem o
  // Stronix 2.0 fica sem trancamento e sem Financeiro (`gestao`).
  const podeRegistro = can(appUser, ACTIONS.FICHA_REGISTRO);
  // O cabeçalho que sai por cima da área que rola liga a barra fina.
  const headerRef = useRef(null);
  const headerGone = useHeaderGone(headerRef);
  // O registro recebe o foco quando o item marcado sai do A seguir, e o evento
  // que o "Ver no histórico" abriu fica em destaque por um instante.
  const registroRef = useRef(null);
  const [savingOutcomeId, setSavingOutcomeId] = useState(null);
  // Trava do desfecho no mesmo instante: o estado só chega no render seguinte,
  // e dois cliques antes dele gravavam duas marcas do dia.
  const outcomeBusy = useRef(false);
  const [flashId, setFlashId] = useState(null);
  // Quantos registros a lista desenha: um lead antigo tem centenas, e desenhar
  // todos pesava a ficha (review de 02/12/2026). "Mostrar mais" aumenta.
  const [timelineLimit, setTimelineLimit] = useState(TIMELINE_MOSTRA);
  const flashTimer = useRef(null);

  // Foto do cliente: menu (galeria/câmera) + gravação. No perfil não há botão
  // Salvar — escolheu/capturou, sobe pro Storage e grava na hora.
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const handlePhotoPicked = async (blob) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canEditCadastro) { negarAcesso(); return; }
    setPhotoBusy(true);
    try {
      const { url, path } = await uploadLeadPhoto(storage, appId, lead.id, blob);
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id),
        { photoUrl: url, photoPath: path, photoUpdatedAt: serverTimestamp(), photoSource: 'manual', photoSourceUrl: null }
      );
      toast.success('Foto atualizada.');
    } catch (e) {
      console.error('Erro ao salvar a foto:', e);
      toast.error(
        e?.code === 'storage/unauthorized'
          ? 'Sem permissão no Storage. Publique as regras no console do Firebase.'
          : 'Não foi possível salvar a foto. Tente novamente.'
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePhotoRemove = async () => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canEditCadastro) { negarAcesso(); return; }
    setPhotoBusy(true);
    try {
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id),
        { photoUrl: null, photoPath: null, photoUpdatedAt: serverTimestamp(), photoSource: 'manual', photoSourceUrl: null }
      );
      // Best-effort: o doc já não aponta mais pro objeto.
      if (lead.photoPath) deleteLeadPhoto(storage, lead.photoPath).catch(() => {});
      toast.success('Foto removida.');
    } catch (e) {
      console.error('Erro ao remover a foto:', e);
      toast.error('Não foi possível remover a foto.');
    } finally {
      setPhotoBusy(false);
    }
  };

  // Vínculo de indicação: dialog de vincular/editar/remover + escolha do picker.
  const [referrerDialogOpen, setReferrerDialogOpen] = useState(false);
  // O que impede o Excluir agora (lista do exclusaoDoLead.js), ou null.
  const [exclusaoBarrada, setExclusaoBarrada] = useState(null);
  const [excluirOpen, setExcluirOpen] = useState(false);
  const [referrerPick, setReferrerPick] = useState(null);

  // Timeline filter + search
  const [timelineFilter, setTimelineFilter] = useState('all');
  // Eventos de sistema (Meta Diária, etiquetas, "lead criado") entram só sob
  // demanda: não têm o mesmo peso de uma conversa.
  const [showSystem, setShowSystem] = useState(false);
  const [timelineQuery, setTimelineQuery] = useState('');

  // Quem o consultor chama: o responsável, quando o lead é menor.
  const contact = contactOf(lead);

  const handleWhatsApp = () => {
    const href = whatsappHref(contact.phone, `Olá ${contactFirstName(contact.name)}`);
    if (!href) { toast.warning('Lead sem WhatsApp cadastrado.'); return; }
    window.open(href);
  };

  // A conversa no Stronizap (link /chamar), só com a integração ligada.
  const handleStronizap = () => {
    const href = stronizapHref(contact.phone);
    if (!href) { toast.warning('Lead sem WhatsApp cadastrado.'); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  const handleDelete = async () => {
    if (!can(appUser, ACTIONS.LEAD_EXCLUIR)) { negarAcesso(); return; }
    // A exclusão é permanente: só sem nada em aberto (Johnny, 07/12/2026).
    let pendencias;
    try {
      pendencias = await lerPendenciasDaExclusao({
        db, lead, contratos: leadContracts, modulo: freepassOn, dono: donoFiltro(appUser, 'financeiro'),
        freepassesCorrendo: activeFreepassesOf(lead, freepasses || [], new Date()),
      });
    } catch (e) {
      console.error(e);
      toast.error(`Não deu para conferir se o ${isClient ? 'cliente' : 'lead'} tem algo em aberto. Tente de novo.`);
      return;
    }
    if (pendencias.length) { setExclusaoBarrada(pendencias); return; }
    // Na Gestão quem pergunta é a janela da ficha (ExcluirCadastro), que chama o excluirDeVez.
    if (freepassOn) { setExcluirOpen(true); return; }
    if (!window.confirm(`Excluir este ${isClient ? 'cliente' : 'lead'} permanentemente? Não dá pra desfazer.`)) return;
    await excluirDeVez();
  };

  const excluirDeVez = async () => {
    if (!can(appUser, ACTIONS.LEAD_EXCLUIR)) { negarAcesso(); return; }
    // A rota troca a ficha por "Excluindo a ficha…" até terminar. Sem isso, o
    // aviso de doc apagado chega antes do fim e a tela piscaria "excluída".
    onDeleteStart?.();
    setLoading(true);
    try {
      // Apaga as interações ligadas ao lead (senão ficam órfãs na coleção).
      // Em lotes de 450 (limite do writeBatch é 500) para suportar qualquer volume.
      const interSnap = await getDocs(query(
        collection(db, 'artifacts', appId, 'public', 'data', INTERACTIONS_PATH),
        where('leadId', '==', lead.id)
      ));
      const interDocs = interSnap.docs;
      for (let i = 0; i < interDocs.length; i += 450) {
        const batch = writeBatch(db);
        interDocs.slice(i, i + 450).forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', LEADS_PATH, lead.id));
      onBack();
    } catch (e) {
      console.error(e);
      onDeleteFailed?.();
      toast.error('Erro ao excluir o lead. Tente novamente.');
      setLoading(false);
    }
  };

  // A matrícula deixou de ser um simples confirm: abre o ContractModal, que
  // captura plano/valor/vigência e grava o contrato + o resumo no lead + a
  // timeline num único batch (regra em lib/contracts.js). Os dois caminhos de
  // conversão (esta ficha e o Kanban) passam pelo MESMO modal.
  const handleWin = () => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canContrato) { negarAcesso(); return; }
    setMatriculaMode('matricula');
    setMatriculaOpen(true);
  };

  // Freepass (spec 2026-11-26). Lança pela janela e encerra à mão. O fim pela
  // matrícula e pela perda sai da leitura (visitante.js), então os caminhos de
  // venda e de perda não mudam.
  const openFreepass = () => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canFreepass) { negarAcesso(); return; }
    if (lead.status === 'Perda') { toast.warning('Reative o lead antes de lançar o freepass.'); return; }
    setFreepassOpen(true);
  };
  const confirmFreepass = async ({ type, modalidadeName, startsAt, aulas = null, note = '' }) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canFreepass) { negarAcesso(); return; }
    if (lead.status === 'Perda') { toast.warning('Reative o lead antes de lançar o freepass.'); return; }
    if (freepasses === null) return;
    const check = launchCheck({ type, freepasses, modalidadeName, gestor: can(appUser, ACTIONS.FREEPASS_REPETIR) });
    if (check?.block) { toast.warning(check.block); return; }
    // Por aulas, as aulas nascem marcadas pelo gravador do Agendar: o mesmo
    // payload do assistente, com a interação do agendamento e a aula da vez.
    // Só a aula pendente da mesma modalidade, fora de freepass, vira a aula 1;
    // com qualquer outro agendamento pendente nada é movido nem cancelado (fresh).
    if (aulas) {
      const [first] = aulas;
      const fresh = !reusablePendingAula({ lead, pendingAula, modalidadeName });
      const ok = await handleWizardConfirm({
        typeLabel: 'Aula Experimental', date: first.date, modalidade: modalidadeName,
        professorId: first.professorId, soloTraining: first.soloTraining, professorIds: first.professorIds || null, note,
        freepass: { kind: 'launch', typeId: type.id, aulas, via: 'contratos', ...(fresh && { fresh: true }) },
      });
      if (ok === true) setFreepassOpen(false);
      return ok;
    }
    setLoading(true);
    try {
      await writeFreepassLaunch({ db, lead, appUser, type, modalidadeName, startsAt, existing: activeFreepassesOf(lead, freepasses, new Date()) });
      setFreepassOpen(false);
      toast.success('Freepass lançado.');
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível lançar o freepass.');
    } finally {
      setLoading(false);
    }
  };
  // O Encerrar freepass pergunta antes, na janela EncerrarFreepassModal.
  const endFreepass = (fp) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canFreepass) { negarAcesso(); return; }
    setFreepassAEncerrar(fp);
  };
  const confirmEndFreepass = async () => {
    const fp = freepassAEncerrar;
    if (!fp || loading) return;
    setLoading(true);
    try {
      await writeFreepassEnd({ db, lead, appUser, freepass: fp, existing: activeFreepassesOf(lead, freepasses ?? [], new Date()) });
      setFreepassAEncerrar(null);
      toast.success('Freepass encerrado.');
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível encerrar o freepass.');
    } finally {
      setLoading(false);
    }
  };

  // O cartão do freepass: a aula da vez remarca pelo Agendar da ficha (move a
  // pendente), outra aula agendada pelo diálogo, e a vaga livre agenda uma aula
  // a mais pelo Agendar preso ao freepass. Quem pode é quem agenda
  // (canTimeline), o professor incluído: os três caminhos gravam no lead só o
  // patch do Agendar e o resumo do freepass, e no freepass só aulas e endsAt,
  // que é o que as regras dele aceitam. Lançar continua só com canFreepass.
  const canCardSchedule = canTimeline;
  const openScheduleFromCard = (start) => {
    if (!canCardSchedule) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    setScheduleStart((s) => ({ ...start, n: s.n + 1 }));
    setComposer({ open: true, mode: 'schedule' });
    // Na Gestão o Agendar é uma janela: a pessoa continua na aba em que estava.
    if (agendarEmJanela) return;
    onTab('timeline');
    requestAnimationFrame(() => composerRef.current?.scrollIntoView?.({ block: 'nearest' }));
  };
  const remarcarAula = (aula, { number, taken }) => {
    if (aula.id === lead.currentAulaId) { openScheduleFromCard({ type: 'aula', modalidade: aula.modality || null, freepassId: null, remarcar: true }); return; }
    if (!canCardSchedule) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    setAulaMove({ aula, number, taken });
  };
  const agendarAula = (fp) => openScheduleFromCard({ type: 'aula', modalidade: fp.modalidadeName || null, freepassId: fp.id });
  const saveAulaMove = async ({ date, professorId, soloTraining, professorIds = null, horarioId = null }) => {
    if (!canCardSchedule) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    if (freepasses === null) return;
    setLoading(true);
    const { aula } = aulaMove;
    try {
      // Com o horário de experimental, a vaga é conferida agora e vai no mesmo
      // lote (writeFreepassAulaMove). O horário que encheu no meio barra.
      let vaga = null;
      if (horarioId) {
        const horario = (horariosExperimental || []).find((h) => h.id === horarioId);
        const conferida = horario
          ? await conferirVaga({ db, horario, inicio: date, aulaId: aula.id, tipo: TIPOS_DE_HORARIO.AULA, modalities, units })
          : null;
        if (!conferida) { toast.warning('Esse horário acabou de ser ocupado. Escolha outro.'); return; }
        if (conferida.n) vaga = { horario, n: conferida.n };
      }
      const professorName = professorId ? professorNameById(professores, professorId) : null;
      // A aula com vários professores (horário de experimental): com o mesmo
      // primeiro, a lista fica; com outro, passa a ser só ele.
      // A janela da Gestão manda a lista escolhida.
      const lista = Array.isArray(professorIds)
        ? { professorIds, professorNames: professorIds.map((id) => professorNameById(professores, id)) }
        : Array.isArray(aula.professorIds) && aula.professorIds[0] !== (professorId || null)
        ? { professorIds: professorId ? [professorId] : [], professorNames: professorId ? [professorName] : [] }
        : {};
      const { refused } = await writeFreepassAulaMove({
        db, lead, appUser, freepasses, aula, vaga,
        fields: { scheduledFor: date, professorId: professorId || null, professorName, soloTraining: Boolean(soloTraining), ...lista },
      });
      if (refused) { toast.warning(refused); return; }
      toast.success(`Aula ${aulaMove.number} remarcada.`);
      setAulaMove(null);
      return true;
    } catch (e) {
      console.error(e);
      if (horarioId && e?.code === 'permission-denied') toast.warning('Esse horário acabou de ser ocupado. Escolha outro.');
      else toast.error('Não foi possível remarcar a aula.');
    } finally {
      setLoading(false);
    }
  };

  // Renovação: abre o MESMO modal em modo renovação (não re-carimba
  // convertedAt/status — ver lib/contracts.js), apontando ao contrato vigente.
  const handleRenew = () => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canContrato) { negarAcesso(); return; }
    setMatriculaMode('renovacao');
    setMatriculaOpen(true);
  };

  // Cancelar, trancar, reativar e as ações do trancamento (mudar a volta,
  // desfazer, desmarcar) passam pelo ContractOutcomeModal, que leva as do
  // trancamento ao TrancamentoModal. Recebem o CONTRATO em que agem: com
  // renovação marcada, o card da aba é o contrato em uso. Desfazer pede a
  // permissão própria; as outras do trancamento seguem a do Trancar.
  const openContractAction = (action, contract) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    const permitido = action === 'cancelar' || action === 'desfazerSaida' ? podeContrato.cancelar
      : action === 'desfazer' ? podeContrato.desfazerTrancamento
        : action === 'transferir' ? podeContrato.transferir
          : action === 'darDias' ? podeContrato.darDias : podeContrato.trancar;
    if (!permitido) { negarAcesso(); return; }
    if (!contract?.id) { toast.warning('Não há contrato vigente.'); return; }
    setContractAction({ action, contractId: contract.id });
  };

  // Corrigir (ContractEditModal) e Ativar agora (ContractActivateModal) de um
  // contrato da aba. A trava de leitura fica aqui, como nas outras ações.
  const openContractEdit = (contract) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!podeContrato.corrigir) { negarAcesso(); return; }
    if (contract?.id) setEditingContractId(contract.id);
  };
  const openActivate = (contract) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!podeContrato.corrigir) { negarAcesso(); return; }
    if (contract?.id) setActivatingId(contract.id);
  };
  // O documento de um contrato da aba, vivo. Sem reserva: cair no último
  // contrato (currentContract) para outro id faria o modal agir no contrato
  // errado, e para o próprio último o find já o devolve.
  const contractById = (id) => leadContracts.find((c) => c.id === id) || null;

  const confirmLoss = async (reason, frase = '') => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canPerda) { negarAcesso(); setLossModalOpen(false); return; }
    // Cliente não vira lead perdido (src/lib/stageMove.js). O botão e o
    // PhaseChanger já barram antes; aqui é a última trava.
    const loss = planLoss(lead);
    if (!loss.ok) { toast.warning(stageMoveBlockMessage(lead, loss.reason)); setLossModalOpen(false); return; }
    // Cliente no funil Upgrade: a Perda é "não quis o upgrade". Sai do funil
    // com o motivo e segue cliente — nada de status Perda.
    if (loss.kind === 'upgrade') {
      setLoading(true);
      try {
        const plan = planUpgradeDecline(lead, frase ? motivoComFrase(reason, frase) : reason);
        await logInteraction(db, lead, appUser,
          { text: plan.interactionText, type: 'status_change' },
          { ...plan.patch, upgradeDeclinedAt: serverTimestamp() }
        );
        setLossModalOpen(false);
        closeComposerIn('status');
      } catch (e) {
        console.error(e);
        toast.error('Não foi possível registrar a recusa.');
      } finally {
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    try {
      await logInteraction(db, lead, appUser,
        { text: `Lead perdido. Motivo: ${frase ? motivoComFrase(reason, frase) : reason}`, type: 'status_change', ...loss.stageChange },
        withStageEntered(
          withBucket({
            status: 'Perda',
            lossReason: reason,
            nextFollowUp: null,
            lostAt: serverTimestamp(),
            // Limpa resquício caso o lead viesse de Venda.
            isConverted: false,
            convertedAt: null
          }, lead),
          loss.stageChange,
          serverTimestamp()
        )
      );
      // #8: Perda é CHURN, então NÃO desfaz a conversão histórica da aula. A
      // matrícula aconteceu; o churn é medido pela taxa de renovação, não
      // reescrevendo a conversão passada do professor. (Sair de Venda p/ fase de
      // lead ainda desfaz, ver handlePhaseConfirm/saveInteraction: venda por engano.)
      setLossModalOpen(false);
      // A perda que veio do Mudar fase fecha o compositor que estava nele.
      closeComposerIn('status');
    } catch (e) {
      console.error(e);
      toast.error('Erro ao registrar a perda. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  // Confirmação do PhaseChanger (composer → "Mudar fase"). Venda/Perda caem nos
  // fluxos existentes (MatriculaModal / LossReasonModal); demais fases gravam o
  // status (+funil, se mudou) e registram a transição na timeline.
  const handlePhaseConfirm = async ({ funnelId: targetFunnelId, targetStatus, note: phaseNote, referrer }) => {
    if (!canMudarFase) { negarAcesso(); return; }
    if (targetStatus === 'Venda') {
      // Venda abre o contrato, então pede também a ação de contrato.
      if (!canContrato) { negarAcesso(); return; }
      // Cliente com contrato vivo renova (o contrato novo se liga ao atual);
      // lead, ou cliente vencido/cancelado, faz matrícula.
      setMatriculaMode(isClient && hasLiveContract(lead, new Date(), contractThresholdDays) ? 'renovacao' : 'matricula');
      setMatriculaOpen(true);
      return;
    }
    if (targetStatus === 'Perda') {
      const loss = planLoss(lead);
      if (!loss.ok) { toast.warning(stageMoveBlockMessage(lead, loss.reason)); return; }
      setLossModalOpen(true);
      return;
    }
    // Cliente só anda no funil UPGRADE, e a etapa mora em upgradeStageId.
    if (isClient) {
      if (!canTimeline) { toast.warning('Você não tem permissão para registrar interações neste lead.'); return; }
      const etapa = (statuses || []).find((s) => s.funnelId === upgradeFunnel?.id && s.name === targetStatus);
      const plan = planUpgradeMove(lead, etapa);
      if (!plan.ok) { toast.warning(stageMoveBlockMessage(lead, plan.reason)); return; }
      setLoading(true);
      try {
        const patch = plan.entering ? { ...plan.patch, upgradeEnteredAt: serverTimestamp() } : plan.patch;
        await logInteraction(db, lead, appUser,
          { text: `${plan.interactionText}${phaseNote ? ` Obs: ${phaseNote}` : ''}`, type: 'status_change' },
          patch
        );
        closeComposerIn('status');
      } catch (e) {
        console.error(e);
        toast.error('Não foi possível mudar a etapa. Tente novamente.');
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!canTimeline) { toast.warning('Você não tem permissão para registrar interações neste lead.'); return; }
    // O que gravar (e se pode gravar) é regra única em src/lib/stageMove.js, a
    // MESMA do Kanban. Cliente não volta a ser lead por aqui: antes a mudança
    // de fase zerava lifecycleStage e a aba Contratos passava a dizer "Ainda
    // não é cliente" com o contrato ainda gravado.
    const plan = planStageMove(lead, targetStatus, { funnelId: targetFunnelId || null });
    if (!plan.ok) { toast.warning(stageMoveBlockMessage(lead, plan.reason)); return; }
    // Mover PRO funil de Indicações exige o vínculo (o PhaseChanger coleta o
    // indicador; isto é cinto de segurança pra manter o coorte rastreável).
    const movingToReferral = Boolean(referralFunnel && targetFunnelId === referralFunnel.id && targetFunnelId !== lead.funnelId);
    if (movingToReferral && !lead.referredById && !referrer) {
      toast.warning('Para mover para o funil de Indicações, vincule o cliente indicador.');
      return;
    }
    setLoading(true);
    try {
      // Vínculo retroativo primeiro (eventos 🤝 dos dois lados + referredAt);
      // a mudança de fase segue no caminho normal logo abaixo.
      if (movingToReferral && referrer && !lead.referredById) {
        await commitReferralLink({ db, lead, appUser, referrer });
      }
      // Etapa customizada com nome de matrícula conta como conversão nas
      // métricas — carimba a data do fechamento se faltar (senão a matrícula
      // cai no mês do cadastro). O carimbo é do SDK, por isso entra aqui.
      const up = withStageEntered(
        plan.stampConvertedAt ? { ...plan.patch, convertedAt: serverTimestamp() } : plan.patch,
        plan.stageChange,
        serverTimestamp()
      );
      await logInteraction(db, lead, appUser,
        { text: `Fase alterada para [${targetStatus}]${phaseNote ? ' — ' + phaseNote : ''}.`, type: 'status_change', ...plan.stageChange },
        up
      );
      // Histórico de aulas (dual-write best-effort): atribui a conversão à
      // última aula atendida do lead.
      if (plan.stampConvertedAt) {
        try { await markConvertingAula({ db, leadId: lead.id }); } catch (e) { console.error('markConvertingAula falhou', e); }
      }
      closeComposerIn('status');
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível mudar a fase. Tente novamente.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  // Reativar lead: o lead em Perda volta a uma fase aberta pelo mesmo caminho
  // do "Mudar fase" (planStageMove limpa o motivo e a data da perda), e a linha
  // do tempo diz que ele foi reativado. Devolve se gravou, para a janela fechar.
  const handleReactivate = async ({ funnelId: targetFunnelId, targetStatus }) => {
    if (lead.status !== 'Perda') return false;
    const ok = await handlePhaseConfirm({ funnelId: targetFunnelId, targetStatus, note: REACTIVATED_NOTE });
    if (ok) toast.success(`${lead.name || 'Lead'} reativado em ${targetStatus}.`);
    return Boolean(ok);
  };

  // Link público de indicação deste cliente. O menu do cabeçalho oferece as
  // duas saídas: copiar, ou abrir o WhatsApp DELE com a mensagem pronta para
  // ele repassar aos amigos.
  const referralLink = buildReferralShareLink(origemDosLinks(appUser?.tenantModules, window.location.origin), appId, lead.id);
  const referralWaHref = whatsappHref(
    contact.phone,
    buildReferralWhatsAppText({ firstName: contactFirstName(contact.name), link: referralLink })
  );

  const copyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      toast.success('Link de indicação copiado.');
    } catch {
      toast.info(`Copie manualmente: ${referralLink}`);
    }
  };

  // Vincular/trocar/remover o indicador direto da ficha — corrige vínculo
  // errado e é o caminho retroativo para leads antigos com origem Indicação.
  const handleSaveReferral = async () => {
    if (!canIndicar) { negarAcesso(); return; }
    if (!referrerPick) return;
    setLoading(true);
    try {
      await commitReferralLink({ db, lead, appUser, referrer: referrerPick });
      toast.success?.(`Indicação vinculada a ${referrerPick.name}.`);
      setReferrerDialogOpen(false);
      setReferrerPick(null);
      reloadReferrals();
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível salvar o vínculo.');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveReferral = async () => {
    if (!canIndicar) { negarAcesso(); return; }
    setLoading(true);
    try {
      await removeReferralLink({ db, lead, appUser });
      toast.success?.('Vínculo de indicação removido.');
      setReferrerDialogOpen(false);
      setReferrerPick(null);
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível remover o vínculo.');
    } finally {
      setLoading(false);
    }
  };

  // Nota comum do composer: só a anotação na timeline (planProfileNote), sem
  // patch no lead. Mudar fase e mover funil ficam no PhaseChanger
  // (handlePhaseConfirm); o agendamento, no ScheduleWizard.
  // Recebe o texto do compositor e devolve true quando gravou: só então o
  // compositor esvazia o rascunho.
  const saveInteraction = async (text) => {
    if (!canTimeline) { toast.warning('Você não tem permissão para registrar interações neste lead.'); return false; }
    const payload = planProfileNote(text);
    if (!payload) return false;
    setLoading(true);
    try {
      await logInteraction(db, lead, appUser, payload);
      closeComposerIn('note');
      setLoading(false);
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Erro ao salvar.');
    }
    setLoading(false);
    return false;
  };

  // Edição no lugar do Contexto comercial: grava só o campo que mudou
  // (lib/contextWrites.js). A trava é a do cadastro, a mesma da aba Cadastro.
  // Devolve false quando não gravou, para o editor ficar aberto.
  // `from` é o valor da abertura do editor: as etiquetas gravam só a diferença.
  // O editor aberto mora aqui, e não no card, para o rascunho sobreviver à
  // troca de aba, como o rascunho do compositor.
  const [contextEdit, setContextEdit] = useState(null);
  const handleContextSave = async (field, value, from) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return false; }
    if (!canEditCadastro) { negarAcesso(); return false; }
    if (field === 'consultantId' && !canTrocarResponsavel) { negarAcesso(); return false; }
    try {
      const { ok, change } = await saveContextField({ db, lead, appUser, field, value, from, usersList, professores });
      if (!ok) { toast.warning('Esse campo não pode ser salvo.'); return false; }
      if (change) toast.success(`${change.toName} agora é o responsável.`);
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível salvar. Tente novamente.');
      return false;
    }
  };

  // Abre o Cadastro, opcionalmente já numa seção e num campo (o "Fez 18
  // anos"). Sem seção, só troca de aba: a seção que estiver aberta lá continua.
  const openCadastro = (sectionId = null, field = null) => {
    // Sem seção, o pedido velho sai: a gaveta da Gestão não abre no campo de antes.
    setCadastroRequest(sectionId ? { sectionId, field, at: Date.now() } : null);
    onTab('cadastro');
  };

  // Grava uma seção do Cadastro (lib/cadastroWrites.js), só com as chaves dela.
  // A trava é a do cadastro, a mesma do Contexto comercial. Devolve false quando
  // não gravou, e a seção continua aberta com o que foi digitado.
  // `avisa: false` é da gaveta da Gestão, que grava várias seções num Salvar só e
  // dá um aviso no fim.
  const handleCadastroSave = async (sectionId, form, { avisa = true } = {}) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return false; }
    if (!canEditCadastro) { negarAcesso(); return false; }
    try {
      await saveCadastroSection({ db, lead, sectionId, form });
      if (avisa) toast.success('Cadastro salvo!');
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Erro ao salvar o cadastro. Tente novamente.');
      return false;
    }
  };

  // Grava o agendamento montado no ScheduleWizard. Mantém os campos canônicos
  // (nextFollowUp/nextFollowUpType/appointmentType/appointmentScheduledFor) e
  // grava os extras por tipo (modalidade+professor+quantidade p/ aula; unidade p/ visita).
  // Só usuários ATIVOS podem receber tarefa: delegar para quem saiu da academia
  // deixaria a tarefa órfã, sem aparecer para ninguém. O professor também não
  // recebe tarefa de contato, porque não vende (isSeller, em src/lib/acesso.js).
  const activeUsers = useMemo(
    () => (usersList || []).filter(u => u?.id && u.name && u.active !== false && isSeller(u)),
    [usersList]
  );

  // Grava pelo gravarAgendamento (src/lib/agendamentoWrites.js), o mesmo da
  // gaveta do horário da Agenda diária. Devolve false quando não grava, para o
  // assistente ficar como está, e true quando grava.
  const handleWizardConfirm = async (pedido) => {
    setLoading(true);
    const r = await gravarAgendamento({
      db, lead, appUser, canTimeline, canFreepass, freepassOn, freepasses, leadAulas, freepassTypes,
      professores, modalities, units, horariosExperimental, horariosVisita,
    }, pedido);
    setLoading(false);
    if (!r.ok) {
      if (r.negado) negarAcesso();
      else if (r.aviso) toast.warning(r.aviso);
      else toast.error(r.erro);
      return false;
    }
    toast.success(r.mensagem);
    // O lançamento pela aba Contratos não fecha o Agendar que ficou aberto na Linha do tempo.
    if (pedido.freepass?.via !== 'contratos') closeComposerIn('schedule');
    // Também o pedido do "Marcar pessoa" da Agenda, que chega sem encaixe.
    esquecerEncaixe();
    return true;
  };

  // Os gravadores do WhatsApp e da Ligação também recebem o texto do
  // compositor e devolvem true quando gravaram.
  // `via` é o "Enviar por" do Conversar: 'stronizap' abre a conversa no
  // Stronizap com a mensagem pronta na caixa, só com a integração conectada.
  // A linha do tempo grava o mesmo texto nos dois caminhos, que a leitura da
  // linha do tempo e do último registro reconhecem.
  const handleSendWhatsAppMessage = async (text, via = 'whatsapp') => {
    if (!canTimeline) { toast.warning('Você não tem permissão para registrar interações neste lead.'); return false; }
    const msg = String(text ?? '').trim();
    if (!msg) { toast.warning('Escreva a mensagem antes de enviar.'); return false; }
    const href = via === 'stronizap' && appUser?.tenantZap ? stronizapHref(contact.phone, msg) : whatsappHref(contact.phone, msg);
    if (!href) { toast.warning('Lead sem WhatsApp cadastrado.'); return false; }
    setLoading(true);
    try {
      // Abre o WhatsApp (ou o Stronizap) com a mensagem digitada e registra o envio na linha do tempo.
      window.open(href, '_blank', 'noopener,noreferrer');
      await logInteraction(db, lead, appUser, {
        text: `📲 Mensagem WhatsApp enviada: ${msg}`,
        type: 'note'
      });
      closeComposerIn('whatsapp');
      setLoading(false);
      return true;
    } catch (e) {
      console.error(e);
      // A janela abre antes de gravar (o navegador bloqueia a que abre depois de
      // esperar a rede): enviar de novo abriria outra conversa.
      toast.error('A conversa abriu, mas o envio não ficou registrado. Registre como anotação, sem abrir de novo.');
    }
    setLoading(false);
    return false;
  };

  const handleLogCall = async (text) => {
    if (!canTimeline) { toast.warning('Você não tem permissão para registrar interações neste lead.'); return false; }
    const summary = String(text ?? '').trim();
    if (!summary) { toast.warning('Resuma o que rolou na ligação antes de salvar.'); return false; }
    setLoading(true);
    try {
      await logInteraction(db, lead, appUser, {
        text: `📞 Ligação: ${summary}`,
        type: 'note'
      });
      closeComposerIn('call');
      setLoading(false);
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível registrar a ligação.');
    }
    setLoading(false);
    return false;
  };

  // O ProfileComposer manda o modo e o texto; cada modo cai no seu gravador.
  const submitComposerText = (mode, text, opts) => {
    if (mode === 'whatsapp') return handleSendWhatsAppMessage(text, opts?.via);
    if (mode === 'call') return handleLogCall(text);
    return saveInteraction(text);
  };

  // ----- Derived computations -----
  const firstName = (lead.name || '').split(' ')[0] || 'lead';

  // Ciclo de vida (cliente) p/ os selos do cabeçalho e a aba Indicações.
  const isClient = lead.lifecycleStage === 'cliente' || isLeadConverted(lead);
  // Presenças e a faixa "Sem vir" (2C): só cliente e só com o Stronix 2.0.
  const presencasOn = freepassOn && isClient;
  // A agenda na Frequência (Agendas, PR 2): cliente com o Stronix 2.0 e algum
  // contrato com regra de agenda, em qualquer situação: com o contrato vencido
  // ou cancelado o plano do aluno fica, para o horário fixo preso a ele poder
  // ser tirado.
  const aulasOn = presencasOn
    && contratosDaAgenda({ contratos, planos, leadId: lead.id, agora: new Date() }).some((x) => Object.keys(x.regras).length > 0);
  // Aba ativa da ficha, vinda do endereço. A aba Indicações só existe para
  // cliente, e a aba Cadastro só para quem edita cadastro (o professor e quem
  // está sem login não a veem). Um link de uma aba que a pessoa não tem abre a
  // Linha do tempo. Não é redirect de propósito: se a pessoa é cliente só se
  // sabe depois de o documento carregar, e um redirect ali trocaria o endereço
  // toda vez que a ficha demora.
  // Chave que não é aba (a antiga 'crm', por exemplo) também abre a Linha do
  // tempo, para a ficha nunca ficar sem conteúdo.
  // As abas antigas Presenças e Aulas abrem a Frequência, sem trocar o endereço.
  const abaPedida = tab === 'presencas' || tab === 'aulas' ? 'frequencia' : tab;
  const activeProfileTab = !Object.hasOwn(FICHA_TABS, abaPedida || '')
    || (abaPedida === 'referrals' && !isClient)
    || (abaPedida === 'cadastro' && !canEditCadastro)
    || (abaPedida === 'financeiro' && !financeiroOn)
    || (abaPedida === 'frequencia' && !presencasOn)
    ? 'timeline'
    : abaPedida;
  // Funil UPGRADE (lib/upgradeFunnel.js): é o único funil que um cliente pode
  // ocupar, e a etapa dele mora em upgradeStageId, não em status.
  const upgradeFunnel = getUpgradeFunnel(safeFunnels);
  // upgradeStageIdOf cai na entrada quando a etapa gravada foi apagada em
  // Configurações — mesma regra do board, senão ficha e card discordariam.
  const upgradeStage = lead.upgradeStageId
    ? (statuses || []).find((s) => s.id === upgradeStageIdOf(lead, statuses, upgradeFunnel?.id)) || null
    : null;
  // O PhaseChanger destaca a etapa atual pelo `status`. Para o cliente, passa
  // uma cópia com o status igual ao nome da etapa de Upgrade, só para o
  // destaque — a escrita continua em upgradeStageId (handlePhaseConfirm).
  const phaseChangerLead = isClient
    ? { ...lead, funnelId: upgradeFunnel?.id || '', status: upgradeStage?.name || '' }
    : lead;
  // Lead não entra em funil de sistema pela ficha: Renovações, Vencidos e
  // Upgrade projetam CLIENTES por query, então um lead com funnelId apontando
  // para eles sumiria de todo board. Indicações fica: é fluxo de lead.
  const phaseChangerFunnels = isClient
    ? (upgradeFunnel ? [upgradeFunnel] : [])
    : safeFunnels.filter((f) => !isSystemFunnel(f) || isReferralFunnel(f));
  // Os funis do "Reativar lead": os mesmos do "Mudar fase", com fase aberta, e
  // o de Indicações só para quem já tem o indicador (reactivationFunnels).
  const reactivateFunnels = isClient ? [] : reactivationFunnels(phaseChangerFunnels, statuses, {
    isReferral: isReferralFunnel, hasReferrer: Boolean(lead.referredById)
  });
  // Estado de ciclo de vida da pessoa (fonte única em lib/leadState.js): dita o
  // tom/rótulo/hint do cabeçalho, o anel do RingAvatar e o alerta contextual.
  // No Stronilead (sem o Stronix 2.0), o lead no passe livre da aula marcada é
  // Visitante, com o anel azul claro (teal) do Gestão: lead > visitante >
  // cliente (Johnny, 11/12/2026). Com o módulo, a etiqueta Visitante sai do
  // freepass (freepassTag), e o estado fica como está.
  const estadoDaPessoa = deriveLeadState(lead, new Date(), contractThresholdDays);
  const passeVisitante = !freepassOn && estadoDaPessoa.key === 'lead' ? passeVisitanteOf(lead, new Date()) : null;
  const profileState = passeVisitante
    ? { ...estadoDaPessoa, key: 'visitante', label: `Visitante · ${passeVisitante.texto}`, tone: 'teal' }
    : estadoDaPessoa;
  const profileTone = getTone(profileState.tone);

  // Indicações: funil de sistema (pro cinto do PhaseChanger e pro chip
  // "Vincular indicador") + dados da aba do CLIENTE. Contagem quando a ficha
  // de cliente abre; lista só quando a aba ativa.
  const referralFunnel = getReferralFunnel(safeFunnels);
  const isInReferralFunnel = Boolean(referralFunnel && lead.funnelId === referralFunnel.id);
  const { count: referralsCount, items: referralItems, loading: referralsLoading, reload: reloadReferrals } =
    useReferrals({ db, leadId: lead.id, enabled: isClient, active: activeProfileTab === 'referrals' });
  // Os títulos do Financeiro só são lidos com a aba aberta, o módulo e quem
  // vende, presos ao portão de ociosidade.
  // Com a ficha aberta, e não só com a aba: o aviso "Parcela vencida" do
  // cabeçalho e o cancelamento do contrato também leem os títulos.
  const { titulos, erro: titulosErro } = useLeadTitulos({ db, leadId: lead.id, dono: donoFiltro(appUser, 'financeiro'), active: listenersActive && financeiroOn });
  // O estado de falta é lido com a ficha aberta (a faixa e o ponto da aba), e os
  // meses de presença só com a aba aberta.
  const hojeDia = hojeEmBrasilia();
  const faltoso = useFaltosoDoAluno({ db, leadId: lead.id, active: listenersActive && presencasOn });
  // O mês que a aba Frequência mostra (null é o de hoje). A leitura vai três
  // meses além dele, para a seta do mês anterior saber se ainda há presença.
  const [mesPresencas, setMesPresencas] = useState(null);
  const presencas = usePresencasDoAluno({
    db, leadId: lead.id, active: presencasOn && activeProfileTab === 'frequencia', hojeDia,
    ate: mesPresencas ? mesAntes(mesPresencas, 3) : null,
  });
  const faixaFalta = presencasOn ? faixaDe(faltoso, hojeDia, professorNameById(professores, faltoso?.professorId)) : null;
  // O bloqueio por inadimplência, calculado das parcelas já lidas.
  const bloqueio = financeiroOn && isClient
    ? bloqueioDoCliente({ maisAntiga: vencidasPorCliente(titulos, hojeDia).get(lead.id)?.maisAntiga, lead, config: financeiro, hoje: hojeDia })
    : null;
  const parcelaVencida = financeiroOn && (titulos || []).some((t) => situacaoDoTitulo(t, hojeEmBrasilia()) === 'vencido');
  // Cadastro à mão de indicações (botão Indicações do cabeçalho e aba Indicações). Só existe
  // com o funil Indicações e a etapa de entrada, a mesma trava do "É uma
  // indicação?" do Novo lead, e só para quem pode editar e cadastrar indicação.
  const referralEntry = referralFunnel ? getReferralEntryStage(statuses, referralFunnel.id) : null;
  const canQuickReferral = isClient && !isReadOnly && canIndicar && Boolean(referralFunnel && referralEntry);
  const [quickReferralOpen, setQuickReferralOpen] = useState(false);
  // "Quer cancelar": a conversa é da coordenação, na Meta do STRONIX Coach.
  const [querCancelarOpen, setQuerCancelarOpen] = useState(false);
  // Quem só dá aula marca pelo Registrar contato da Meta dele; a ficha do professor não tem Mais ações.
  const querCancelarOn = freepassOn && isClient && !soDaAula(appUser);
  // O nome do aluno na Comunidade do app: a recepção tira o de quem pedir, e o do
  // menor só entra com a autorização do responsável.
  const [comunidadeOpen, setComunidadeOpen] = useState(false);
  const comunidadeOn = freepassOn && isClient && canEditCadastro;
  const querCancelar = freepassOn && isClient && emConversaDeCancelar(lead, { estado: faltoso });

  // Classificação + filtro da timeline (helpers compartilhados em lib/timeline.js).
  // O marco de início fica embaixo da observação do cadastro, que nasce no
  // mesmo horário que ele quando o lead vem do Stronizap.
  // Guardado pela lista que chega do Firestore, para a ficha não reclassificar
  // o histórico inteiro a cada tecla digitada no compositor.
  const interactionsWithClass = useMemo(() => originLastOnTies(
    (interactions || []).map(i => ({ ...i, _kind: classifyInteraction(i) }))
  ), [interactions]);
  // O último registro de texto, que o compositor mostra ao abrir.
  const lastText = useMemo(() => lastRecordOf(interactionsWithClass), [interactionsWithClass]);

  // Origem de cada mudança de fase, reconstruída da transição anterior: a origem
  // de uma transição é o destino da transição imediatamente anterior (em ordem
  // cronológica). Permite exibir "[origem] → [destino]" na timeline como no
  // protótipo, mesmo gravando só o destino. Best-effort: a 1ª transição fica sem
  // origem (mostra só o destino); eventos sem etapa entre [colchetes] (ex.: Perda
  // "Lead perdido…", reabertura) não entram na cadeia.
  // Origem de cada mudança de fase + quanto tempo o lead ficou na anterior.
  // A origem é o destino da transição anterior (só o destino é gravado); a
  // duração sai da diferença entre transições, com o cadastro do lead como
  // régua da primeira. Ver buildStageTransitions em lib/timeline.js.
  // useMemo, com a origem do desfecho abaixo: cada tecla no compositor
  // redesenha a ficha, e sem isso todo evento da lista era redesenhado junto
  // (review de 02/12/2026; o TimelineEvent é memo).
  const leadCreatedMs = lead.createdAt?.getTime?.() ?? null;
  const stageTransitions = useMemo(() => buildStageTransitions(
    interactionsWithClass.filter(i => i._kind === 'status'),
    leadCreatedMs == null ? lead.createdAt : new Date(leadCreatedMs)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a data entra pelo valor, e não pelo objeto, que é novo a cada leitura
  ), [interactionsWithClass, leadCreatedMs]);

  // O desfecho aponta de volta para o agendamento que o originou: o
  // agendamento mais recente ANTES dele. Dado real — não há campo ligando os
  // dois, mas a ordem cronológica resolve. `via` diz se ele veio do Stronizap.
  // O Remarcar da Meta Diária também conta como agendamento
  // (isAppointmentReschedule): a nota dele não é linha de agendamento, e sem
  // ele o desfecho apontaria para o agendamento de antes do Remarcar. O
  // Remarcar de outro dia é as duas coisas na mesma linha, o desfecho
  // "reagendado" do agendamento de antes e o agendamento novo: por isso o
  // rodapé sai antes de ele virar a origem.
  const outcomeOrigin = useMemo(() => {
    const chrono = interactionsWithClass
      .filter(i => i.createdAt instanceof Date)
      .slice()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const map = {};
    let lastScheduled = null;
    chrono.forEach(i => {
      if (i.appointmentOutcome && lastScheduled) {
        map[i.id] = { at: lastScheduled.createdAt, by: lastScheduled.consultantName, via: lastScheduled.via ?? null, byAi: lastScheduled.byAi === true };
      }
      if (i.type === FREEPASS_INTERACTION_TYPE) return; // freepass cai em Agendamentos, mas não agenda visita nem aula
      // Só agendamento de visita ou aula: a mensagem agendada depois da visita
      // não é a origem do desfecho dela (review de 02/12/2026).
      const scheduled = !i.appointmentOutcome && i._kind === 'appointment' && ['visit', 'class'].includes(parseAppointment(i)?.kind);
      if (isAppointmentReschedule(i) || scheduled) lastScheduled = i;
    });
    return map;
  }, [interactionsWithClass]);

  // O interruptor de Sistema é aplicado ANTES do filtro e da busca — assim os
  // cinco contadores saem da MESMA lista que o clique realmente exibe (o mockup
  // errava isso: mostrava o total bruto em "Tudo").
  const timelineVisible = showSystem
    ? interactionsWithClass
    : interactionsWithClass.filter(i => i._kind !== TIMELINE_SYSTEM_KIND);
  const systemHiddenCount = interactionsWithClass.length - timelineVisible.length;

  const timelineSearched = (() => {
    const q = timelineQuery.trim().toLowerCase();
    if (!q) return timelineVisible;
    return timelineVisible.filter(i => `${i.text || ''} ${i.consultantName || ''}`.toLowerCase().includes(q));
  })();

  // Cartão do dia (Parte B, desenho B): as linhas do Stronizap de um mesmo dia
  // viram um bloco só. Só para a tela, e depois da busca: interactionsWithClass,
  // o último registro, as transições e a origem do desfecho seguem com as
  // linhas gravadas. As pílulas e o "N registros" do mês contam o cartão como
  // um; o número da aba continua contando linhas. Sem linha do Stronizap, a
  // lista é a mesma.
  const timelineShown = groupZapSignalDays(timelineSearched);

  const timelineCounts = Object.fromEntries(
    TIMELINE_FILTERS.map(f => [f.id, timelineShown.filter(i => matchesTimelineFilter(i._kind, f.id)).length])
  );

  const filteredInteractions = timelineShown.filter(i => matchesTimelineFilter(i._kind, timelineFilter));

  const groupedEvents = groupTimeline(filteredInteractions.slice(0, timelineLimit));
  // O "N registros" do mês conta o mês inteiro, mesmo com parte dele escondida.
  const monthTotals = new Map(groupTimeline(filteredInteractions).map(([label, events]) => [label, events.length]));
  const timelineHidden = Math.max(0, filteredInteractions.length - timelineLimit);

  // Lead cadastrado pelo Stronizap já fecha a linha do tempo com o marco de
  // início (ZapSignupMarker). Com ele, a linha genérica "Início da jornada" sai,
  // senão o começo aparece duas vezes.
  const hasOriginMarker = interactionsWithClass.some(i => i._kind === 'origin');

  // O que vem a seguir (visita, aula, próximo contato), lido dos campos do lead.
  const upNext = upNextOf(lead);

  // Remarcar: o Agendar nasce de novo, já no tipo do item. O foco solto vai
  // para o primeiro passo dele (o StageHead só pega o foco que está no body), e
  // o compositor, que fica acima do A seguir, volta à tela. O foco só é solto
  // quando está no A seguir ou no registro, onde o desfecho o deixou: depois da
  // gravação, quem já foi digitar em outro lugar continua onde está.
  const openScheduleFor = (item) => {
    const a = document.activeElement;
    if (!agendarEmJanela && a && (a === registroRef.current || a.closest?.('[aria-label="A seguir"]'))) a.blur();
    setScheduleStart((s) => ({ type: schedulePresetOf(item), remarcar: true, n: s.n + 1 }));
    setComposer({ open: true, mode: 'schedule' });
    if (agendarEmJanela) return;
    requestAnimationFrame(() => composerRef.current?.scrollIntoView?.({ block: 'nearest' }));
  };
  const handleReschedule = (item) => {
    if (!canTimeline) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    openScheduleFor(item);
  };

  // Marcar desfecho, na visita e na aula de hoje e nas de outro dia que ficaram
  // sem desfecho (desfechoAtrasado.js): o gravador da Meta Diária
  // (writeAppointmentOutcome), com a regra da Agenda de hoje (outcomeOptionsFor). O Compareceu pode levar o lead
  // para Negociação, então a trava é a de mudar fase. Quem não veio precisa de
  // data nova: o Agendar abre na hora, no mesmo tipo, como na Meta Diária.
  const handleOutcome = async (item, choice) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canMudarFase) { negarAcesso(); return; }
    // Só esses compromissos têm desfecho (canOutcome, do upNextOf): a trava
    // vale aqui também, e não só no botão.
    if (outcomeBusy.current || savingOutcomeId || !item?.canOutcome || (choice !== 'attended' && choice !== 'no_show')) return;
    const options = outcomeOptionsFor(item, { lead, interactions });
    if (!options) return;
    // O balão fecha e o botão dele fica desligado, e depois o item sai do A
    // seguir: o foco espera no registro, onde o desfecho aparece, e nunca cai
    // no body.
    registroRef.current?.focus({ preventScroll: true });
    outcomeBusy.current = true;
    setSavingOutcomeId(item.id);
    try {
      await writeAppointmentOutcome({ db, lead, outcome: choice, appUser, statuses, ...options });
      toast.success(choice === 'attended' ? `Presença de ${firstName} confirmada.` : `${firstName} marcado como não veio.`);
      if (choice === 'no_show') openScheduleFor(item);
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível salvar o desfecho. Tente novamente.');
    } finally {
      outcomeBusy.current = false;
      setSavingOutcomeId(null);
    }
  };

  // "Ver no histórico": limpa o filtro e a busca, para o registro aparecer,
  // leva o foco e a tela até ele e o destaca por um instante.
  const goToEvent = (id) => {
    setTimelineFilter('all');
    setTimelineQuery('');
    // Sem filtro nem busca, a lista é a do interruptor de Sistema: o registro
    // além do que está desenhado faz a lista crescer até ele.
    const pos = groupZapSignalDays(timelineVisible).findIndex((i) => i.id === id);
    if (pos >= timelineLimit) setTimelineLimit(Math.ceil((pos + 1) / TIMELINE_MOSTRA) * TIMELINE_MOSTRA);
    setFlashId(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 1600);
    requestAnimationFrame(() => {
      const el = document.getElementById(`ev-${id}`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView?.({ block: 'center' });
    });
  };

  // Histórico de contratos (aba Contratos): todos os contratos do lead, mais
  // recentes primeiro.
  const leadContracts = (Array.isArray(contratos) ? contratos : [])
    .filter(c => c.leadId === lead.id)
    .sort((a, b) => (getSafeDateOrNull(b.startsAt)?.getTime() || 0) - (getSafeDateOrNull(a.startsAt)?.getTime() || 0));

  // O contrato VIGENTE tem card próprio; a corrente do histórico lista só os
  // anteriores (repeti-lo duplicava plano, valor e vigência 42px abaixo).
  // Os contratos com recorrência, para o Cartão do Mais ações.
  const noCartao = financeiroOn ? contratosNoCartao(leadContracts, appUser) : [];
  const cartoes = noCartao.map((c) => ({ id: c.id, nome: c.planName || 'contrato', selo: seloDoCartao(c, hojeDia) }));
  const contratoDoCartao = noCartao.find((c) => c.id === cartaoId) || null;
  const currentContract = leadContracts.find(c => c.id === lead.currentContractId) || null;

  // O que a faixa de baixo do cabeçalho mostra (src/lib/profileBand.js).
  const bandNow = new Date();
  // Com os docs chegados, o chip sai deles (o resumo do lead pode estar velho).
  const running = freepasses ? activeFreepassesOf(lead, freepasses, bandNow) : null;
  // Aluno com contrato valendo (ativo, a vencer, trancado ou agendado) que faz
  // freepass de outra modalidade está num Upgrade; o resto é Visitante.
  const freepassTag = freepassTagOf({
    lead: running ? { ...lead, ...freepassSummaryPatch(running, bandNow) } : lead,
    contractActive: ['cliente_ativo', 'a_vencer', 'trancado', 'agendado'].includes(profileState.key),
    now: bandNow,
  });
  const band = {
    next: nextStepCell(lead, bandNow),
    mid: isClient
      ? contractCell({ lead, contracts: leadContracts, now: bandNow, thresholdDays: contractThresholdDays })
      : stageCell({ lead, statuses, funnels: safeFunnels, interactions, now: bandNow }),
    team: teamCell(lead),
    age: ageChip(lead, bandNow),
    since: isClient ? clientSinceCell({ lead, contracts: leadContracts, now: bandNow }) : null,
  };

  // "Próximo passo" do cabeçalho: volta o registro para Tudo, limpa a busca, vai
  // para a Linha do tempo pelo mesmo caminho das abas (a aba Cadastro fica
  // montada e não perde a seção aberta) e põe o foco no item do "A seguir".
  const goToNext = () => {
    const id = band.next.item?.id;
    setTimelineFilter('all');
    setTimelineQuery('');
    onTab('timeline');
    setTimeout(() => {
      const el = id ? document.getElementById(`next-${id}`) : null;
      el?.scrollIntoView?.({ block: 'center' });
      el?.focus?.({ preventScroll: true });
    }, 0);
  };

  // "Ver na Linha do tempo" do balão do dia (aba Frequência): troca de aba e,
  // com ela montada, leva ao evento como o "Ver no histórico".
  const verNaLinhaDoTempo = (id) => {
    onTab('timeline');
    setTimeout(() => goToEvent(id), 0);
  };

  // "Ver presenças" da faixa: troca para a aba Frequência e leva o foco até ela.
  const goToPresencas = () => {
    onTab('frequencia');
    setTimeout(() => document.querySelector('[role="tab"][id$="-trigger-frequencia"]')?.focus?.(), 0);
  };

  // ----- Render helpers -----
  const copyPhone = async (phone) => {
    try {
      await navigator.clipboard.writeText(String(phone || ''));
      toast.success('Número copiado.');
    } catch {
      toast.info('Copie o número manualmente.');
    }
  };

  // O que o Cadastro obrigatório ainda pede desta pessoa (só a ficha da Gestão mostra).
  const cadastroObrigatorio = freepassOn && cadastro ? {
    config: cadastro,
    quem: isClient ? 'cliente' : 'lead',
    hoje: toDateInputValue(new Date()),
    catalogos: { origem: origens, objetivo: dores, modalidade: modalities, professor: professores },
  } : null;

  return {
    cadastroObrigatorio,
    interactions, freepassOn, contractThresholdDays, contratos, planos, renewalCheckpoints, freepassTypes,
    modalities, financeiro, horariosOn, freepasses, leadAulas, pendingAula, isReadOnly, canTimeline,
    canEditCadastro, canMudarFase, canPerda, canTrocarResponsavel, canContrato, podeContrato,
    algumaDeContrato, canFreepass, financeiroOn, freepassOpen, setFreepassOpen, canIndicar, safeFunnels,
    cadastroRequest, loading, lossModalOpen, setLossModalOpen, reactivateOpen, setReactivateOpen,
    matriculaOpen, setMatriculaOpen, matriculaMode, contractAction, setContractAction, editingContractId,
    setEditingContractId, activatingId, setActivatingId, freepassChoice, composer, composerDrafts,
    setComposerDrafts, aulaMove, setAulaMove, registrosDosHorarios, erroDosHorarios, agendamentosDoLead, lerHorariosAte,
    plannerDe, wizardOpen, scheduleStart, openComposer, closeComposer, esquecerEncaixe, podeEncaixar,
    irEncaixar, closeComposerIn, composerRef, registroAberto, setRegistroAberto, maisAcoesRef, setCartaoId,
    podeRegistro, headerRef, headerGone, registroRef, savingOutcomeId, flashId, setTimelineLimit,
    photoMenuOpen, setPhotoMenuOpen, photoBusy, handlePhotoPicked, handlePhotoRemove, referrerDialogOpen,
    setReferrerDialogOpen, exclusaoBarrada, setExclusaoBarrada, excluirOpen, setExcluirOpen, excluirDeVez, referrerPick, setReferrerPick,
    timelineFilter, setTimelineFilter, showSystem, setShowSystem, timelineQuery, setTimelineQuery, contact,
    handleWhatsApp, handleStronizap, handleDelete, handleWin, openFreepass, confirmFreepass, endFreepass, freepassAEncerrar, setFreepassAEncerrar, confirmEndFreepass,
    canCardSchedule, remarcarAula, agendarAula, saveAulaMove, handleRenew, openContractAction,
    openContractEdit, openActivate, contractById, confirmLoss, handlePhaseConfirm, handleReactivate,
    referralWaHref, copyReferralLink, handleSaveReferral, handleRemoveReferral, contextEdit, setContextEdit,
    handleContextSave, openCadastro, handleCadastroSave, activeUsers, handleWizardConfirm,
    submitComposerText, firstName, isClient, presencasOn, aulasOn, activeProfileTab, upgradeFunnel,
    upgradeStage, phaseChangerLead, phaseChangerFunnels, reactivateFunnels, profileState, profileTone,
    referralFunnel, isInReferralFunnel, referralsCount, referralItems, referralsLoading, reloadReferrals, titulos,
    titulosErro, hojeDia, faltoso, mesPresencas, setMesPresencas, presencas, faixaFalta, bloqueio,
    parcelaVencida, referralEntry, canQuickReferral, quickReferralOpen, setQuickReferralOpen,
    querCancelarOpen, setQuerCancelarOpen, querCancelarOn, comunidadeOpen, setComunidadeOpen, comunidadeOn,
    querCancelar, interactionsWithClass, lastText, stageTransitions, outcomeOrigin, systemHiddenCount,
    timelineCounts, filteredInteractions, groupedEvents, monthTotals, timelineHidden, hasOriginMarker,
    upNext, handleReschedule, handleOutcome, goToEvent, leadContracts, cartoes, contratoDoCartao,
    currentContract, bandNow, freepassTag, band, goToNext, verNaLinhaDoTempo, goToPresencas, copyPhone
  };
}

export { useFicha, TIMELINE_MOSTRA };
