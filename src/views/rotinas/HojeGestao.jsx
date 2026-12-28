import { Fragment, useId } from 'react';
import { cn } from '@/lib/utils';
import { useRotinaDaEquipe } from '../../hooks/useRotinaDaEquipe.js';
import { firstName, stateText } from '../../lib/rotinas.js';
import { clockText, isDoneState, personDomId, taskDomId } from '../../lib/rotinasTela.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { CAIXA, FOCO, NOTA } from '../financeiro/aparencia.js';
import { Aviso, Foto, Vazio } from '../financeiro/pecas.jsx';
import { TEXTO_DO_ESTADO } from './estados.js';
import { MarcaDoEstado } from './pecas.jsx';

// A aba Hoje das Rotinas: um quadro por consultor, com a tarefa escolhida, as
// atrasadas e as observações ao lado. O gestor só acompanha: nada aqui grava.
// O círculo de fazer check mora na Meta diária do consultor.

function LinhaDoAgora({ now }) {
  return (
    <li aria-hidden="true" data-agora="" data-assunto="laranja" className="grid grid-cols-[46px_minmax(0,1fr)] items-center gap-2.5 px-2 py-0.5">
      <span className="text-right text-[13px] font-semibold text-assunto-texto tabular-nums">{clockText(now)}</span>
      <span className="h-0.5 rounded-full bg-assunto" />
    </li>
  );
}

