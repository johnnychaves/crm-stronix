// CRM da STRONIX Gestão, no visual novo: um quadro por assunto, só com o número e
// um desenho, e o detalhe na gaveta. Os números são os da DashboardCrmView do
// Stronilead: as duas usam o usePainelCrm.
import { CalendarCheck, Filter, GraduationCap, Hourglass, Inbox, ThumbsDown, Timer, UserPlus, UsersRound } from 'lucide-react';
import { usePainelCrm } from '../../../hooks/usePainelCrm.js';
import { fmtNum } from '../../../lib/format.js';
import { stageBottleneck, stuckOf } from '../../../lib/crm/bottleneck.js';
import { passosDaSafra, pctText, valuesOf } from '../../../lib/crm/faixas.js';
import { fmtDuration } from '../../../lib/crm/format.js';
import { crmDelta } from '../../../lib/crm/metrics.js';
import { STAGE_TRACKING_MONTH } from '../../../lib/crm/scope.js';
import { channelRead, safraNote, summaryItems } from '../../../lib/crm/texts.js';
import { Vazio } from '../../financeiro/pecas.jsx';
import { comTom } from './comTom.js';
import {
  CarteiraAgora, DiasAteMatricula, OndeTravam, Origem, Perdas, Pessoas, PrimeiraResposta, PrimeiroContato, Professores, Safra,
} from './CrmDetalhes.jsx';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Explica, Fatias, Gente, MiniColunas, Numeros, Quadro, TRES, Variacao, VariacaoCheia } from './pecas.jsx';

// As etapas empilhadas, cada uma com quem avançou, se perdeu e parou.
function MiniEtapas({ rows }) {
  const maior = Math.max(1, ...rows.map((r) => r.entered));
  return (
    <span className="flex w-full flex-col gap-1.5">
      {rows.slice(0, 5).map((r) => (
        <span key={r.name} className="flex h-1.5 gap-[2px]" style={{ width: `${Math.max(6, (r.entered / maior) * 100)}%` }}>
          {[[r.advanced, 'tranquilo'], [r.lost, 'grave'], [stuckOf(r), 'atencao']].map(([n, a]) => n > 0 && <i key={a} data-assunto={a} className="bg-assunto first:rounded-l-full last:rounded-r-full" style={{ flexGrow: n }} />)}
        </span>
      ))}
    </span>
  );
}

