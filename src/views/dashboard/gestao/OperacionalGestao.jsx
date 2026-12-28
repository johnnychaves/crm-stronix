// Operacional da STRONIX Gestão, no visual novo. Os números e as frases são os
// da DashboardOperacionalView do Stronilead: as duas telas usam o
// useOperacional e as contas de src/lib/operacional/.
import { Fragment } from 'react';
import { CircleCheckBig, Clock, RefreshCw, Users } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { useOperacional } from '../../../hooks/useOperacional.js';
import { fmtNum } from '../../../lib/format.js';
import { TASK_ROWS } from '../../../lib/operacional/routine.js';
import {
  dicaDaMeta, dicaDaProspeccao, eixoDaBase, escalaDaProspeccao, falaDaMeta, falaDaProspeccao, textoDaMeta, textoDaProspeccao, topoDoOperacional,
} from '../../../lib/operacional/topo.js';
import { baseBalance, forgottenMilestone, unitColumns, UNITS_MAX } from '../../../lib/operacional/view.js';
import { META_HELP, PROSP_HELP } from '../OperacionalGoalsHero.jsx';
import { CAIXA, FOCO, NOTA } from '../../financeiro/aparencia.js';
import { Alerta } from '../../financeiro/pecas.jsx';
import { comTom } from './comTom.js';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Ajuda, DUAS, Legenda, LinhaDaBarra, Marca, Parte, Quadros, TEXTO_DO_DESENHO, Variacao, VariacaoCheia } from './pecas.jsx';

const quantos = (n, um, varios) => `${fmtNum(n)} ${n === 1 ? um : varios}`;
const parteDe = (v, total) => (total > 0 ? Math.round((v / total) * 100) : 0);

// ---------- As duas metas, com uma linha por pessoa ----------
const GRADE = 'grid items-center gap-x-[2px] gap-y-1.5 [--nome:56px] [--fim:40px] [grid-auto-rows:28px] @2xl:gap-x-1 @2xl:[--nome:68px] pointer-coarse:[grid-auto-rows:44px]';
const colunas = (n) => ({ gridTemplateColumns: `var(--nome) repeat(${Math.max(n, 1)}, minmax(0, 1fr)) var(--fim)` });

function Nome({ row, fala, picked, onPick }) {
  const escolhida = picked === row.id;
  return (
    <button
      type="button" onClick={() => onPick(row.id)}
      aria-label={`${row.short}. ${fala}. ${escolhida ? 'Voltar à equipe toda' : 'Ver a tela só dessa pessoa'}`}
      title={escolhida ? `${row.name}: voltar à equipe toda` : `${row.name}: ver a tela só dela`}
      className={cn('min-w-0 truncate rounded-md text-left text-[13px] font-medium hover:underline pointer-coarse:h-11', escolhida && 'underline', FOCO)}
    >
      {row.short}
    </button>
  );
}

// Os dias embaixo das linhas. Na tela estreita ficam só hoje e o começo de cada
// semana, e o começo encostado em hoje some.
function Dias({ axis }) {
  return (
    <>
      <span />
      {axis.map((d, i) => {
        const perto = axis[i - 1]?.state === 'today' || axis[i + 1]?.state === 'today';
        const hoje = d.state === 'today';
        return (
          <span key={d.key} className={cn('self-start justify-self-center text-[11px] leading-4 text-muted-foreground tabular-nums', hoje && 'font-semibold text-foreground', !hoje && (!d.weekStart || perto) && '@max-2xl:invisible')}>{d.day}</span>
        );
      })}
      <span />
    </>
  );
}

const Vindouro = ({ className }) => <span aria-hidden="true" className={cn('size-1 justify-self-center rounded-full bg-foreground/15', className)} />;
const SEM_BATER = 'inset-ring-[1.5px] inset-ring-foreground/20';
const HOJE = 'inset-ring-2 inset-ring-foreground/45';

function DiaDaMeta({ cell, name }) {
  if (cell.state === 'future') return <Vindouro />;
  return (
    <span
      aria-hidden="true" title={dicaDaMeta(cell, name)}
      className={cn('aspect-square w-full max-w-3.5 justify-self-center rounded-full', cell.hit ? 'bg-assunto' : cell.state === 'today' ? HOJE : SEM_BATER)}
    />
  );
}

