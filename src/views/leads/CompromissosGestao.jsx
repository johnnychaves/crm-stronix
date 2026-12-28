// Aulas experimentais e Visitas no visual novo da STRONIX Gestão, só para
// consultar. As regras são as da tela do Stronilead e moram no useCompromissos.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { CalendarDays, Download, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../../components/gestao/empty.jsx';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/gestao/popover.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { useCompromissos } from '../../hooks/useCompromissos.js';
import { DAY_MS, getApptAttendanceState, getApptFinalState, getSituacaoLabel } from '../../lib/compromissos.js';
import { toDateInputValue } from '../../lib/dates.js';
import { getTrialPassNote } from '../../lib/freePass.js';
import { firstName } from '../../lib/guardian.js';
import { getLeadAppointmentDate } from '../../lib/leads.js';
import { LIST_PAGE_SIZE } from '../../lib/leadStatus.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL } from '../../lib/professores.js';
import { DiaDaJanela } from '../ficha/CamposDaJanela.jsx';
import { Filtro, FiltrosDaTela } from '../lista/filtros.jsx';
import { CLASSE_DA_LINHA, CLASSE_DO_CABECALHO, Rosto, Telefone } from '../lista/pecas.jsx';
import { ExportarCompromissos } from './ExportarCompromissos.jsx';

const COLUNAS = '@4xl:grid-cols-[76px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_132px_120px]';
const COR_DA_SITUACAO = { attended: 'tranquilo', no_show: 'grave', rescheduled: 'azul', pending: 'atencao', scheduled: 'neutro' };
const COR_DO_RESULTADO = { emerald: 'font-medium text-tranquilo-texto', brand: 'font-medium' };
const SOMA_DE_DIAS = { yesterday: -1, today: 0, tomorrow: 1 };

const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaCurto = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
function diaPorExtenso(aba) {
  const texto = new Date(Date.now() + SOMA_DE_DIAS[aba] * DAY_MS).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto[0].toUpperCase() + texto.slice(1);
}

