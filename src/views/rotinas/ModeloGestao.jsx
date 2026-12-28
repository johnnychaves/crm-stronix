import { useId } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useModeloDeRotina } from '../../hooks/useModeloDeRotina.js';
import { MODEL_NAME_MAX, daysText, firstName, modelOfUser, namesText, stateText, taskStateAt, tasksForDay } from '../../lib/rotinas.js';
import { gapText } from '../../lib/rotinasTela.js';
import { Button } from '../../components/gestao/button.jsx';
import { FieldError } from '../../components/gestao/field.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { useConfirmar } from '../configuracoes/confirmar.jsx';
import { CAIXA, FOCO, NOTA, TITULO } from '../financeiro/aparencia.js';
import { Foto, Selo } from '../financeiro/pecas.jsx';
import { VOLTAR } from '../professores/aparencia.js';
import { TarefaGaveta } from './GavetasDaRotina.jsx';
import { TEXTO_DO_ESTADO } from './estados.js';
import { MarcaDoEstado } from './pecas.jsx';

// O modelo aberto: o dia dele à esquerda e, ao lado, quem segue e como o
// consultor vê. As regras são as do Stronilead (useModeloDeRotina).

// A linha inteira abre a tarefa. O data-edit-task é por onde o foco volta.
function Tarefa({ task, onEdit }) {
  const pausada = task.active === false;
  return (
    <li className="relative grid grid-cols-[52px_minmax(0,1fr)_16px] items-start gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-foreground/[.04] motion-reduce:transition-none">
      <span className={cn('text-[15px] leading-5 font-semibold tabular-nums', (pausada || !task.time) && 'font-normal text-muted-foreground')}>{task.time}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button" aria-label={`Editar ${task.title}`} data-edit-task={task.id} onClick={(e) => onEdit(task, e.currentTarget)}
            className={cn('text-left text-[15px] leading-5 font-medium outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:anel-foco', pausada && 'text-muted-foreground')}
          >
            {task.title}
          </button>
          {pausada && <Selo tom="cinza">Pausada</Selo>}
        </div>
        {task.how && <p className={NOTA}>{task.how}</p>}
        <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{daysText(task.days)}</p>
      </div>
      <ChevronRight aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground/60" />
    </li>
  );
}

const Grupo = ({ children }) => <h3 className="px-3 pt-5 pb-1 text-[13px] font-semibold text-muted-foreground">{children}</h3>;

const PREVIA_MAX = 6;
// Só leitura e sem os checks de ninguém: o que aparece hoje, e em que ordem.
function ComoOConsultorVe({ model }) {
  const id = useId();
  const now = useMinuteClock();
  const { metaWeekdays = [1, 2, 3, 4, 5] } = useGeneralConfig();
  const tarefas = tasksForDay(model, now, metaWeekdays);
  return (
    <section aria-labelledby={id} data-assunto="neutro" className={cn(CAIXA, 'p-5')}>
      <h2 id={id} className={TITULO}>Como o consultor vê</h2>
      <p className={NOTA}>Na Meta diária, hoje: {tarefas.length} {tarefas.length === 1 ? 'tarefa' : 'tarefas'}</p>
      {tarefas.length === 0 ? <p className={cn('mt-2', NOTA)}>Hoje este modelo não tem tarefa.</p> : (
        <ul className="mt-2">
          {tarefas.slice(0, PREVIA_MAX).map((task) => {
            const estado = taskStateAt(task, null, now);
            return (
              <li key={task.id} className="grid grid-cols-[42px_20px_minmax(0,1fr)] items-center gap-2.5 py-1.5 text-[14px] leading-5">
                <span className={cn('text-right tabular-nums', TEXTO_DO_ESTADO[estado] ?? 'text-muted-foreground')}>{task.time ?? ''}</span>
                <MarcaDoEstado estado={estado} />
                {/* O estado por escrito: sem ele, "agora" e "atrasada" só existiriam na cor. */}
                <span className="min-w-0 truncate">{task.title}<span className="sr-only">. {stateText(task, estado, now, now)}</span></span>
              </li>
            );
          })}
        </ul>
      )}
      {tarefas.length > PREVIA_MAX && <p className={cn('mt-1', NOTA)}>E mais {tarefas.length - PREVIA_MAX} hoje.</p>}
    </section>
  );
}