function DiaDaProspeccao({ cell, target, max, name }) {
  if (cell.state === 'future') return <Vindouro className="self-end" />;
  const v = cell.value || 0;
  const cor = cell.state === 'today' ? 'bg-assunto/45' : v >= target ? 'bg-assunto' : 'bg-foreground/20';
  return (
    <span aria-hidden="true" title={dicaDaProspeccao(cell, target, name)} className="relative flex h-7 items-end justify-center self-end">
      <span className="absolute -inset-x-0.5 border-t border-dashed border-foreground/25" style={{ bottom: `${(target / max) * 100}%` }} />
      <span className={cn('block w-full max-w-2.5 rounded-t-[3px]', cor)} style={{ height: `${Math.max(7, (Math.min(v, max) / max) * 100)}%` }} />
    </span>
  );
}

function CartaoDaMeta({ nome, ajuda, texto, delta, cmpName, legenda, children }) {
  return (
    <div data-assunto="neutro" className={cn(CAIXA, 'min-w-0 p-5')}>
      <p className="flex items-center gap-1.5 text-[15px] text-muted-foreground">{nome}<Ajuda de={nome}>{ajuda}</Ajuda></p>
      <p className={cn('mt-1 text-[34px] leading-tight font-bold tracking-[-.03em] tabular-nums', texto.desligada && 'text-muted-foreground')}>{texto.valor}</p>
      <p className="mt-1 flex min-h-5 flex-wrap items-baseline gap-x-3 text-[14px] leading-5"><VariacaoCheia delta={delta} nome={cmpName} />{texto.frase && <span className="text-muted-foreground tabular-nums">{texto.frase}</span>}</p>
      {children && <div className="mt-5">{children}</div>}
      {children && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-[18px] text-muted-foreground">{legenda}</p>}
    </div>
  );
}

const Fim = ({ pct }) => <span className="justify-self-end text-[14px] font-semibold tabular-nums">{pct != null ? `${pct}%` : '—'}</span>;

function DuasMetas({ meta, prosp, rows, axis, running, cmpName, picked, onPick }) {
  const temLinhas = rows.length > 0 && axis.length > 0;
  const daProspeccao = textoDaProspeccao(prosp, running);
  const max = escalaDaProspeccao(rows);
  return (
    <section aria-label="As duas metas do mês">
      <div className="grid grid-cols-1 gap-2.5 @4xl:grid-cols-2">
        <CartaoDaMeta
          nome="Meta diária" ajuda={META_HELP} texto={textoDaMeta(meta)} delta={meta?.delta} cmpName={cmpName}
          legenda={(
            <>
              <Legenda assunto="roxo" className="rounded-full">bateu</Legenda>
              <Legenda className={cn('rounded-full bg-transparent', SEM_BATER)}>não bateu</Legenda>
              <Legenda className={cn('rounded-full bg-transparent', HOJE)}>hoje</Legenda>
            </>
          )}
        >
          {temLinhas && (
            <div data-assunto="roxo" className={GRADE} style={colunas(axis.length)}>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <Nome row={r} fala={falaDaMeta(r)} picked={picked} onPick={onPick} />
                  {r.meta ? r.meta.cells.map((c) => <DiaDaMeta key={c.key} cell={c} name={r.short} />) : axis.map((d) => <Vindouro key={d.key} />)}
                  <Fim pct={r.meta?.pct} />
                </Fragment>
              ))}
              <Dias axis={axis} />
            </div>
          )}
        </CartaoDaMeta>
        <CartaoDaMeta
          nome="Meta de prospecção" ajuda={PROSP_HELP} texto={daProspeccao} delta={daProspeccao.desligada ? null : prosp?.delta} cmpName={cmpName}
          legenda={(
            <>
              <Legenda assunto="azul">bateu o alvo do dia</Legenda>
              <Legenda className="bg-foreground/20">abaixo do alvo</Legenda>
              <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="w-3.5 border-t border-dashed border-foreground/50" />alvo</span>
            </>
          )}
        >
          {temLinhas && !daProspeccao.desligada && (
            <div data-assunto="azul" className={GRADE} style={colunas(axis.length)}>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <Nome row={r} fala={falaDaProspeccao(r)} picked={picked} onPick={onPick} />
                  {r.prosp?.on
                    ? r.prosp.cells.map((c) => <DiaDaProspeccao key={c.key} cell={c} target={r.prosp.dailyTarget} max={max} name={r.short} />)
                    : <span className="text-[13px] text-muted-foreground" style={{ gridColumn: `span ${axis.length}` }}>{r.prosp ? 'desligada: alvo 0 no cadastro' : ''}</span>}
                  <Fim pct={r.prosp?.on ? r.prosp.pct : null} />
                </Fragment>
              ))}
              <Dias axis={axis} />
            </div>
          )}
        </CartaoDaMeta>
      </div>
      <p className="mt-3 px-1 text-[13px] leading-[18px] text-pretty text-muted-foreground">
        As duas metas medem coisas diferentes. O dia de meta fecha quando a pessoa zera as tarefas da Meta, e a prospecção conta ações novas contra o alvo, sem travar o dia.
        {rows.length > 0 && (picked ? ' Clique no nome de novo para voltar à equipe toda.' : ' Clique num nome para ver a tela só daquela pessoa.')}
      </p>
    </section>
  );
}

