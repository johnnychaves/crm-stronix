// A Meta diária do consultor na STRONIX Gestão, no visual novo. As regras são as
// da tela do Stronilead (DailyGoalView): as contas e as gravações moram no
// useMetaDiaria, e a escolha da tarefa, no useFocoDaMeta.
import { AlarmClock, Flame, MessageCircle, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { useFocoDaMeta } from '../../hooks/useFocoDaMeta.js';
import { useMetaDiaria } from '../../hooks/useMetaDiaria.js';
import { isMetaParticipant } from '../../lib/acesso.js';
import { volumeBreakdownLabel } from '../../lib/dailyGoal.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { formatHourLabel } from '../../lib/format.js';
import { DAILY_GOAL_CATEGORIES as C, getLeadAppointmentDate, getLeadAppointmentType } from '../../lib/leads.js';
import { FOCO_ESPERA } from '../../lib/metaFocoCodes.js';
import { CATEGORY_ONE, FOCO_LABEL, factsOf, focoRules, fraseOf, urgentText, whyOf } from '../../lib/metaFocoTexts.js';
import { resumoDaPresenca } from '../../lib/presencaResumo.js';
import { frozenDayText } from '../../lib/rotinasTela.js';
import { LancarContrato } from '../../modals/LancarContrato.jsx';
import { AgoraDaMeta } from './AgoraDaMeta.jsx';
import { assuntoDaTarefa } from './doAgora.js';
import { JanelaDaRenovacao, JanelaDoContato, JanelaDoProximoContato } from './JanelasDaMeta.jsx';
import { AgendaDeHoje, Amanha, FeitosHoje, LinhaDeAmanha, RitmoDoMes, RotinaDeHoje, SuasMetas } from './LadoDaMeta.jsx';
import { Depois, EstadoDaMeta, Grupos, TelaDaMeta } from './PartesDaMeta.jsx';
import { RemarcarDaMeta } from './RemarcarDaMeta.jsx';

const NUMERO = 'flex min-w-0 items-center gap-3 rounded-[20px] bg-tinta px-3.5 py-2.5 text-left sm:h-15 sm:px-4 sm:py-0';

const Anel = ({ pct }) => (
  <svg viewBox="0 0 36 36" aria-hidden="true" className="size-9 shrink-0 -rotate-90">
    <circle cx="18" cy="18" r="15" fill="none" strokeWidth="5" className="stroke-assunto/20" />
    {pct > 0 && <circle cx="18" cy="18" r="15" fill="none" strokeWidth="5" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.min(100, pct)} 100`} className="stroke-assunto" />}
  </svg>
);

// Um número do dia: o quadro é cinza e só o ícone leva a cor do assunto.
const Numero = ({ nome, curto, assunto, n, de, pct = null }) => (
  <>
    <span data-assunto={assunto} className="max-sm:hidden">
      {pct == null ? <span className="grid size-9 place-items-center rounded-full bg-tinta-forte text-assunto-texto"><Flame aria-hidden="true" className="size-[18px]" /></span> : <Anel pct={pct} />}
    </span>
    <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-muted-foreground max-sm:hidden"><span className="xl:hidden">{curto}</span><span className="max-xl:hidden">{nome}</span></span>
    <span className="min-w-0 whitespace-nowrap tabular-nums">
      <span className="block truncate text-[13px] font-medium text-muted-foreground sm:hidden">{curto}</span>
      <b className="text-[20px] font-semibold tracking-[-.02em]">{n}</b> <span className="text-[14px] text-muted-foreground">{de}</span>
    </span>
  </>
);

function Numeros({ feitas, total, pct, volume, seguidos }) {
  const quantos = (total > 0) + (volume.target > 0) + (seguidos > 0);
  if (!quantos) return null;
  return (
    <div className="mt-5 grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-2 sm:gap-3" style={{ '--n': quantos }} data-assunto="neutro">
      {total > 0 && <div data-slot="quadro" className={NUMERO}><Numero nome="Tarefas feitas hoje" curto="Tarefas" assunto="laranja" n={feitas} de={`de ${total}`} pct={pct} /></div>}
      {volume.target > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" data-slot="quadro" className={cn(NUMERO, 'outline-none hover:bg-tinta-forte focus-visible:anel-foco')}>
              <Numero nome="Ações de prospecção" curto="Prospecção" assunto="azul" n={volume.count} de={`de ${volume.target}`} pct={(volume.count / volume.target) * 100} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[320px] max-w-[calc(100vw-2rem)] gap-2 text-[14px] leading-5">
            <p className="font-semibold">{volume.count} de {volume.target} ações de prospecção hoje</p>
            <p className="text-muted-foreground">{volumeBreakdownLabel(volume.breakdown)}</p>
            <p><b className="font-semibold">Conta:</b> agendamento criado (visita, aula, mensagem ou ligação) e lead novo cadastrado.</p>
            <p className="text-muted-foreground"><b className="font-semibold text-foreground">Não conta:</b> concluir tarefa, anotação, adiar e mudar de fase.</p>
          </PopoverContent>
        </Popover>
      )}
      {seguidos > 0 && <div data-slot="quadro" className={NUMERO}><Numero nome="Dias seguidos" curto="Seguidos" assunto="roxo" n={seguidos} de={seguidos === 1 ? 'dia' : 'dias'} /></div>}
    </div>
  );
}

function FaixaUrgente({ entry, now, onIr, onDepois }) {
  const espera = entry.slug === FOCO_ESPERA;
  const Icone = espera ? MessageCircle : AlarmClock;
  return (
    <div data-assunto={espera ? 'laranja' : entry.klass === 0 ? 'grave' : 'azul'} data-slot="quadro" className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[20px] bg-tinta px-4 py-2.5">
      <Icone aria-hidden="true" className="size-[18px] shrink-0 text-assunto-texto" />
      <p className="min-w-0 flex-1 basis-40 text-[15px] font-medium">{urgentText(entry, now)}</p>
      <span className="flex gap-1">
        <Button variant="ghost" className="font-normal text-muted-foreground hover:bg-tinta-forte pointer-coarse:h-11" onClick={onDepois}>Agora não</Button>
        <Button variant="secondary" className="pointer-coarse:h-11" onClick={onIr}>Ir agora</Button>
      </span>
    </div>
  );
}

function Desfazer({ aviso, onDesfazer, onSegurar }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
      {aviso && (
        <div
          onMouseEnter={() => onSegurar?.('mouse', true)}
          onMouseLeave={() => onSegurar?.('mouse', false)}
          onFocus={() => onSegurar?.('foco', true)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onSegurar?.('foco', false); }}
          className="pointer-events-auto flex min-h-11 animate-in items-center gap-3 rounded-full bg-foreground py-1.5 pr-1.5 pl-5 text-[14px] text-background shadow-xl fade-in-0 slide-in-from-bottom-2"
        >
          <span>{aviso.texto}</span>
          <button type="button" onClick={onDesfazer} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-background/15 px-3 font-semibold outline-none hover:bg-background/25 focus-visible:anel-foco pointer-coarse:h-11"><Undo2 aria-hidden="true" className="size-4" />Desfazer</button>
        </div>
      )}
    </div>
  );
}

export function MetaGestao({ seletor = null, ...props }) {
  const { appUser, db, usersList, listenersActive = true, pronto = true } = props;
  const m = useMetaDiaria(props);
  const {
    meta, metaAuthUid, soOlhar, filter, setFilter, now, liveNow, rescheduleTarget, setRescheduleTarget, nextContactTarget, setNextContactTarget, renewalTarget, setRenewalTarget,
    matriculaTarget, setMatriculaTarget, contactTarget, setContactTarget, processedLeads, esperas, totalSlots, doneSlots, volume, firstName, tomorrowAppts, amanha,
    renewalCheckpoints, slaOverdueDays, freepassOn, historyRead, savingAgendaId, openOutcomePopup, handleRescheduleTask, handleOutcome, handleCorrectOutcome, concludeTask,
    markAgendaPresence, commitNextContact, commitNoNextContact, handleReschedule, handleRenewalOutcomeDone, handleRenewalContractSaved, handleWhatsapp, handleStronizap, handleCall,
  } = m;
  const somenteLeitura = soOlhar ? firstName : null;
  const acoes = {
    onOutcome: handleOutcome, onPostpone: handleRescheduleTask, onReschedule: (lead, categorySlug) => setRescheduleTarget({ lead, categorySlug }),
  };
  const {
    aviso, tabs, agora, entries, opts, tipo, fila, pinned, agoraRef, urgente, perguntar, troca, trocaAtiva, morning,
    pick, skipAgora, unpin, showAll, irAgora, agoraNao, whatsapp, stronizap, ligar, concluir, retornoSim, retornoNao,
  } = useFocoDaMeta({
    strip: { live: listenersActive }, processedLeads, esperas, now, sla: slaOverdueDays, renewalCheckpoints, foco: filter, onFoco: setFilter, doneSlots,
    onOutcome: handleOutcome, onOutcomePopup: openOutcomePopup, onConclude: concludeTask, onWhatsapp: handleWhatsapp,
    onStronizap: appUser?.tenantZap ? handleStronizap : null, onCall: handleCall, somenteLeitura,
  });
  const hojeDia = hojeEmBrasilia(now);

  const naFila = fila.map((e) => {
    const why = whyOf(e, now, opts);
    const cliente = e.slug === C.RENOVACAO || e.slug === C.VENCIDO;
    const sub = e.slug === FOCO_ESPERA ? e.lead.awaitingReplyPreview && `“${e.lead.awaitingReplyPreview}”` : cliente ? e.lead.currentPlanName : e.lead.source;
    return {
      id: e.key, nome: e.lead.name || 'Lead sem nome', foto: e.lead.photoUrl,
      nota: [CATEGORY_ONE[why.tipo || e.slug], sub, e.lead.hasOtherActivityToday && 'já interagido, feche pela Meta'].filter(Boolean).join(' · '),
      extra: resumoDaPresenca(e.lead, hojeDia)?.curto, etiqueta: { texto: why.text, assunto: assuntoDaTarefa(e.slug, why.tone) },
    };
  });

  let corpo;
  if (!pronto && entries.length === 0) corpo = <EstadoDaMeta texto="Carregando a Meta de hoje…" />;
  else if (totalSlots === 0 && esperas.length === 0) corpo = <EstadoDaMeta feito titulo={soOlhar ? `A meta de ${firstName} está vazia hoje` : 'Sua meta está vazia hoje'} texto={soOlhar ? null : 'Aproveite o turno para prospectar novos leads.'} />;
  else if (entries.length === 0) {
    corpo = (
      <EstadoDaMeta
        feito titulo="Tudo feito por hoje"
        texto={`${soOlhar ? firstName : 'Você'} fechou ${doneSlots === 1 ? 'a tarefa' : `as ${doneSlots} tarefas`} do dia.${volume.target > 0 ? ` Prospecção: ${volume.count} de ${volume.target}.` : ''}${m.perfectDay ? ' Dia perfeito.' : ''}`}
      >
        {tomorrowAppts.length > 0 && (
          <div className="mx-auto mt-6 max-w-[420px] border-t pt-4">
            <h3 className="text-[15px] font-semibold">Amanhã, {amanha}</h3>
            <ul className="mt-1">{tomorrowAppts.slice(0, 4).map((x) => <LinhaDeAmanha key={x.lead.id} {...x} />)}</ul>
            {tomorrowAppts.length > 4 && <p className="mt-1 text-[14px] text-muted-foreground">E mais {tomorrowAppts.length - 4} no Amanhã, ao lado.</p>}
          </div>
        )}
      </EstadoDaMeta>
    );
  } else if (!agora) {
    corpo = <EstadoDaMeta feito titulo={`Nada pendente em ${FOCO_LABEL[filter].toLowerCase()}`} texto="Escolha outro foco ou volte para Todos." acao={<Button size="lg" variant="secondary" className="mt-4" onClick={showAll}>Ver todos</Button>} />;
  } else {
    corpo = (
      <>
        {urgente && <FaixaUrgente entry={urgente} now={now} onIr={irAgora} onDepois={agoraNao} />}
        <AgoraDaMeta
          key={troca?.n || 0} ref={agoraRef} entrando={trocaAtiva} entry={agora} tipo={tipo} now={now} meId={meta.id}
          why={whyOf(agora, now, opts)} facts={factsOf(agora, now, opts)} frase={fraseOf(agora, now, opts)}
          somenteLeitura={soOlhar} retorno={perguntar} temOutra={fila.length > 0} {...acoes}
          onSkip={skipAgora} onConcluir={() => concluir(agora)} onWhatsapp={whatsapp} onStronizap={stronizap} onCall={ligar}
          onRetornoSim={retornoSim} onRetornoNao={retornoNao}
        />
        <Depois
          key={filter} itens={naFila} onEscolher={(id) => pick(fila.find((e) => e.key === id))} voltouId={trocaAtiva ? troca.saiu : null}
          regras={focoRules(slaOverdueDays, { espera: esperas.length > 0 })} onOrdem={pinned ? unpin : null}
        />
      </>
    );
  }

  const frase = [
    `${m.todayLabel}.`,
    !listenersActive && `Atualizado${frozenDayText(now, liveNow) ? ` ${frozenDayText(now, liveNow)}` : ''} às ${formatHourLabel(now)}. Mexa na tela para atualizar.`,
    soOlhar ? `Você está só olhando a Meta de ${firstName}.` : morning,
  ].filter(Boolean).join(' ');

  return (
    <TelaDaMeta frase={frase} seletor={seletor}>
      {/* O leitor de tela ouve a tarefa nova quando o Agora troca, e a urgência sem os minutos. */}
      <p className="sr-only" aria-live="polite">{agora ? `Agora: ${agora.lead.name || 'lead sem nome'}, ${CATEGORY_ONE[tipo]}` : ''}</p>
      <p className="sr-only" aria-live="polite">{!urgente ? '' : urgente.slug === FOCO_ESPERA ? `${urgente.lead.name || 'Lead sem nome'} escreveu e espera resposta` : `Mais urgente que o Agora: ${urgente.lead.name || 'lead sem nome'}, ${CATEGORY_ONE[urgente.slug]}`}</p>
      <Numeros feitas={doneSlots} total={totalSlots} pct={m.progress} volume={volume} seguidos={m.ritmoMes.streak} />
      <div className="mt-3"><Grupos itens={tabs} valor={filter} onMudar={setFilter} /></div>
      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">{corpo}</div>
        <aside aria-label="Painel do dia" className="min-w-0">
          <AgendaDeHoje linhas={m.dayAgenda.rows} now={now} salvandoId={savingAgendaId} onMarcar={soOlhar ? null : markAgendaPresence} />
          <div className="mt-3 px-1">
            <RitmoDoMes ritmo={m.ritmoMes} esperado={m.expectedHits} prospeccao={m.volumeMonth} estado={historyRead.uid !== metaAuthUid ? 'carregando' : historyRead.erro ? 'erro' : 'ok'} />
            {freepassOn && !soOlhar && <SuasMetas db={db} appUser={appUser} ligado={listenersActive} now={now} />}
            {isMetaParticipant(appUser) && <RotinaDeHoje db={db} appUser={appUser} ligado={listenersActive} now={now} metaWeekdays={m.metaWeekdays} />}
            <Amanha dia={amanha} itens={tomorrowAppts} />
            <FeitosHoje itens={m.done} now={now} salvandoId={savingAgendaId} onRemarcar={soOlhar ? null : acoes.onReschedule} onCorrigir={soOlhar ? null : handleCorrectOutcome} />
          </div>
        </aside>
      </div>
      <Desfazer aviso={aviso.pendente} onDesfazer={aviso.desfazer} onSegurar={aviso.segurar} />

      {rescheduleTarget && (
        <RemarcarDaMeta
          lead={rescheduleTarget.lead} dataAtual={getLeadAppointmentDate(rescheduleTarget.lead)}
          tipoAtual={rescheduleTarget.categorySlug === C.AULA_HOJE ? 'aula_experimental' : getLeadAppointmentType(rescheduleTarget.lead)}
          depoisDaFalta={rescheduleTarget.flow === 'after_no_show'} onConfirm={handleReschedule} onFechar={() => setRescheduleTarget(null)} db={db} appUser={appUser} freepassOn={freepassOn}
        />
      )}
      {nextContactTarget && <JanelaDoProximoContato lead={nextContactTarget.lead} contexto={nextContactTarget.contextLabel} onEscolher={commitNextContact} onSem={commitNoNextContact} onFechar={() => setNextContactTarget(null)} />}
      {contactTarget && <JanelaDoContato lead={contactTarget.lead} categorySlug={contactTarget.categorySlug} inicial={contactTarget.initialOutcome} appUser={appUser} db={db} onFechar={() => setContactTarget(null)} />}
      {renewalTarget && (
        <JanelaDaRenovacao
          lead={renewalTarget.lead} variant={renewalTarget.variant} activeCheckpoint={renewalTarget.activeCheckpoint} inicial={renewalTarget.initialOutcome}
          appUser={appUser} db={db} onPronto={handleRenewalOutcomeDone} onFechar={() => setRenewalTarget(null)}
        />
      )}
      {matriculaTarget && (
        <LancarContrato
          usersList={usersList}
          lead={matriculaTarget.lead}
          appUser={appUser}
          db={db}
          mode="renovacao"
          renewedFromId={matriculaTarget.lead.currentContractId || null}
          onClose={() => setMatriculaTarget(null)}
          // A marca do dia vale também com `stale` (a janela já tinha sido fechada), porque o contrato foi salvo.
          onDone={({ stale } = {}) => { if (!stale) setMatriculaTarget(null); handleRenewalContractSaved(matriculaTarget); }}
        />
      )}
    </TelaDaMeta>
  );
}