export function ModeloGestao({ db, appUser, model, models, people, startRenaming = false, onBack, onDeleted, onDuplicated }) {
  const {
    renaming, nameDraft, setNameDraft, nameError, nameErrorId, startRename, cancelRename, saveName,
    busy, duplicate, remove, follow, unfollow,
    sheet, setSheet, openTask, taskRemoved, restoreFocus,
    newTaskRef, dayCardRef, renameBtnRef,
    followers, others, activeCount, dayRows, free, paused, chips,
  } = useModeloDeRotina({ db, appUser, model, models, people, startRenaming, onDeleted, onDuplicated });
  const { confirmar, pergunta } = useConfirmar();
  const parado = busy || undefined;

  const excluir = async () => {
    if (busy) return;
    const quem = followers.length
      ? `${namesText(followers.map((p) => firstName(p.name)))} ${followers.length === 1 ? 'fica' : 'ficam'} sem rotina até você escolher outro modelo.`
      : 'Ninguém segue este modelo.';
    if (await confirmar({ titulo: `Excluir o modelo ${model.name}?`, frase: `${quem} O histórico dos dias anteriores continua.`, botao: 'Excluir modelo', grave: true })) remove();
  };

  return (
    <>
      <button type="button" onClick={onBack} className={VOLTAR}><ChevronLeft aria-hidden="true" className="-ml-1 size-5" />Voltar</button>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        {renaming ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                autoFocus value={nameDraft} maxLength={MODEL_NAME_MAX} aria-label="Nome do modelo" aria-invalid={Boolean(nameError)} aria-describedby={nameError ? nameErrorId : undefined}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') cancelRename(); }}
                className="h-11 w-full max-w-[420px] text-[20px] font-semibold md:text-[20px]"
              />
              <Button size="lg" aria-disabled={parado} onClick={saveName}>Salvar nome</Button>
              <Button size="lg" variant="secondary" aria-disabled={parado} onClick={() => { if (!busy) cancelRename(); }}>Cancelar</Button>
            </div>
            <FieldError id={nameErrorId}>{nameError}</FieldError>
          </div>
        ) : (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="min-w-0 text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em] [overflow-wrap:anywhere]">{model.name}</h1>
              {/* Desligado de verdade durante a gravação: o foco volta para ele só depois. */}
              <Button ref={renameBtnRef} variant="ghost" size="icon-lg" className="rounded-full pointer-coarse:size-11" aria-label="Renomear" disabled={busy} onClick={startRename}><Pencil aria-hidden="true" /></Button>
            </div>
            {chips.length > 0 && <p className="mt-1.5 text-[15px] text-muted-foreground tabular-nums">{chips.join(' · ')}</p>}
          </div>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" aria-disabled={parado} onClick={duplicate}>Duplicar</Button>
          <Button variant="destructive" size="lg" aria-disabled={parado} onClick={excluir}>Excluir</Button>
        </div>
      </header>

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_320px]">
        <section ref={dayCardRef} aria-labelledby="modelo-dia" data-assunto="neutro" className={cn(CAIXA, 'min-w-0 px-3 pt-4 pb-3')}>
          <div className="flex items-center justify-between gap-3 px-3 pb-1">
            <h2 id="modelo-dia" className={TITULO}>O dia do modelo <span className="font-normal text-muted-foreground tabular-nums">{activeCount}</span></h2>
            <Button ref={newTaskRef} size="lg" onClick={(e) => openTask(null, e.currentTarget)}><Plus data-icon="inline-start" />Nova tarefa</Button>
          </div>
          {(model.tasks || []).length === 0 && <p className={cn('px-3 py-6', NOTA)}>Este modelo ainda não tem tarefa. Crie a primeira.</p>}
          {dayRows.length > 0 && (
            <ol>
              {dayRows.map((row) => (row.kind === 'gap'
                ? <li key={row.key} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 px-3 py-1 text-[13px] text-muted-foreground"><span /><span className="flex items-center gap-3">{gapText(row.minutes)}<span aria-hidden="true" className="h-px flex-1 bg-border" /></span></li>
                : <Tarefa key={row.key} task={row.task} onEdit={openTask} />))}
            </ol>
          )}
          {free.length > 0 && <><Grupo>A qualquer hora do dia</Grupo><ul>{free.map((t) => <Tarefa key={t.id} task={t} onEdit={openTask} />)}</ul></>}
          {paused.length > 0 && <><Grupo>Pausadas</Grupo><ol>{paused.map((t) => <Tarefa key={t.id} task={t} onEdit={openTask} />)}</ol></>}
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <section aria-labelledby="modelo-seguem" data-assunto="neutro" className={cn(CAIXA, 'p-5')}>
            <h2 id="modelo-seguem" className={TITULO}>Quem segue <span className="font-normal text-muted-foreground tabular-nums">{followers.length}</span></h2>
            {followers.length === 0 && <p className={cn('mt-1', NOTA)}>Ninguém segue este modelo ainda.</p>}
            <ul className="mt-1">
              {followers.map((p) => (
                <li key={p.id} className="flex items-center gap-3 border-b border-border py-2 text-[15px] last:border-b-0">
                  <Foto nome={p.name} className="size-8" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <button type="button" aria-label={`Tirar ${p.name} do modelo`} onClick={() => unfollow(p)} className={cn('rounded text-[14px] text-muted-foreground hover:text-grave-texto pointer-coarse:min-h-11', FOCO)}>Tirar</button>
                </li>
              ))}
            </ul>
            {others.length > 0 && (
              <Select value="" onValueChange={follow}>
                <SelectTrigger aria-label="Pôr um consultor neste modelo" className="mt-3 w-full text-[15px] pointer-coarse:h-11"><SelectValue placeholder="Pôr um consultor" /></SelectTrigger>
                <SelectContent>
                  {others.map((p) => {
                    const atual = modelOfUser(models, p.id);
                    return <SelectItem key={p.id} value={p.id}>{p.name} {atual ? `(sai do ${atual.name})` : '(sem modelo)'}</SelectItem>;
                  })}
                </SelectContent>
              </Select>
            )}
          </section>
          <ComoOConsultorVe model={model} />
          <p className={cn('px-2', NOTA)}>O que você muda aqui vale a partir de hoje. Os dias anteriores continuam como estavam.</p>
        </aside>
      </div>

      {sheet && (
        <TarefaGaveta key={sheet.key} onOpenChange={(open) => { if (!open) setSheet(null); }} aoFechar={restoreFocus} onTaskRemoved={taskRemoved} db={db} appUser={appUser} model={model} followers={followers} task={sheet.task} />
      )}
      {pergunta}
    </>
  );
}