// ---------- Tarefas concluídas, por tipo ----------
// O hífen opcional quebra os nomes longos no lugar certo na tela estreita.
const QUEBRA = { contatos: 'Conta\u00ADtos', atrasados: 'Atra\u00ADsados', renovacoes: 'Renova\u00ADções', vencidos: 'Venci\u00ADdos' };

function Tarefas({ tasks, compareTasks, cmpName, running, shownName }) {
  const compara = Boolean(cmpName && compareTasks);
  const linhas = TASK_ROWS.map((r) => ({ ...r, v: tasks ? tasks[r.id] : null, c: compara ? compareTasks[r.id] : null }));
  const total = tasks ? tasks.total : null;
  const max = Math.max(1, ...linhas.flatMap((r) => [r.v || 0, r.c || 0]));
  const alto = (v) => `${Math.max(2, Math.round((v / max) * 100))}%`;
  return (
    <Parte
      titulo="Tarefas concluídas"
      ajuda="Tarefas da Meta Diária marcadas como feitas no mês, por tipo. Cada pessoa conta uma tarefa de cada tipo por lead e por dia."
      nota={total == null ? 'As tarefas da Meta feitas no mês, por tipo.'
        : `${quantos(total, 'tarefa', 'tarefas')} da Meta ${total === 1 ? 'feita' : 'feitas'} no mês, por tipo${compara ? `, contra ${running ? 'os mesmos dias de ' : ''}${cmpName}` : ''}.`}
    >
      <ul className="grid grid-cols-6 gap-x-1.5">
        {linhas.map((r) => {
          const d = r.v != null && r.c != null ? r.v - r.c : null;
          return (
            <li key={r.id} className="min-w-0 text-center">
              <div className="flex h-36 items-end justify-center gap-[2px] border-b border-border pt-6">
                {compara && r.c != null && <Marca dica={`${r.label}, ${cmpName}: ${fmtNum(r.c)}`} assunto="neutro" className="block w-full max-w-4 rounded-t-[4px] bg-foreground/15" style={{ height: alto(r.c) }} />}
                <span className="relative flex h-full w-full max-w-4 items-end">
                  {r.v != null && (
                    <>
                      <span className="absolute -inset-x-4 text-[14px] leading-5 font-semibold tabular-nums" style={{ bottom: `calc(${alto(r.v)} + 2px)` }}>{fmtNum(r.v)}</span>
                      <Marca dica={`${r.label}: ${fmtNum(r.v)}`} className="block w-full rounded-t-[4px]" style={{ height: alto(r.v) }} />
                    </>
                  )}
                </span>
              </div>
              <span className="mt-2 block min-h-7 text-[11px] leading-[14px] text-balance text-muted-foreground @2xl:min-h-8 @2xl:text-[13px] @2xl:leading-4">{QUEBRA[r.id] || r.label}</span>
              {compara && <Variacao className="mt-1 block" delta={d == null ? { tone: 'quiet', text: '—' } : d === 0 ? { tone: 'quiet', text: '=' } : { up: d > 0, tone: d > 0 ? 'good' : 'bad', text: fmtNum(Math.abs(d)) }} />}
            </li>
          );
        })}
      </ul>
      {compara && (
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
          <Legenda>{running || !shownName ? 'este mês' : shownName}</Legenda>
          <Legenda className="bg-foreground/15">{running ? `${cmpName}, mesmos dias` : cmpName}</Legenda>
        </p>
      )}
    </Parte>
  );
}