function Corpo({ cur, cmp, series, team, compareOn, shownName, cmpName, person, personName, funnelId, funnelName, onPick, onClear }) {
  const mudou = (de, kind) => (compareOn ? crmDelta(de(cur), cmp ? de(cmp) : null, { kind }) : null);
  const n = Object.fromEntries(summaryItems({ cur, cmp, series, compareOn, shownName }).map((k) => [k.key, {
    key: k.key, label: k.flag ? `${k.label} (${k.flag})` : k.label, ajuda: k.help, valor: k.value, sub: k.sub, delta: <Variacao delta={comTom(k.delta)} />,
  }]));
  const nota = safraNote({ enroll: cur.enroll, fromCohort: cur.fromCohort, conv: cur.cohort?.conv ?? null, monthName: shownName });
  const daSafra = mudou((m) => m.cohort?.conv ?? null, 'pp');
  const passos = passosDaSafra(cur.cohort);
  // Sem fonte ainda, ou com o mês que falhou, o meio da tela vira um aviso.
  const semNumeros = !cur.hasSource || cur.failed;
  const etapas = cur.passage?.rows || [];
  const gargalo = funnelId && cur.stageBase ? stageBottleneck(etapas) : null;
  const espera = mudou((m) => m.firstContact?.median ?? null, 'min');
  const fc = cur.firstContact;
  const agora = cur.running ? cur.now : null;
  const pessoas = (team?.rows || []).map(({ user, m }) => ({ id: user.id, nome: user.name || 'Sem nome', valor: pctText(valuesOf(m).conv) }));
  const profs = cur.professors?.rows || [];
  return (
    <div className="flex flex-col gap-2.5">
      <Quadro titulo="Conversão da safra" icone={Filter} assunto="azul" detalhe={<div><Safra cohort={cur.cohort} monthName={shownName} delta={daSafra} cmpName={cmpName} />{nota && <Explica>{nota}</Explica>}</div>}>
        <div className="mt-3 grid grid-cols-1 items-center gap-x-12 gap-y-5 @4xl:grid-cols-[auto_minmax(0,1fr)]">
          <div className="@4xl:min-w-52">
            <p className="text-[clamp(30px,5cqw,40px)] leading-tight font-bold tracking-[-.03em] tabular-nums">{pctText(cur.cohort?.leads > 0 ? cur.cohort.conv : null)}</p>
            <p className="mt-1"><VariacaoCheia delta={daSafra} nome={cmpName} /></p>
          </div>
          {passos.length > 0 && (
            <ol className="flex flex-col gap-2.5">
              {passos.map((s) => (
                <li key={s.name} className="grid grid-cols-[104px_minmax(0,1fr)_36px] items-center gap-x-3 text-[14px] leading-5">
                  <span className="text-muted-foreground">{s.name}</span>
                  <span className="h-2.5 rounded-full bg-foreground/[.07]"><i aria-hidden="true" data-assunto={s.green ? 'tranquilo' : 'azul'} className="block h-full rounded-full bg-assunto" style={{ width: `${Math.max(s.width, 2)}%` }} /></span>
                  <b className="text-right text-[15px] font-semibold tabular-nums">{fmtNum(s.count)}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
      </Quadro>
      {semNumeros && (
        <Vazio titulo={cur.failed ? `Os números de ${shownName} não carregaram` : `Carregando os números de ${shownName}`}>
          {cur.failed ? 'Origem, funil, pessoas e velocidade voltam quando o mês carregar. Recarregue a página para tentar de novo.' : 'Os quadros aparecem assim que os dados chegarem.'}
        </Vazio>
      )}
      <div className={TRES}>
        {!semNumeros && (
          <>
            <Quadro
              titulo="Leads novos" icone={UserPlus} assunto="azul" valor={n.leads.valor} delta={n.leads.delta} desenho={<Fatias partes={(cur.channels || []).map((c) => ({ n: c.leads }))} />}
              detalhe={<><Numeros titulo="Leads novos" numeros={[n.leads]} /><Origem rows={cur.channels} leitura={channelRead(cur)} /></>}
            />
            <Quadro
              titulo="Agendamentos" icone={CalendarCheck} assunto="roxo" valor={n.appts.valor} unidade={cur.appts?.rate != null && `${cur.appts.rate}% vieram`} delta={n.appts.delta}
              desenho={<Fatias partes={[{ n: cur.appts?.came, assunto: 'tranquilo' }, { n: cur.appts?.missed, assunto: 'grave' }, { n: cur.appts?.pending, assunto: 'neutro' }]} />}
              detalhe={<Numeros titulo="Agendamentos" numeros={[n.appts, n.attend]} />}
            />
            <Quadro
              titulo="Matrículas" icone={GraduationCap} assunto="laranja" valor={n.enroll.valor} delta={n.enroll.delta}
              desenho={cur.daysToEnroll?.total > 0 && <MiniColunas valores={cur.daysToEnroll.buckets} forte={(i) => i <= 2} />}
              detalhe={<><Numeros titulo="Matrículas" numeros={[n.enroll]} /><DiasAteMatricula dte={cur.daysToEnroll} delta={mudou((m) => m.daysToEnroll?.median ?? null, 'days')} /></>}
            />
            <Quadro
              titulo="Onde os leads travam" icone={Hourglass} assunto="atencao" valor={gargalo?.name || '—'} unidade={!funnelId ? 'escolha um funil' : gargalo && `${gargalo.advancePct}% avançam`}
              desenho={funnelId && cur.stageBase && <MiniEtapas rows={etapas} />}
              detalhe={(
                <OndeTravam
                  passage={cur.passage} nowRows={cur.now?.rows || null} needFunnel={!funnelId} hasBase={cur.stageBase} funnelName={funnelName} monthName={shownName}
                  academyMedian={Boolean(person)} since={cur.monthKey === STAGE_TRACKING_MONTH ? '14 de setembro' : null}
                />
              )}
            />
            <Quadro
              titulo="Primeiro contato" icone={Timer} assunto="ciano" valor={fmtDuration(fc?.median)} delta={<Variacao delta={comTom(espera, true)} />}
              desenho={fc?.total > 0 && <Fatias partes={[{ n: fc.h1, assunto: 'tranquilo' }, { n: fc.h24, assunto: 'atencao' }, { n: fc.over, assunto: 'grave' }, { n: fc.none, assunto: 'neutro' }]} />}
              detalhe={<><PrimeiroContato fc={fc} delta={espera} /><PrimeiraResposta fr={cur.firstReply} todosOsFunis={Boolean(funnelId)} personName={person ? personName : null} /></>}
            />
            <Quadro
              titulo="Perdas" icone={ThumbsDown} assunto="grave" valor={fmtNum(cur.losses?.total || 0)} desenho={<Fatias partes={(cur.losses?.reasons || []).map((r) => ({ n: r.count }))} />}
              detalhe={<Perdas losses={cur.losses} lossStages={cur.lossStages} stageBase={cur.stageBase} monthName={shownName} />}
            />
          </>
        )}
        <Quadro
          titulo="Em jogo agora" icone={Inbox} assunto="azul" valor={agora ? fmtNum(agora.total) : '—'}
          unidade={agora ? agora.noNext > 0 && <span className="text-grave-texto">{`${fmtNum(agora.noNext)} sem próximo contato`}</span> : 'só no mês atual'}
          desenho={agora && <Fatias partes={agora.rows.map((r) => ({ n: r.count }))} />}
          detalhe={agora ? <CarteiraAgora now={agora} funnelName={funnelId ? funnelName : null} personName={person ? personName : null} /> : (
            <Vazio titulo="A carteira agora só existe no mês em andamento">{`É um retrato deste instante, não um número de ${shownName}. Em mês fechado, o que interessa da mesma turma de leads está no desfecho da safra, no primeiro quadro.`}</Vazio>
          )}
        />
        {!semNumeros && (
          <>
            <Quadro
              titulo="Conversão por pessoa" icone={UsersRound} assunto="azul"
              detalhe={(fecha) => <Pessoas rows={team?.rows} others={team?.others} person={person} personName={personName} onPick={(id) => { fecha(); onPick(id); }} onClear={() => { fecha(); onClear(); }} />}
            >
              <Gente pessoas={pessoas.slice(0, 4)} />
            </Quadro>
            <Quadro titulo="Professores" icone={GraduationCap} assunto="roxo" detalhe={<Professores professors={cur.professors} monthName={shownName} recortada={Boolean(person || funnelId)} />}>
              {profs.length > 0 ? <Gente pessoas={profs.slice(0, 4).map((p) => ({ id: p.id, nome: p.name, valor: pctText(p.conv) }))} /> : <p className="mt-3 text-[14px] text-muted-foreground">Nenhuma aula no mês.</p>}
            </Quadro>
          </>
        )}
      </div>
    </div>
  );
}

export function CrmGestao(props) {
  const { barra, avisos, loading, painel } = usePainelCrm(props);
  return <PainelDaGestao titulo="CRM" assunto="azul" barra={barra} avisos={avisos} loading={loading}><Corpo {...painel} /></PainelDaGestao>;
}
