import { useState, useMemo, useRef } from 'react';
import { collection, doc, deleteDoc, getDocs, updateDoc, writeBatch, query, where, serverTimestamp } from 'firebase/firestore';
import { appId, LEADS_PATH, INTERACTIONS_PATH, CONTRACTS_PATH, storage } from '../lib/firebase.js';
import { uploadLeadPhoto, deleteLeadPhoto } from '../lib/leadPhoto.js';
import { logInteraction, logInteractions } from '../lib/interactions.js';
import { useLeadTimeline } from '../hooks/useLeadTimeline.js';
import { useLeadFreepasses } from '../hooks/useLeadFreepasses.js';
import { useLeadAulas } from '../hooks/useLeadAulas.js';
import { useRegistrosDosHorarios } from '../hooks/useRegistrosDosHorarios.js';
import { conferirVaga, gravarVagaNoLote } from '../lib/agenda/horariosExpWrites.js';
import { planoDoEncaixe, vagasDoEncaixe, semEncaixe } from '../lib/agenda/encaixe.js';
import { TIPOS_DE_HORARIO, horariosPara, nomesJuntos } from '../lib/agenda/horariosExp.js';
import { useLeadTitulos } from '../hooks/useLeadTitulos.js';
import { FinanceiroTab } from '../components/profile/financeiro/FinanceiroTab.jsx';
import { useFaltosoDoAluno } from '../hooks/useFaltosoDoAluno.js';
import { usePresencasDoAluno } from '../hooks/usePresencasDoAluno.js';
import { FaltaBanner } from '../components/profile/FaltaBanner.jsx';
import { FrequenciaTab } from '../components/profile/frequencia/FrequenciaTab.jsx';
import { contratosDaAgenda } from '../lib/agenda/aluno.js';
import { RiscoPilula } from '../components/profile/RiscoPilula.jsx';
import { faixaDe, mesAntes } from '../lib/faltosos/fichaPresencas.js';
import { hojeEmBrasilia, situacaoDoTitulo } from '../lib/financeiro/titulos.js';
import { FreepassLaunchModal } from '../modals/FreepassLaunchModal.jsx';
import { FreepassAulaModal } from '../modals/FreepassAulaModal.jsx';
import { FREEPASS_INTERACTION_TYPE, activeFreepassesOf, freepassChoiceFor, freepassPickMatches, freepassSummaryPatch, freepassTagOf, launchCheck, leadPointsTo } from '../lib/visitante.js';
import { writeFreepassEnd, writeFreepassLaunch } from '../lib/freepassWrites.js';
import { extraAulaRecords, freepassLaunchParts, freepassScheduleWrites, readLeadAulas, reusablePendingAula, writeFreepassAulaMove } from '../lib/freepassAgendaWrites.js';
import { slotPatchFor } from '../lib/slotPatch.js';
import { AULA_STATUS, recordPlanFor } from '../lib/aulas.js';
import { useReferrals } from '../hooks/useReferrals.js';
import { withBucket } from '../lib/leadDerived.js';
import { planStageMove, planLoss, planUpgradeMove, planUpgradeDecline, stageMoveBlockMessage, withStageEntered, reactivationFunnels, REACTIVATED_NOTE } from '../lib/stageMove.js';
import { canEditLead, isLeadConverted } from '../lib/leads.js';
import { ACTIONS, can, donoFiltro, isSeller } from '../lib/acesso.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { normalizeAppointmentType, getSafeDateOrNull } from '../lib/dates.js';
// firstName vira contactFirstName: o arquivo já tem um firstName local, do próprio lead.
import { contactLabel, contactOf, firstName as contactFirstName, hasPhone, isMinorNow, stronizapHref, telHref, whatsappHref } from '../lib/guardian.js';
import { ConversarMenu } from '../components/profile/ConversarMenu.jsx';
import { hasLiveContract } from '../lib/contracts.js';
import { isSystemFunnel } from '../lib/funnels.js';
import { planProfileNote } from '../lib/profileNote.js';
import { getReferralFunnel, getReferralEntryStage, buildReferralShareLink, buildReferralWhatsAppText, isReferralFunnel } from '../lib/referrals.js';
import { getUpgradeFunnel, upgradeStageIdOf } from '../lib/upgradeFunnel.js';
import { commitReferralLink, removeReferralLink } from '../lib/referralsWrites.js';
import { deriveLeadState, getTone, phaseToneName } from '../lib/leadState.js';
import { passeVisitanteOf } from '../lib/freePass.js';
import { professorNameById } from '../lib/professores.js';
import { rescheduleRecordWrites, markConvertingAula } from '../lib/aulasWrites.js';
import { buildSchedulePatch, appointmentTaskOwnerFor, taskOwnerText } from '../lib/schedulePatch.js';
import { cn } from '../lib/utils.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { Btn } from '../components/ui/Btn.jsx';
import { TagBadge } from '../components/ui/Badges.jsx';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs.jsx';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../components/ui/dialog.jsx';
import { lerPendenciasDaExclusao } from '../lib/exclusaoDoLeadLeitura.js';
import { RingAvatar } from '../components/profile/RingAvatar.jsx';
import { PhotoCaptureMenu } from '../components/profile/PhotoCaptureMenu.jsx';
import { PhaseChanger } from '../components/profile/PhaseChanger.jsx';
import { ReferralsSection } from '../components/profile/ReferralsSection.jsx';
import { ReferrerPicker } from '../components/profile/ReferrerPicker.jsx';
import { ScheduleWizard } from '../components/profile/ScheduleWizard.jsx';
import { ProfileComposer } from '../components/profile/ProfileComposer.jsx';
import { EMPTY_DRAFTS } from '../lib/quickTexts.js';
import { lastRecordOf } from '../lib/lastRecord.js';
import { ContractsTab } from '../components/profile/contracts/ContractsTab.jsx';
import { LossReasonModal } from '../modals/LossReasonModal.jsx';
import { ReactivateLeadModal } from '../modals/ReactivateLeadModal.jsx';
import { LancarContrato } from '../modals/LancarContrato.jsx';
import { ContractOutcomeModal } from '../modals/ContractOutcomeModal.jsx';
import { ContractEditModal } from '../modals/ContractEditModal.jsx';
import { ContractActivateModal } from '../modals/ContractActivateModal.jsx';
import { QuickReferralModal } from '../modals/QuickReferralModal.jsx';
import { ContextCard } from '../components/profile/ContextCard.jsx';
import { CadastroTab } from '../components/profile/cadastro/CadastroTab.jsx';
import { saveCadastroSection } from '../lib/cadastroWrites.js';
import { UpNextList } from '../components/profile/UpNextList.jsx';
import { MoreActionsMenu } from '../components/profile/MoreActionsMenu.jsx';
import { RegistroGaveta } from '../components/profile/registro/RegistroGaveta.jsx';
import { ProfileHeaderBand } from '../components/profile/ProfileHeaderBand.jsx';
import { ReferralsMenu } from '../components/profile/ReferralsMenu.jsx';
import { StickyMini } from '../components/profile/StickyMini.jsx';
import { useHeaderGone } from '../hooks/useHeaderGone.js';
import { ageChip, arrivedText, clientSinceCell, contractCell, nextStepCell, stageCell, stateChipText, teamCell } from '../lib/profileBand.js';
import { TimelineBar } from '../components/profile/TimelineBar.jsx';
import { TimelineEvent } from '../components/profile/TimelineEvent.jsx';
import { upNextOf } from '../lib/upNext.js';
import { writeAppointmentOutcome } from '../lib/appointmentOutcome.js';
import { outcomeOptionsFor, schedulePresetOf } from '../lib/fichaOutcome.js';
import { saveContextField } from '../lib/contextWrites.js';
import { FICHA_TABS, canAccess, hrefFor } from '../lib/routes.js';
import { useLocation, useNavigate } from 'react-router';
import {
  groupTimeline,
  classifyInteraction,
  buildStageTransitions,
  matchesTimelineFilter,
  TIMELINE_FILTERS,
  TIMELINE_SYSTEM_KIND,
  originLastOnTies,
  isAppointmentReschedule,
  parseAppointment,
  groupZapSignalDays
} from '../lib/timeline.js';
import { ArrowLeft, Award, CalendarCheck, Cake, Clock, FileText, Handshake, IdCard, MessageCircle, Pencil, Phone, RotateCcw, Search, TrendingUp, Wallet } from 'lucide-react';

// Chip de contagem ao lado do label da aba (Linha do tempo / Contratos).
function TabCount({ n, active }) {
  return (
    <span className={cn(
      'num text-[10.5px] font-semibold px-1 h-[16px] min-w-[16px] rounded grid place-items-center',
      active
        ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
        : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400'
    )}>{n}</span>
  );
}