// ---------- Contatos nos marcos ----------
function Anel({ pct }) {
  const c = 2 * Math.PI * 42;
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className="mx-auto block w-full max-w-24">
      <circle cx="48" cy="48" r="42" fill="none" strokeWidth="8" className="stroke-foreground/[.08]" />
      {pct > 0 && <circle cx="48" cy="48" r="42" fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, pct) / 100)} transform="rotate(-90 48 48)" className="stroke-assunto" />}
      <text x="48" y="48" dy=".35em" textAnchor="middle" className="fill-foreground text-[20px] font-semibold tabular-nums">{pct != null ? `${pct}%` : '—'}</text>
    </svg>
  );
}

function Marcos({ items }) {
  const lista = items || [];
  const pior = forgottenMilestone(lista);
  return (
    <Parte
      titulo="Contatos nos marcos"
      ajuda="Tarefas de renovação feitas ÷ clientes que chegaram a cada marco. A academia pode mudar os marcos em Configurações."
      nota="Dos clientes que chegaram a cada marco, quantos receberam o contato de renovação."
    >
      <ul className="grid gap-4 text-center" style={{ gridTemplateColumns: `repeat(${Math.max(lista.length, 1)}, minmax(0, 1fr))` }}>
        {lista.map((m) => (
          <li
            key={m.days} role="img" data-assunto={m.pct != null && m.pct < 70 ? 'atencao' : undefined}
            aria-label={m.pct != null ? `Marco de ${m.days} dias: ${m.pct}%, ${fmtNum(m.done)} de ${fmtNum(m.total)} clientes` : `Marco de ${m.days} dias: sem número`}
          >
            <Anel pct={m.pct} />
            <span className="mt-2 block text-[15px] font-semibold tabular-nums">{`${m.days} dias antes`}</span>
            <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{m.total != null ? `${fmtNum(m.done)} de ${quantos(m.total, 'cliente', 'clientes')}` : '—'}</span>
          </li>
        ))}
      </ul>
      {pior && (
        <div className="mt-5">
          <Alerta assunto="atencao">
            <span><b className="font-semibold">{`O marco de ${pior.days} dias é o mais esquecido.`}</b>{` ${quantos(pior.missed, 'cliente chegou', 'clientes chegaram')} nele sem receber o contato de renovação.`}</span>
          </Alerta>
        </div>
      )}
    </Parte>
  );
}

// ---------- A base no mês ----------
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesCurto = (key) => MESES[Number(key.slice(5, 7)) - 1];

