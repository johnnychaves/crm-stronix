import { FinanceiroTab } from '../components/profile/financeiro/FinanceiroTab.jsx';
import { BloqueioBanner } from '../components/profile/BloqueioBanner.jsx';
import { FaltaBanner } from '../components/profile/FaltaBanner.jsx';
import { textoDoBloqueio, travaEm } from '../lib/bloqueioInadimplencia.js';
import { FrequenciaTab } from '../components/profile/frequencia/FrequenciaTab.jsx';
import { RiscoPilula } from '../components/profile/RiscoPilula.jsx';
import { ACTIONS, can, isSeller } from '../lib/acesso.js';
import { contactLabel, firstName as contactFirstName, hasPhone, isMinorNow } from '../lib/guardian.js';
import { ConversarMenu } from '../components/profile/ConversarMenu.jsx';
import { getTone, phaseToneName } from '../lib/leadState.js';
import { cn } from '../lib/utils.js';
import { LeadLink } from '../components/nav/AppLink.jsx';
import { Btn } from '../components/ui/Btn.jsx';
import { TagBadge } from '../components/ui/Badges.jsx';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs.jsx';
import { RingAvatar } from '../components/profile/RingAvatar.jsx';
import { PhaseChanger } from '../components/profile/PhaseChanger.jsx';
import { ReferralsSection } from '../components/profile/ReferralsSection.jsx';
import { ScheduleWizard } from '../components/profile/ScheduleWizard.jsx';
import { ProfileComposer } from '../components/profile/ProfileComposer.jsx';
import { ContractsTab } from '../components/profile/contracts/ContractsTab.jsx';
import { podeMarcarPedido } from '../lib/coordenacao.js';
import { ContextCard } from '../components/profile/ContextCard.jsx';
import { CadastroTab } from '../components/profile/cadastro/CadastroTab.jsx';
import { UpNextList } from '../components/profile/UpNextList.jsx';
import { MoreActionsMenu } from '../components/profile/MoreActionsMenu.jsx';
import { RegistroGaveta } from '../components/profile/registro/RegistroGaveta.jsx';
import { NovidadeDoRegistro } from '../components/profile/registro/NovidadeDoRegistro.jsx';
import { ProfileHeaderBand } from '../components/profile/ProfileHeaderBand.jsx';
import { ReferralsMenu } from '../components/profile/ReferralsMenu.jsx';
import { StickyMini } from '../components/profile/StickyMini.jsx';
import { arrivedText, stateChipText } from '../lib/profileBand.js';
import { TimelineBar } from '../components/profile/TimelineBar.jsx';
import { TimelineEvent } from '../components/profile/TimelineEvent.jsx';
import { TIMELINE_FILTERS } from '../lib/timeline.js';
import { ArrowLeft, Award, CalendarCheck, Cake, Clock, FileText, Handshake, IdCard, Pencil, RotateCcw, Search, TrendingUp, UserX, Wallet } from 'lucide-react';
import { useFicha, TIMELINE_MOSTRA } from '../hooks/useFicha.js';
import { FichaJanelas } from '../components/profile/FichaJanelas.jsx';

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

