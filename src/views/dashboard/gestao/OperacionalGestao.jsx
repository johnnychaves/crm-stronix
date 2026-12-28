// Operacional da STRONIX Gestão, no visual novo: um quadro por assunto, só com o
// número e um desenho, e o detalhe na gaveta (Johnny, 28/12/2026: "Muita coisa
// escrita na visão geral, quero um novo, mais minimalista"). Os números são os
// da DashboardOperacionalView do Stronilead: as duas usam o useOperacional.
import { CircleCheckBig, Clock, MessageCircle, RefreshCw, Target, Trophy, Users, UserRoundX } from 'lucide-react';
import { useOperacional } from '../../../hooks/useOperacional.js';
import { fmtNum } from '../../../lib/format.js';
import { TASK_ROWS } from '../../../lib/operacional/routine.js';
import { textoDaMeta, textoDaProspeccao, topoDoOperacional } from '../../../lib/operacional/topo.js';
import { META_HELP, PROSP_HELP } from '../OperacionalGoalsHero.jsx';
import { comTom } from './comTom.js';
import {
  Anel, Base, DetalheDaMeta, LegendaDaMeta, LegendaDaProspeccao, LinhasDaMeta, LinhasDaProspeccao, Marcos, PorQueSaem, QuemVence, Tarefas,
} from './OperacionalDetalhes.jsx';
import { PainelDaGestao } from './PainelDaGestao.jsx';
import { Fatias, MiniColunas, MiniLinha, Numeros, Quadro, TRES, Variacao } from './pecas.jsx';

const Meta = ({ valor, delta, children }) => (
  <>
    <p className="mt-3 flex items-baseline gap-3"><span className="text-[34px] leading-10 font-bold tracking-[-.03em] tabular-nums">{valor}</span><Variacao delta={comTom(delta)} className="ml-auto" /></p>
    {children && <div className="mt-4">{children}</div>}
  </>
);

function Corpo({ cur, cmp, series, team, compareOn, shownName, cmpName, person, personName, milestoneItems, onPick }) {
  const { running, axis, rows, meta, prosp, tape, personFirst } = topoDoOperacional({ cur, cmp, team, compareOn, person, personName });
  const n = Object.fromEntries(tape.map((k) => [k.key, { label: k.label, ajuda: k.help, valor: k.value, sub: k.sub, delta: <Variacao delta={comTom(k.delta)} />, tom: k.tone === 'bad' ? 'grave' : null }]));
  const linhas = rows.length > 0 && axis.length > 0 ? { rows, axis, picked: person, onPick } : null;
  const alvo = textoDaProspeccao(prosp, running);
  const contagem = cur.renewal?.counts || {};
  const doMes = { running, monthName: shownName };
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-1 gap-2.5 @4xl:grid-cols-2">
        <Quadro
          titulo="Meta diária" icone={Trophy} assunto="roxo"
          detalhe={<DetalheDaMeta titulo="Meta diária" ajuda={META_HELP} texto={textoDaMeta(meta)} delta={meta?.delta} cmpName={cmpName} legenda={<LegendaDaMeta />}>{linhas && <LinhasDaMeta {...linhas} dias />}</DetalheDaMeta>}
        >
          <Meta valor={textoDaMeta(meta).valor} delta={meta?.delta}>{linhas && <LinhasDaMeta {...linhas} />}</Meta>
        </Quadro>
        <Quadro
          titulo="Prospecção" icone={Target} assunto="azul"
          detalhe={<DetalheDaMeta titulo="Meta de prospecção" ajuda={PROSP_HELP} texto={alvo} delta={alvo.desligada ? null : prosp?.delta} cmpName={cmpName} legenda={<LegendaDaProspeccao />}>{linhas && !alvo.desligada && <LinhasDaProspeccao {...linhas} dias />}</DetalheDaMeta>}
        >
          <Meta valor={alvo.valor} delta={alvo.desligada ? null : prosp?.delta}>{linhas && !alvo.desligada && <LinhasDaProspeccao {...linhas} />}</Meta>
        </Quadro>
      </div>
      <div className={TRES}>
        <Quadro
          titulo="Clientes ativos" icone={Users} assunto="roxo" valor={n.active.valor} delta={n.active.delta}
          desenho={<MiniLinha valores={(series?.active || []).map((p) => p.value)} />}
          detalhe={<><Numeros titulo="Clientes ativos" numeros={[n.active]} /><Base movement={cur.base.movement} known={cur.base.known} points={series?.active || []} {...doMes} person={Boolean(person)} /></>}
        />
        <Quadro
          titulo="Renovação" icone={RefreshCw} assunto="ciano" valor={n.renew.valor} delta={n.renew.delta}
          desenho={<Fatias partes={[{ n: contagem.renew, assunto: 'tranquilo' }, { n: contagem.wont, assunto: 'atencao' }, { n: contagem.lapsed, assunto: 'grave' }, { n: contagem.pending, assunto: 'neutro' }]} />}
          detalhe={<><Numeros titulo="Taxa de renovação" numeros={[n.renew]} /><QuemVence renewal={cur.renewal} {...doMes} personFirst={personFirst} /></>}
        />
        <Quadro
          titulo="Tarefas" icone={CircleCheckBig} assunto="azul" valor={n.tasks.valor} delta={n.tasks.delta}
          desenho={cur.tasks && <MiniColunas valores={TASK_ROWS.map((r) => cur.tasks[r.id])} />}
          detalhe={<Tarefas tasks={cur.tasks} compareTasks={cmp?.tasks} cmpName={compareOn ? cmpName : null} running={running} shownName={shownName} />}
        />
        <Quadro titulo="Contatos de renovação" icone={MessageCircle} assunto="laranja" detalhe={<Marcos items={milestoneItems} />}>
          <ul className="mt-4 grid grid-cols-3 gap-4">
            {(milestoneItems || []).map((m) => (
              <li key={m.days} data-assunto={m.pct != null && m.pct < 70 ? 'atencao' : 'roxo'} className="text-center">
                <Anel pct={m.pct} className="max-w-[72px]" /><span className="mt-1.5 block text-[13px] leading-[18px] text-muted-foreground">{`${m.days} dias`}</span>
              </li>
            ))}
          </ul>
        </Quadro>
        <Quadro
          titulo="Cancelados" icone={UserRoundX} assunto="grave" valor={fmtNum(cur.base.cancels?.total || 0)}
          desenho={<Fatias partes={(cur.base.cancels?.items || []).map((it) => ({ n: it.count }))} />}
          detalhe={<PorQueSaem cancels={cur.base.cancels} wont={cur.renewal.wontReasons} person={Boolean(person)} />}
        />
        <Quadro titulo={running ? 'Atrasados agora' : 'Atrasados'} icone={Clock} assunto="grave" valor={n.late.valor} tom={n.late.tom} detalhe={<Numeros titulo="Atrasados" numeros={[n.late]} />} />
      </div>
    </div>
  );
}

export function OperacionalGestao(props) {
  const { barra, avisos, loading, painel } = useOperacional(props);
  return <PainelDaGestao titulo="Operacional" assunto="roxo" barra={barra} avisos={avisos} loading={loading}><Corpo {...painel} /></PainelDaGestao>;
}
