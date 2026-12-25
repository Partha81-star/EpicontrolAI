import Range, { logScale } from '../Range';
import { PATHOGENS, INTERVENTIONS } from '../../lib/epi';
import { PLACES } from '../../lib/places';
import { fmtMoney, fmtPct, fmtPopulation } from '../../lib/format';

export const SCENARIOS = [
  {
    id: 'mumbai-none', label: 'COVID-19 reaches Mumbai, nobody acts',
    cfg: { pathogen: 'covid19', place: 'mumbai', days: 180, mode: 'manual', policy: {}, startDay: 0 },
  },
  {
    id: 'kerala', label: 'Kerala-style test and isolate in Kochi',
    cfg: { pathogen: 'covid19', place: 'kochi', days: 180, mode: 'manual', policy: { mask: true, isolate: true }, startDay: 0 },
  },
  {
    id: 'delhi-late', label: 'Delhi waits six weeks to act',
    cfg: { pathogen: 'covid19', place: 'delhi', days: 180, mode: 'manual', policy: { mask: true, school: true, isolate: true, vaccine: true }, startDay: 42 },
  },
  {
    id: 'measles', label: 'Measles in an unvaccinated town',
    cfg: { pathogen: 'measles', place: 'town', days: 90, mode: 'manual', policy: {}, startDay: 0 },
  },
  {
    id: 'nipah', label: 'Nipah spillover in Kozhikode',
    cfg: { pathogen: 'nipah', place: 'kozhikode', days: 90, mode: 'manual', policy: { isolate: true }, startDay: 0 },
  },
  {
    id: 'ai-pune', label: 'Let the AI planner run Pune',
    cfg: { pathogen: 'covid19', place: 'pune', days: 180, mode: 'ai', policy: {}, startDay: 0 },
  },
];

const popScale = logScale(1_000, 50_000_000);
const lifeScale = logScale(1_00_000, 10_00_00_000); // ₹1 L to ₹10 Cr

function Slider({ id, label, value, display, hint, ...range }) {
  return (
    <div className="ctl-row">
      <div className="ctl-row-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="num">{display ?? value}</output>
      </div>
      <Range id={id} value={value} {...range} />
      {hint && <p className="ctl-hint">{hint}</p>}
    </div>
  );
}

