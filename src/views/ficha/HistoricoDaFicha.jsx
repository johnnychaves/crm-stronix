// O histórico e o "A seguir" da ficha, no visual da STRONIX Gestão: uma lista
// por mês, com o dia à esquerda, o selo colorido do assunto e o que aconteceu. O
// que cada evento quer dizer sai do leituraDoEvento, a mesma leitura da ficha do
// Stronilead. Cada linha tem o id `ev-<id>` e aceita foco sem entrar no Tab, para
// o "Ver no histórico" chegar até ela.
import { memo, useId, useRef, useState } from 'react';
import {
  ArrowLeftRight, Ban, Bell, CalendarDays, Check, CheckCheck, Dumbbell, FileText, Flag, GraduationCap, Handshake, ListFilter,
  MessageCircle, Phone, Search, StickyNote, Users, Wallet, X,
} from 'lucide-react';
import { AiBadge } from '../../components/brand/AiBadge.jsx';
import { StronizapBadge } from '../../components/brand/StronizapMark.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { fmtBRL } from '../../lib/format.js';
import { ZAP_VIA, isAiInteraction } from '../../lib/leads.js';
import {
  appointmentOriginText, funnelChangeOf, timelineTypeLabel, zapDayRows, zapScheduleTitle, zapSignupDetailText, zapSignupPillText,
} from '../../lib/timeline.js';
import { leituraDoEvento, tempoNaEtapa } from '../../lib/timelineEvento.js';
import { cn } from '../../lib/utils.js';
import { Balao, Dado, MenuDaFicha, Titulo, Vazio } from './PartesDaFicha.jsx';

const FILTROS = [
  { id: 'all', nome: 'Tudo' },
  { id: 'conversation', nome: 'Conversas' },
  { id: 'appointment', nome: 'Agendamentos' },
  { id: 'note', nome: 'Anotações' },
  { id: 'milestone', nome: 'Marcos' },
];
const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const porExtenso = (d) => `${capital(d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))}, às ${hora(d)}`;

// O ícone e a cor do assunto de cada evento.
const DESFECHO = {
  attended: { nome: 'Compareceu', assunto: 'tranquilo' },
  no_show: { nome: 'Faltou', assunto: 'grave' },
  rescheduled: { nome: 'Reagendado', assunto: 'atencao' },
  cancelled: { nome: 'Cancelado', assunto: 'neutro' },
};
const AGENDADO = { nome: 'Agendado', assunto: 'roxo' };

function seloDe(i, { ownerChange, contractCancel, isLoss, isWin, milestone }) {
  if (isLoss || contractCancel) return [Ban, 'grave'];
  if (isWin) return [GraduationCap, 'azul'];
  if (i.type === 'call') return [Phone, 'rosa'];
  if (i.type === 'financeiro') return [Wallet, 'ciano'];
  if (ownerChange) return [Users, 'neutro'];
  if (i._kind === 'conversation') return [MessageCircle, 'rosa'];
  if (i._kind === 'status') return [Flag, 'azul'];
  if (i._kind === 'appointment') return [CalendarDays, 'roxo'];
  if (i._kind === 'contract') return [milestone ? GraduationCap : FileText, 'azul'];
  if (i._kind === 'referral') return [Handshake, 'laranja'];
  if (i._kind === 'presence') return [Dumbbell, 'laranja'];
  if (i._kind === 'system') return [Bell, 'neutro'];
  return [StickyNote, 'roxo'];
}

function Linha({ i, dia, Icone, assunto, titulo, lado, flash, children }) {
  return (
    <li
      id={`ev-${i.id}`}
      data-ev={i.id}
      tabIndex={-1}
      className={cn(
        'flex gap-3.5 py-3.5 outline-none transition-colors focus-visible:rounded-xl focus-visible:anel-foco motion-reduce:transition-none',
        flash && 'bg-muted',
      )}
    >
      <span className="w-6 shrink-0 pt-1.5 text-right text-[15px] text-muted-foreground tabular-nums" aria-hidden="true">{dia}</span>
      <span data-assunto={assunto} className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-tinta-forte text-assunto-texto">
        <Icone className="size-4" aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="min-w-0 text-[15px] font-medium [overflow-wrap:anywhere]">{titulo}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground" title={i.createdAt?.toLocaleString('pt-BR')}>
            {lado}
            <time dateTime={i.createdAt?.toISOString()}><span className="sr-only">{i.createdAt?.toLocaleDateString('pt-BR')} às </span>{i.createdAt ? hora(i.createdAt) : ''}</time>
          </span>
        </div>
        {children}
      </div>
    </li>
  );
}

