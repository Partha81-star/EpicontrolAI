import { INTERVENTIONS, policyLabel } from '../../lib/epi';
import { fmtCount, fmtMoney, fmtPct } from '../../lib/format';

/** Consecutive day ranges where `on(day)` is true. */
function runs(n, on) {
  const out = [];
  let start = null;
  for (let d = 0; d < n; d++) {
    if (on(d) && start == null) start = d;
    if (!on(d) && start != null) { out.push([start, d - 1]); start = null; }
  }
  if (start != null) out.push([start, n - 1]);
  return out;
}

function explain(dec) {
  const { chosen, doNothing, runnerUp } = dec;
  const parts = [];
  parts.push(`${fmtPct(dec.infectedShare)} of people infected, ICU at ${Math.round(dec.icuPct)}% of capacity.`);
  if (doNothing && chosen.idx !== 0) {
    parts.push(`Over the next six weeks the planner projected ${fmtCount(chosen.deaths)} deaths with this policy against ${fmtCount(doNothing.deaths)} with no measures.`);
  } else if (chosen.idx === 0) {
    parts.push(`Over the next six weeks, measures would cost more than they save (${fmtCount(chosen.deaths)} projected deaths without them), so it holds off.`);
  }
  if (runnerUp) parts.push(`Next best: ${policyLabel(runnerUp.policy).toLowerCase()}.`);
  return parts.join(' ');
}

export default function AiPanel({ run, day }) {
  const n = run.series.policy.length;
  const shown = day ?? n - 1;
  const visible = run.decisions.filter(d => d.day <= shown);

  return (
    <section className="panel" aria-labelledby="ai-title">
      <div className="panel-head">
        <h2 id="ai-title">What the AI planner did</h2>
        <p>{run.decisions.length} {run.decisions.length === 1 ? 'decision' : 'decisions'}, re-planned every 7 days</p>
      </div>

      <div className="gantt" role="img" aria-label="Timeline of which measures the AI planner had in force on each day">
        {INTERVENTIONS.map(iv => (
          <div key={iv.key} style={{ display: 'contents' }}>
            <span className="gantt-label">{iv.label}</span>
            <div className="gantt-track">
              {runs(n, d => !!run.series.policy[d]?.[iv.key]).map(([a, b]) => (
                <span key={a} className="gantt-bar" style={{ left: `${(a / n) * 100}%`, width: `${((b - a + 1) / n) * 100}%`, background: 'rgba(230,240,241,0.78)' }} />
              ))}
              <span className="gantt-cursor" style={{ left: `${(shown / (n - 1)) * 100}%` }} />
            </div>
          </div>
        ))}
        <div className="gantt-axis"><span>Day 0</span><span>Day {Math.round((n - 1) / 2)}</span><span>Day {n - 1}</span></div>
      </div>

      <ol className="decisions">
        {visible.map(d => (
          <li key={d.day} className="decision">
            <div className="decision-day">Day<b className="num">{d.day}</b></div>
            <div>
              <h4>{d.label}</h4>
              <p>{explain(d)}</p>
              <div className="why">
                <span className="num">Projected deaths, 6 weeks: {fmtCount(d.chosen.deaths)}</span>
                {d.doNothing && <span className="num">With no measures: {fmtCount(d.doNothing.deaths)}</span>}
                <span className="num">Projected cost: {fmtMoney(d.chosen.cost)}</span>
              </div>
            </div>
          </li>
        ))}
        {visible.length === 0 && <li className="decision"><div /><p className="small muted">Press play to watch the planner make its first decision.</p></li>}
      </ol>
    </section>
  );
}
