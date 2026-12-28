// CRM da STRONIX Gestão, no visual novo. Os números e as frases são os da
// DashboardCrmView do Stronilead: as duas telas usam o usePainelCrm e as contas
// de src/lib/crm/.
import { CalendarCheck, CalendarDays, GraduationCap, UserPlus } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { usePainelCrm } from '../../../hooks/usePainelCrm.js';
import { fmtNum } from '../../../lib/format.js';
import { roleLabel } from '../../../lib/acesso.js';
import { stageBottleneck, stuckOf } from '../../../lib/crm/bottleneck.js';
import { DAYS_BUCKETS } from '../../../lib/crm/cohort.js';
import {
  bottleneckSentence, daysRead, dicaDaEtapa, dicaDoCanal, dicaDoProfessor, FC_HELP, FC_READ, FR_HELP, leituraDaCarteira, leituraDosProfessores,
  linhaDoProfessor, mobileLine, modalidadesDoProfessor, numText, OUTROS_FRASE, passosDaSafra, pctText, PESSOAS_LEITURA, rowLabel, SAFRA_HELP, STUCK_HELP, valuesOf,
} from '../../../lib/crm/faixas.js';
import { fmtDays, fmtDuration, plural } from '../../../lib/crm/format.js';
import { crmDelta } from '../../../lib/crm/metrics.js';
import { STAGE_TRACKING_MONTH } from '../../../lib/crm/scope.js';
import { pct } from '../../../lib/crm/stats.js';
import { channelRead, safraNote, summaryItems } from '../../../lib/crm/texts.js';
import { Button } from '../../../components/gestao/button.jsx';
import { CAIXA, FOCO, NOTA, SO_LARGO, TD, TH } from '../../financeiro/aparencia.js';
import { Alerta, Foto, Selo, Vazio } from '../../financeiro/pecas.jsx';
import { comTom } from './comTom.js';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Ajuda, DUAS, Legenda, LinhaDaBarra, Marca, Parte, Quadros, Variacao, VariacaoCheia } from './pecas.jsx';

const parteDe = (v, total) => (total > 0 ? Math.round(((v || 0) / total) * 100) : 0);
const Leitura = ({ children }) => (children ? <p className="mt-3 text-[13px] leading-[18px] text-pretty text-muted-foreground">{children}</p> : null);

// Uma barra partida: { nome, n, assunto, className, dica }. O nome e o número de
// cada parte ficam na legenda de quem usa.
function BarraPartida({ partes, className }) {
  const total = partes.reduce((a, p) => a + p.n, 0);
  return (
    <div className={cn('flex h-3 gap-[2px]', className)}>
      {partes.filter((p) => p.n > 0).map((p) => (
        <Marca key={p.nome} dica={p.dica} assunto={p.assunto} className={cn('block h-full min-w-1.5 first:rounded-l-full last:rounded-r-full', p.className)} style={{ width: `${(p.n / total) * 100}%` }} />
      ))}
    </div>
  );
}