function LinhaDaTarefa({ linha, domId, now, escolhida, onEscolher }) {
  const { task, state, doneAt, note } = linha;
  return (
    <li>
      <button
        type="button" id={domId} aria-pressed={escolhida} onClick={onEscolher}
        className={cn('grid w-full grid-cols-[46px_20px_minmax(0,1fr)] items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-foreground/[.04] motion-reduce:transition-none pointer-coarse:min-h-11', FOCO, escolhida && 'bg-foreground/[.07] hover:bg-foreground/[.07]')}
      >
        <span className="text-right text-[14px] text-muted-foreground tabular-nums">{task.time ?? ''}</span>
        <MarcaDoEstado estado={state} />
        <span className="min-w-0">
          <span className={cn('block text-[15px] leading-5 font-medium', isDoneState(state) && 'text-muted-foreground')}>{task.title}</span>
          <span className={cn('block text-[13px] leading-[18px]', TEXTO_DO_ESTADO[state] ?? 'text-muted-foreground')}>
            {stateText(task, state, doneAt ?? now, now)}
            {note && <span className="font-normal text-muted-foreground"> · com observação</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

function QuadroDaPessoa({ card, now, escolhidaId, onEscolher, modelLink, onChooseModel }) {
  const { person: quem, model, timed, free, done, total, late, nowIndex, startsAt } = card;
  if (!model) {
    return (
      <section aria-label={quem.name} data-assunto="neutro" className={cn(CAIXA, 'p-5')}>
        <div className="flex items-center gap-3">
          <Foto nome={quem.name} />
          <div className="min-w-0">
            <h3 className="truncate text-[17px] leading-6 font-semibold tracking-tight">{quem.name}</h3>
            <p className="text-[14px] leading-5 font-medium text-atencao-texto">Sem modelo</p>
          </div>
        </div>
        <p className={cn('mt-3', NOTA)}>A Meta diária não mostra rotina para essa pessoa.</p>
        <Button variant="secondary" size="lg" className="mt-3 bg-background dark:bg-secondary" onClick={() => onChooseModel?.(quem)}>Escolher modelo</Button>
      </section>
    );
  }
  const linha = (row) => (
    <LinhaDaTarefa key={row.task.id} linha={row} domId={taskDomId(quem.id, row.task.id)} now={now} escolhida={escolhidaId === row.task.id} onEscolher={() => onEscolher(quem.id, row.task.id)} />
  );
  // O id e o tabIndex -1 existem para o Fechar do detalhe: se a linha da tarefa
  // saiu da tela, o foco vai para o quadro.
  return (
    <section id={personDomId(quem.id)} tabIndex={-1} aria-label={quem.name} data-assunto="neutro" className={cn(CAIXA, 'px-3 pt-5 pb-3', FOCO)}>
      <div className="flex items-center gap-3 px-2 pb-2">
        <Foto nome={quem.name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] leading-6 font-semibold tracking-tight">{quem.name}</h3>
          <AppLink {...modelLink(model.id)} className={cn('block w-fit max-w-full truncate rounded text-[14px] leading-5 text-muted-foreground hover:underline pointer-coarse:py-3', FOCO)}>{model.name}</AppLink>
        </div>
        {total > 0 && (
          <p className="shrink-0 text-right">
            <span className="block text-[17px] leading-6 font-semibold tabular-nums">{done} <span className="text-[14px] font-normal text-muted-foreground">de {total}</span></span>
            <span className={cn('block text-[13px] leading-5', late > 0 ? 'font-medium text-grave-texto' : 'text-muted-foreground')}>{late > 0 ? `${late} ${late === 1 ? 'atrasada' : 'atrasadas'}` : 'nada atrasado'}</span>
          </p>
        )}
      </div>
      {total === 0 && <p className={cn('px-2 py-1.5', NOTA)}>Nenhuma tarefa hoje neste modelo.</p>}
      {total > 0 && startsAt && <p className={cn('px-2 py-1.5', NOTA)}>A rotina começa às {startsAt}. {total} {total === 1 ? 'tarefa' : 'tarefas'} hoje.</p>}
      {total > 0 && !startsAt && (
        <>
          {timed.length > 0 && (
            <ol>
              {timed.map((row, i) => <Fragment key={row.task.id}>{i === nowIndex && <LinhaDoAgora now={now} />}{linha(row)}</Fragment>)}
              {nowIndex === timed.length && <LinhaDoAgora now={now} />}
            </ol>
          )}
          {free.length > 0 && (
            <>
              <p className="px-2 pt-3 pb-1 text-[13px] font-semibold text-muted-foreground">A qualquer hora</p>
              <ol>{free.map(linha)}</ol>
            </>
          )}
        </>
      )}
    </section>
  );
}

const Fala = ({ children }) => <p className="mt-2 rounded-2xl bg-background px-3 py-2 dark:bg-secondary text-[14px] leading-5">{children}</p>;

function Linha({ quem, children }) {
  return (
    <div className="flex gap-3 border-b border-border py-3 text-[14px] leading-5 last:border-b-0 last:pb-0">
      <Foto nome={quem.name} className="size-8" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Lado({ titulo, qtd, grave = false, children }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-assunto="neutro" className={cn(CAIXA, 'p-5')}>
      <h2 id={id} className="text-[17px] leading-6 font-semibold tracking-tight">{titulo} <span className={cn('font-normal tabular-nums', grave && qtd > 0 ? 'text-grave-texto' : 'text-muted-foreground')}>{qtd}</span></h2>
      {children}
    </section>
  );
}

// O detalhe não é região viva, porque o texto do estado muda a cada minuto. Quem
// anuncia é o parágrafo escondido, que só muda quando a escolha muda.
function AoLado({ team, detail, now, onClose }) {
  return (
    <aside className="flex flex-col gap-3 overscroll-y-contain @4xl:sticky @4xl:top-4 @4xl:max-h-[calc(100dvh-6rem)] @4xl:overflow-y-auto">
      <p aria-live="polite" className="sr-only">{detail ? `Detalhe: ${firstName(detail.person.name)}, ${detail.task.title}` : ''}</p>
      {detail && (
        <section aria-label="Detalhe da tarefa" data-assunto="laranja" className={cn(CAIXA, 'p-5')}>
          <div className="flex items-start gap-3">
            <Foto nome={detail.person.name} className="size-8" />
            <div className="min-w-0 flex-1 text-[14px] leading-5">
              <p className="text-[15px] font-semibold">{detail.person.name}</p>
              <p className="text-muted-foreground">{detail.task.time ? `${detail.task.time} · ` : ''}{detail.task.title}</p>
              <p className={TEXTO_DO_ESTADO[detail.state] ?? 'text-muted-foreground'}>{stateText(detail.task, detail.state, detail.doneAt ?? now, now)}</p>
            </div>
            <Button variant="ghost" size="sm" className="-mt-1 -mr-2 pointer-coarse:h-11" onClick={onClose}>Fechar</Button>
          </div>
          {detail.note && <Fala>{detail.note}</Fala>}
        </section>
      )}
      <Lado titulo="Atrasadas agora" qtd={team.lateRows.length} grave>
        {team.lateRows.length === 0 && <p className={cn('mt-1', NOTA)}>Ninguém com tarefa atrasada.</p>}
        {team.lateRows.map(({ person: quem, task, text }) => (
          <Linha key={`${quem.id}-${task.id}`} quem={quem}>
            <p><b className="font-semibold">{firstName(quem.name)}</b> · {task.title}</p>
            <p className="font-medium text-grave-texto">{text}</p>
          </Linha>
        ))}
      </Lado>
      <Lado titulo="Observações de hoje" qtd={team.notes.length}>
        {team.notes.length === 0 && <p className={cn('mt-1', NOTA)}>Nenhuma observação até agora.</p>}
        {team.notes.map(({ person: quem, task, doneAt, note }) => (
          <Linha key={`${quem.id}-${task.id}`} quem={quem}>
            <p><b className="font-semibold">{firstName(quem.name)}</b> · {task.title}</p>
            <p className="text-muted-foreground tabular-nums">Às {clockText(doneAt)}</p>
            <Fala>{note}</Fala>
          </Linha>
        ))}
      </Lado>
    </aside>
  );
}

export function HojeGestao({ db, people, models, modelsLoading = false, tenantId, listenersActive = true, modelLink, onChooseModel }) {
  const { now, loading, error, team, headline, detail, frozenDay, selected, toggle, close } = useRotinaDaEquipe({ db, people, models, tenantId, listenersActive });
  if (error) return <Aviso erro>Não deu para carregar os checks de hoje. Recarregue a página.</Aviso>;
  if (modelsLoading || loading) return <Aviso>Carregando a rotina de hoje…</Aviso>;
  return (
    <>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="max-w-[640px] text-[17px] leading-6">
          {headline.map((part) => (part.em ? <b key={part.text} className={cn('font-semibold', part.em === 'late' && 'text-grave-texto')}>{part.text}</b> : <span key={part.text}>{part.text}</span>))}
        </p>
        <p data-relogio={listenersActive ? 'ao-vivo' : 'parado'} className={cn('inline-flex items-center gap-2 tabular-nums', NOTA)}>
          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', listenersActive ? 'bg-tranquilo' : 'bg-foreground/30')} />
          {listenersActive ? `Ao vivo · ${clockText(now)}` : `Atualizado${frozenDay ? ` ${frozenDay}` : ''} às ${clockText(now)} · mexa na tela para atualizar`}
        </p>
      </div>
      {people.length === 0
        ? <Vazio>Cadastre os consultores em Configurações, em Equipe, e escolha o modelo de cada um na aba Modelos.</Vazio>
        : (
          <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="grid items-start gap-3 @2xl:grid-cols-2">
              {team.cards.map((c) => [c, c.person.id]).map(([c, id]) => (
                <QuadroDaPessoa key={id} card={c} now={now} escolhidaId={selected?.personId === id ? selected.taskId : null} onEscolher={toggle} modelLink={modelLink} onChooseModel={onChooseModel} />
              ))}
            </div>
            <AoLado team={team} detail={detail} now={now} onClose={close} />
          </div>
        )}
    </>
  );
}
