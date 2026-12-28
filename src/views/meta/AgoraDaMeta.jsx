// O bloco Agora da Meta diária do consultor na STRONIX Gestão: quem é, por que
// está aqui, o que ajuda na conversa e as ações da tarefa. Só apresenta: quem
// grava são os handlers do useMetaDiaria, e as regras são as do AgoraCard.
import { useEffect, useRef } from 'react';
import { CalendarClock, Check, ChevronRight, Ellipsis, Phone, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { DAILY_GOAL_CATEGORIES as C, getLeadAppointmentDate, isClientLead } from '../../lib/leads.js';
import { followUpChannelOf } from '../../lib/contactGoal.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { riscoTexto } from '../../lib/faltosos/risco.js';
import { firstName } from '../../lib/guardian.js';
import { FOCO_ESPERA } from '../../lib/metaFocoCodes.js';
import { zapProofText } from '../../lib/metaFocoTexts.js';
import { resumoDaPresenca } from '../../lib/presencaResumo.js';
import { visitorOf } from '../../lib/visitante.js';
import { MenuDaFicha } from '../ficha/PartesDaFicha.jsx';
import { Rosto, Telefone } from '../lista/pecas.jsx';
import { TOM_DA_PRESENCA, assuntoDaTarefa, saidasDaConversa } from './doAgora.js';
import { BOTAO, Conversar, Etiqueta, Fatos, Frase, QUADRO } from './PartesDaMeta.jsx';

// O que a frase, a etiqueta e a linha do nome já dizem não se repete.
const JA_DITO = new Set(['Origem', 'Plano', 'Horário', 'Combinado', 'Atraso', 'Venceu em', 'Escreveu', 'Sai desta lista']);

export function AgoraDaMeta({
  ref, entry, tipo, why, facts, frase, now, meId, entrando, somenteLeitura, retorno, temOutra,
  onSkip, onOutcome, onReschedule, onPostpone, onConcluir, onWhatsapp, onStronizap, onCall, onRetornoSim, onRetornoNao,
}) {
  const { slug, lead } = entry;
  const compromisso = tipo === C.VISITA_HOJE || tipo === C.AULA_HOJE;
  const espera = slug === FOCO_ESPERA;
  const prova = compromisso ? null : lead.zapProofToday || null;
  const temProva = Boolean(prova);
  const apptAt = compromisso ? getLeadAppointmentDate(lead) : null;
  const passou = Boolean(apptAt && apptAt < now);
  const cliente = slug === C.RENOVACAO || slug === C.VENCIDO;
  const porLigacao = followUpChannelOf(lead).type === 'Ligação';
  const nome = lead.name || 'Lead sem nome';
  const assunto = assuntoDaTarefa(slug, why.tone);

  // A pergunta da volta toma o lugar das ações: o foco vai ao "Sim", e a prova
  // que chega com ela aberta leva o foco ao Concluir.
  const simRef = useRef(null);
  const provaRef = useRef(null);
  const perguntava = useRef(null);
  useEffect(() => { if (retorno) simRef.current?.focus(); }, [retorno]);
  useEffect(() => {
    const solto = !document.activeElement || document.activeElement === document.body;
    if (perguntava.current === entry.key && !retorno && temProva && solto) provaRef.current?.focus();
    perguntava.current = retorno ? entry.key : null;
  }, [retorno, temProva, entry.key]);

  const presenca = resumoDaPresenca(lead, hojeEmBrasilia(now));
  const noFreepass = !isClientLead(lead) && Boolean(visitorOf(lead, now));
  const fatos = [
    ...facts.filter(([n]) => !JA_DITO.has(n)),
    ...(lead.risco ? [['Abandono', riscoTexto(lead.risco), lead.risco.nivel === 'alto' ? 'text-grave-texto' : 'text-atencao-texto']] : []),
    ...(presenca ? [['Última presença', presenca.longo, TOM_DA_PRESENCA[presenca.tom]], ['Nos últimos 30 dias', `${presenca.vezesTexto}${noFreepass ? ', no freepass' : ''}`]] : []),
  ];
  const nota = String(lead.nextFollowUpNote || lead.observation || '').trim();
  const doColega = lead.consultantId && lead.consultantId !== meId && lead.consultantName ? firstName(lead.consultantName) : null;
  const avisos = [
    doColega && (compromisso ? `Lead de ${doColega}.` : `Contato passado por ${doColega}.`),
    lead.hasOtherActivityToday && 'Já interagido hoje. Feche pela Meta.',
  ].filter(Boolean);

  const zap = onStronizap ? () => onStronizap(lead) : null;
  const conversar = <Conversar key={`conversa-${entry.key}`} teclas onWhatsapp={() => onWhatsapp(lead)} onStronizap={zap} />;
  const ligar = <Button key="ligar" size="lg" variant="secondary" className={BOTAO} aria-keyshortcuts="L" onClick={() => onCall(lead)}><Phone data-icon="inline-start" aria-hidden="true" />Ligar</Button>;
  const mais = (itens) => (
    <MenuDaFicha key={`mais-${entry.key}`} gatilho={<Button size="icon-lg" variant="ghost" aria-label="Mais ações" className="hover:bg-tinta-forte"><Ellipsis /></Button>} grupos={[{ itens }]} />
  );
  // O canal combinado fica à mostra; o outro, nos três pontinhos.
  const contato = (
    <>
      {porLigacao ? ligar : conversar}
      <Button size="lg" variant="secondary" className={BOTAO} onClick={() => onPostpone(lead, slug)}><CalendarClock data-icon="inline-start" aria-hidden="true" />Reagendar</Button>
      {mais(porLigacao ? saidasDaConversa({ onWhatsapp: () => onWhatsapp(lead), onStronizap: zap }) : [{ id: 'ligar', nome: 'Ligar', Icone: Phone, acao: () => onCall(lead) }])}
    </>
  );
  const concluir = <Button ref={provaRef} size="lg" className={BOTAO} aria-keyshortcuts="C" onClick={onConcluir}><Check data-icon="inline-start" aria-hidden="true" />Concluir</Button>;

  return (
    <article
      ref={ref}
      tabIndex={-1}
      aria-label={`Agora: ${nome}`}
      data-assunto={assunto}
      data-slot="quadro"
      className={cn(QUADRO, 'scroll-mt-6 px-4 py-3.5 outline-none sm:px-5 sm:py-4', entrando && 'meta-entra')}
    >
      <div className="flex items-center gap-3">
        <Rosto nome={nome} foto={lead.photoUrl} className="size-10 [&_[data-slot=avatar-fallback]]:bg-background dark:[&_[data-slot=avatar-fallback]]:bg-tinta-forte [&_[data-slot=avatar-fallback]]:text-assunto-texto" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] leading-[22px] font-semibold tracking-[-.01em]">
            <LeadLink leadId={lead.id} draggable={false} className="relative inline-flex max-w-full items-center gap-0.5 rounded-md outline-none after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:anel-foco">
              <span className="truncate">{nome}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">, abrir ficha</span>
            </LeadLink>
          </h2>
          <p className="truncate text-[14px] leading-5 text-muted-foreground tabular-nums">
            <Telefone lead={lead} comNome />{(cliente ? lead.currentPlanName : lead.source) && <> · {cliente ? lead.currentPlanName : lead.source}</>}
          </p>
        </div>
        <Etiqueta assunto={assunto} className="max-sm:hidden">{why.text}</Etiqueta>
      </div>
      {frase?.length > 0 && <p className="mt-3 text-[16px] leading-[22px] text-foreground/90"><Frase partes={frase} /></p>}
      <Fatos itens={fatos} nota={nota} />
      {avisos.length > 0 && <p className="mt-2 text-[14px] leading-5 text-muted-foreground">{avisos.join(' ')}</p>}
      {espera && <p className="mt-2 text-[14px] leading-5 text-muted-foreground">Responda pelo Stronizap. A tarefa sai daqui quando a resposta chega.</p>}
      {prova && !espera && !somenteLeitura && (
        <p className="mt-2 flex items-center gap-1.5 text-[14px] leading-5 font-medium text-tranquilo-texto"><Check aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.6} />{zapProofText(prova, { id: meId })}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
        {somenteLeitura || espera ? null : retorno && !prova ? (
          <div role="group" aria-label="Confirmar contato" className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <p className="mr-1 text-[15px] font-semibold max-sm:w-full">Conversou com {firstName(lead.name) || 'o lead'}?</p>
            <Button ref={simRef} size="lg" className={BOTAO} aria-keyshortcuts="C" onClick={onRetornoSim}>Sim, concluir</Button>
            <Button size="lg" variant="secondary" className={BOTAO} onClick={onRetornoNao}>Ainda não</Button>
          </div>
        ) : compromisso ? (
          <>
            <Button size="lg" className={BOTAO} aria-keyshortcuts="C" onClick={() => onOutcome(lead, 'attended', tipo)}><Check data-icon="inline-start" aria-hidden="true" />Compareceu</Button>
            <Button size="lg" variant="secondary" className={BOTAO} aria-keyshortcuts="N" onClick={() => onOutcome(lead, 'no_show', tipo)}>Não compareceu</Button>
            {passou && conversar}
            {mais([
              { id: 'remarcar', nome: 'Remarcar', Icone: CalendarClock, janela: true, acao: () => onReschedule(lead, tipo) },
              { id: 'cancelou', nome: 'Cancelou', Icone: X, acao: () => onOutcome(lead, 'cancelled', tipo) },
            ])}
          </>
        ) : <>{concluir}{contato}</>}
        {temOutra && <Button size="lg" variant="ghost" aria-keyshortcuts="S" className="-mr-2 px-2.5 font-normal text-muted-foreground hover:bg-tinta-forte max-sm:h-11 max-sm:w-full sm:ml-auto" onClick={onSkip}>Pular por agora</Button>}
      </div>
    </article>
  );
}
