// A lateral da Meta diária do consultor na STRONIX Gestão: a Agenda de hoje e,
// recolhidos, o Ritmo do mês, Suas metas do mês, a Rotina, Amanhã e Feitos hoje.
// As contas e o que grava vêm do useMetaDiaria, do useSuasMetas e do useRotinaDeHoje.
import { Check, ChevronDown, MessageSquare, RefreshCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { FEITA, useRotinaDeHoje } from '../../hooks/useRotinaDeHoje.js';
import { useSuasMetas } from '../../hooks/useSuasMetas.js';
import { agendaSubtitle } from '../../lib/dayAgenda.js';
import { formatHourLabel } from '../../lib/format.js';
import { contactOf } from '../../lib/guardian.js';
import { DAILY_GOAL_CATEGORIES as C, getAppointmentOutcomeMeta, getLeadAppointmentType } from '../../lib/leads.js';
import { CATEGORY_ONE } from '../../lib/metaFocoTexts.js';
import { nivelTexto } from '../../lib/metas/medir.js';
import { nomeDaMeta, valorTexto } from '../../lib/metas/metas.js';
import { correctableOutcome } from '../../lib/outcomeCorrection.js';
import { outcomeMenuItems } from '../../lib/outcomeMenu.js';
import { NOTE_MAX, stateText } from '../../lib/rotinas.js';
import { pctTexto } from '../settings/metas/metasVisual.js';
import { MenuDaFicha } from '../ficha/PartesDaFicha.jsx';
import { Etiqueta, LinhaDoDia, ListaCurta, QUADRO, Recolhe } from './PartesDaMeta.jsx';

const NOME_CURTO = { attended: 'Compareceu', no_show: 'Não veio' };
const COR_DO_DESFECHO = { attended: 'tranquilo', no_show: 'grave' };

// O desfecho com o menu que marca, troca ou desfaz.
export function DesfechoNaLinha({ desfecho, passou = true, podeDesfazer = false, salvando, titulo, onEscolher }) {
  const texto = NOME_CURTO[desfecho] || (passou ? 'Sem desfecho' : 'Marcar');
  return (
    <MenuDaFicha
      gatilho={(
        <button
          type="button"
          data-assunto={COR_DO_DESFECHO[desfecho] || (passou ? 'atencao' : 'neutro')}
          aria-disabled={salvando || undefined}
          aria-label={desfecho ? `${texto}: ${titulo}. Corrigir` : `Marcar desfecho: ${titulo}`}
          onPointerDown={(e) => { if (salvando) e.preventDefault(); }}
          className="relative inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full bg-background bg-[linear-gradient(var(--tinta-forte),var(--tinta-forte))] pr-1.5 pl-2.5 text-[13px] font-medium whitespace-nowrap text-assunto-texto outline-none after:absolute after:-inset-x-1 after:-inset-y-2.5 focus-visible:anel-foco aria-disabled:opacity-60"
        >
          {texto}<ChevronDown aria-hidden="true" className="size-3.5" />
        </button>
      )}
      grupos={[{ nome: titulo, itens: outcomeMenuItems({ outcome: desfecho || null, canUndo: podeDesfazer }).map((i) => ({ id: i.id, nome: i.label, acao: () => { if (!salvando) onEscolher(i.id); } })) }]}
    />
  );
}

// Sem onMarcar (quem só olha), aparece só o texto do desfecho.
export function AgendaDeHoje({ linhas, now, salvandoId, onMarcar }) {
  if (!linhas?.length) return null;
  const proxima = linhas.find((r) => !r.outcome && r.scheduledAt >= now) || null;
  return (
    <section data-assunto="neutro" data-slot="quadro" aria-labelledby="meta-agenda-titulo" className={cn(QUADRO, 'px-5 pt-4 pb-3')}>
      <h2 id="meta-agenda-titulo" className="text-[15px] font-semibold">Agenda de hoje</h2>
      <p className="text-[13px] text-muted-foreground">Visitas e aulas da academia</p>
      <ul className="-mx-2 mt-1.5 max-h-[340px] overflow-y-auto overscroll-y-contain px-2">
        {linhas.map((r) => {
          const passou = r.scheduledAt < now;
          const nome = r.name || 'Sem nome';
          const salvando = salvandoId === r.id;
          const titulo = `${r.categorySlug === C.VISITA_HOJE ? 'Visita' : 'Aula exp.'} de ${nome}, ${formatHourLabel(r.scheduledAt)}`;
          const texto = NOME_CURTO[r.outcome] || (passou ? 'Sem desfecho' : null);
          return (
            <LinhaDoDia
              key={r.id}
              hora={<span className={cn(r === proxima && 'font-semibold text-foreground')}>{formatHourLabel(r.scheduledAt)}{r === proxima && <span className="sr-only"> (próximo)</span>}</span>}
              nome={<>{nome}{r.isClient && <span className="text-[13px] font-normal text-muted-foreground"> cliente</span>}</>}
              nota={agendaSubtitle(r)}
              ao={!onMarcar ? texto && <Etiqueta assunto={COR_DO_DESFECHO[r.outcome] || 'atencao'}>{texto}</Etiqueta>
                : r.outcome || !passou || !r.isMine ? <DesfechoNaLinha desfecho={r.outcome} passou={passou} podeDesfazer salvando={salvando} titulo={titulo} onEscolher={(id) => onMarcar(r, id)} />
                  : (
                    <span className="flex gap-1 pointer-coarse:gap-1.5">
                      <Button size="icon-sm" variant="secondary" className="relative after:absolute after:-inset-x-0.5 after:-inset-y-2" aria-disabled={salvando || undefined} aria-label={`Compareceu: ${nome}`} title="Compareceu" onClick={() => { if (!salvando) onMarcar(r, 'attended'); }}><Check /></Button>
                      <Button size="icon-sm" variant="secondary" className="relative after:absolute after:-inset-x-0.5 after:-inset-y-2" aria-disabled={salvando || undefined} aria-label={`Não compareceu: ${nome}`} title="Não compareceu" onClick={() => { if (!salvando) onMarcar(r, 'no_show'); }}><X /></Button>
                    </span>
                  )}
            />
          );
        })}
      </ul>
    </section>
  );
}

const Barra = ({ pct, assunto, nome, valor, max }) => (
  <span role="progressbar" aria-label={nome} aria-valuemin={0} aria-valuemax={max} aria-valuenow={valor} data-assunto={assunto} className="block h-2 overflow-hidden rounded-full bg-tinta-forte">
    <i className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, pct)}%` }} />
  </span>
);

const NOME_DO_DIA = { hit: 'meta batida', miss: 'meta não batida', off: 'fora da meta' };

export function RitmoDoMes({ ritmo, esperado, prospeccao, estado }) {
  if (estado !== 'ok') {
    return (
      <Recolhe titulo="Ritmo do mês" conta="—">
        <p className="text-[14px] text-muted-foreground">{estado === 'erro' ? 'Não deu para ler os dias batidos. Recarregue a página.' : 'Carregando os dias batidos…'}</p>
      </Recolhe>
    );
  }
  const { history14, monthHits, monthTarget } = ritmo;
  const abaixo = esperado - monthHits;
  return (
    <Recolhe titulo="Ritmo do mês" conta={`${monthHits} de ${monthTarget}`}>
      <p className="mb-2 text-[14px] text-muted-foreground"><b className="font-semibold text-foreground tabular-nums">{monthHits}</b> de {monthTarget} dias batidos</p>
      <Barra nome="Dias batidos no mês" assunto="tranquilo" pct={monthTarget ? (monthHits / monthTarget) * 100 : 0} valor={monthHits} max={monthTarget} />
      <p className={cn('mt-2 text-[14px] font-medium', abaixo > 0 ? 'text-atencao-texto' : 'text-tranquilo-texto')}>{abaixo > 0 ? `${abaixo} ${abaixo === 1 ? 'dia' : 'dias'} abaixo do ritmo` : 'No ritmo do mês'}</p>
      <ol aria-label="Últimos 14 dias" className="mt-3 grid grid-cols-7 gap-1.5">
        {history14.map((d) => {
          const st = d.hit ? 'hit' : d.isToday ? 'hoje' : !d.active ? 'off' : 'miss';
          const nome = `${d.label}, ${d.isToday ? `hoje${d.hit ? ', meta batida' : ''}` : NOME_DO_DIA[st]}`;
          return (
            <li key={d.label} title={nome} data-assunto={st === 'miss' ? 'grave' : 'tranquilo'} className={cn('grid h-5 place-items-center rounded-md', st === 'hit' && 'bg-assunto text-white', st === 'miss' && 'bg-tinta-forte text-assunto-texto', st === 'off' && 'bg-muted', d.isToday && 'ring-[1.5px] ring-marca ring-inset')}>
              <span className="sr-only">{nome}</span>
              {st === 'hit' ? <Check aria-hidden="true" className="size-3" strokeWidth={3} /> : st === 'miss' && <X aria-hidden="true" className="size-3" strokeWidth={3} />}
            </li>
          );
        })}
      </ol>
      {prospeccao?.target > 0 && <p className="mt-3 text-[14px] text-muted-foreground">Prospecção do mês <b className="font-semibold text-foreground tabular-nums">{prospeccao.total} de {prospeccao.target}</b></p>}
    </Recolhe>
  );
}

export function SuasMetas({ db, appUser, ligado, now }) {
  const { minhas, planos } = useSuasMetas({ db, appUser, enabled: ligado, now });
  if (!minhas.length) return null;
  return (
    <Recolhe titulo="Suas metas do mês" conta={minhas.length}>
      <ul className="flex flex-col gap-4">
        {minhas.map((m) => {
          const { parte } = m;
          const emNiveis = m.trilha.length > 1;
          const ate = parte.proximo || parte.trilha[parte.trilha.length - 1];
          const bateu = emNiveis ? Boolean(parte.nivelBatido) : parte.todosBatidos;
          const nome = nomeDaMeta(m, planos);
          return (
            <li key={m.id}>
              <p className="mb-1.5 flex items-baseline justify-between gap-3 text-[14px]"><span className="truncate text-muted-foreground">{nome}</span><span className="font-semibold tabular-nums">{pctTexto(parte.pctProximo)}</span></p>
              <Barra nome={nome} assunto={bateu ? 'tranquilo' : 'ciano'} pct={parte.pctProximo * 100} valor={Math.min(100, Math.floor(parte.pctProximo * 100))} max={100} />
              <p className={cn('mt-1.5 text-[14px] tabular-nums', bateu && 'font-medium text-tranquilo-texto')}>
                {emNiveis ? nivelTexto(parte, m.tipo) : <>{bateu && 'Sua parte foi batida: '}<b className="font-semibold">{valorTexto(m.tipo, parte.feito)}</b> <span className={cn(!bateu && 'text-muted-foreground')}>de {valorTexto(m.tipo, ate?.alvo)}</span></>}
              </p>
            </li>
          );
        })}
      </ul>
    </Recolhe>
  );
}

const COR_DA_TAREFA = { now: 'font-medium text-marca-texto', late: 'font-medium text-grave-texto', doneLate: 'text-atencao-texto' };

export function RotinaDeHoje({ db, appUser, ligado, now, metaWeekdays }) {
  const rotina = useRotinaDeHoje({ db, appUser, enabled: ligado, now, metaWeekdays });
  if (!rotina) return null;
  const { rows, doneCount, timed, free, busy, editing, draft, setDraft, toggle, undo, saveNote, closeEditorOf } = rotina;
  return (
    <Recolhe titulo="Rotina de hoje" conta={`${doneCount} de ${rows.length}`} nota="Montada pelo gestor. Não conta na sua meta.">
      <ul>
        {[...timed, ...free].map((row) => {
          const { task, mark, doneAt, state } = row;
          const feita = FEITA.has(state);
          const ocupada = busy.has(task.id);
          const aberta = !!mark && editing?.markId === mark.id;
          return (
            <li key={task.id} className="py-0.5">
              <button
                type="button"
                aria-pressed={feita}
                aria-label={`Feita: ${task.title}`}
                aria-disabled={ocupada || undefined}
                onClick={() => { if (!ocupada) toggle(row); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg text-left outline-none focus-visible:anel-foco aria-disabled:opacity-60"
              >
                <span aria-hidden="true" className={cn('grid size-[22px] shrink-0 place-items-center rounded-full', feita ? 'bg-tranquilo text-white' : 'ring-[1.5px] ring-foreground/25 ring-inset')}>{feita && <Check className="size-3.5" strokeWidth={3} />}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-[15px] leading-5', feita && 'text-muted-foreground')}>{task.title}</span>
                  <span className={cn('block text-[13px] leading-[18px]', COR_DA_TAREFA[state] || 'text-muted-foreground')}>{stateText(task, state, doneAt ?? now, now)}</span>
                </span>
                {task.time && <span className="shrink-0 text-[14px] text-muted-foreground tabular-nums">{task.time}</span>}
              </button>
              {task.how && !feita && <p className="pl-[34px] text-[13px] leading-[18px] text-muted-foreground">{task.how}</p>}
              {aberta ? (
                <div className="flex flex-wrap items-center gap-2 pt-1 pb-2 pl-[34px]">
                  <Input
                    autoFocus value={draft} maxLength={NOTE_MAX} placeholder="Observação, se quiser" aria-label={`Observação sobre ${task.title}`} className="min-w-0 flex-1 basis-32"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveNote(mark.id); if (e.key === 'Escape') closeEditorOf(mark.id); }}
                  />
                  <Button variant="secondary" className="pointer-coarse:h-11" onClick={() => saveNote(mark.id)}>Salvar</Button>
                  <Button variant="ghost" className="px-2 font-normal text-muted-foreground pointer-coarse:h-11" aria-disabled={ocupada || undefined} onClick={() => { if (!ocupada) undo(row); }}>Desfazer</Button>
                </div>
              ) : mark?.note && <p className="flex gap-1.5 pb-1 pl-[34px] text-[13px] leading-[18px] text-muted-foreground"><MessageSquare aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{mark.note}</p>}
            </li>
          );
        })}
      </ul>
    </Recolhe>
  );
}

const TIPO_DE_AMANHA = (lead) => {
  const t = getLeadAppointmentType(lead);
  if (t === 'visita') return 'Visita';
  if (t === 'aula_experimental') return 'Aula experimental';
  const ft = String(lead?.nextFollowUpType || '');
  return /liga/i.test(ft) ? 'Ligação' : /mensagem|whats/i.test(ft) ? 'Mensagem' : 'Contato';
};
const NOME = 'rounded-md pointer-coarse:inline-block pointer-coarse:py-3 outline-none hover:underline focus-visible:anel-foco';

export const LinhaDeAmanha = ({ lead, when }) => (
  <LinhaDoDia
    hora={formatHourLabel(when)}
    nome={<LeadLink leadId={lead.id} draggable={false} className={NOME}>{lead.name}</LeadLink>}
    nota={[TIPO_DE_AMANHA(lead), contactOf(lead).phone].filter(Boolean).join(' · ')}
  />
);

// `now` e onCorrigir ligam a correção do desfecho; sem eles, só o texto.
export function LinhaFeita({ lead, now, salvando, onRemarcar, onCorrigir }) {
  const feita = (lead.categorySlugs || []).find((s) => lead.categoryStatus?.[s]);
  const desfecho = lead.appointmentOutcome ? getAppointmentOutcomeMeta(lead.appointmentOutcome) : null;
  // O desfecho de outro dia fecha o Atrasado: a categoria do compromisso sai do tipo do agendamento.
  const tarde = lead.categoryStatus?.[C.ATRASADO] && correctableOutcome(lead, now);
  const doCompromisso = (lead.categorySlugs || []).find((s) => s === C.VISITA_HOJE || s === C.AULA_HOJE)
    || (tarde ? (getLeadAppointmentType(lead) === 'visita' ? C.VISITA_HOJE : C.AULA_HOJE) : null);
  const corrige = doCompromisso && onCorrigir ? correctableOutcome(lead, now) : null;
  return (
    <LinhaDoDia
      nome={<LeadLink leadId={lead.id} draggable={false} className={NOME}>{lead.name}</LeadLink>}
      nota={[feita && CATEGORY_ONE[feita], !corrige && (desfecho ? desfecho.label : 'concluído')].filter(Boolean).join(', ')}
      ao={(
        <span className="flex shrink-0 items-center gap-1">
          {corrige && <DesfechoNaLinha desfecho={corrige} salvando={salvando} titulo={lead.name || 'lead sem nome'} onEscolher={(para) => onCorrigir(lead, doCompromisso, para)} />}
          {doCompromisso && onRemarcar && <Button size="icon-sm" variant="ghost" className="relative text-muted-foreground after:absolute after:-inset-2" aria-label={`Remarcar ${lead.name || 'lead sem nome'}`} title="Remarcar" onClick={() => onRemarcar(lead, doCompromisso)}><RefreshCw /></Button>}
        </span>
      )}
    />
  );
}

export const FeitosHoje = ({ itens, ...linha }) => (
  <Recolhe titulo="Feitos hoje" conta={itens.length}>
    <ListaCurta itens={itens} vazio="Nenhuma tarefa concluída ainda." linha={(lead) => <LinhaFeita key={lead.id} lead={lead} {...linha} salvando={linha.salvandoId === lead.id} />} />
  </Recolhe>
);

export const Amanha = ({ dia, itens }) => (
  <Recolhe titulo={`Amanhã, ${dia}`} conta={itens.length} nota="Não conta na meta de hoje">
    <ListaCurta itens={itens} vazio="Nada agendado para amanhã." mais="Ver todas" linha={(x) => <LinhaDeAmanha key={x.lead.id} {...x} />} />
  </Recolhe>
);