// onBack é o Voltar da rota (voltar do navegador, ou a lista quando a ficha
// abriu direto numa aba nova). onDeleteStart e onDeleteFailed avisam a rota
// para trocar a ficha por "Excluindo a ficha…" e devolver se a exclusão falhar.
// listenersActive é o portão de ociosidade do App, repassado à linha do tempo.
// Pílula neutra do chip da idade no cabeçalho.
const CHIP_IDADE = 'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[13px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200';
// O Conversar do cabeçalho, no desenho do Btn brand md que ele substitui.
const CONVERSAR_FICHA = 'inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 text-[12.5px] font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-brand-700 active:scale-[.98] outline-none focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background';

// Quantos registros a linha do tempo desenha de cada vez.
const TIMELINE_MOSTRA = 50;

function LeadProfileView({ lead, tab, onTab, onBack, onDeleteStart, onDeleteFailed, listenersActive = true, appUser, statuses, tags, lossReasons, usersList, db, funnels, sources = [] }) {
  // Timeline por query própria (G2): histórico COMPLETO do lead (índice #10),
  // ao vivo. Antes vinha do prop global filtrado por leadId — que pós-G2 é só o
  // mês corrente. A ficha remonta por lead (key), então o hook não reseta.
  const interactions = useLeadTimeline({ db, leadId: lead?.id, active: listenersActive });
  // Freepass só existe com o módulo Stronix 2.0 (faltosos); sem ele a ficha é a de antes.
  const freepassOn = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const freepasses = useLeadFreepasses({ db, leadId: lead?.id, active: listenersActive && freepassOn });
  // Os registros de aula da pessoa: o Agendar de aula move a aula pendente
  // (currentAulaId 'agendada'), e o freepass dela é o movingFreepassId.
  const leadAulas = useLeadAulas({ db, leadId: lead?.id, active: listenersActive && freepassOn });
  const pendingAula = (lead?.currentAulaId && (leadAulas || []).find((r) => r.id === lead.currentAulaId && r.status === AULA_STATUS.AGENDADA)) || null;
  const movingFreepassId = pendingAula?.freepassId || null;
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
    // Transferir e Dar dias (Registro geral, fase 2) só com o Stronix 2.0.
    transferir: freepassOn && can(appUser, ACTIONS.CONTRATO_TRANSFERIR),
    darDias: freepassOn && can(appUser, ACTIONS.CONTRATO_DAR_DIAS),
  };
  const algumaDeContrato = Object.values(podeContrato).some(Boolean);
  const canFreepass = freepassOn && can(appUser, ACTIONS.FREEPASS_LANCAR);
  // Financeiro do cliente (spec 2026-11-29-financeiro-do-cliente): a aba só
  // existe com o Stronix 2.0 e para quem vende.
  const financeiroOn = freepassOn && isSeller(appUser);
  const [freepassOpen, setFreepassOpen] = useState(false);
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
  // Threshold de vencimento do contexto (sem prop-drilling) p/ a seção Contrato.
  const { contractThresholdDays, contratos, planos, professores, renewalCheckpoints, freepassTypes, modalities, units, horariosExperimental, horariosVisita } = useGeneralConfig();
  // O passo Freepass do Agendar: o que a aula da modalidade faz com o freepass
  // (visitante.js). Enquanto os freepass, ou o registro da aula pendente, não
  // chegaram, o passo espera. `freshId` (o "Agendar" do cartão do freepass)
  // cria uma aula a mais nesse freepass, sem remarcar a pendente: a escolha só
  // olha para ele, e outra modalidade não tem freepass.
  const freepassChoice = (modalidadeName, freshId = null) => {
    if (freepasses === null || (lead.currentAulaId && leadAulas === null)) return { kind: 'loading' };
    const modalidadeId = (modalities || []).find((m) => m.name === modalidadeName)?.id || null;
    const freshFp = freshId ? freepasses.find((fp) => fp.id === freshId) : null;
    if (freshId && (!freshFp || freshFp.modalidadeId !== modalidadeId)) return { kind: 'avulsa', reason: 'noType' };
    return freepassChoiceFor({
      lead, freepasses: freshFp ? [freshFp] : freepasses, types: freepassTypes, modalidadeId, movingFreepassId: freshId ? null : movingFreepassId,
      canLaunch: canFreepass && lead.status !== 'Perda',
    });
  };

  // O compositor da Linha do tempo: aberto ou fechado, em que modo e o rascunho
  // de cada modo. Tudo mora na ficha porque a aba desmonta o compositor quando a
  // pessoa vai a Contratos e volta: o texto digitado não pode se perder na troca.
  // Desenho B (27/11/2026): o compositor fica sempre aberto. Fechar volta para a
  // Anotação, em vez de esconder a caixa.
  const [composer, setComposer] = useState({ open: true, mode: 'note' });
  const [composerDrafts, setComposerDrafts] = useState(EMPTY_DRAFTS);
  // Horários de aula experimental e de visita (src/lib/agenda/horariosExp.js):
  // com o Stronix 2.0 e algum horário cadastrado, o Agendar aberto lê ao vivo
  // os agendamentos dos próximos dias para fechar o horário ocupado.
  const horariosOn = freepassOn && ((horariosExperimental || []).length > 0 || (horariosVisita || []).length > 0);
  // O Remarcar de uma aula do freepass (o diálogo do cartão).
  const [aulaMove, setAulaMove] = useState(null);
  // O Agendar, o lançamento do freepass e o Remarcar de uma aula dele leem 60
  // dias: o freepass por aulas marca uma por semana.
  const { registros: registrosDosHorarios, erro: erroDosHorarios } = useRegistrosDosHorarios({
    db, enabled: listenersActive && horariosOn && ((composer.open && composer.mode === 'schedule') || freepassOpen || Boolean(aulaMove)),
    dias: 60,
  });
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
  const [scheduleStart, setScheduleStart] = useState({ type: null, modalidade: null, freepassId: null, n: 0 });
  const openComposer = (mode = 'note') => {
    setScheduleStart((s) => (s.type || s.freepassId || s.encaixe ? { ...s, type: null, modalidade: null, freepassId: null, encaixe: null } : s));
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
  const encaixeVolta = canTimeline && freepassOn && location.state?.encaixe && typeof location.state.encaixe.at === 'string' && !location.state.encaixe.leadId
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

  const handleCall = () => {
    const href = telHref(contact.phone);
    if (href) window.location.href = href;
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
    if (!window.confirm(`Excluir este ${isClient ? 'cliente' : 'lead'} permanentemente? Não dá pra desfazer.`)) return;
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
  const confirmFreepass = async ({ type, modalidadeName, startsAt, aulas = null }) => {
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
        professorId: first.professorId, soloTraining: first.soloTraining, note: '',
        freepass: { kind: 'launch', typeId: type.id, aulas, via: 'contratos', ...(fresh && { fresh: true }) },
      });
      if (ok === true) setFreepassOpen(false);
      return;
    }
    setLoading(true);
    try {
      await writeFreepassLaunch({ db, lead, appUser, type, modalidadeName, startsAt, existing: activeFreepassesOf(lead, freepasses, new Date()) });
      setFreepassOpen(false);
      toast.success('Freepass lançado.');
    } catch (e) {
      console.error(e);
      toast.error('Não foi possível lançar o freepass.');
    } finally {
      setLoading(false);
    }
  };
  const endFreepass = async (fp) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canFreepass) { negarAcesso(); return; }
    const nome = String(lead.name || '').split(' ')[0];
    if (!window.confirm(`Encerrar o freepass ${fp.typeName}? ${nome} deixa de aparecer como Visitante.`)) return;
    setLoading(true);
    try {
      await writeFreepassEnd({ db, lead, appUser, freepass: fp, existing: activeFreepassesOf(lead, freepasses ?? [], new Date()) });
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
    onTab('timeline');
    requestAnimationFrame(() => composerRef.current?.scrollIntoView?.({ block: 'nearest' }));
  };
  const remarcarAula = (aula, { number, taken }) => {
    if (aula.id === lead.currentAulaId) { openScheduleFromCard({ type: 'aula', modalidade: aula.modality || null, freepassId: null }); return; }
    if (!canCardSchedule) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    setAulaMove({ aula, number, taken });
  };
  const agendarAula = (fp) => openScheduleFromCard({ type: 'aula', modalidade: fp.modalidadeName || null, freepassId: fp.id });
  const saveAulaMove = async ({ date, professorId, soloTraining, horarioId = null }) => {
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
      const lista = Array.isArray(aula.professorIds) && aula.professorIds[0] !== (professorId || null)
        ? { professorIds: professorId ? [professorId] : [], professorNames: professorId ? [professorName] : [] }
        : {};
      const { refused } = await writeFreepassAulaMove({
        db, lead, appUser, freepasses, aula, vaga,
        fields: { scheduledFor: date, professorId: professorId || null, professorName, soloTraining: Boolean(soloTraining), ...lista },
      });
      if (refused) { toast.warning(refused); return; }
      toast.success(`Aula ${aulaMove.number} remarcada.`);
      setAulaMove(null);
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
    const permitido = action === 'cancelar' ? podeContrato.cancelar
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

  const confirmLoss = async (reason) => {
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
        const plan = planUpgradeDecline(lead, reason);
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
        { text: `Lead perdido. Motivo: ${reason}`, type: 'status_change', ...loss.stageChange },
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
  const referralLink = buildReferralShareLink(window.location.origin, appId, lead.id);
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
    if (sectionId) setCadastroRequest({ sectionId, field, at: Date.now() });
    onTab('cadastro');
  };

  // Grava uma seção do Cadastro (lib/cadastroWrites.js), só com as chaves dela.
  // A trava é a do cadastro, a mesma do Contexto comercial. Devolve false quando
  // não gravou, e a seção continua aberta com o que foi digitado.
  const handleCadastroSave = async (sectionId, form) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return false; }
    if (!canEditCadastro) { negarAcesso(); return false; }
    try {
      await saveCadastroSection({ db, lead, sectionId, form });
      toast.success('Cadastro salvo!');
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

  // `freepass` vem do passo Freepass do assistente (null sem o módulo): a aula
  // entra no freepass que corre ('use'), nasce com um freepass novo ('launch')
  // ou fica avulsa ('avulsa'). Com `fresh` (o "Agendar" do cartão do freepass,
  // ou o lançamento da aba Contratos que não reaproveita a pendente), a aula é
  // uma a mais: nasce no lote e não remarca a pendente. Com o módulo, o
  // agendamento do lead segue o leadSlotFor (visitante.js): aponta para o
  // compromisso pendente mais cedo, com ou sem freepass, e o avanço do dia põe
  // os outros na Agenda no dia deles. Com `via: 'contratos'`, é o lançamento por aulas da aba Contratos,
  // que já conferiu o launchCheck. Devolve false quando não grava, para o
  // assistente ficar como está, e true quando grava.
  const handleWizardConfirm = async ({ typeLabel, date, modalidade, professorId, soloTraining, quantidade, unidade, note: wizNote, contactOwnerId: wizOwnerId, contactOwnerName: wizOwnerName, freepass: fpPick = null, professorIds = null, horario = null, encaixe = null }) => {
    if (!canTimeline) { toast.warning('Você não tem permissão para agendar neste lead.'); return false; }
    if (!(date instanceof Date) || isNaN(date.getTime())) { toast.warning('Selecione o dia e o horário.'); return false; }
    const appointmentType = normalizeAppointmentType(typeLabel); // 'visita' | 'aula_experimental' | null
    const isAula = appointmentType === 'aula_experimental';
    const isVisita = appointmentType === 'visita';
    // Com o freepass, a gravação reconta o freepass pelos registros. Sem os
    // dados (a aula, ou a visita que move ou fecha a aula pendente), espera.
    if (freepassOn && (isAula || isVisita) && (freepasses === null || leadAulas === null)) {
      toast.warning('Ainda carregando os dados do freepass. Tente de novo em instantes.');
      return false;
    }
    // A escolha do passo é conferida com os dados de agora: outra aba pode ter
    // lançado o freepass, ou ele encheu ou foi encerrado.
    // O "Agendar" do cartão só grava a aula a mais no freepass dele ('use').
    const fresh = Boolean(fpPick?.fresh) && isAula;
    const contratos = fpPick?.via === 'contratos';
    if (fresh && !contratos && fpPick.kind !== 'use') {
      toast.warning('O freepass mudou enquanto você agendava. Confira o passo Freepass.');
      return false;
    }
    if (fpPick && !contratos && !freepassPickMatches(fpPick, freepassChoice(modalidade, fresh ? fpPick.freepassId : null))) {
      toast.warning('O freepass mudou enquanto você agendava. Confira o passo Freepass.');
      return false;
    }
    // Lançar freepass é do consultor e do gestor (canFreepass), nunca em lead perdido.
    const launchType = fpPick?.kind === 'launch' ? (freepassTypes || []).find((t) => t.id === fpPick.typeId) || null : null;
    if (fpPick?.kind === 'launch' && (!canFreepass || lead.status === 'Perda')) { negarAcesso(); return false; }
    if (fpPick?.kind === 'launch' && (!launchType || launchType.ativo === false)) { toast.warning('Esse freepass não está mais cadastrado. Escolha de novo.'); return false; }
    setLoading(true);
    try {
      const profName = (id) => (id ? professorNameById(professores, id) : null);

      let extra = '';
      if (isAula) {
        // Com o freepass, a quantidade sai do texto: quem diz quantas aulas são é o freepass.
        const q = quantidade || 1;
        extra = fpPick
          ? (modalidade ? ` (${modalidade})` : '')
          : ` (${modalidade ? modalidade + ' · ' : ''}${q} ${q === 1 ? 'aula' : 'aulas'})`;
        // Com mais de um professor (horário de experimental), o texto leva todos.
        if (professorIds?.length > 1) extra += ` · ${nomesJuntos(professorIds.map((id) => professorNameById(professores, id)))}`;
        else if (professorId) extra += ` · ${professorNameById(professores, professorId)}`;
        else if (soloTraining) extra += ' · Treina sozinho';
      } else if (isVisita && unidade) {
        extra = ` (Unidade ${unidade})`;
      }
      // Inclui o ANO: sem ele, parseAppointment assume o ano corrente e um
      // agendamento dez→jan aparece na data errada até virar o ano.
      const dateStr = date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const noteStr = (wizNote || '').trim();
      // Dono da TAREFA do dia. No contato, quem foi escolhido no passo
      // "Responsável". Na visita e na aula, quem está agendando, quando é
      // consultor e não é o dono do lead (appointmentTaskOwnerFor, em
      // lib/schedulePatch.js, a mesma regra do agendamento pelo Stronizap).
      // Gestor, professor e o dono do lead deixam a tarefa com o dono.
      const apptOwner = appointmentType ? appointmentTaskOwnerFor({ scheduler: appUser, lead }) : null;
      // Rastro do dono da TAREFA: quando ela vai para outra pessoa, só essa
      // pessoa a vê na Meta (decisão de produto). A nota é como o dono do lead
      // fica sabendo que outra pessoa vai cuidar do contato ou do compromisso.
      const contatoDelegado = !appointmentType && wizOwnerId && wizOwnerId !== lead.consultantId;
      const delegado = apptOwner ? taskOwnerText(apptOwner.name) : contatoDelegado ? taskOwnerText(wizOwnerName) : '';
      const text = `🔔 ${typeLabel} agendada${extra} p/ ${dateStr}${delegado}.` + (noteStr ? ` Obs: ${noteStr}` : '');

      // O histórico de aulas (stronix_aulas) segue a regra do Remarcar da Meta
      // Diária (recordPlanFor, em lib/aulas.js): o registro do agendamento que o
      // lead tinha fecha quando ele não vai mais acontecer (com o "Compareceu" ou
      // o "Não veio" que o lead tem, ou cancelado na troca de tipo), e o do tipo
      // novo muda de data ou nasce. Mensagem e ligação não têm registro.
      // Freepass: o lançamento reserva o id do freepass antes, para a aula 1
      // nascer nele; as aulas 2..N vão no mesmo lote da interação. A aula a
      // mais (fresh) também vai no lote, com o id reservado.
      const launch = launchType
        ? freepassLaunchParts({
            db, lead, appUser, type: launchType, modalidadeName: modalidade, via: fpPick.via, fresh,
            aulas: (fpPick.aulas || [{ date, professorId, soloTraining, professorIds }]).map((a) => ({
              scheduledFor: a.date, professorId: a.professorId || null, professorName: profName(a.professorId),
              soloTraining: Boolean(a.soloTraining), modality: modalidade || null,
              ...(Array.isArray(a.professorIds) && { professorIds: a.professorIds, professorNames: a.professorIds.map(profName) }),
            })),
          })
        : null;
      const targetId = fpPick?.kind === 'use' ? fpPick.freepassId : launch?.ref.id || null;
      const recordFields = isAula
        ? {
            professorId: professorId || null,
            professorName: profName(professorId),
            soloTraining: Boolean(soloTraining),
            modality: modalidade || null,
            scheduledFor: date,
            // Com o módulo, a aula avulsa movida sai do freepass (null).
            ...(fpPick && { freepassId: targetId }),
            // A lista vem do passo Professores (horário de experimental).
            ...(Array.isArray(professorIds) && { professorIds, professorNames: professorIds.map(profName) }),
          }
        : { unit: unidade || null, scheduledFor: date };
      const freshAula = fresh && !launch ? extraAulaRecords({ db, lead, freepassId: targetId, aulas: [recordFields] }) : [];
      // O registro do agendamento novo (fechar o que não vai acontecer, mover ou
      // abrir o do tipo novo) vai no mesmo lote do lead, como no Remarcar da
      // Meta (rescheduleRecordWrites): antes eram gravações soltas, e uma falha
      // no lote deixava o registro antigo fechado com o lead apontando para ele.
      const recordSide = !fresh && (isAula || isVisita)
        ? rescheduleRecordWrites({
            db, lead,
            plan: recordPlanFor(lead, { type: appointmentType, at: date }),
            records: await readLeadAulas(db, lead.id),
            aula: isAula ? recordFields : null,
            visita: isVisita ? recordFields : null,
          })
        : null;
      const currentAulaId = fresh
        ? (launch ? launch.extras[0] : freshAula[0]).ref.id
        : recordSide ? recordSide.currentAulaId : (lead.currentAulaId || null);

      // Horário de experimental ou de visita: a vaga é conferida de novo com os
      // dados de agora e gravada no mesmo lote. Se outra pessoa levou a vaga
      // no meio, a regra recusa o lote e nada é gravado.
      const comVaga = Boolean(horario || encaixe);
      const registroDoHorario = !comVaga ? null
        : isAula ? currentAulaId
          : recordSide?.visitaId || recordSide?.records?.find((r) => r.type === 'visita' && r.status === AULA_STATUS.AGENDADA)?.id || null;
      const tipoDoHorario = isAula ? TIPOS_DE_HORARIO.AULA : TIPOS_DE_HORARIO.VISITA;
      const vagas = [];
      if (horario) {
        const conferida = registroDoHorario
          ? await conferirVaga({ db, horario, inicio: date, aulaId: registroDoHorario, tipo: tipoDoHorario, modalities, units })
          : null;
        if (!conferida) {
          toast.warning('Esse horário acabou de ser ocupado. Escolha outro.');
          setLoading(false);
          return false;
        }
        if (conferida.n) vagas.push({ horario, n: conferida.n, inicio: date, aulaId: registroDoHorario });
      } else if (encaixe && registroDoHorario) {
        // O encaixe da Agenda (encaixe.js, opção A): uma vaga de cada horário
        // que ele cruza. O horário cheio que a pessoa confirmou fica sem vaga;
        // o que encheu depois da confirmação barra tudo.
        const plano = planoDoEncaixe({
          horarios: isAula ? horariosExperimental : horariosVisita, tipo: tipoDoHorario, at: date,
          modalidade, unidade, modalities, units,
        });
        const conferencias = await Promise.all((plano?.cruzados || []).map(async (c) => ({
          horario: c.horario, inicio: c.inicio,
          conferida: await conferirVaga({ db, horario: c.horario, inicio: c.inicio, inicioDoRegistro: date, aulaId: registroDoHorario, tipo: tipoDoHorario, modalities, units }),
        })));
        const { vagas: doEncaixe, encheu } = vagasDoEncaixe(conferencias, encaixe.aceitos);
        if (encheu.length) {
          toast.warning(`O horário das ${encheu[0].inicio} encheu enquanto você encaixava. Volte à Agenda e confira.`);
          setLoading(false);
          return false;
        }
        vagas.push(...doEncaixe.map((v) => ({ ...v, inicio: date, aulaId: registroDoHorario })));
      } else if (encaixe) {
        toast.warning('Não deu para conferir as vagas do encaixe. Tente de novo.');
        setLoading(false);
        return false;
      }
      // O freepass por aulas com horários: cada aula escolheu um horário da
      // lista, e cada uma grava a vaga dela no mesmo lote. A primeira é o
      // registro do agendamento (currentAulaId), as outras nascem no lote; no
      // lançamento que não remarca a pendente (fresh), todas nascem no lote.
      const aulasComHorario = launch && (fpPick.aulas || []).some((a) => a.horarioId) ? fpPick.aulas : [];
      if (aulasComHorario.length) {
        const ids = fresh ? launch.extras.map((e) => e.ref.id) : [currentAulaId, ...launch.extras.map((e) => e.ref.id)];
        for (const [i, a] of aulasComHorario.entries()) {
          if (!a.horarioId) continue;
          const h = (horariosExperimental || []).find((x) => x.id === a.horarioId);
          const conferida = h && ids[i]
            ? await conferirVaga({ db, horario: h, inicio: a.date, aulaId: ids[i], tipo: TIPOS_DE_HORARIO.AULA, modalities, units })
            : null;
          if (!conferida) {
            toast.warning(`O horário da aula ${i + 1} acabou de ser ocupado. Escolha outro.`);
            setLoading(false);
            return false;
          }
          if (conferida.n) vagas.push({ horario: h, n: conferida.n, inicio: a.date, aulaId: ids[i] });
        }
      }

      // A aula pendente que saiu de um freepass (para outro, para avulsa, ou
      // cancelada pela troca por visita) devolve a vaga: o freepass recalcula.
      const leftId = !fresh && (isAula || isVisita) && movingFreepassId !== targetId ? movingFreepassId : null;
      // Patch em src/lib/schedulePatch.js: mensagem e ligação mexem SÓ no
      // próximo contato; visita e aula mexem no contato E no compromisso. Vive
      // fora da view porque foi solto aqui dentro que o bug de 18/08/2026
      // nasceu, sem teste possível.
      const up = buildSchedulePatch({
        typeLabel, date, modalidade, professorId, professorName: profName(professorId), soloTraining, currentAulaId,
        quantidade, unidade, note: noteStr,
        contactOwnerId: wizOwnerId || null, contactOwnerName: wizOwnerName || null,
        appointmentOwnerId: apptOwner?.id || null, appointmentOwnerName: apptOwner?.name || null,
      });
      // Com o módulo, o freepass reconta pelos registros e o lead aponta para o
      // compromisso pendente mais cedo (leadSlotFor). O Agendar que remarca
      // parte do lead com o agendamento pedido; a aula a mais (fresh) parte do
      // lead como está, e não tira dele um agendamento mais cedo nem a aula de
      // hoje com desfecho. Quando o mais cedo é outro, a anotação fica só no
      // texto da interação.
      const leadAfter = fresh ? lead : { ...lead, ...up };
      const fpSide = freepassOn && (isAula || isVisita)
        ? await freepassScheduleWrites({ db, lead, leadAfter, freepasses, targetId, leftId, launch, extras: freshAula, currentAulaId, records: recordSide?.records })
        : null;
      // O lead que já aponta para o mais cedo não tem o agendamento mexido.
      const slot = fpSide?.slot;
      const leadAppt = !slot ? (fresh ? {} : up)
        : slot.id === currentAulaId && isAula ? up
          : leadPointsTo(lead, slot) ? {}
            : slotPatchFor({ lead: leadAfter, record: { ...slot, professorName: profName(slot.professorId) }, taskOwner: apptOwner });
      // O resumo do freepass no lead (freepassSummaryPatch), quando a gravação mexe no freepass.
      const freepassLead = fpSide ? fpSide.leadPatch : {};

      // Um lote só: a interação do agendamento (e a do lançamento), o patch do
      // lead e, pelo gancho, o registro da aula ou da visita, o freepass e as aulas 2..N.
      await logInteractions(db, lead, appUser,
        [
          {
            text,
            type: 'note',
            // Meta por VOLUME: todo agendamento criado pelo wizard conta como ação
            // de pipeline (visita/aula/mensagem/ligação) — ver lib/dailyGoal.js.
            volumeKind: appointmentType || (/liga/i.test(typeLabel) ? 'ligacao' : 'mensagem')
          },
          ...(fpSide?.notes || []),
        ],
        { ...leadAppt, ...freepassLead },
        recordSide || fpSide?.extra || vagas.length ? (batch) => {
          recordSide?.apply(batch);
          fpSide?.extra?.(batch);
          for (const v of vagas) gravarVagaNoLote(batch, { db, horario: v.horario, inicio: v.inicio, n: v.n, aulaId: v.aulaId, appUser });
        } : null
      );

      toast.success(launch ? `Freepass lançado. ${launch.extras.length ? 'Primeira aula' : 'Aula'} em ${dateStr}.` : `Agendamento criado para ${dateStr}.`);
      // O lançamento pela aba Contratos não fecha o Agendar que ficou aberto na Linha do tempo.
      if (fpPick?.via !== 'contratos') closeComposerIn('schedule');
      // Também o pedido do "Marcar pessoa" da Agenda, que chega sem encaixe.
      esquecerEncaixe();
      setLoading(false);
      return true;
    } catch (e) {
      console.error(e);
      // Com o horário, a recusa da regra quase sempre é a vaga que outra pessoa levou.
      if ((horario || encaixe || fpPick?.aulas?.some((a) => a.horarioId)) && e?.code === 'permission-denied') toast.warning(encaixe ? 'Um horário que o encaixe cruza acabou de ser ocupado. Volte à Agenda e confira.' : 'Esse horário acabou de ser ocupado. Escolha outro.');
      else toast.error('Não foi possível salvar o agendamento.');
      setLoading(false);
      return false;
    }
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
  const parcelaVencida = financeiroOn && (titulos || []).some((t) => situacaoDoTitulo(t, hojeEmBrasilia()) === 'vencido');
  // Cadastro à mão de indicações (botão Indicações do cabeçalho e aba Indicações). Só existe
  // com o funil Indicações e a etapa de entrada, a mesma trava do "É uma
  // indicação?" do Novo lead, e só para quem pode editar e cadastrar indicação.
  const referralEntry = referralFunnel ? getReferralEntryStage(statuses, referralFunnel.id) : null;
  const canQuickReferral = isClient && !isReadOnly && canIndicar && Boolean(referralFunnel && referralEntry);
  const [quickReferralOpen, setQuickReferralOpen] = useState(false);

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
    if (a && (a === registroRef.current || a.closest?.('[aria-label="A seguir"]'))) a.blur();
    setScheduleStart((s) => ({ type: schedulePresetOf(item), n: s.n + 1 }));
    setComposer({ open: true, mode: 'schedule' });
    requestAnimationFrame(() => composerRef.current?.scrollIntoView?.({ block: 'nearest' }));
  };
  const handleReschedule = (item) => {
    if (!canTimeline) { toast.warning('Você não tem permissão para agendar neste lead.'); return; }
    openScheduleFor(item);
  };

  // Marcar desfecho, só na visita e na aula de hoje: o gravador da Meta Diária
  // (writeAppointmentOutcome), com a regra da Agenda de hoje (outcomeOptionsFor). O Compareceu pode levar o lead
  // para Negociação, então a trava é a de mudar fase. Quem não veio precisa de
  // data nova: o Agendar abre na hora, no mesmo tipo, como na Meta Diária.
  const handleOutcome = async (item, choice) => {
    if (isReadOnly) { toast.warning('Você não tem permissão para alterar este lead.'); return; }
    if (!canMudarFase) { negarAcesso(); return; }
    // Só o compromisso de hoje tem desfecho (canOutcome, do upNextOf): a trava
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


  return (
    // 1160px centralizado (medida do handoff). O shell do app libera até
    // 1400/1600px, e nessa largura a linha do tempo vira uma linha de texto
    // longa demais entre a hora e o autor — a leitura do registro depende da
    // coluna curta.
    // scroll-mt-32 (128 px): a barra fina (56 px) e o mês que gruda embaixo dela
    // (uns 44 px) cobrem o topo da área que rola, e o foco que volta com
    // Shift+Tab sumia atrás deles. O padrão é o dos Relatórios.
    // pb-24: respiro no fim, para o último cartão não encostar no fim da área
    // que rola (pedido do Johnny, 22/10/2026).
    <div className="animate-fade-in font-sans max-w-[1160px] mx-auto w-full pb-24 [&_:is(a,button,input,textarea,[tabindex])]:scroll-mt-32">
      {/* Barra fina: aparece presa no alto quando o cabeçalho sai por cima. */}
      <StickyMini
        visible={headerGone}
        name={lead.name}
        photoUrl={lead.photoUrl}
        tone={profileState.tone}
        stateText={stateChipText(profileState.label)}
        onWhatsApp={handleWhatsApp}
        onStronizap={appUser?.tenantZap ? handleStronizap : null}
        onCall={handleCall}
      />
      {/* ===== Voltar (a topbar é o shell do app; mantemos o Voltar acima do card) ===== */}
      <button
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[12.5px] font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06] whitespace-nowrap transition"
      >
        <ArrowLeft size={14} /> Voltar
      </button>

      {/* ===== Cabeçalho (card) — port fiel de header.jsx ===== */}
      <section ref={headerRef} className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-white/[0.02] shadow-card overflow-hidden mb-5">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-4 sm:gap-5 flex-wrap">
            {/* Sem o ponto: o anel, o ponto e o texto "CLIENTE ATIVO" diziam a
                mesma coisa três vezes. Fica o anel. */}
            <RingAvatar
              name={lead.name}
              size={64}
              toneName={profileState.tone}
              showDot={false}
              splitHex={profileState.key === 'a_vencer' ? '#10B981' : null}
              photoUrl={lead.photoUrl}
              onPhotoClick={!canEditCadastro || photoBusy ? null : () => setPhotoMenuOpen(true)}
            />

            <div className="min-w-[240px] flex-1">
              {/* estado: um selo em frase normal, e ao lado de onde o lead veio
                  ou o que o estado do cliente quer dizer. */}
              <div className="mb-2 flex min-w-0 flex-wrap items-center gap-2">
                {profileState.key === 'a_vencer' && (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 text-[12.5px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />Ativo
                  </span>
                )}
                <span className={cn('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold', profileTone.soft, profileTone.text, profileTone.darkSoft, profileTone.darkText)}>
                  <span className={cn('size-1.5 rounded-full', profileTone.strong)} aria-hidden="true" />
                  {stateChipText(profileState.label)}
                </span>
                {freepassOn && freepassTag?.label === 'Upgrade' && (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-violet-100 px-2.5 text-[12.5px] font-semibold text-violet-800 dark:bg-violet-500/10 dark:text-violet-300">
                    <TrendingUp size={13} aria-hidden="true" />Upgrade · {freepassTag.text}
                  </span>
                )}
                {freepassOn && freepassTag?.label === 'Visitante' && (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-teal-100 px-2.5 text-[12.5px] font-semibold text-teal-700 dark:bg-teal-500/10 dark:text-teal-300">
                    <span className="size-1.5 rounded-full bg-teal-500" aria-hidden="true" />Visitante · {freepassTag.text}
                  </span>
                )}
                {/* Com a etiqueta Upgrade do freepass, a do funil não repete: a do freepass diz mais. */}
                {upgradeStage && !(freepassOn && freepassTag?.label === 'Upgrade') && (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-violet-50 px-2.5 text-[12.5px] font-semibold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                    <TrendingUp size={11} aria-hidden="true" /> Upgrade · {upgradeStage.name}
                  </span>
                )}
                {/* O cliente não tem a dica ao lado do estado, que só repetia a
                    etiqueta (decisão do Johnny, 01/12/2026, para toda academia).
                    Com o Stronix 2.0, ganha a pílula do risco de abandono. */}
                {presencasOn ? (
                  <RiscoPilula risco={lead.risco} clienteSince={lead.clienteSince} hojeDia={hojeDia} onClick={goToPresencas} />
                ) : !isClient && (
                  <span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
                    {arrivedText(lead, bandNow) || profileState.hint}
                  </span>
                )}
              </div>
              {/* nome. Editar o cadastro é pela aba Cadastro. */}
              <div className="flex items-center flex-wrap gap-2 gap-y-1">
                <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight leading-none truncate">{lead.name}</h1>
                {/* Idade e tempo de casa em chips ao lado do nome (opção A, escolhida
                    pelo Johnny em 22/10/2026). Sem nascimento, quem edita o
                    cadastro tem o atalho até o campo. */}
                {band.age ? (
                  <span title={band.age.title} className={CHIP_IDADE}>
                    <Cake className="size-3.5" aria-hidden="true" />{band.age.text}
                  </span>
                ) : canEditCadastro && (
                  <button
                    type="button"
                    onClick={() => openCadastro('identidade', 'birthDate')}
                    className={cn(CHIP_IDADE, 'hover:bg-slate-200 dark:hover:bg-white/15 focus-visible:anel-foco')}
                  >
                    <Cake className="size-3.5" aria-hidden="true" />Idade não informada
                  </button>
                )}
                {band.since && (
                  <span title={band.since.title} className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-brand-50 px-2.5 text-[13px] font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                    <Award className="size-3.5" aria-hidden="true" />{band.since.text}
                  </span>
                )}
                {isMinorNow(lead) && (
                  <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-brand-50 px-2.5 text-[12.5px] font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                    Menor de idade
                  </span>
                )}
                {/* Financeiro (Stronix 2.0): leva à aba, onde a parcela é recebida. */}
                {parcelaVencida && (
                  <button
                    type="button"
                    onClick={() => onTab('financeiro')}
                    className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-rose-50 px-2.5 text-[12.5px] font-semibold text-rose-700 transition hover:bg-rose-100 focus-visible:outline-none focus-visible:anel-foco dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                  >
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />Parcela vencida
                  </button>
                )}
              </div>
              {/* etiquetas (só leitura: editar é no Contexto comercial) e indicação.
                  A etapa do lead mora na faixa de baixo. */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 empty:hidden">
                {(lead.tags || []).map(tName => (
                  <TagBadge key={tName} tagName={tName} tagsArray={tags} />
                ))}
                {(lead.referredById || lead.referredByName) ? (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <Handshake size={11} />
                    {/* draggable={false}: sem isto arrastar o texto arrastaria
                        o endereço da ficha para outra aba ou para um campo de
                        texto, e um clique com tremida não abriria nada. */}
                    <LeadLink
                      leadId={lead.referredById}
                      draggable={false}
                      className={cn('hover:underline', !lead.referredById && 'pointer-events-none')}
                    >
                      Indicado por {lead.referredByName || 'cliente'}
                    </LeadLink>
                    {!isReadOnly && canIndicar && (
                      <button
                        type="button"
                        title="Editar vínculo de indicação"
                        onClick={() => { setReferrerPick(null); setReferrerDialogOpen(true); }}
                        className="text-emerald-600/70 hover:text-emerald-700 dark:text-emerald-300/70 dark:hover:text-emerald-300 transition"
                      >
                        <Pencil size={10} />
                      </button>
                    )}
                  </span>
                ) : (isInReferralFunnel && !isReadOnly && canIndicar && (
                  <button
                    type="button"
                    onClick={() => { setReferrerPick(null); setReferrerDialogOpen(true); }}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 px-2 py-1 rounded-md border border-dashed border-emerald-300 dark:border-emerald-500/30 transition"
                  >
                    <Handshake size={11} /> Vincular indicador
                  </button>
                ))}
              </div>
            </div>

            {/* ações */}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <ConversarMenu
                triggerClassName={CONVERSAR_FICHA}
                onWhatsapp={handleWhatsApp}
                onStronizap={appUser?.tenantZap ? handleStronizap : null}
              />
              <Btn kind="secondary" size="md" icon={<Phone size={14} />} onClick={handleCall}>Ligar</Btn>
              {/* O botão Indicações (cadastrar, copiar o link e mandar pelo
                  WhatsApp) é de quem cadastra indicação, e só do cliente. O
                  professor fica sem ele. */}
              {isClient && canIndicar && (
                <ReferralsMenu
                  count={referralsCount}
                  canRegister={canQuickReferral}
                  onRegister={() => setQuickReferralOpen(true)}
                  onCopy={copyReferralLink}
                  whatsappHref={referralWaHref}
                  toGuardian={contact.viaGuardian}
                />
              )}
              {/* Venda só faz sentido para LEAD: o cliente já converteu e gere o
                  contrato pela aba Contratos (Renovar, Cancelar). Lead em Perda
                  troca a Venda pelo "Reativar lead", que o devolve a uma fase do
                  funil. A perda e a exclusão moram em "Mais ações". */}
              {!isClient && lead.status !== 'Perda' && canContrato && (
                <Btn
                  kind="success"
                  size="md"
                  icon={<TrendingUp size={14} />}
                  onClick={handleWin}
                  disabled={lead.status === 'Venda' || loading}
                >
                  Marcar venda
                </Btn>
              )}
              {!isClient && lead.status === 'Perda' && canMudarFase && (
                <Btn
                  kind="secondary"
                  size="md"
                  icon={<RotateCcw size={14} />}
                  onClick={() => setReactivateOpen(true)}
                  disabled={loading || reactivateFunnels.length === 0}
                >
                  Reativar lead
                </Btn>
              )}
              <MoreActionsMenu
                isClient={isClient}
                triggerRef={maisAcoesRef}
                canRegistro={podeRegistro}
                onRegistro={() => setRegistroAberto(true)}
                canLoss={!isClient && lead.status !== 'Perda' && canPerda}
                lossDisabled={loading}
                onLoss={() => setLossModalOpen(true)}
                canDelete={can(appUser, ACTIONS.LEAD_EXCLUIR)}
                onDelete={handleDelete}
              />
              {podeRegistro && (
                <RegistroGaveta
                  open={registroAberto}
                  onOpenChange={setRegistroAberto}
                  db={db}
                  lead={lead}
                  interactions={interactions}
                  podeExportar={can(appUser, ACTIONS.CLIENTES_EXPORTAR)}
                  onCloseFocus={() => maisAcoesRef.current?.focus()}
                  gestao={freepassOn}
                  appUser={appUser}
                />
              )}
            </div>
          </div>

          <ProfileHeaderBand
            band={band}
            isClient={isClient}
            tone={getTone(phaseToneName(lead.status, statuses))}
            contact={contact}
            contactText={contactLabel(contact)}
            studentPhone={hasPhone(lead.whatsapp) ? lead.whatsapp : null}
            onGoNext={goToNext}
            onCopyPhone={copyPhone}
          />
          {contact.missingOwnPhone && (
            <div className="mt-3 flex items-center flex-wrap gap-2">
              <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300">
                Fez 18 anos. Cadastre o WhatsApp próprio.
              </p>
              {canEditCadastro && (
                <button
                  onClick={() => openCadastro('identidade', 'whatsapp')}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 px-2 py-1 rounded-md border border-dashed border-slate-300 dark:border-white/15 transition"
                >
                  Editar cadastro
                </button>
              )}
            </div>
          )}
        </div>
        <FaltaBanner faixa={faixaFalta} onVerPresencas={goToPresencas} />
      </section>

      {/* ===== Abas ===== */}
      <Tabs value={activeProfileTab} onValueChange={onTab}>
        <TabsList variant="line" className="gap-1 border-b border-slate-200 dark:border-white/[0.08] w-full justify-start rounded-none p-0 h-11">
          <TabsTrigger
            value="timeline"
            className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
          >
            <Clock className="size-[15px]" />
            Linha do tempo
            <TabCount n={(interactions || []).length} active={activeProfileTab === 'timeline'} />
          </TabsTrigger>
          {canEditCadastro && (
            <TabsTrigger
              value="cadastro"
              className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
            >
              <IdCard className="size-[15px]" />
              Cadastro
            </TabsTrigger>
          )}
          <TabsTrigger
            value="contratos"
            className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
          >
            <FileText className="size-[15px]" />
            Contratos
            <TabCount n={leadContracts.length} active={activeProfileTab === 'contratos'} />
          </TabsTrigger>
          {financeiroOn && (
            <TabsTrigger
              value="financeiro"
              className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
            >
              <Wallet className="size-[15px]" />
              Financeiro
            </TabsTrigger>
          )}
          {isClient && (
            <TabsTrigger
              value="referrals"
              className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
            >
              <Handshake className="size-[15px]" />
              Indicações
              {referralsCount != null && <TabCount n={referralsCount} active={activeProfileTab === 'referrals'} />}
            </TabsTrigger>
          )}
          {presencasOn && (
            <TabsTrigger
              value="frequencia"
              className="flex-none h-11 px-4 text-[13.5px] font-medium rounded-t-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] data-[state=active]:font-semibold data-[state=active]:bg-transparent data-[state=active]:text-slate-900 dark:data-[state=active]:text-white data-[state=active]:[&_svg]:text-brand-600 dark:data-[state=active]:[&_svg]:text-brand-300 after:h-[3px] after:rounded-full after:bg-brand-600"
            >
              <CalendarCheck className="size-[15px]" />
              Frequência
              {faixaFalta && (
                <>
                  <span aria-hidden="true" className={cn('size-[7px] rounded-full', faixaFalta.urgente ? 'bg-rose-500' : 'bg-amber-500')} />
                  <span className="sr-only">{faixaFalta.dias > 0 ? `, sem vir há ${faixaFalta.dias} ${faixaFalta.dias === 1 ? 'dia' : 'dias'}` : ', sem vir'}</span>
                </>
              )}
              {!faixaFalta && (lead.risco?.nivel === 'alto' || lead.risco?.nivel === 'medio') && (
                <>
                  <span aria-hidden="true" className={cn('size-[7px] rounded-full', lead.risco.nivel === 'alto' ? 'bg-rose-500' : 'bg-amber-500')} />
                  <span className="sr-only">{`, risco ${lead.risco.nivel === 'alto' ? 'alto' : 'médio'} de abandono`}</span>
                </>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        {/* ----- Aba: Linha do tempo ----- */}
        <TabsContent value="timeline" className="pt-2">
         {/* Desenho A2: o CRM mora aqui. Contexto comercial, compositor, e o
             registro com o "A seguir" no topo, numa tela só. */}
         {/* Desenho B (27/11/2026): o contexto fica numa coluna à direita, presa
             no topo, e a caixa de registro e o histórico ganham a largura. No
             código o contexto vem antes, para o celular e o leitor de tela o
             encontrarem primeiro, como antes. */}
         {/* O Agendar e o Mudar fase são assistentes em passos e precisam da
             largura toda: com um deles aberto, o contexto sai da tela no
             computador e volta quando o modo fecha (pedido do Johnny, 28/11/2026). */}
         <div className={cn('grid items-start gap-4', !wizardOpen && 'lg:grid-cols-[minmax(0,1fr)_320px]')}>
          {/* Preso no topo, o cartão mais alto que a tela (observação longa, editor
             aberto) escondia o fim, até o histórico acabar: a coluna tem a altura
             da área que rola (os 4rem do cabeçalho do app, os 2rem do top-8 e 1rem
             de folga) e rola por dentro (review de 02/12/2026). O p-1 com -m-1
             guarda a sombra do cartão e o anel de foco, que a rolagem cortaria. */}
          <div data-slot="context-column" className={cn('min-w-0 lg:sticky lg:top-8 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:-m-1 lg:p-1', wizardOpen && 'lg:hidden')}>
          <ContextCard
            canTrocarResponsavel={canTrocarResponsavel}
            lead={lead}
            sources={sources}
            usersList={usersList}
            tagsCatalog={tags}
            canEdit={canEditCadastro}
            onSave={handleContextSave}
            edit={contextEdit}
            setEdit={setContextEdit}
            lateral
          />
          </div>
          <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <div ref={composerRef}>
          <ProfileComposer
            open={composer.open}
            mode={composer.mode}
            onOpen={openComposer}
            onClose={closeComposer}
            drafts={composerDrafts}
            onDrafts={setComposerDrafts}
            appUser={appUser}
            firstName={firstName}
            whatsappName={contact.viaGuardian ? contactFirstName(contact.name) : null}
            lastText={lastText}
            onGoto={goToEvent}
            canMudarFase={canMudarFase}
            loading={loading}
            onSubmitText={submitComposerText}
            stronizapOn={Boolean(appUser?.tenantZap)}
            alwaysOpen
            renderStatus={() => (
              <>
                {/* Cliente: só o funil Upgrade. O aviso vem ANTES para a pessoa
                    não montar a mudança inteira e descobrir no confirmar. */}
                {isClient && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-[1.45] text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200">
                    <FileText size={14} className="mt-0.5 shrink-0" />
                    <div>
                      <span className="font-semibold">{firstName} é cliente e não volta a ser lead.</span>{' '}
                      {upgradeFunnel
                        ? 'Aqui você coloca o cliente no funil Upgrade ou muda a etapa dele lá. A matrícula e o contrato ficam na '
                        : 'O funil Upgrade ainda não foi criado nesta academia: ele nasce quando um gestor abre o app. A matrícula e o contrato ficam na '}
                      <button type="button" onClick={() => onTab('contratos')} className="font-semibold underline underline-offset-2">aba Contratos</button>.
                    </div>
                  </div>
                )}
                <PhaseChanger
                  lead={phaseChangerLead}
                  db={db}
                  funnels={phaseChangerFunnels}
                  statuses={statuses}
                  onConfirm={handlePhaseConfirm}
                  onCancel={closeComposer}
                />
              </>
            )}
            renderSchedule={() => (
              <ScheduleWizard
                key={scheduleStart.n}
                initialTypeId={scheduleStart.type}
                initialModalidade={scheduleStart.modalidade}
                freshFreepassId={scheduleStart.freepassId}
                onConfirm={handleWizardConfirm}
                onCancel={() => { esquecerEncaixe(); closeComposer(); }}
                submitting={loading}
                usersList={activeUsers}
                leadOwnerName={lead.consultantName || null}
                leadOwnerId={lead.consultantId || null}
                // Lead em Perda não vira Visitante: sem o passo Freepass, a aula é avulsa.
                freepassOn={freepassOn}
                freepassChoice={freepassOn && lead.status !== 'Perda' ? freepassChoice : null}
                leadFirstName={(lead.name || '').split(' ')[0]}
                horariosOn={horariosOn}
                registrosDosHorarios={registrosDosHorarios}
                erroDosHorarios={erroDosHorarios}
                ignorarIds={scheduleStart.freepassId ? [] : agendamentosDoLead}
                initialEncaixe={scheduleStart.encaixe || null}
                onEncaixar={podeEncaixar && !scheduleStart.freepassId ? irEncaixar : null}
              />
            )}
          />
          </div>
         {/* O registro vive dentro de um card branco: a barra de controles fica
             no topo, separada por uma régua que atravessa o card inteiro. */}
         <section
           ref={registroRef}
           tabIndex={-1}
           aria-label="Histórico"
           className="rounded-2xl border border-border bg-card shadow-card overflow-clip outline-none focus-visible:anel-foco"
         >
          {(interactions || []).length > 0 && (
            <TimelineBar
              filters={TIMELINE_FILTERS}
              counts={timelineCounts}
              filter={timelineFilter}
              onFilter={setTimelineFilter}
              showSystem={showSystem}
              systemHiddenCount={systemHiddenCount}
              onToggleSystem={() => setShowSystem((v) => !v)}
              query={timelineQuery}
              onQuery={setTimelineQuery}
            />
          )}

          {/* A seguir: só no registro inteiro, sem filtro nem busca. */}
          {timelineFilter === 'all' && !timelineQuery && (
            <UpNextList
              items={upNext}
              canOutcome={canMudarFase && !isReadOnly}
              loading={loading}
              savingId={savingOutcomeId}
              onReschedule={canTimeline ? handleReschedule : null}
              onOutcome={handleOutcome}
            />
          )}

          {/* Timeline */}
          {(interactions || []).length === 0 ? (
            <div className="px-8 py-16 grid place-items-center text-center text-slate-400">
              <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-white/[0.05] grid place-items-center mb-3">
                <Clock size={20} className="opacity-50" />
              </div>
              <p className="text-[14px] font-semibold text-slate-700 dark:text-slate-200">Sem histórico ainda</p>
              <p className="text-[12.5px] max-w-[280px] mt-0.5">Registre uma nota, mensagem ou ligação no campo acima para começar a história desta pessoa.</p>
            </div>
          ) : filteredInteractions.length === 0 ? (
            <div className="px-8 py-16 grid place-items-center text-center text-slate-400">
              <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-white/[0.05] grid place-items-center mb-3">
                <Search size={20} className="opacity-50" />
              </div>
              <p className="text-[14px] font-semibold text-slate-700 dark:text-slate-200">Nenhum evento por aqui</p>
              <p className="text-[12.5px]">Tente ajustar o filtro ou a busca.</p>
            </div>
          ) : (
            <div className="px-8 pt-1 pb-7">
              {/* Um bloco por mês ("Setembro de 2026"). O dia e a hora vão em
                  cada linha, então o bloco não precisa de régua de dia. No
                  escuro o bg-card é translúcido: o cabeçalho fixo usa a mesma
                  cor já misturada, opaca, para não virar uma faixa clara. Ele
                  gruda logo abaixo da barra fina (56 px) e o top desconta o
                  recuo da área que rola (p-4 md:p-8): 56 - 16 e 56 - 32. O card
                  do registro é overflow-clip, e não overflow-hidden, senão o
                  card vira o contêiner do sticky e o mês nunca gruda. */}
              {groupedEvents.map(([label, events]) => (
                <section key={label} className="mb-5">
                  <header className="sticky top-10 z-10 flex md:top-6 items-baseline gap-2.5 bg-card/95 py-2.5 backdrop-blur dark:bg-[color-mix(in_srgb,var(--page),white_2%)]">
                    <span className="font-display text-[15px] font-semibold tracking-tight">{label}</span>
                    <span className="num text-[12.5px] text-muted-foreground">
                      {monthTotals.get(label)} {monthTotals.get(label) === 1 ? 'registro' : 'registros'}
                    </span>
                  </header>
                  {events.map((i) => (
                    <TimelineEvent
                      key={i.id}
                      i={i}
                      statuses={statuses}
                      funnels={safeFunnels}
                      stageTransitions={stageTransitions}
                      outcomeOrigin={outcomeOrigin}
                      flash={flashId === i.id}
                    />
                  ))}
                </section>
              ))}

              {timelineHidden > 0 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setTimelineLimit((n) => n + TIMELINE_MOSTRA)}
                    className="h-9 rounded-lg border border-border px-3.5 text-[13px] font-semibold hover:bg-muted/60 focus-visible:outline-none focus-visible:anel-foco"
                  >
                    Mostrar mais {Math.min(TIMELINE_MOSTRA, timelineHidden)} de {timelineHidden}
                  </button>
                </div>
              )}

              {/* Marco de origem: fecha o registro com a data de cadastro. */}
              {timelineHidden === 0 && timelineFilter === 'all' && !timelineQuery && !hasOriginMarker && (
                <p className="pl-[126px] pt-1 text-[12px] text-muted-foreground whitespace-nowrap">
                  Início da jornada · {lead.createdAt?.toLocaleDateString('pt-BR') || '—'}
                </p>
              )}
            </div>
          )}
         </section>
         </div>
         </div>
        </TabsContent>

        {/* ----- Aba: Cadastro (só quem edita cadastro) -----
            Fica montada quando escondida (forceMount com hidden), para a seção
            aberta e o texto digitado voltarem com a aba. O hidden a tira da
            tela, da leitura e do Tab. */}
        {canEditCadastro && (
          <TabsContent value="cadastro" forceMount hidden={activeProfileTab !== 'cadastro'} className="pt-2">
            <CadastroTab
              lead={lead}
              db={db}
              request={cadastroRequest}
              onSave={handleCadastroSave}
            />
          </TabsContent>
        )}

        {/* ----- Aba: Contratos ----- */}
        <TabsContent value="contratos" className="pt-2">
          <ContractsTab
            lead={lead}
            leadContracts={leadContracts}
            firstName={firstName}
            // Contratos ficam só para leitura para quem não mexe em contrato
            // (o professor): todo botão da aba já segue o isReadOnly.
            isReadOnly={isReadOnly || !algumaDeContrato}
            pode={podeContrato}
            loading={loading}
            contractThresholdDays={contractThresholdDays}
            renewalCheckpoints={renewalCheckpoints}
            onEnroll={handleWin}
            onRenew={handleRenew}
            onContractAction={openContractAction}
            onEditContract={openContractEdit}
            onActivate={openActivate}
            isClient={isClient}
            freepasses={freepasses ?? []}
            freepassesLoading={freepasses === null}
            freepassOn={freepassOn}
            canFreepass={canFreepass && lead.status !== 'Perda'}
            onLaunchFreepass={openFreepass}
            onEndFreepass={endFreepass}
            leadAulas={leadAulas ?? []}
            canSchedule={canCardSchedule}
            onRemarcarAula={remarcarAula}
            onAgendarAula={agendarAula}
          />
        </TabsContent>

        {/* ----- Aba: Financeiro (Stronix 2.0, quem vende) ----- */}
        {financeiroOn && (
          <TabsContent value="financeiro" className="pt-2">
            <FinanceiroTab titulos={titulos} erro={titulosErro} contratos={leadContracts} db={db} lead={lead} appUser={appUser} />
          </TabsContent>
        )}

        {/* ----- Aba: Frequência (presenças e aulas; cliente, Stronix 2.0) ----- */}
        {presencasOn && (
          <TabsContent value="frequencia" className="pt-2">
            <FrequenciaTab
              estado={faltoso} risco={lead.risco} presencas={presencas} hojeDia={hojeDia}
              mes={mesPresencas} onMes={setMesPresencas} clienteSince={lead.clienteSince}
              ultimoDia={lead.presenca?.ultimoDia || null} interacoes={interactionsWithClass}
              usuarios={usersList} onVerNaLinha={verNaLinhaDoTempo}
              agendaOn={aulasOn} db={db} appUser={appUser} lead={lead} contratos={contratos}
              planos={planos} modalities={modalities} listenersActive={listenersActive}
            />
          </TabsContent>
        )}

        {/* ----- Aba: Indicações (só cliente) ----- */}
        {isClient && (
          <TabsContent value="referrals" className="pt-2">
            <ReferralsSection
              items={referralItems}
              loading={referralsLoading}
              onAdd={canQuickReferral ? () => setQuickReferralOpen(true) : null}
              canRefer={canIndicar}
            />
          </TabsContent>
        )}

      </Tabs>

      {/* Overlays */}
      <PhotoCaptureMenu
        open={photoMenuOpen}
        onClose={() => setPhotoMenuOpen(false)}
        onPicked={handlePhotoPicked}
        onRemove={lead.photoUrl ? handlePhotoRemove : null}
      />
      {reactivateOpen && (
        <ReactivateLeadModal
          lead={lead}
          funnels={reactivateFunnels}
          statuses={statuses}
          onClose={() => setReactivateOpen(false)}
          onConfirm={handleReactivate}
        />
      )}
      {lossModalOpen && <LossReasonModal lossReasons={lossReasons} onClose={() => setLossModalOpen(false)} onConfirm={confirmLoss} />}
      {quickReferralOpen && (
        <QuickReferralModal
          db={db}
          appUser={appUser}
          referrer={lead}
          referralFunnelId={referralFunnel?.id}
          entryStageName={referralEntry?.name}
          onClose={() => setQuickReferralOpen(false)}
          onCreated={reloadReferrals}
        />
      )}
      {exclusaoBarrada && (
        <Dialog open onOpenChange={(o) => { if (!o) setExclusaoBarrada(null); }}>
          <DialogContent className="max-w-[440px] rounded-2xl p-5 gap-0">
            <DialogTitle className="text-[16px] font-bold tracking-tight">
              Não dá para excluir {isClient ? 'este cliente' : 'este lead'}
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              A exclusão é permanente, então só pode ser feita sem nada em aberto. Resolva antes:
            </DialogDescription>
            <ul className="mt-3 flex flex-col gap-1.5 text-[13.5px] text-foreground" data-slot="exclusao-pendencias">
              {exclusaoBarrada.map((p) => (
                <li key={p} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-rose-500" />{p}
                </li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <Btn onClick={() => setExclusaoBarrada(null)}>Entendi</Btn>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {referrerDialogOpen && (
        <Dialog open onOpenChange={(o) => { if (!o) setReferrerDialogOpen(false); }}>
          <DialogContent className="max-w-[440px] rounded-2xl p-5 gap-0">
            <DialogTitle className="text-[16px] font-bold tracking-tight">
              {lead.referredById ? 'Editar vínculo de indicação' : 'Vincular indicador'}
            </DialogTitle>
            <DialogDescription className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-1">
              {lead.referredByName
                ? <>Hoje: indicado por <strong className="text-slate-700 dark:text-slate-200">{lead.referredByName}</strong>. Escolha outro cliente para trocar.</>
                : 'Escolha o cliente que indicou esta pessoa.'}
            </DialogDescription>
            <div className="mt-4">
              <ReferrerPicker db={db} value={referrerPick} onSelect={setReferrerPick} excludeId={lead.id} autoFocus />
            </div>
            <div className="mt-5 flex items-center gap-2">
              {lead.referredById && (
                <Btn kind="danger" size="sm" disabled={loading} onClick={handleRemoveReferral}>Remover vínculo</Btn>
              )}
              <div className="flex-1"></div>
              <Btn kind="soft" size="sm" onClick={() => setReferrerDialogOpen(false)}>Cancelar</Btn>
              <Btn kind="success" size="sm" icon={<Handshake size={13} />} disabled={!referrerPick || loading} onClick={handleSaveReferral}>
                Salvar vínculo
              </Btn>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {contractAction && (
        <ContractOutcomeModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(contractAction.contractId)}
          action={contractAction.action}
          titulos={financeiroOn ? titulos : null}
          titulosErro={financeiroOn && titulosErro}
          titulosCarregando={financeiroOn && !titulosErro && titulos === null}
          onClose={() => setContractAction(null)}
          onDone={() => setContractAction(null)}
        />
      )}
      {editingContractId && (
        <ContractEditModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(editingContractId)}
          titulos={financeiroOn ? titulos : null}
          titulosCarregando={financeiroOn && titulos === null}
          titulosErro={financeiroOn && titulosErro}
          onClose={() => setEditingContractId(null)}
          onDone={() => setEditingContractId(null)}
        />
      )}
      {activatingId && (
        <ContractActivateModal
          lead={lead}
          appUser={appUser}
          db={db}
          contract={contractById(activatingId)}
          onClose={() => setActivatingId(null)}
          onDone={() => setActivatingId(null)}
        />
      )}
      {freepassOpen && (
        <FreepassLaunchModal
          open={freepassOpen}
          onOpenChange={setFreepassOpen}
          firstName={firstName}
          types={freepassTypes}
          modalities={modalities}
          freepasses={freepasses ?? []}
          gestor={can(appUser, ACTIONS.FREEPASS_REPETIR)}
          loading={loading}
          onConfirm={confirmFreepass}
          reusableFor={(modalidadeName) => reusablePendingAula({ lead, pendingAula, modalidadeName })}
          plannerDe={plannerDe}
        />
      )}
      {aulaMove && (
        <FreepassAulaModal
          open
          onOpenChange={(o) => { if (!o) setAulaMove(null); }}
          aula={aulaMove.aula}
          number={aulaMove.number}
          taken={aulaMove.taken}
          firstName={firstName}
          loading={loading}
          onConfirm={saveAulaMove}
          plannerDe={plannerDe}
        />
      )}
      {matriculaOpen && (
        <LancarContrato
          usersList={usersList}
          lead={lead}
          appUser={appUser}
          db={db}
          mode={matriculaMode}
          currentContract={currentContract}
          renewedFromId={matriculaMode === 'renovacao' ? lead.currentContractId : null}
          onClose={() => setMatriculaOpen(false)}
          // `stale`: o modal já foi fechado pelo X (gravação pendente sem internet) e pode ter sido reaberto; não fecha o de agora.
          onDone={({ stale } = {}) => {
            // A venda que veio do Mudar fase fecha o compositor que estava nele.
            if (!stale) { setMatriculaOpen(false); closeComposerIn('status'); }
          }}
        />
      )}
    </div>
  );
}

export { LeadProfileView };