const Texto = ({ className, ...props }) => (
  <p className={cn('text-[14px] whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]', className)} {...props} />
);

function Agendamento({ i, appt, titulo, author, zapTitle, origem }) {
  const { nome, assunto } = DESFECHO[i.appointmentOutcome] || AGENDADO;
  // No desfecho não há data no texto: vale a do próprio evento.
  const quando = appt?.when || i.createdAt;
  const resumo = [
    appt?.location, appt?.extra, appt?.professor && `com ${appt.professor}`, appt?.soloTraining && 'treina sozinho', appt?.taskOwner && `tarefa de ${appt.taskOwner}`,
  ].filter(Boolean).join(', ');
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] text-muted-foreground">
        {appt?.when && <span>{porExtenso(quando)}</span>}
        <span data-assunto={assunto} className="font-medium text-assunto-texto">{nome}</span>
      </p>
      {resumo && <Texto>{resumo}</Texto>}
      {appt?.note && <Texto className="line-clamp-2">{appt.note}</Texto>}
      <Balao
        titulo={titulo}
        gatilho={(
          <button type="button" className="self-start rounded text-[13px] font-medium underline-offset-4 outline-none hover:underline focus-visible:anel-foco pointer-coarse:min-h-11">
            Ver detalhes<span className="sr-only"> de {titulo}, {porExtenso(quando)}</span>
          </button>
        )}
      >
        <dl className="flex flex-col gap-3">
          <Dado nome={nome}>{porExtenso(quando)}</Dado>
          <Dado nome="Unidade">{appt?.location}</Dado>
          <Dado nome={appt?.kind === 'class' ? 'Modalidade' : 'Detalhe'}>{appt?.extra}</Dado>
          <Dado nome="Professor">{appt?.professor}</Dado>
          <Dado nome="Treino">{appt?.soloTraining && 'Sozinho, sem professor'}</Dado>
          <Dado nome="Tarefa de">{appt?.taskOwner}</Dado>
          <Dado nome="Registrado por">{author}{i.createdAt ? `, em ${i.createdAt.toLocaleDateString('pt-BR')} às ${hora(i.createdAt)}` : ''}</Dado>
          <Dado nome="Origem">{zapTitle}</Dado>
          <Dado nome="Anotação">{appt?.note && <span className="block max-h-44 overflow-y-auto overscroll-contain whitespace-pre-wrap">{appt.note}</span>}</Dado>
        </dl>
      </Balao>
      {origem && (
        <p className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
          {appointmentOriginText(origem)}
          {origem.via === ZAP_VIA && <StronizapBadge />}
          {origem.byAi === true && <AiBadge />}
        </p>
      )}
    </>
  );
}

const DoStronizap = ({ rows }) => (
  <ul className="flex flex-col gap-1">
    {zapDayRows(rows).map((r) => (
      <li key={r.id} className="text-[14px] text-muted-foreground [overflow-wrap:anywhere]">
        <span className="tabular-nums">{r.time}</span> <span className="text-foreground">{r.label}</span>
        {r.extra && <span> · {r.extra}</span>}
        {r.quote && <span className="block">{r.quote}</span>}
      </li>
    ))}
  </ul>
);