function LinhaDaBase({ points, running }) {
  const W = 620; const L = 44; const R = 590; const T = 34; const B = 188;
  const { lo, hi, grid } = eixoDaBase(points.map((p) => p.value));
  const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T);
  const x = (i) => L + (i * (R - L)) / Math.max(points.length - 1, 1);
  const pts = points.map((p, i) => [x(i), y(p.value)]);
  const caminho = (l) => l.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const cheia = running ? pts.slice(0, -1) : pts;
  const fim = pts.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${B + 28}`} width="100%" role="img" aria-label={`Clientes ativos: ${points.map((p) => `${mesCurto(p.key)} ${fmtNum(p.value)}`).join(', ')}`} className="block overflow-visible">
      {grid.map((g) => (
        <g key={g}>
          <line x1={L} x2={R} y1={y(g)} y2={y(g)} className="stroke-foreground/10" />
          <text x={L - 8} y={y(g) + 4} textAnchor="end" className={cn('fill-muted-foreground', TEXTO_DO_DESENHO)}>{fmtNum(g)}</text>
        </g>
      ))}
      <path d={`${caminho(pts)} L${pts[fim][0].toFixed(1)} ${B} L${pts[0][0].toFixed(1)} ${B} Z`} className="fill-assunto/10" />
      {cheia.length > 1 && <path d={caminho(cheia)} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-assunto" />}
      {running && <path d={caminho(pts.slice(-2))} fill="none" strokeWidth="2.5" strokeDasharray="5 5" strokeLinecap="round" className="stroke-assunto" />}
      {points.map((p, i) => (
        <g key={p.key}>
          <circle cx={pts[i][0]} cy={pts[i][1]} r={i === fim ? 6 : 4} strokeWidth="2" className="fill-assunto stroke-background">
            <title>{`${mesCurto(p.key)}: ${fmtNum(p.value)} clientes ativos${i === fim && running ? ' hoje' : ' no fim do mês'}`}</title>
          </circle>
          <text x={i === fim ? pts[i][0] + 10 : pts[i][0]} y={B + 21} textAnchor={i === fim ? 'end' : 'middle'} className={cn(TEXTO_DO_DESENHO, i === fim ? 'fill-foreground font-semibold' : 'fill-muted-foreground')}>
            {i === fim && running ? `${mesCurto(p.key)} (hoje)` : mesCurto(p.key)}
          </text>
        </g>
      ))}
      <text x={pts[0][0] + 8} y={pts[0][1] + (pts[1][1] < pts[0][1] ? 18 : -12)} className={cn('fill-muted-foreground', TEXTO_DO_DESENHO)}>{fmtNum(points[0].value)}</text>
      <text x={pts[fim][0] + 6} y={pts[fim][1] - 14} textAnchor="end" className="fill-foreground text-[17px] font-semibold @max-2xl:text-[28px]">{fmtNum(points[fim].value)}</text>
    </svg>
  );
}

function Fluxo({ nome, total, itens, max, assunto }) {
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">{nome}<span className="tabular-nums">{fmtNum(total)}</span></p>
      <div className="mt-1.5 flex h-2 rounded-full bg-foreground/[.07]">
        {total > 0 && <Marca dica={`${nome}: ${fmtNum(total)}`} assunto={assunto} className="block h-full rounded-full" style={{ width: `${Math.max(2, (total / max) * 100)}%` }} />}
      </div>
      <ul className="mt-2 text-[14px] leading-6">
        {itens.map((e) => <li key={e.key} className="flex items-baseline justify-between gap-3 text-muted-foreground"><span>{e.label}</span><span className="tabular-nums">{fmtNum(e.n)}</span></li>)}
      </ul>
    </div>
  );
}

function Base({ movement, known, points, running, monthName, person }) {
  const { net, entries, exits, entered, left } = baseBalance(movement);
  const trancaram = movement?.trancaram || 0;
  const destrancaram = movement?.destrancaram || 0;
  const max = Math.max(entered, left, 1);
  return (
    <Parte
      titulo="A base no mês"
      ajuda="Clientes ativos são pessoas com contrato vigente; quem está trancado conta à parte. Trancaram e Destrancaram são o saldo de quem trancou e destrancou no mês. Cancelaram conta quem perdeu o contrato no mês, mesmo com a renovação marcada para depois; por isso pode passar das saídas do churn, que só conta quem saiu de vez."
      nota={`Quantos clientes ativos a academia tem e como chegou até aqui. Ao lado, quem entrou e quem saiu em ${monthName}.${person ? ' A base é da academia inteira, mesmo com uma pessoa escolhida.' : ''}`}
    >
      {!known ? <p className={NOTA}>Ainda não havia contratos no sistema neste mês.</p> : (
        <div className="grid grid-cols-1 items-center gap-x-12 gap-y-8 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {points.length > 1 ? <LinhaDaBase points={points} running={running} /> : <p className={NOTA}>A evolução aparece quando houver mais de um mês com contratos.</p>}
          {!entered && !left ? <p className={NOTA}>{`Ninguém entrou nem saiu da base em ${monthName}.`}</p> : (
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <b className={cn('text-[24px] leading-8 font-semibold tracking-tight tabular-nums', net > 0 ? 'text-tranquilo-texto' : net < 0 && 'text-grave-texto')}>{net > 0 ? `+${fmtNum(net)}` : net < 0 ? `−${fmtNum(-net)}` : '0'}</b>
                <span className="text-[14px] text-muted-foreground">{`${net === 1 || net === -1 ? 'cliente' : 'clientes'} no saldo de ${monthName}`}</span>
              </p>
              <div className="mt-4 grid grid-cols-1 gap-5 @md:grid-cols-2">
                <Fluxo nome="Entraram" total={entered} itens={entries} max={max} assunto="tranquilo" />
                <Fluxo nome="Saíram" total={left} itens={exits} max={max} assunto="grave" />
              </div>
              {(trancaram > 0 || destrancaram > 0) && (
                <p className="mt-4 text-[13px] leading-[18px] text-muted-foreground">{`Trancamentos no mês: ${quantos(trancaram, 'pessoa trancou', 'pessoas trancaram')} e ${quantos(destrancaram, 'destrancou', 'destrancaram')}.`}</p>
              )}
            </div>
          )}
        </div>
      )}
    </Parte>
  );
}

// ---------- Quem vence no mês: um quadrado por contrato ----------
// O desfecho também tem desenho (listra e anel), para quem não separa as cores.
const DESFECHOS = [
  { key: 'renew', label: 'renovaram', one: 'renovou', cls: 'bg-tranquilo' },
  { key: 'wont', label: 'não vão renovar', one: 'não vai renovar', cls: 'bg-[repeating-linear-gradient(135deg,var(--atencao)_0_3px,color-mix(in_srgb,var(--atencao)_45%,transparent)_3px_5px)]' },
  { key: 'lapsed', label: 'venceram sem renovar', one: 'venceu sem renovar', cls: 'bg-grave inset-ring-2 inset-ring-black/30' },
  { key: 'pending', label: 'ainda podem renovar', one: 'ainda pode renovar', cls: 'bg-foreground/12' },
];
const QUANDO = [['antes', 'Antes de vencer'], ['no', 'No dia'], ['depois', 'Na tolerância']];

function QuemVence({ renewal, running, monthName, delta, personFirst }) {
  const counts = renewal?.counts || {};
  const when = renewal?.when || {};
  const tipos = DESFECHOS.map((o) => ({ ...o, n: counts[o.key] || 0 }));
  const total = tipos.reduce((a, o) => a + o.n, 0);
  const renovados = counts.renew || 0;
  const comHora = QUANDO.reduce((a, [k]) => a + (when[k] || 0), 0);
  const deQuem = personFirst ? ` da carteira de ${personFirst}` : '';
  const variacao = delta?.none ? null : comTom(delta);
  return (
    <Parte
      titulo={`Quem vence em ${monthName}`}
      ajuda="Contratos com fim no mês e o desfecho de cada um. A taxa de renovação é renovados ÷ contratos que já tiveram desfecho."
      nota={total > 0
        ? `${quantos(total, 'contrato', 'contratos')}${deQuem} ${total === 1 ? 'termina' : 'terminam'} no mês. Um quadrado para cada, pintado pelo desfecho${running ? ' até agora' : ''}.`
        : `Nenhum contrato${deQuem} termina neste mês.`}
      acao={<Variacao delta={variacao} />}
    >
      {total > 0 && (
        <>
          {total <= UNITS_MAX ? (
            <div role="img" aria-label={tipos.map((o) => `${fmtNum(o.n)} ${o.n === 1 ? o.one : o.label}`).join(', ')} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${unitColumns(total)}, minmax(0, 1fr))` }}>
              {tipos.flatMap((o) => Array.from({ length: o.n }, (_, i) => <i key={`${o.key}-${i}`} aria-hidden="true" title={o.one} className={cn('block aspect-square rounded-[5px]', o.cls)} />))}
            </div>
          ) : (
            <div className="flex h-3 gap-[2px]">
              {tipos.filter((o) => o.n > 0).map((o) => <Marca key={o.key} dica={`${fmtNum(o.n)} ${o.label}`} className={cn('block h-full first:rounded-l-full last:rounded-r-full', o.cls)} style={{ width: `${(o.n / total) * 100}%` }} />)}
            </div>
          )}
          <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[14px] leading-5 @md:grid-cols-2">
            {tipos.map((o) => <li key={o.key} className="flex items-baseline justify-between gap-3"><Legenda className={o.cls}>{o.label}</Legenda><b className="font-semibold tabular-nums">{fmtNum(o.n)}</b></li>)}
          </ul>
          {renovados > 0 && comHora > 0 && (
            <div className="mt-5 border-t border-border pt-4">
              <h3 className="text-[15px] font-semibold">{`Quando ${renovados === 1 ? 'o contrato renovou' : `os ${fmtNum(renovados)} renovaram`}`}</h3>
              <dl className="mt-2 grid grid-cols-3 gap-3">
                {QUANDO.map(([k, nome]) => (
                  <div key={k} className="flex flex-col-reverse justify-end">
                    <dt className="text-[13px] leading-[18px] text-muted-foreground">{nome}</dt>
                    <dd className="text-[20px] leading-7 font-semibold tabular-nums">{fmtNum(when[k] || 0)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      )}
    </Parte>
  );
}

// ---------- Por que saem ----------
// Quem saiu sem motivo gravado vira a linha "Sem motivo", para a soma fechar.
function Motivos({ nome, dados, vazio }) {
  const total = dados?.total || 0;
  const itens = dados?.items || [];
  const semMotivo = total - itens.reduce((a, it) => a + it.count, 0);
  const linhas = semMotivo > 0 ? [...itens, { name: 'Sem motivo', count: semMotivo, neutro: true }] : itens;
  const maior = Math.max(1, ...linhas.map((it) => it.count));
  return (
    <div>
      <h3 className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">{nome}<span className="tabular-nums">{fmtNum(total)}</span></h3>
      {total === 0 ? <p className={cn(NOTA, 'mt-2')}>{vazio}</p> : (
        <ul>
          {linhas.map((it) => (
            <LinhaDaBarra key={it.name} nome={it.name} valor={fmtNum(it.count)} largura={parteDe(it.count, maior)} assunto={it.neutro ? 'neutro' : undefined} dica={`${it.name}: ${fmtNum(it.count)}`} />
          ))}
        </ul>
      )}
    </div>
  );
}

// Os cancelamentos contam contratos da academia inteira, não pessoas que saíram
// da base: quem cancela um de dois contratos entra aqui e não no "Cancelaram".
function PorQueSaem({ cancels, wont, person }) {
  return (
    <Parte titulo="Por que saem" nota={`Os motivos dos contratos cancelados no mês e de quem avisou que não vai renovar.${person ? ' Os cancelamentos são da academia inteira, mesmo com uma pessoa escolhida.' : ''}`}>
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 @md:grid-cols-2">
        <Motivos nome="Contratos cancelados" dados={cancels} vazio="Nenhum cancelamento neste mês." />
        <Motivos nome="Não vão renovar" dados={wont} vazio="Ninguém avisou que não vai renovar neste mês." />
      </div>
    </Parte>
  );
}

const ICONES = {
  active: { icone: Users, assunto: 'roxo' }, renew: { icone: RefreshCw, assunto: 'ciano' },
  tasks: { icone: CircleCheckBig, assunto: 'azul' }, late: { icone: Clock, assunto: 'grave' },
};

function Corpo({ cur, cmp, series, team, compareOn, shownName, cmpName, person, personName, milestoneItems, onPick }) {
  const { d, running, axis, rows, meta, prosp, tape, personFirst } = topoDoOperacional({ cur, cmp, team, compareOn, person, personName });
  const quadros = tape.map((k) => ({
    key: k.key, label: k.flag ? `${k.label} ${k.flag}` : k.label, ajuda: k.help, valor: k.value, sub: k.sub,
    delta: <Variacao delta={comTom(k.delta)} />, tom: k.tone === 'bad' ? 'grave' : null, ...ICONES[k.key],
  }));
  return (
    <>
      <div className="flex flex-col gap-5">
        <DuasMetas meta={meta} prosp={prosp} rows={rows} axis={axis} running={running} cmpName={cmpName} picked={person} onPick={onPick} />
        <Quadros numeros={quadros} />
      </div>
      <div className={DUAS}>
        <Tarefas tasks={cur.tasks} compareTasks={cmp?.tasks} cmpName={compareOn ? cmpName : null} running={running} shownName={shownName} />
        <Marcos items={milestoneItems} />
      </div>
      <Base movement={cur.base.movement} known={cur.base.known} points={series?.active || []} running={running} monthName={shownName} person={Boolean(person)} />
      <div className={DUAS}>
        <QuemVence renewal={cur.renewal} running={running} monthName={shownName} delta={d(cur.renewal.rate, cmp?.renewal.rate, 'pp')} personFirst={personFirst} />
        <PorQueSaem cancels={cur.base.cancels} wont={cur.renewal.wontReasons} person={Boolean(person)} />
      </div>
    </>
  );
}

export function OperacionalGestao(props) {
  const { barra, avisos, loading, painel } = useOperacional(props);
  return <PainelDaGestao titulo="Operacional" assunto="roxo" barra={barra} avisos={avisos} loading={loading}><Corpo {...painel} /></PainelDaGestao>;
}