function Linha({ l, isAula, comData, contratos }) {
  const quando = getLeadAppointmentDate(l);
  const situacao = getApptAttendanceState(l);
  const fim = getApptFinalState(l, contratos);
  const passe = isAula ? getTrialPassNote(l) : null;
  const professor = l.appointmentSoloTraining ? SOLO_TRAINING_LABEL : l.appointmentProfessorName ? `com ${l.appointmentProfessorName}` : '';
  const consultor = firstName(l.consultantName);
  const oQue = (isAula ? l.appointmentModality : l.appointmentUnit) || '';
  return (
    <LeadLink leadId={l.id} draggable={false} className={cn(CLASSE_DA_LINHA, COLUNAS)}>
      <span className="leading-snug tabular-nums @max-4xl:hidden">
        <span className="font-semibold">{hora(quando)}</span>
        {comData && <span className="block text-[13px] text-muted-foreground">{diaCurto(quando)}</span>}
      </span>
      <span className="flex min-w-0 items-center gap-3">
        <Rosto nome={l.name} foto={l.photoUrl} />
        <span className="min-w-0 leading-snug">
          <span className="block truncate font-semibold">{l.name}</span>
          <span className="block truncate text-[13px] text-muted-foreground tabular-nums @max-4xl:hidden"><Telefone lead={l} />{consultor && ` · ${consultor}`}</span>
          <span className="block truncate text-[13px] text-muted-foreground tabular-nums @4xl:hidden">{[comData ? `${diaCurto(quando)} às ${hora(quando)}` : hora(quando), oQue, professor].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="min-w-0 leading-snug @max-4xl:hidden">
        <span className="block truncate">{oQue || '—'}</span>
        {professor && <span className="block truncate text-[13px] text-muted-foreground">{professor}</span>}
        {passe && <span className="block truncate text-[13px] text-muted-foreground">{passe.text}</span>}
      </span>
      <span className="truncate @max-4xl:hidden" title={l.dor || undefined}>{l.dor || '—'}</span>
      <span className="min-w-0">
        <span data-assunto={COR_DA_SITUACAO[situacao.key]} className="inline-flex max-w-full items-center rounded-full bg-tinta-forte px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap text-assunto-texto">{situacao.key === 'pending' ? 'Sem desfecho' : getSituacaoLabel(situacao.key)}</span>
      </span>
      <span className={cn('min-w-0 leading-snug @max-4xl:hidden', COR_DO_RESULTADO[fim.tone] || 'text-muted-foreground')}>
        <span className="block truncate">{fim.label}</span>
        {fim.tone === 'rose' && fim.reason && <span className="block truncate text-[13px]" title={fim.reason}>{fim.reason}</span>}
      </span>
    </LeadLink>
  );
}

export function CompromissosGestao({ troca = null, appUser, usersList, db, appointmentType }) {
  const lista = useCompromissos({ usersList, db, appointmentType });
  const { isAula, dayTab, range, filtered, visibleRows, hasActiveFilters, setParams, carregando } = lista;
  const [balaoAberto, setBalaoAberto] = useState(false);
  const [exportar, setExportar] = useState(false);
  const tituloRef = useRef(null);
  const linhasRef = useRef(null);
  const hoje = toDateInputValue(new Date());
  const comData = Boolean(range) || dayTab === 'ongoing';
  const vazia = !carregando && filtered.length === 0;

  const limparFiltros = () => { tituloRef.current?.focus(); setParams({ resp: [], prof: [] }); };
  const mostrarMais = () => {
    flushSync(() => lista.setVisibleCount((n) => n + LIST_PAGE_SIZE));
    linhasRef.current?.children[visibleRows.length]?.focus();
  };
  const abrirPeriodo = (abre) => {
    if (abre) {
      lista.setRangeErr('');
      if (range) { lista.setDraftStart(toDateInputValue(range.start)); lista.setDraftEnd(toDateInputValue(range.end)); }
    }
    setBalaoAberto(abre);
  };
  const frase = range ? `De ${diaCurto(range.start)} a ${diaCurto(range.end)}`
    : dayTab === 'ongoing' ? 'Passe livre ainda valendo neste mês' : diaPorExtenso(dayTab);
  const contagem = `${filtered.length} ${isAula ? (filtered.length === 1 ? 'aula' : 'aulas') : (filtered.length === 1 ? 'visita' : 'visitas')}`;
  const classeDoDia = (ligado) => cn('h-9 shrink-0 rounded-full px-4 text-[14px] font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-inset focus-visible:anel-foco max-sm:px-3 pointer-coarse:h-11 motion-reduce:transition-none', ligado ? 'bg-background shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground');

  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-10 md:px-10 md:pt-7">
        <div className="@container mx-auto max-w-[1160px]">
          {troca}
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 ref={tituloRef} tabIndex={-1} className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em] outline-none">{isAula ? 'Aulas experimentais' : 'Visitas'}</h1>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                <span aria-live="polite">{frase}{carregando ? '. Carregando…' : `. ${contagem}.`}</span>
                {hasActiveFilters && <>{' '}<button type="button" onClick={limparFiltros} className="relative rounded font-medium text-marca-texto outline-none after:absolute after:-inset-3 hover:underline focus-visible:anel-foco">Limpar filtros</button></>}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <FiltrosDaTela ativo={hasActiveFilters}>
                {(largo) => (
                  <>
                    <Filtro
                      rotulo="Consultor" limpar="Toda a equipe" largo={largo}
                      itens={lista.sellers.map((u) => ({ id: u.id, name: u.name, nota: u.id === appUser?.id ? 'você' : null }))}
                      curto={(u) => firstName(u.name) || 'Consultor'}
                      valor={lista.respFilter} onValor={(ids) => setParams({ resp: ids })}
                    />
                    {isAula && (
                      <Filtro
                        rotulo="Professor" limpar="Todos os professores" largo={largo}
                        itens={[...(lista.professores || []).map((p) => ({ id: p.id, name: p.nome })), { id: SOLO_TRAINING, name: SOLO_TRAINING_LABEL }]}
                        curto={(p) => (p.id === SOLO_TRAINING ? p.name : firstName(p.name))}
                        valor={lista.profFilter} onValor={(ids) => setParams({ prof: ids })}
                      />
                    )}
                  </>
                )}
              </FiltrosDaTela>
              <Button size="lg" variant="secondary" className="mt-1 max-md:hidden" onClick={() => setExportar(true)}><Download data-icon="inline-start" aria-hidden="true" />Exportar</Button>
              <Button size="icon-lg" variant="secondary" className="mt-0.5 md:hidden" aria-label="Exportar" onClick={() => setExportar(true)}><Download /></Button>
            </div>
          </header>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Dia" className="inline-flex max-w-full overflow-x-auto overscroll-x-contain rounded-full bg-muted p-[3px] [scrollbar-width:none]">
              {lista.dayTabs.map((d) => {
                const ligado = !range && dayTab === d.id;
                return (
                  <button key={d.id} type="button" aria-pressed={ligado} onClick={() => lista.pickDayTab(d.id)} className={classeDoDia(ligado)}>
                    {d.label}<span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{d.count}</span>
                  </button>
                );
              })}
            </div>
            <Popover open={balaoAberto} onOpenChange={abrirPeriodo}>
              <PopoverTrigger asChild>
                <Button size="lg" variant="secondary" className={cn(range && 'bg-marca/14 dark:bg-foreground/[.12] text-marca-texto hover:bg-marca/20 dark:hover:bg-foreground/[.16]')}><CalendarDays data-icon="inline-start" aria-hidden="true" />{lista.rangeLabel}</Button>
              </PopoverTrigger>
              <PopoverContent align="start" aria-label="Período" className="w-auto gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-[15px]">
                  <span aria-hidden="true">De</span>
                  <DiaDaJanela nome="De" valor={lista.draftStart} onMudar={lista.setDraftStart} hoje={hoje} />
                  <span aria-hidden="true">até</span>
                  <DiaDaJanela nome="Até" valor={lista.draftEnd} onMudar={lista.setDraftEnd} hoje={hoje} />
                </div>
                {lista.rangeErr && <p role="alert" className="text-[14px] font-medium text-grave-texto">{lista.rangeErr}</p>}
                <Button size="lg" onClick={() => { if (lista.applyRange()) setBalaoAberto(false); }}>Ver período</Button>
              </PopoverContent>
            </Popover>
            {range && <Button size="icon-lg" variant="ghost" aria-label="Tirar o período" onClick={() => { tituloRef.current?.focus(); lista.clearRange(); }}><X /></Button>}
          </div>

          {vazia ? (
            <Empty className="mt-6 py-16">
              <EmptyHeader>
                <EmptyTitle>{isAula ? 'Nenhuma aula experimental por aqui' : 'Nenhuma visita por aqui'}</EmptyTitle>
                <EmptyDescription>{hasActiveFilters ? 'Ninguém passa pelos filtros escolhidos.' : `As ${isAula ? 'aulas' : 'visitas'} agendadas pela Linha do Tempo e Meta Diária aparecem aqui.`}</EmptyDescription>
              </EmptyHeader>
              {hasActiveFilters && <EmptyContent><Button size="lg" variant="secondary" onClick={limparFiltros}>Limpar filtros</Button></EmptyContent>}
            </Empty>
          ) : filtered.length > 0 && (
            <>
              <div aria-hidden="true" className={cn(CLASSE_DO_CABECALHO, COLUNAS)}>
                <span>Hora</span><span>Pessoa</span><span>{isAula ? 'Aula' : 'Unidade'}</span><span>Objetivo</span><span>Situação</span><span>Resultado</span>
              </div>
              <div ref={linhasRef} className="pt-1.5 @max-4xl:mt-5 @max-4xl:border-t">
                {visibleRows.map((l) => <Linha key={l.id} l={l} isAula={isAula} comData={comData} contratos={lista.contratos} />)}
              </div>
              {filtered.length > visibleRows.length && (
                <div className="mt-4 flex justify-center">
                  <Button size="lg" variant="secondary" onClick={mostrarMais}>Mostrar mais ({visibleRows.length} de {filtered.length})</Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {exportar && <ExportarCompromissos onFechar={() => setExportar(false)} db={db} appointmentType={appointmentType} isAula={isAula} usersList={lista.sellers} />}
    </div>
  );
}