const Evento = memo(function Evento({ i, dia, funnels, stageTransitions, outcomeOrigin, flash }) {
  if (i._kind === 'origin') {
    return (
      <Linha i={i} dia={dia} Icone={Flag} assunto="azul" titulo={capital(zapSignupPillText(i) || 'Cadastrado pelo Stronizap')} lado={<StronizapBadge />} flash={flash}>
        {zapSignupDetailText(i) && <Texto>{zapSignupDetailText(i)}</Texto>}
      </Linha>
    );
  }
  const leitura = leituraDoEvento(i);
  const { author, appt, stageName, cleanBody, milestone } = leitura;
  const [Icone, assunto] = seloDe(i, leitura);
  const zapTitle = i._kind === 'appointment' ? zapScheduleTitle(i) : null;
  const lado = (
    <>
      <span className="max-w-[160px] truncate">{i._zapDay ? '' : author}</span>
      {zapTitle && <span title={zapTitle}><StronizapBadge /></span>}
      {zapTitle && isAiInteraction(i) && <AiBadge />}
    </>
  );
  const comum = { i, dia, Icone, assunto, lado, flash };

  if (i._zapDay) {
    return (
      <Linha {...comum} titulo={i._semZap ? 'Mensagens automáticas' : 'Conversa no Stronizap'} lado={i._semZap ? null : <StronizapBadge />}>
        <DoStronizap rows={i.rows} />
      </Linha>
    );
  }
  if (milestone) {
    return (
      <Linha {...comum} titulo={milestone.title}>
        {milestone.subtitle && <Texto>{milestone.subtitle}</Texto>}
        {milestone.value != null && <p className="text-[15px] font-semibold tabular-nums">{fmtBRL(milestone.value)}</p>}
      </Linha>
    );
  }
  if (stageName && i._kind === 'status') {
    const t = stageTransitions[i.id] || {};
    const troca = funnelChangeOf(i, funnels);
    const linha = [t.from && `Antes em ${t.from}`, tempoNaEtapa(t)].filter(Boolean).join(', ');
    return (
      <Linha {...comum} titulo={`Foi para ${stageName}`}>
        {linha && <Texto>{linha}</Texto>}
        {troca && <Texto>Mudou de funil: de {troca.from} para {troca.to}</Texto>}
      </Linha>
    );
  }
  if (appt?.when || i.appointmentOutcome) {
    const titulo = appt?.label || cleanBody || 'Agendamento';
    return (
      <Linha {...comum} titulo={titulo}>
        <Agendamento i={i} appt={appt} titulo={titulo} author={author} zapTitle={zapTitle} origem={outcomeOrigin[i.id]} />
      </Linha>
    );
  }
  if (!cleanBody) return null;
  return <Linha {...comum} titulo={timelineTypeLabel(i)}><Texto className="text-foreground">{cleanBody}</Texto></Linha>;
});

