import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SEM_MODELO, useTrocaDeModelo } from '../../hooks/useTrocaDeModelo.js';
import { firstName, modelOfUser, namesText } from '../../lib/rotinas.js';
import { dayLineLabels, dayLinePct, modelCardSummary, modelSelectDomId, modelTimes, personTodayText } from '../../lib/rotinasTela.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/gestao/select.jsx';
import { CAIXA, FOCO, NOTA, TITULO } from '../financeiro/aparencia.js';
import { Foto, Selo } from '../financeiro/pecas.jsx';

// A aba Modelos das Rotinas: um quadro por modelo e, embaixo, o modelo de cada
// consultor. As regras são as da tela do Stronilead (ModelCard e ConsultantsList).

// Quantos rostos o quadro empilha. Os nomes de todos vêm escritos ao lado.
const ROSTOS_MAX = 4;

// A letra daqui é maior que a do desenho do Stronilead, então a ponta que
// encosta no primeiro ou no último horário sai, e fica o horário.
const rotulosDe = (horas) => {
  const todos = dayLineLabels(horas), doMeio = todos.filter((l) => l.align === 'center');
  return todos.filter((l) => l.align === 'center' || doMeio.every((m) => Math.abs(m.pct - l.pct) >= 20));
};

// Das 06h às 21h, um ponto por tarefa com horário. Mora dentro do link do
// quadro, então é toda de span e sem nada clicável.
function LinhaDoDia({ modelo }) {
  const horas = modelTimes(modelo);
  return (
    <span aria-hidden="true" data-assunto="laranja" className="relative mt-4 block h-9">
      <span className="absolute inset-x-0 top-[5px] h-1 rounded-full bg-foreground/[.08]" />
      {horas.length > 1 && (
        <span className="absolute top-[5px] h-1 rounded-full bg-assunto/30" style={{ left: `${dayLinePct(horas[0])}%`, width: `${dayLinePct(horas[horas.length - 1]) - dayLinePct(horas[0])}%` }} />
      )}
      {horas.map((m, i) => <span key={`${m}-${i}`} className="absolute top-0.5 -ml-[5px] size-2.5 rounded-full bg-assunto" style={{ left: `${dayLinePct(m)}%` }} />)}
      {rotulosDe(horas).map((l) => (
        <span
          key={l.pct}
          className={cn('absolute top-4 text-[13px] leading-5 text-muted-foreground tabular-nums', l.align === 'center' && '-translate-x-1/2', l.align === 'end' && '-translate-x-full')}
          style={{ left: `${l.pct}%` }}
        >
          {l.text}
        </span>
      ))}
    </span>
  );
}

// O quadro inteiro é o link do modelo.
export function QuadroDoModelo({ modelo, pessoas, link }) {
  const seguem = pessoas.filter((p) => (modelo.followerIds || []).includes(p.id));
  return (
    <AppLink {...link} data-assunto="neutro" className={cn(CAIXA, 'flex min-w-0 flex-col p-5 transition-colors hover:bg-tinta-forte motion-reduce:transition-none', FOCO)}>
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] leading-6 font-semibold tracking-tight">{modelo.name}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />
      </span>
      <span className={cn('block tabular-nums', NOTA)}>{modelCardSummary(modelo)}</span>
      <LinhaDoDia modelo={modelo} />
      <span className="mt-4 flex min-h-8 items-center gap-2.5 text-[14px]">
        {seguem.length ? (
          <>
            <span className="flex">{seguem.slice(0, ROSTOS_MAX).map((p, i) => <Foto key={p.id} nome={p.name} className={cn('size-8 ring-2 ring-background', i > 0 && '-ml-2')} />)}</span>
            <span className="min-w-0 truncate text-muted-foreground">{namesText(seguem.map((p) => firstName(p.name)))}</span>
          </>
        ) : <Selo tom="aberto">Ninguém segue ainda</Selo>}
      </span>
    </AppLink>
  );
}

// `carregando`: sem os modelos, todo mundo pareceria sem rotina. O id do
// seletor (modelSelectDomId) é para onde vai o foco do "Escolher modelo" da Hoje.
export function ConsultoresDaRotina({ db, appUser, people, models, carregando = false, modelLink }) {
  const { metaWeekdays, busy, now, change } = useTrocaDeModelo({ db, appUser, models });
  return (
    <section aria-labelledby="rotinas-consultores">
      <h2 id="rotinas-consultores" className={TITULO}>Consultores</h2>
      <p className={NOTA}>Trocar o modelo muda a rotina da pessoa a partir de hoje.</p>
      <div data-assunto="neutro" className={cn(CAIXA, 'mt-3 px-5 py-1.5')}>
        {carregando && <p role="status" className={cn('py-4', NOTA)}>Carregando os modelos de cada consultor…</p>}
        {!carregando && people.length === 0 && <p className={cn('py-4', NOTA)}>Nenhum consultor na equipe ainda. Cadastre em Configurações, em Equipe.</p>}
        {!carregando && people.map((pessoa) => {
          const modelo = modelOfUser(models, pessoa.id);
          return (
            <div key={pessoa.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-border py-3 last:border-b-0 @2xl:grid-cols-[minmax(0,1fr)_240px_36px]">
              <div className="flex min-w-0 items-center gap-3">
                <Foto nome={pessoa.name} />
                <div className="min-w-0">
                  <p className="truncate text-[15px] leading-5 font-semibold">{pessoa.name}</p>
                  <p className={cn('text-[14px] leading-5 tabular-nums', modelo ? 'text-muted-foreground' : 'text-atencao-texto')}>
                    {modelo ? personTodayText(modelo, now, metaWeekdays) : 'Sem rotina na Meta diária'}
                  </p>
                </div>
              </div>
              <Select value={modelo?.id ?? SEM_MODELO} onValueChange={(v) => change(pessoa, v)} disabled={busy === pessoa.id}>
                <SelectTrigger id={modelSelectDomId(pessoa.id)} aria-label={`Modelo que ${firstName(pessoa.name)} segue`} className="order-3 col-span-2 w-full text-[15px] pointer-coarse:h-11 @2xl:order-none @2xl:col-span-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_MODELO}>Sem modelo</SelectItem>
                  {models.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {modelo && (
                <AppLink {...modelLink(modelo.id)} aria-label={`Abrir modelo ${modelo.name}`} title="Abrir modelo" className={cn('grid size-9 place-items-center justify-self-end rounded-full text-muted-foreground hover:bg-foreground/5 pointer-coarse:size-11', FOCO)}>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </AppLink>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