function LeadProfileView({ lead, tab, onTab, onBack, onDeleteStart, onDeleteFailed, listenersActive = true, appUser, statuses, tags, lossReasons, usersList, db, funnels, sources = [] }) {
  const ficha = useFicha({ lead, onTab, onDeleteStart, onDeleteFailed, listenersActive, appUser, statuses, usersList, db, funnels, tab, onBack });
  const {
    interactions, freepassOn, contractThresholdDays, contratos, planos, renewalCheckpoints, modalities,
    financeiro, horariosOn, freepasses, leadAulas, isReadOnly, canTimeline, canEditCadastro, canMudarFase,
    canPerda, canTrocarResponsavel, canContrato, podeContrato, algumaDeContrato, canFreepass, financeiroOn,
    canIndicar, safeFunnels, cadastroRequest, loading, setLossModalOpen, setReactivateOpen, freepassChoice,
    composer, composerDrafts, setComposerDrafts, registrosDosHorarios, erroDosHorarios, agendamentosDoLead,
    wizardOpen, scheduleStart, openComposer, closeComposer, esquecerEncaixe, podeEncaixar, irEncaixar,
    composerRef, registroAberto, setRegistroAberto, maisAcoesRef, setCartaoId, podeRegistro, headerRef,
    headerGone, registroRef, savingOutcomeId, flashId, setTimelineLimit, setPhotoMenuOpen, photoBusy,
    setReferrerDialogOpen, setReferrerPick, timelineFilter, setTimelineFilter, showSystem, setShowSystem,
    timelineQuery, setTimelineQuery, contact, handleWhatsApp, handleStronizap, handleDelete, handleWin,
    openFreepass, endFreepass, canCardSchedule, remarcarAula, agendarAula, handleRenew, openContractAction,
    openContractEdit, openActivate, handlePhaseConfirm, referralWaHref, copyReferralLink, contextEdit,
    setContextEdit, handleContextSave, openCadastro, handleCadastroSave, activeUsers, handleWizardConfirm,
    submitComposerText, firstName, isClient, presencasOn, aulasOn, activeProfileTab, upgradeFunnel,
    upgradeStage, phaseChangerLead, phaseChangerFunnels, reactivateFunnels, profileState, profileTone,
    isInReferralFunnel, referralsCount, referralItems, referralsLoading, titulos, titulosErro, hojeDia,
    faltoso, mesPresencas, setMesPresencas, presencas, faixaFalta, bloqueio, parcelaVencida,
    canQuickReferral, setQuickReferralOpen, setQuerCancelarOpen, querCancelarOn, setComunidadeOpen,
    comunidadeOn, querCancelar, interactionsWithClass, lastText, stageTransitions, outcomeOrigin,
    systemHiddenCount, timelineCounts, filteredInteractions, groupedEvents, monthTotals, timelineHidden,
    hasOriginMarker, upNext, handleReschedule, handleOutcome, goToEvent, leadContracts, cartoes, bandNow,
    freepassTag, band, goToNext, verNaLinhaDoTempo, goToPresencas, copyPhone,
  } = ficha;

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
                {querCancelar && (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2.5 text-[12.5px] font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                    <UserX size={11} aria-hidden="true" /> Quer cancelar
                  </span>
                )}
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
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{bloqueio?.bloqueado ? 'Bloqueado' : 'Parcela vencida'}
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
              <MoreActionsMenu
                isClient={isClient}
                triggerRef={maisAcoesRef}
                cartoes={cartoes}
                onCartao={setCartaoId}
                canRegistro={podeRegistro}
                onRegistro={() => setRegistroAberto(true)}
                canComunidade={comunidadeOn}
                onComunidade={() => setComunidadeOpen(true)}
                canQuerCancelar={querCancelarOn && !podeMarcarPedido(lead, { estado: faltoso, agora: new Date(), hojeDia })}
                onQuerCancelar={() => setQuerCancelarOpen(true)}
                canLoss={!isClient && lead.status !== 'Perda' && canPerda}
                lossDisabled={loading}
                onLoss={() => setLossModalOpen(true)}
                canDelete={can(appUser, ACTIONS.LEAD_EXCLUIR)}
                onDelete={handleDelete}
              />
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
              {podeRegistro && (
                <NovidadeDoRegistro
                  db={db}
                  appUser={appUser}
                  pode={podeRegistro}
                  gestao={freepassOn}
                  registroAberto={registroAberto}
                  onAbrirRegistro={() => setRegistroAberto(true)}
                  botaoRef={maisAcoesRef}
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
        <BloqueioBanner
          bloqueio={bloqueio} config={financeiro} db={db} lead={lead} appUser={appUser} hoje={hojeDia}
          podeLiberar={can(appUser, ACTIONS.FIN_RECEBER) && isSeller(appUser)}
          onVerFinanceiro={() => onTab('financeiro')}
        />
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
            db={db}
            appUser={appUser}
            titulos={financeiroOn ? titulos : null}
          />
        </TabsContent>

        {/* ----- Aba: Financeiro (Stronix 2.0, quem vende) ----- */}
        {financeiroOn && (
          <TabsContent value="financeiro" className="pt-2">
            <FinanceiroTab titulos={titulos} erro={titulosErro} contratos={leadContracts} db={db} lead={lead} appUser={appUser} ativo={listenersActive} />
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
              bloqueado={travaEm(bloqueio, 'equipe', financeiro) ? textoDoBloqueio(bloqueio) : null}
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

      <FichaJanelas ficha={ficha} lead={lead} appUser={appUser} statuses={statuses} lossReasons={lossReasons} usersList={usersList} db={db} />
    </div>
  );
}

export { LeadProfileView };