export function ASeguir({ itens, nome, canOutcome, savingId, loading, onReschedule, onOutcome, onAgendar }) {
  return (
    <section aria-labelledby="a-seguir" className="flex flex-col gap-1">
      <Titulo id="a-seguir">A seguir</Titulo>
      {itens.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t py-3.5">
          <p className="text-[15px] text-muted-foreground">Nenhum contato marcado com {nome}.</p>
          {onAgendar && <Button type="button" variant="secondary" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={onAgendar}>Agendar contato</Button>}
        </div>
      ) : (
        <ul className="flex flex-col">
          {itens.map((item) => {
            const travado = loading || savingId === item.id;
            return (
              <li key={item.id} id={`next-${item.id}`} tabIndex={-1} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t py-3.5 outline-none focus-visible:anel-foco">
                <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                  <span className="flex flex-wrap items-baseline gap-x-2 text-[15px] font-medium">
                    {item.title}
                    {item.overdue && <span data-assunto="grave" className="text-[14px] text-assunto-texto">{item.semDesfecho ? 'Sem desfecho' : 'Atrasado'}</span>}
                  </span>
                  <span className="text-[14px] text-muted-foreground">{porExtenso(item.when)}</span>
                  {item.detail && <span className="text-[14px] text-muted-foreground [overflow-wrap:anywhere]">{item.detail}</span>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onReschedule && (
                    <Button type="button" variant="secondary" className="rounded-full px-4 pointer-coarse:min-h-11" aria-disabled={travado || undefined} onClick={() => { if (!travado) onReschedule(item); }}>
                      Remarcar
                    </Button>
                  )}
                  {canOutcome && item.canOutcome && (
                    <MenuDaFicha
                      className="w-[220px]"
                      gatilho={<Button type="button" className="rounded-full px-4 pointer-coarse:min-h-11" disabled={travado}>Como foi?</Button>}
                      grupos={[{ itens: [
                        { id: 'veio', nome: 'Compareceu', Icone: CheckCheck, janela: true, acao: () => onOutcome(item, 'attended') },
                        { id: 'faltou', nome: 'Não compareceu', Icone: X, janela: true, acao: () => onOutcome(item, 'no_show') },
                      ] }]}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function HistoricoDaFicha({
  sectionRef, nome, total, grupos, contagens, filtro, onFiltro, mostrarSistema, doSistema, onSistema, busca, onBusca,
  funnels, stageTransitions, outcomeOrigin, flashId, escondidos, porVez, onMais, inicio,
}) {
  const [procurando, setProcurando] = useState(false);
  const campo = useId();
  const lupa = useRef(null);
  const buscaAberta = procurando || Boolean(busca);
  const atual = FILTROS.find((f) => f.id === filtro) || FILTROS[0];
  const limpar = () => { onFiltro('all'); onBusca(''); setProcurando(false); };

  return (
    <section ref={sectionRef} tabIndex={-1} aria-label="Histórico" className="flex scroll-mt-20 flex-col gap-1 rounded-xl outline-none focus-visible:anel-foco">
      <div className="flex items-center gap-1">
        <Titulo className="mr-auto">Histórico</Titulo>
        {total > 0 && (
          <>
            <Button
              ref={lupa} type="button" variant="ghost" size="icon-lg" className="pointer-coarse:size-11"
              aria-label={buscaAberta ? 'Fechar a busca' : 'Buscar no histórico'} aria-expanded={buscaAberta}
              onClick={() => { if (buscaAberta) onBusca(''); setProcurando(!buscaAberta); }}
            >
              {buscaAberta ? <X aria-hidden="true" /> : <Search aria-hidden="true" />}
            </Button>
            <MenuDaFicha
              className="w-[240px]"
              gatilho={(
                <Button type="button" variant="ghost" size="lg" className="pointer-coarse:min-h-11" aria-label={`Filtrar o histórico, ${atual.nome}`}>
                  <ListFilter aria-hidden="true" /> {atual.nome}
                </Button>
              )}
              grupos={[
                { itens: FILTROS.map((f) => ({
                  id: f.id, nome: f.nome, marcado: f.id === filtro, acao: () => onFiltro(f.id),
                  selo: { texto: String(contagens[f.id] ?? 0), assunto: 'neutro' },
                })) },
                { itens: [(doSistema > 0 || mostrarSistema) && {
                  id: 'sistema', nome: mostrarSistema ? 'Esconder os do sistema' : 'Mostrar os do sistema', Icone: mostrarSistema ? Check : ArrowLeftRight, acao: onSistema,
                }] },
              ]}
            />
          </>
        )}
      </div>
      {buscaAberta && (
        <div className="pb-1">
          <label htmlFor={campo} className="sr-only">Buscar no histórico</label>
          <Input
            id={campo} type="search" value={busca} autoFocus autoComplete="off" placeholder="Buscar no histórico"
            onChange={(e) => onBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { onBusca(''); setProcurando(false); lupa.current?.focus(); } }}
          />
        </div>
      )}

      {total === 0 && <Vazio titulo="Sem histórico ainda" texto={`O que a equipe registrar com ${nome} aparece aqui.`} />}
      {total > 0 && grupos.length === 0 && (
        <Vazio titulo="Nada por aqui" texto="Nenhum registro com esse filtro.">
          <Button type="button" variant="secondary" className="rounded-full px-4 pointer-coarse:min-h-11" onClick={limpar}>Ver tudo</Button>
        </Vazio>
      )}
      {grupos.map(([mes, eventos]) => {
        let antes = null;
        return (
          <div key={mes} className="flex flex-col pt-3">
            <h3 className="text-[13px] font-medium text-muted-foreground">{mes}</h3>
            <ul className="flex flex-col divide-y divide-border">
              {eventos.map((i) => {
                const dia = i.createdAt?.getDate() ?? null;
                const repete = dia === antes;
                antes = dia;
                return (
                  <Evento key={i.id} i={i} dia={repete ? '' : dia} funnels={funnels} stageTransitions={stageTransitions} outcomeOrigin={outcomeOrigin} flash={flashId === i.id} />
                );
              })}
            </ul>
          </div>
        );
      })}
      {escondidos > 0 && (
        <Button type="button" variant="secondary" className="mt-3 self-center rounded-full px-4 pointer-coarse:min-h-11" onClick={onMais}>
          Mostrar mais {Math.min(porVez, escondidos)} de {escondidos}
        </Button>
      )}
      {inicio && <p className="pt-4 text-center text-[13px] text-muted-foreground">Cadastro feito em {inicio}</p>}
    </section>
  );
}