// ---------- A conversão da turma do mês ----------
function Safra({ cohort, monthName, delta, cmpName }) {
  const leads = cohort?.leads || 0;
  const passos = passosDaSafra(cohort);
  const total = Math.max(1, (cohort?.enrolled || 0) + (cohort?.open || 0) + (cohort?.lost || 0));
  const fim = [
    { nome: 'matricularam', um: 'matriculou', n: cohort?.enrolled || 0, assunto: 'tranquilo' },
    { nome: 'em jogo', um: 'em jogo', n: cohort?.open || 0, assunto: 'azul' },
    { nome: 'perdidos', um: 'perdido', n: cohort?.lost || 0, assunto: 'grave' },
  ].map((o) => { const palavra = o.n === 1 ? o.um : o.nome; return { ...o, palavra, dica: `${fmtNum(o.n)} ${palavra} de ${fmtNum(total)} leads da safra` }; });
  return (
    <section data-assunto="neutro" aria-label="Conversão da safra" className={cn(CAIXA, 'grid grid-cols-1 items-center gap-x-10 gap-y-6 p-5 @2xl:p-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]')}>
      <div>
        <p className="flex items-center gap-1.5 text-[15px] text-muted-foreground">{`Conversão da safra de ${monthName}`}<Ajuda de="Conversão da safra">{SAFRA_HELP}</Ajuda></p>
        <p className="mt-1 text-[clamp(30px,5cqw,40px)] leading-tight font-bold tracking-[-.03em] tabular-nums">{leads > 0 && cohort.conv != null ? `${cohort.conv}%` : '—'}</p>
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[14px]">
          <VariacaoCheia delta={delta} nome={cmpName} />
          {leads > 0 && <span className="tabular-nums">{`${fmtNum(cohort.enrolled)} de ${fmtNum(leads)} leads`}</span>}
        </p>
        <p className="mt-3 max-w-[44ch] text-[13px] leading-[18px] text-muted-foreground">
          {leads > 0
            ? `Safra é a turma de leads que entrou no mês. Ela continua viva: ${fmtNum(cohort.open)} ${cohort.open === 1 ? 'segue' : 'seguem'} em jogo.`
            : 'Nenhum lead cadastrado neste mês.'}
        </p>
      </div>
      {leads > 0 && (
        <div>
          <ol className="flex flex-col gap-3">
            {passos.map((s) => (
              <li key={s.name} className="grid grid-cols-[104px_minmax(0,1fr)_40px] items-center gap-x-3 text-[14px] leading-5">
                <span>{s.name}</span>
                <span className="flex h-2.5 rounded-full bg-foreground/[.07]">
                  <Marca dica={`${s.name}: ${fmtNum(s.count)} (${s.width}% da safra)`} assunto={s.green ? 'tranquilo' : 'azul'} className="block h-full rounded-full" style={{ width: `${Math.max(s.width, 2)}%` }} />
                </span>
                <b className="text-right text-[15px] font-semibold tabular-nums">{fmtNum(s.count)}</b>
                {s.hint && <span className="col-start-2 col-end-4 mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{s.hint}</span>}
              </li>
            ))}
          </ol>
          <BarraPartida partes={fim} className="mt-5 h-2" />
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{fim.map((o) => <Legenda key={o.nome} assunto={o.assunto}>{`${fmtNum(o.n)} ${o.palavra}`}</Legenda>)}</p>
        </div>
      )}
    </section>
  );
}

// ---------- Onde os leads travam ----------
const CAMINHOS = [
  { key: 'advanced', assunto: 'tranquilo', nome: 'avançaram para a próxima etapa' },
  { key: 'lost', assunto: 'grave', nome: 'foram perdidos' },
  { key: 'stuck', assunto: 'atencao', nome: 'entraram e ainda não saíram' },
];

function OndeTravam({ passage, nowRows, needFunnel, hasBase, funnelName, monthName, since, academyMedian }) {
  const rows = passage?.rows || [];
  const nota = needFunnel
    ? 'Escolha um funil para ver em qual etapa os leads travam.'
    : `Funil ${funnelName}. Dos leads que entraram em cada etapa ${since ? `desde ${since}` : `em ${monthName}`}, quantos avançaram, quantos se perderam e quantos ainda estão parados nela.`;
  const vazio = needFunnel ? ['Escolha um funil para ver onde os leads travam', 'Cada funil tem as suas etapas, e etapa de funis diferentes não soma. Selecione um funil na barra de cima.']
    : !hasBase ? ['Esta análise começa em setembro de 2026', 'A troca de etapa passou a ser gravada em setembro de 2026. Antes disso não existe base para dizer quantos avançaram ou se perderam em cada etapa.']
      : !passage || rows.every((r) => r.entered === 0) ? ['Nenhuma troca de etapa gravada neste mês.'] : null;
  if (vazio) return <Parte titulo="Onde os leads travam" ajuda={STUCK_HELP} nota={nota}><Vazio titulo={vazio[0]}>{vazio[1]}</Vazio></Parte>;

  const gargalo = stageBottleneck(rows);
  const agora = new Map((nowRows || []).map((r) => [r.name, r.count]));
  const maior = Math.max(1, ...rows.map((r) => r.entered));
  return (
    <Parte titulo="Onde os leads travam" ajuda={STUCK_HELP} nota={nota}>
      {gargalo ? (
        <Alerta assunto="atencao"><span><b className="font-semibold">{`O gargalo é ${gargalo.name}.`}</b>{` ${bottleneckSentence(gargalo, agora.get(gargalo.name))}`}</span></Alerta>
      ) : <p className={NOTA}>Nenhuma etapa se destaca como gargalo: a amostra é pequena ou todos os leads estão avançando.</p>}
      <table className="mt-4 w-full border-collapse">
        <caption className="sr-only">Onde os leads travam, por etapa</caption>
        <thead className="@max-3xl:sr-only">
          <tr>
            <th scope="col" className={TH}>Etapa</th>
            {['Avançaram', 'Perderam', 'Parados', 'Tempo na etapa', 'Agora'].map((t) => <th key={t} scope="col" className={cn(TH, SO_LARGO, 'text-right whitespace-nowrap')}>{t}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const parados = stuckOf(r);
            const avancou = parteDe(r.advanced, r.entered);
            const dica = dicaDaEtapa(r, parados);
            const n = { advanced: r.advanced, lost: r.lost, stuck: parados };
            const fila = agora.has(r.name) ? fmtNum(agora.get(r.name)) : '—';
            return (
              <tr key={r.name}>
                <th scope="row" className={cn(TD, 'w-full text-left font-normal')}>
                  <span className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{r.name}{gargalo?.name === r.name && <Selo tom="aberto">Gargalo</Selo>}</span>
                  <span className="mt-1.5 block" style={{ width: `${Math.max(parteDe(r.entered, maior), 6)}%` }}>
                    <BarraPartida className="h-2.5" partes={CAMINHOS.map((c) => ({ nome: c.key, n: n[c.key], assunto: c.assunto, dica }))} />
                  </span>
                  <span className="mt-1.5 block text-[13px] leading-[18px] text-muted-foreground tabular-nums @3xl:hidden">
                    {`${avancou}% avançaram · ${plural(r.lost, 'perdido', 'perdidos')} · ${plural(parados, 'parado', 'parados')} · ${fmtDuration(r.medianMin)} na etapa · ${fila} agora`}
                  </span>
                </th>
                <td className={cn(TD, SO_LARGO, 'text-right whitespace-nowrap tabular-nums')}><b className="block text-[15px] font-semibold">{`${avancou}%`}</b><span className="text-[13px] text-muted-foreground">{`${fmtNum(r.advanced)} de ${fmtNum(r.entered)}`}</span></td>
                <td className={cn(TD, SO_LARGO, 'text-right text-[15px] tabular-nums')}>{fmtNum(r.lost)}</td>
                <td className={cn(TD, SO_LARGO, 'text-right text-[15px] tabular-nums')}>{fmtNum(parados)}</td>
                <td className={cn(TD, SO_LARGO, 'text-right text-[15px] whitespace-nowrap tabular-nums')}>{fmtDuration(r.medianMin)}</td>
                <td className={cn(TD, SO_LARGO, 'text-right text-[15px] tabular-nums')}>{fila}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-[18px] text-muted-foreground">
        {CAMINHOS.map((c) => <Legenda key={c.key} assunto={c.assunto}>{c.nome}</Legenda>)}
        {academyMedian && <span>O tempo na etapa é a mediana da academia.</span>}
      </p>
    </Parte>
  );
}

// ---------- Origem ----------
function Origem({ rows, leitura }) {
  const lista = (rows || []).map((r) => ({ ...r, conv: pct(r.enrolled, r.leads) }));
  const maior = Math.max(1, ...lista.map((r) => r.leads));
  return (
    <Parte titulo="Canais de origem" nota="Pela origem do cadastro, em ordem de volume.">
      {lista.length === 0 ? <p className={NOTA}>Nenhum lead cadastrado neste mês.</p> : (
        <>
          <p className="flex gap-4 text-[13px] text-muted-foreground"><Legenda className="bg-assunto/30">leads</Legenda><Legenda>matricularam</Legenda></p>
          <ul className="mt-1">
            {lista.map((r) => (
              <li key={r.name} className="py-2.5 text-[15px] leading-5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{r.name}</span>
                  <span className="font-semibold whitespace-nowrap tabular-nums">{pctText(r.conv)}</span>
                </div>
                <div className="mt-1.5 flex h-2 rounded-full bg-foreground/[.07]">
                  {r.leads > 0 && (
                    <Marca dica={dicaDoCanal(r)} className="block h-full rounded-full bg-assunto/30" style={{ width: `${Math.max(2, parteDe(r.leads, maior))}%` }}>
                      {r.enrolled > 0 && <i className="block h-full rounded-full bg-assunto" style={{ width: `${parteDe(r.enrolled, r.leads)}%` }} />}
                    </Marca>
                  )}
                </div>
                <p className="mt-1.5 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{`${plural(r.leads, 'lead', 'leads')} · ${plural(r.enrolled, 'matriculou', 'matricularam')}`}</p>
              </li>
            ))}
          </ul>
          <Leitura>{leitura}</Leitura>
        </>
      )}
    </Parte>
  );
}

// ---------- Perdas ----------
function Perdas({ losses, lossStages, stageBase, monthName }) {
  const total = losses?.total || 0;
  const motivos = losses?.reasons || [];
  const etapas = lossStages || [];
  const maior = Math.max(1, ...motivos.map((r) => r.count));
  const maiorEtapa = Math.max(1, ...etapas.map((s) => s.count));
  const naEtapa = etapas.reduce((a, s) => a + s.count, 0);
  if (total === 0 || !motivos.length) {
    return (
      <Parte titulo="Perdas" nota="Nenhuma perda registrada.">
        <Vazio titulo="Nenhum lead perdido neste mês.">Ninguém marcou perda no período. Se o time descarta sem registrar o motivo, este quadro fica vazio mesmo com leads saindo do funil.</Vazio>
      </Parte>
    );
  }
  return (
    <Parte titulo="Perdas" nota={`${plural(total, 'lead perdido', 'leads perdidos')} em ${monthName}. O motivo mais comum é ${motivos[0].name}.`}>
      <ul className="-mt-2.5">
        {motivos.map((r) => (
          <LinhaDaBarra key={r.name} nome={r.name} largura={parteDe(r.count, maior)} assunto="neutro" dica={`${r.name}: ${fmtNum(r.count)} de ${fmtNum(total)} · ${pct(r.count, total)}%`}
            valor={<>{fmtNum(r.count)}<span className="ml-2 inline-block w-9 text-right text-[13px] font-normal text-muted-foreground">{`${pct(r.count, total)}%`}</span></>} />
        ))}
      </ul>
      <h3 className="mt-5 text-[15px] font-semibold">Etapa em que se perdeu</h3>
      {!stageBase ? <Leitura>{`A etapa da perda só existe a partir de setembro de 2026, quando o sistema passou a gravar a troca de etapa. Em ${monthName} os motivos estão completos, a etapa não tem base.`}</Leitura>
        : !etapas.length ? <Leitura>Nenhuma perda com etapa gravada neste mês.</Leitura> : (
          <ul>{etapas.map((s) => <LinhaDaBarra key={s.name} nome={s.name} valor={fmtNum(s.count)} largura={parteDe(s.count, maiorEtapa)} assunto="neutro" dica={`Perdidos na etapa ${s.name}: ${fmtNum(s.count)} de ${fmtNum(naEtapa)}`} />)}</ul>
        )}
    </Parte>
  );
}

// ---------- Conversão por pessoa ----------
const PESSOA = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 @3xl:grid-cols-[minmax(0,1fr)_56px_64px_72px_64px_150px_84px]';
const CEL = 'text-right text-[15px] tabular-nums @max-3xl:hidden';

function LinhaDaPessoa({ nome, sub, v, outros = false }) {
  return (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <Foto nome={nome} className={cn(outros && 'opacity-50')} />
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{nome}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground @max-3xl:hidden">{sub}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums @3xl:hidden">{mobileLine(v)}</span>
        </span>
      </span>
      <span className={CEL}>{numText(v.leads)}</span>
      <span className={CEL}>{numText(v.appts)}</span>
      <span className={CEL}>{pctText(v.attend)}</span>
      <span className={CEL}>{numText(v.enroll)}</span>
      <span className="flex items-center gap-3">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/[.07] @max-3xl:hidden"><i className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, v.conv || 0)}%` }} /></span>
        <span className="w-10 text-right text-[15px] font-semibold tabular-nums">{pctText(v.conv)}</span>
      </span>
      <span className={cn(CEL, 'whitespace-nowrap', v.fc != null && v.fc > 240 && 'text-grave-texto')}>{fmtDuration(v.fc)}</span>
    </>
  );
}

function Pessoas({ rows, others, person, personName, onPick, onClear }) {
  const o = others ? valuesOf(others) : null;
  const temOutros = Boolean(o) && ((o.leads || 0) > 0 || (o.appts || 0) > 0 || (o.enroll || 0) > 0);
  // O botão some com o clique: o foco vai para a linha de quem estava escolhido.
  const limpar = () => {
    const id = person;
    onClear();
    requestAnimationFrame(() => document.querySelector(`[data-pessoa="${CSS.escape(String(id))}"]`)?.focus());
  };
  return (
    <Parte
      titulo="Conversão por pessoa" nota={person ? personName : 'Clique numa linha para filtrar a tela por essa pessoa.'}
      acao={person && <Button variant="secondary" size="sm" className="pointer-coarse:h-11" onClick={limpar}>Ver a equipe toda</Button>}
    >
      <div aria-hidden="true" className={cn(PESSOA, 'border-b border-border px-3 pb-2 text-[13px] text-muted-foreground @max-3xl:hidden')}>
        <span>Pessoa</span>{['Leads', 'Agend.', 'Compar.', 'Matr.'].map((t) => <span key={t} className="text-right">{t}</span>)}<span>Conv. da safra</span><span className="text-right">1º contato</span>
      </div>
      <ul>
        {(rows || []).map(({ user, m }) => {
          const v = valuesOf(m);
          const nome = user.name || 'Sem nome';
          return (
            <li key={user.id} className="border-b border-border last:border-b-0">
              <button type="button" onClick={() => onPick(user.id)} data-pessoa={user.id} aria-label={rowLabel(nome, v)} aria-pressed={person === user.id}
                className={cn(PESSOA, 'my-0.5 w-full rounded-2xl px-3 py-2.5 text-left hover:bg-muted', person === user.id && 'bg-tinta', FOCO)}>
                <LinhaDaPessoa nome={nome} sub={roleLabel(user)} v={v} />
              </button>
            </li>
          );
        })}
        {temOutros && <li className={cn(PESSOA, 'px-3 py-3')}><LinhaDaPessoa nome="Outros" sub={OUTROS_FRASE} v={o} outros /></li>}
      </ul>
      <Leitura>{PESSOAS_LEITURA}</Leitura>
    </Parte>
  );
}

// ---------- Velocidade ----------
const Mediana = ({ valor, delta }) => (
  <p className="flex flex-wrap items-baseline gap-x-2">
    <span className="text-[24px] leading-8 font-semibold tracking-tight tabular-nums">{valor}</span>
    <span className="text-[14px] text-muted-foreground">de mediana</span>
    <span className="ml-auto"><Variacao delta={comTom(delta, true)} /></span>
  </p>
);

function PrimeiroContato({ fc, delta }) {
  const total = fc?.total || 0;
  const faixas = total ? [
    { nome: 'Até 1 hora', n: fc.h1, assunto: 'tranquilo' }, { nome: 'Até 24 horas', n: fc.h24, assunto: 'atencao' },
    { nome: 'Mais de 24 horas', n: fc.over, assunto: 'grave' }, { nome: 'Sem contato', n: fc.none, assunto: 'neutro' },
  ].map((b) => ({ ...b, dica: `${b.nome}: ${plural(b.n, 'lead', 'leads')} de ${fmtNum(total)} (${pct(b.n, total)}%)` })) : [];
  return (
    <Parte titulo="Tempo até o primeiro contato" ajuda={FC_HELP} nota="Do cadastro até a primeira interação da equipe.">
      {!total ? <p className={NOTA}>{fc == null ? 'Falta o mês seguinte ao do cadastro para medir o primeiro contato.' : 'Nenhum lead cadastrado neste mês.'}</p> : (
        <>
          <Mediana valor={fmtDuration(fc.median)} delta={delta} />
          <BarraPartida partes={faixas} className="mt-4" />
          <ul className="mt-3 text-[14px] leading-6">
            {faixas.map((b) => (
              <li key={b.nome} className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1"><Legenda assunto={b.assunto}>{b.nome}</Legenda></span>
                <b className="font-semibold tabular-nums">{fmtNum(b.n)}</b>
                <span className="w-10 text-right text-[13px] text-muted-foreground tabular-nums">{`${pct(b.n, total)}%`}</span>
              </li>
            ))}
          </ul>
          <Leitura>{FC_READ}</Leitura>
        </>
      )}
    </Parte>
  );
}

function DiasAteMatricula({ dte, delta }) {
  const total = dte?.total || 0;
  const n = dte?.buckets || [];
  const maior = Math.max(1, ...n);
  return (
    <Parte titulo="Dias até a matrícula" nota="Entre o cadastro do lead e a matrícula.">
      {!total ? <p className={NOTA}>Nenhuma matrícula neste mês.</p> : (
        <>
          <Mediana valor={fmtDays(dte.median)} delta={delta} />
          <ul className="mt-4 grid grid-cols-6 gap-x-2 text-center">
            {DAYS_BUCKETS.map((b, i) => (
              <li key={b.name} className="min-w-0">
                <span className="flex h-28 flex-col items-center justify-end gap-1 border-b border-border">
                  <span className={cn('text-[14px] leading-5 font-semibold tabular-nums', n[i] === 0 && 'text-muted-foreground')}>{fmtNum(n[i])}</span>
                  {n[i] > 0 && (
                    <Marca dica={`${b.name} dias entre cadastro e matrícula: ${fmtNum(n[i])} de ${plural(total, 'matrícula', 'matrículas')} (${pct(n[i], total)}%)`}
                      className={cn('block w-full max-w-9 rounded-t-[4px]', i > 2 && 'bg-assunto/40')} style={{ height: `${Math.max(3, Math.round((n[i] / maior) * 84))}px` }} />
                  )}
                </span>
                <span className="mt-1.5 block text-[12px] leading-4 whitespace-nowrap text-muted-foreground tabular-nums">{i === DAYS_BUCKETS.length - 1 ? b.name : `${b.name} d`}</span>
              </li>
            ))}
          </ul>
          <Leitura>{daysRead(n, total)}</Leitura>
        </>
      )}
    </Parte>
  );
}

// Só existe com conversa medida no mês, o que pede o Stronizap ligado.
function PrimeiraResposta({ fr, todosOsFunis, personName }) {
  if (!fr) return null;
  return (
    <Parte titulo="Tempo até a primeira resposta" ajuda={FR_HELP} nota={personName ? `No Stronizap, só as respostas dadas por ${personName}.` : 'No Stronizap, da primeira mensagem do lead no dia.'}>
      <Mediana valor={fmtDuration(fr.median)} />
      <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">{plural(fr.pairs, 'conversa medida', 'conversas medidas')}{todosOsFunis ? '. Vale para todos os funis.' : ''}</p>
      <ul className="mt-3 text-[14px] leading-7">
        {fr.people.map((p) => (
          <li key={p.id} className="flex items-baseline gap-3">
            <span className="min-w-0 flex-1 truncate">{p.name}</span><b className="font-semibold tabular-nums">{fmtDuration(p.median)}</b>
            <span className="w-24 text-right text-[13px] text-muted-foreground tabular-nums">{plural(p.pairs, 'conversa', 'conversas')}</span>
          </li>
        ))}
      </ul>
    </Parte>
  );
}

// ---------- A carteira de agora ----------
function CarteiraAgora({ now, funnelName, personName }) {
  const rows = now.rows || [];
  const total = now.total || 0;
  const maior = Math.max(1, ...rows.map((r) => r.count));
  const dica = (r) => `${!funnelName ? (r.id ? `Funil ${r.name}` : r.name) : `Etapa ${r.name}`}: ${plural(r.count, 'lead em jogo agora', 'leads em jogo agora')}`;
  return (
    <Parte titulo={funnelName ? 'Em jogo por etapa' : 'Em jogo por funil'} nota={`${plural(total, 'lead aberto agora', 'leads abertos agora')}${personName ? ` na carteira de ${personName}` : ''}.`}>
      <div data-assunto={now.noNext > 0 ? 'grave' : 'neutro'} className={cn(CAIXA, 'px-4 py-3.5')}>
        <h3 className="text-[15px] font-semibold">Sem próximo contato</h3>
        <p className="mt-0.5 flex items-baseline gap-2 tabular-nums"><b className={cn('text-[24px] leading-8 font-semibold tracking-tight', now.noNext > 0 && 'text-grave-texto')}>{fmtNum(now.noNext)}</b><span className="text-[14px] text-muted-foreground">{`de ${fmtNum(total)} em jogo`}</span></p>
        <p className="mt-1 text-[13px] leading-[18px] text-pretty text-muted-foreground">Leads em jogo sem data de próximo contato marcada. Ficam parados até alguém marcar o próximo contato. O lead novo que passou das 24 horas assim aparece como Atrasado na Meta Diária.</p>
      </div>
      {total === 0 ? <p className={cn(NOTA, 'mt-4')}>Nenhum lead em jogo agora.</p> : (
        <ul className="mt-2">{rows.map((r) => <LinhaDaBarra key={r.id ?? r.name} nome={r.name} valor={fmtNum(r.count)} largura={parteDe(r.count, maior)} dica={dica(r)} />)}</ul>
      )}
      <Leitura>{leituraDaCarteira(funnelName)}</Leitura>
    </Parte>
  );
}

// ---------- Professores ----------
function Professores({ professors, monthName, recortada }) {
  const solo = professors?.solo || null;
  const todos = solo ? [...(professors?.rows || []), solo] : professors?.rows || [];
  const done = professors?.done || 0;
  return (
    <Parte titulo="Aulas experimentais por professor" nota={`${plural(done, 'aula realizada', 'aulas realizadas')} em ${monthName}.`} acao={recortada && <Selo tom="cinza">Academia inteira</Selo>}>
      {todos.length === 0 ? <p className={NOTA}>Nenhuma aula experimental realizada neste mês.</p> : (
        <table className="w-full border-collapse">
          <caption className="sr-only">Aulas experimentais por professor</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(TH, 'pt-0')}>Professor</th>
              <th scope="col" className={cn(TH, 'pt-0 text-right @max-md:hidden')}>Realizadas</th>
              <th scope="col" className={cn(TH, 'pt-0 text-right @max-md:hidden')}>Faltas</th>
              <th scope="col" className={cn(TH, 'pt-0 text-right')}>Matrícula</th>
            </tr>
          </thead>
          <tbody>
            {todos.map((p) => (
              <tr key={p.id || 'solo'}>
                <th scope="row" className={cn(TD, 'w-full text-left font-normal')}>
                  <span className="flex items-center gap-3">
                    <Foto nome={p.name} className={cn('@max-md:hidden', p.solo && 'opacity-50')} />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold">{p.name}</span>
                      <span className="block text-[13px] leading-[18px] text-muted-foreground @max-md:hidden">{modalidadesDoProfessor(p)}</span>
                      <span className="block text-[13px] leading-[18px] text-muted-foreground @md:hidden">{linhaDoProfessor(p)}</span>
                    </span>
                  </span>
                </th>
                <td className={cn(TD, 'text-right text-[15px] tabular-nums @max-md:hidden')}>{fmtNum(p.done)}</td>
                <td className={cn(TD, 'text-right text-[15px] tabular-nums @max-md:hidden')}>{fmtNum(p.missed)}</td>
                <td className={cn(TD, 'min-w-20 text-right')}>
                  <span className="block text-[15px] font-semibold tabular-nums">{pctText(p.conv)}</span>
                  <span className="mt-1 flex h-1.5 rounded-full bg-foreground/[.07]">
                    {p.conv > 0 && <Marca dica={dicaDoProfessor(p)} assunto={p.solo ? 'neutro' : undefined} className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(3, p.conv))}%` }} />}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {todos.length > 0 && <Leitura>{leituraDosProfessores(done)}</Leitura>}
    </Parte>
  );
}

const ICONES = {
  leads: { icone: UserPlus, assunto: 'azul' }, appts: { icone: CalendarDays, assunto: 'roxo' },
  attend: { icone: CalendarCheck, assunto: 'ciano' }, enroll: { icone: GraduationCap, assunto: 'laranja' },
};

function Corpo({ cur, cmp, series, team, compareOn, shownName, cmpName, person, personName, funnelId, funnelName, onPick, onClear }) {
  const mudou = (de, kind) => (compareOn ? crmDelta(de(cur), cmp ? de(cmp) : null, { kind }) : null);
  // A conversão mora no quadro de cima; aqui ficam os outros quatro.
  const quadros = summaryItems({ cur, cmp, series, compareOn, shownName }).filter((k) => k.key !== 'conv').map((k) => ({
    key: k.key, label: k.flag ? `${k.label} (${k.flag})` : k.label, ajuda: k.help, valor: k.value, sub: k.sub, delta: <Variacao delta={comTom(k.delta)} />, ...ICONES[k.key],
  }));
  const nota = safraNote({ enroll: cur.enroll, fromCohort: cur.fromCohort, conv: cur.cohort?.conv ?? null, monthName: shownName });
  // Sem fonte ainda, ou com o mês que falhou, o meio da tela vira um aviso.
  const semNumeros = !cur.hasSource || cur.failed;
  return (
    <>
      <div className="flex flex-col gap-2.5">
        <Safra cohort={cur.cohort} monthName={shownName} delta={mudou((m) => m.cohort?.conv ?? null, 'pp')} cmpName={cmpName} />
        <Quadros numeros={quadros} />
        {nota && <p className="px-1 pt-1 text-[14px] leading-5 text-pretty text-muted-foreground">{nota}</p>}
      </div>
      {semNumeros ? (
        <Vazio titulo={cur.failed ? `Os números de ${shownName} não carregaram` : `Carregando os números de ${shownName}`}>
          {cur.failed ? 'Origem, funil, pessoas e velocidade voltam quando o mês carregar. Recarregue a página para tentar de novo.' : 'Os quadros aparecem assim que os dados chegarem.'}
        </Vazio>
      ) : (
        <>
          <OndeTravam
            passage={cur.passage} nowRows={cur.now?.rows || null} needFunnel={!funnelId} hasBase={cur.stageBase} funnelName={funnelName} monthName={shownName}
            academyMedian={Boolean(person)} since={cur.monthKey === STAGE_TRACKING_MONTH ? '14 de setembro' : null}
          />
          <Pessoas rows={team?.rows} others={team?.others} person={person} personName={personName} onPick={onPick} onClear={onClear} />
          <div className={DUAS}>
            <Origem rows={cur.channels} leitura={channelRead(cur)} />
            <Perdas losses={cur.losses} lossStages={cur.lossStages} stageBase={cur.stageBase} monthName={shownName} />
          </div>
          <div className={DUAS}>
            <PrimeiroContato fc={cur.firstContact} delta={mudou((m) => m.firstContact?.median ?? null, 'min')} />
            <DiasAteMatricula dte={cur.daysToEnroll} delta={mudou((m) => m.daysToEnroll?.median ?? null, 'days')} />
            <PrimeiraResposta fr={cur.firstReply} todosOsFunis={Boolean(funnelId)} personName={person ? personName : null} />
          </div>
        </>
      )}
      <div className={DUAS}>
        {cur.running && cur.now ? <CarteiraAgora now={cur.now} funnelName={funnelId ? funnelName : null} personName={person ? personName : null} /> : (
          <Vazio titulo="A carteira agora só existe no mês em andamento">{`É um retrato deste instante, não um número de ${shownName}. Em mês fechado, o que interessa da mesma turma de leads está no desfecho da safra, lá em cima.`}</Vazio>
        )}
        {!semNumeros && <Professores professors={cur.professors} monthName={shownName} recortada={Boolean(person || funnelId)} />}
      </div>
    </>
  );
}

export function CrmGestao(props) {
  const { barra, avisos, loading, painel } = usePainelCrm(props);
  return <PainelDaGestao titulo="CRM" assunto="azul" barra={barra} avisos={avisos} loading={loading}><Corpo {...painel} /></PainelDaGestao>;
}