export default function Controls({ cfg, set, N, icuCap, open, onScenario }) {
  const setCustom = patch => set({ custom: { ...cfg.custom, ...patch } });
  const toggleMeasure = key => set({ policy: { ...cfg.policy, [key]: !cfg.policy[key] } });

  return (
    <aside id="lab-controls" className={`lab-controls ${open ? 'open' : ''}`} aria-label="Scenario settings">
      <section className="ctl-group" aria-labelledby="ctl-scn">
        <h2 className="ctl-title" id="ctl-scn">Start from a scenario</h2>
        <div className="scenario-list">
          {SCENARIOS.map(s => (
            <button key={s.id} className="scenario" onClick={() => onScenario(s)}>{s.label}</button>
          ))}
        </div>
      </section>

      <section className="ctl-group" aria-labelledby="ctl-path">
        <div className="ctl-title">
          <h2 id="ctl-path" style={{ font: 'inherit' }}>Pathogen</h2>
          <button className="xsmall muted" style={{ textDecoration: 'underline' }} onClick={() => setCustom({ enabled: !cfg.custom.enabled })}>
            {cfg.custom.enabled ? 'Pick from the library' : 'Design your own'}
          </button>
        </div>
        {!cfg.custom.enabled ? (
          <div className="pathogen-picker" role="radiogroup" aria-labelledby="ctl-path">
            {PATHOGENS.map(p => (
              <button key={p.id} role="radio" aria-checked={cfg.pathogen === p.id} className="pp" onClick={() => set({ pathogen: p.id })}>
                <span className="pp-name">{p.name}</span>
                <span className="pp-meta num">R₀ {p.R0}, {fmtPct(p.cfr, p.cfr < 0.01 ? 2 : 1)} fatal</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="ctl-group">
            <div className="ctl-row">
              <label htmlFor="c-name" className="ctl-row-head">Name</label>
              <input id="c-name" className="text-input" value={cfg.custom.name} maxLength={40} onChange={e => setCustom({ name: e.target.value })} />
            </div>
            <Slider id="c-r0" label="R₀, people infected by one case" value={cfg.custom.R0} min={0.3} max={18} step={0.1} onChange={v => setCustom({ R0: v })} display={cfg.custom.R0.toFixed(1)} />
            <Slider id="c-inc" label="Incubation period" value={cfg.custom.incubation} min={1} max={21} step={1} onChange={v => setCustom({ incubation: v })} display={`${cfg.custom.incubation} days`} />
            <Slider id="c-inf" label="Contagious for" value={cfg.custom.infectious} min={1} max={21} step={1} onChange={v => setCustom({ infectious: v })} display={`${cfg.custom.infectious} days`} />
            <Slider id="c-cfr" label="Share of cases that die" value={cfg.custom.cfr * 100} min={0.01} max={80} step={0.01} onChange={v => setCustom({ cfr: v / 100 })} display={fmtPct(cfg.custom.cfr, cfg.custom.cfr < 0.01 ? 2 : 1)} />
            <Slider id="c-hosp" label="Share of cases needing hospital" value={cfg.custom.hosp * 100} min={1} max={90} step={1} onChange={v => setCustom({ hosp: v / 100 })} display={fmtPct(cfg.custom.hosp, 0)} />
          </div>
        )}
      </section>

      <section className="ctl-group" aria-labelledby="ctl-pop">
        <h2 className="ctl-title" id="ctl-pop">Population</h2>
        <label htmlFor="place" className="sr-only">Place</label>
        <select id="place" className="select" value={cfg.place} onChange={e => set({ place: e.target.value })}>
          {PLACES.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        {cfg.place === 'custom' && (
          <Slider id="pop" label="People" value={popScale.toPos(cfg.customN)} min={0} max={1000} step={1}
            onChange={v => set({ customN: popScale.toValue(v) })} display={fmtPopulation(cfg.customN)} />
        )}
        <p className="ctl-hint">{fmtPopulation(N)} people. City sizes are approximate metro populations; 0.1% start out infected.</p>
      </section>

      <section className="ctl-group" aria-label="Time and capacity">
        <Slider id="days" label="Days to simulate" value={cfg.days} min={30} max={365} step={5} onChange={v => set({ days: v, startDay: Math.min(cfg.startDay, v - 5) })} display={`${cfg.days} days`} />
        <Slider id="icu" label="ICU beds per 1,000 people" value={cfg.icu} min={0.1} max={5} step={0.1} onChange={v => set({ icu: v })} display={cfg.icu.toFixed(1)}
          hint={`${icuCap.toLocaleString('en-IN')} ICU beds for this population.`} />
      </section>

      <section className="ctl-group" aria-labelledby="ctl-mode">
        <h2 className="ctl-title" id="ctl-mode">Who decides the response</h2>
        <div className="segmented" role="radiogroup" aria-labelledby="ctl-mode">
          <button role="radio" aria-checked={cfg.mode === 'manual'} onClick={() => set({ mode: 'manual' })}>You</button>
          <button role="radio" aria-checked={cfg.mode === 'ai'} onClick={() => set({ mode: 'ai' })}>AI planner</button>
        </div>

        {cfg.mode === 'manual' ? (
          <>
            <div className="ctl-group" role="group" aria-label="Measures">
              {INTERVENTIONS.map(iv => (
                <button key={iv.key} className="measure" aria-pressed={!!cfg.policy[iv.key]} onClick={() => toggleMeasure(iv.key)}>
                  <span className="toggle-box" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2l2.3 2.3 4.7-4.9" stroke="#0B1D26" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                  <span className="measure-name">{iv.label}</span>
                  <span className="measure-cost num">₹{iv.cost}/person/day</span>
                  <span className="measure-effect">{iv.effect}</span>
                </button>
              ))}
            </div>
            <Slider id="start" label="Measures start on" value={cfg.startDay} min={0} max={Math.min(90, cfg.days - 5)} step={1}
              onChange={v => set({ startDay: v })} display={cfg.startDay === 0 ? 'day 0' : `day ${cfg.startDay}`}
              hint="Delay the start to see what waiting costs." />
          </>
        ) : (
          <>
            <p className="ctl-hint" style={{ fontSize: 'var(--fs-sm)', color: 'var(--ink-2)' }}>
              Every 7 days the planner simulates all 16 combinations of measures 42 days ahead and keeps the one with the
              lowest total cost, counting each death at the value below.
            </p>
            <Slider id="life" label="Each death counted as" value={lifeScale.toPos(cfg.lifeValue)} min={0} max={1000} step={1}
              onChange={v => set({ lifeValue: lifeScale.toValue(v) })} display={fmtMoney(cfg.lifeValue)}
              hint="Lower values favour the economy, higher values favour saving lives." />
          </>
        )}
      </section>
    </aside>
  );
}
