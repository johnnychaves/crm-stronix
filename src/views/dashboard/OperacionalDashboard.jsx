// Corpo da tela Operacional, só apresentação (mockup D, "Duas metas",
// docs/superpowers/specs/mockups/2026-10-15-operacional-d-duas-metas.html):
// a Meta diária e a Meta de prospecção lado a lado no topo, por pessoa; a
// faixa de quatro números; tarefas e marcos; a base no mês; quem vence e por
// que saem. Recebe as métricas prontas de DashboardOperacionalView.
import { topoDoOperacional } from '../../lib/operacional/topo.js';
import { CrmTape } from './CrmTape.jsx';
import { OperacionalGoalsHero } from './OperacionalGoalsHero.jsx';
import { TasksBand, MilestonesBand, BaseBand, RenewalBand, ExitReasonsBand } from './OperacionalBands.jsx';

const TWO = 'grid grid-cols-1 items-stretch gap-5 xl:grid-cols-2';

// Props:
//   cur, cmp    metricsOf do mês exibido e do comparado (cmp null sem comparar)
//   series      { active } — clientes ativos nos últimos 6 meses
//   team        [{ user, m }] — uma linha por pessoa no topo
//   compareOn, shownName, cmpName, person, personName
//   milestoneItems  marcos (com placeholder enquanto carrega)
//   onPick      (id) => void
export function OperacionalDashboard({ cur, cmp, series, team, compareOn, shownName, cmpName, person, personName, milestoneItems, onPick }) {
  const { d, running, axis, rows, meta, prosp, tape, personFirst } = topoDoOperacional({ cur, cmp, team, compareOn, person, personName });

  return (
    <div className="flex flex-col gap-6 px-4 pb-8 pt-2 md:px-8">
      <OperacionalGoalsHero
        meta={meta}
        prosp={prosp}
        rows={rows}
        axis={axis}
        running={running}
        cmpName={cmpName}
        picked={person}
        onPick={onPick}
      />

      <CrmTape items={tape} />

      <div className={TWO}>
        <TasksBand tasks={cur.tasks} compareTasks={cmp?.tasks} cmpName={compareOn ? cmpName : null} running={running} shownName={shownName} />
        <MilestonesBand items={milestoneItems} />
      </div>

      <BaseBand
        movement={cur.base.movement}
        known={cur.base.known}
        series={series?.active}
        running={running}
        monthName={shownName}
        person={Boolean(person)}
      />

      <div className={TWO}>
        <RenewalBand
          renewal={cur.renewal}
          running={running}
          monthName={shownName}
          delta={d(cur.renewal.rate, cmp?.renewal.rate, 'pp')}
          personFirst={personFirst}
        />
        <ExitReasonsBand cancels={cur.base.cancels} wont={cur.renewal.wontReasons} person={Boolean(person)} />
      </div>
    </div>
  );
}
